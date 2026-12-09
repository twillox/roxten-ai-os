import { getConfig, mask, saveConfig } from "./config";
import { db, logEvent, touch } from "./store";
import type { Conversation } from "./types";
import { freshCreds, oauthStatus } from "./oauth";

/**
 * Integrations hub. Every connector here uses a free API tier or a free mechanism
 * (webhooks, bot APIs, app passwords, read-only tokens). Credentials live only in
 * data/config.json on the server and are never sent to the browser.
 */

export interface FieldDef { key: string; label: string; type?: "text" | "password" | "url" | "select"; placeholder?: string; help?: string; optional?: boolean; options?: string[] }
export interface IntegrationDef {
  id: string;
  name: string;
  category: "Communication" | "Store & payments" | "Data & websites" | "Productivity & CRM" | "Automation";
  desc: string;
  does: string[];
  fields: FieldDef[];
  docs?: string;
  color: string;
}

export const CATALOG: IntegrationDef[] = [
  { id: "email", name: "Email inbox (Gmail, Outlook, any IMAP)", category: "Communication", color: "#ea4335", desc: "Read, analyze and answer your inbox; send approved emails.", does: ["Inbox triage & reports", "AI auto-replies", "Send approved emails"], docs: "https://myaccount.google.com/apppasswords",
    fields: [{ key: "user", label: "Email address", placeholder: "you@gmail.com" }, { key: "pass", label: "App password", type: "password", help: "Gmail: Google Account → Security → App passwords" }, { key: "imapHost", label: "IMAP server", placeholder: "imap.gmail.com" }, { key: "smtpHost", label: "SMTP server", placeholder: "smtp.gmail.com" }] },
  { id: "telegram", name: "Telegram bot", category: "Communication", color: "#229ed9", desc: "Let customers chat with your AI agent on Telegram, and get alerts.", does: ["Customer chats with an external agent", "Instant alerts to you"], docs: "https://t.me/BotFather",
    fields: [{ key: "token", label: "Bot token", type: "password", help: "Create a bot with @BotFather" }, { key: "agentSlug", label: "Agent that answers customers (link name)", optional: true, placeholder: "e.g. crumb-co-aria" }, { key: "alertChatId", label: "Your chat ID for alerts", optional: true, help: "Message your bot, then use the 'Detect' button" }] },
  { id: "slack", name: "Slack", category: "Communication", color: "#4a154b", desc: "Post alerts and reports to a Slack channel.", does: ["Booking/lead/handoff alerts", "Deliverables & reports"], docs: "https://api.slack.com/messaging/webhooks",
    fields: [{ key: "webhook", label: "Incoming webhook URL", type: "url", placeholder: "https://hooks.slack.com/services/…" }] },
  { id: "discord", name: "Discord", category: "Communication", color: "#5865f2", desc: "Post alerts and reports to a Discord channel.", does: ["Alerts", "Reports"], docs: "https://support.discord.com/hc/en-us/articles/228383668",
    fields: [{ key: "webhook", label: "Webhook URL", type: "url", placeholder: "https://discord.com/api/webhooks/…" }] },
  { id: "whatsapp", name: "WhatsApp Business (Cloud API)", category: "Communication", color: "#25d366", desc: "Send alerts and replies over WhatsApp (Meta's free tier).", does: ["Send WhatsApp messages", "Alerts to your phone"], docs: "https://developers.facebook.com/docs/whatsapp/cloud-api/get-started",
    fields: [{ key: "token", label: "Access token", type: "password" }, { key: "phoneId", label: "Phone number ID" }, { key: "alertTo", label: "Your WhatsApp number for alerts", optional: true, placeholder: "+9198…" }] },
  { id: "shopify", name: "Shopify store", category: "Store & payments", color: "#95bf47", desc: "Agents read orders, products and customers from your store.", does: ["Order lookup for customers", "Sales reports", "Product answers"], docs: "https://help.shopify.com/en/manual/apps/app-types/custom-apps",
    fields: [{ key: "domain", label: "Store domain", placeholder: "your-store.myshopify.com" }, { key: "token", label: "Admin API access token", type: "password", help: "Custom app with read_orders, read_products, read_customers" }] },
  { id: "woocommerce", name: "WooCommerce (WordPress)", category: "Store & payments", color: "#7f54b3", desc: "Agents read orders and products from your WordPress store.", does: ["Order lookup", "Sales reports"], docs: "https://woocommerce.com/document/woocommerce-rest-api/",
    fields: [{ key: "url", label: "Store URL", type: "url", placeholder: "https://yourstore.com" }, { key: "key", label: "Consumer key", type: "password" }, { key: "secret", label: "Consumer secret", type: "password" }] },
  { id: "stripe", name: "Stripe", category: "Store & payments", color: "#635bff", desc: "Revenue, balance and recent payments for finance reports (read-only).", does: ["Revenue & balance in reports", "Payment lookups"], docs: "https://dashboard.stripe.com/apikeys",
    fields: [{ key: "key", label: "Restricted key (read-only)", type: "password", placeholder: "rk_live_…" }] },
  { id: "database", name: "Database (PostgreSQL / MySQL)", category: "Data & websites", color: "#336791", desc: "Connect your app's database. Agents run read-only queries.", does: ["Order/customer lookup", "Data-driven reports"],
    fields: [{ key: "url", label: "Connection string", type: "password", placeholder: "postgres://user:pass@host:5432/db  or  mysql://…" }, { key: "ordersTable", label: "Orders table (for lookups)", optional: true, placeholder: "orders" }] },
  { id: "website", name: "Your website", category: "Data & websites", color: "#0ea5e9", desc: "Import your website's pages so every agent knows your products, prices and policies.", does: ["Agents learn your site", "SEO audits in Marketing"],
    fields: [{ key: "url", label: "Website URL", type: "url", placeholder: "https://yourbusiness.com" }] },
  { id: "sheets", name: "Google Sheets / CSV", category: "Data & websites", color: "#0f9d58", desc: "Import a sheet (price list, inventory, customers) as company data.", does: ["Agents use your sheet data", "Import contacts"], docs: "https://support.google.com/docs/answer/183965",
    fields: [{ key: "url", label: "Published CSV link", type: "url", help: "File → Share → Publish to web → CSV" }, { key: "asContacts", label: "Import rows as contacts?", type: "select", options: ["no", "yes"], optional: true }] },
  { id: "restapi", name: "Custom API (JSON)", category: "Data & websites", color: "#64748b", desc: "Any JSON endpoint from your own backend becomes agent data.", does: ["Live data for agents"],
    fields: [{ key: "url", label: "Endpoint URL", type: "url" }, { key: "header", label: "Auth header (optional)", type: "password", optional: true, placeholder: "Authorization: Bearer …" }] },
  { id: "notion", name: "Notion", category: "Productivity & CRM", color: "#111111", desc: "Save finished deliverables and reports as Notion pages.", does: ["Auto-save deliverables"], docs: "https://www.notion.so/my-integrations",
    fields: [{ key: "token", label: "Internal integration token", type: "password" }, { key: "parentId", label: "Parent page ID", help: "Share the page with your integration first" }] },
  { id: "hubspot", name: "HubSpot CRM (free)", category: "Productivity & CRM", color: "#ff7a59", desc: "Sync leads captured by your agents into HubSpot contacts.", does: ["Push new leads", "Contact counts in reports"], docs: "https://developers.hubspot.com/docs/api/private-apps",
    fields: [{ key: "token", label: "Private app token", type: "password" }] },
  { id: "airtable", name: "Airtable", category: "Productivity & CRM", color: "#fcb400", desc: "Sync leads and bookings into an Airtable table.", does: ["Push leads"], docs: "https://airtable.com/create/tokens",
    fields: [{ key: "token", label: "Personal access token", type: "password" }, { key: "base", label: "Base ID", placeholder: "app…" }, { key: "table", label: "Table name", placeholder: "Leads" }] },
  { id: "trello", name: "Trello", category: "Productivity & CRM", color: "#0079bf", desc: "Turn meeting action items and tasks into Trello cards.", does: ["Create cards"], docs: "https://trello.com/power-ups/admin",
    fields: [{ key: "key", label: "API key" }, { key: "token", label: "Token", type: "password" }, { key: "listId", label: "List ID" }] },
  { id: "webhook", name: "Webhooks (Zapier, Make, n8n)", category: "Automation", color: "#ff4a00", desc: "Send every event (bookings, leads, finished tasks) to any automation tool, and trigger your team from outside.", does: ["Outgoing events", "Incoming trigger URL"],
    fields: [{ key: "url", label: "Outgoing webhook URL", type: "url", optional: true }, { key: "secret", label: "Incoming trigger secret", type: "password", optional: true, help: "POST {\"command\":\"…\"} to /api/hooks/<secret>" }] },
];

export type Creds = Record<string, string>;
export interface IntegrationState { creds: Creds; connectedAt: number; status: string }

export function integrations(): Record<string, IntegrationState> {
  return (getConfig() as { integrations?: Record<string, IntegrationState> }).integrations || {};
}
export function creds(id: string): Creds | null {
  return integrations()[id]?.creds || null;
}

export function integrationView() {
  const all = integrations();
  const oneClick = oauthStatus();
  return CATALOG.map((d) => {
    const s = all[d.id];
    return {
      ...d,
      connected: !!s,
      status: s?.status || "",
      connectedAt: s?.connectedAt || null,
      values: s ? Object.fromEntries(d.fields.map((f) => [f.key, f.type === "password" ? mask(s.creds[f.key]) : s.creds[f.key] || ""])) : {},
      via: s?.creds.via === "oauth" ? "oauth" : s ? "manual" : null,
      oneClick: oneClick[d.id] || null,
    };
  });
}

async function http(url: string, init: RequestInit & { timeout?: number } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), init.timeout || 15000);
  try {
    const r = await fetch(url, { ...init, signal: ctrl.signal });
    const text = await r.text();
    let json: unknown = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { ok: r.ok, status: r.status, text, json: json as Record<string, unknown> | null };
  } catch (e) {
    throw new Error((e as Error).name === "AbortError" ? "Timed out" : (e as Error).message);
  } finally {
    clearTimeout(t);
  }
}

function need(c: Creds, ...keys: string[]) {
  for (const k of keys) if (!c[k]?.trim()) throw new Error(`Missing ${k}`);
}

/** Verifies credentials with a real, free, read-only call. Returns a human status line. */
async function test(id: string, c: Creds): Promise<string> {
  switch (id) {
    case "email": {
      if (c.via === "oauth") {
        const { freshCreds } = await import("./oauth");
        const f = await freshCreds("email");
        const { verifyImap } = await import("./inbox");
        return `Connected as ${c.user} · ${await verifyImap({ ...c, accessToken: f?.accessToken || c.accessToken })} messages in inbox`;
      }
      need(c, "user", "pass");
      const { verifyImap } = await import("./inbox");
      const { verifySmtp } = await import("./email");
      const host = c.smtpHost || "smtp.gmail.com";
      const s = await verifySmtp({ host, port: 465, user: c.user, pass: c.pass });
      if (!s.ok) throw new Error(s.detail);
      const n = await verifyImap(c);
      saveConfig({ smtp: { host, port: 465, user: c.user, pass: c.pass } });
      return `Connected as ${c.user} · ${n} messages in inbox`;
    }
    case "telegram": {
      need(c, "token");
      const r = await http(`https://api.telegram.org/bot${c.token}/getMe`);
      if (!r.ok) throw new Error("Telegram rejected the token");
      const u = (r.json?.result as { username?: string }) || {};
      if (c.agentSlug && !db().employees.some((e) => e.external?.slug === c.agentSlug)) throw new Error(`No customer-facing agent with link "${c.agentSlug}"`);
      return `Bot @${u.username} ready${c.agentSlug ? ` · customers talk to ${c.agentSlug}` : ""}`;
    }
    case "slack":
    case "discord": {
      need(c, "webhook");
      const r = await http(c.webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(id === "slack" ? { text: "✅ Roxten AI-OS connected." } : { content: "✅ Roxten AI-OS connected." }) });
      if (!r.ok) throw new Error(`Webhook returned ${r.status}`);
      return "Test message posted";
    }
    case "whatsapp": {
      need(c, "token", "phoneId");
      const r = await http(`https://graph.facebook.com/v20.0/${c.phoneId}`, { headers: { Authorization: `Bearer ${c.token}` } });
      if (!r.ok) throw new Error(`Meta API: ${String((r.json?.error as { message?: string })?.message || r.status)}`);
      return `Number ${(r.json as { display_phone_number?: string })?.display_phone_number || c.phoneId} ready`;
    }
    case "shopify": {
      need(c, "domain", "token");
      const domain = c.domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
      const r = await http(`https://${domain}/admin/api/2024-07/shop.json`, { headers: { "X-Shopify-Access-Token": c.token } });
      if (!r.ok) throw new Error(`Shopify returned ${r.status}`);
      return `Store "${(r.json?.shop as { name?: string })?.name}" connected`;
    }
    case "woocommerce": {
      need(c, "url", "key", "secret");
      const r = await http(`${c.url.replace(/\/$/, "")}/wp-json/wc/v3/system_status?consumer_key=${encodeURIComponent(c.key)}&consumer_secret=${encodeURIComponent(c.secret)}`);
      if (!r.ok) throw new Error(`WooCommerce returned ${r.status}`);
      return "Store connected";
    }
    case "stripe": {
      need(c, "key");
      const r = await http("https://api.stripe.com/v1/balance", { headers: { Authorization: `Bearer ${c.key}` } });
      if (!r.ok) throw new Error(`Stripe: ${String((r.json?.error as { message?: string })?.message || r.status)}`);
      return "Stripe connected (read-only)";
    }
    case "database": {
      need(c, "url");
      const { dbPing } = await import("./datasources");
      return await dbPing(c.url);
    }
    case "website": {
      need(c, "url");
      const { importWebsite } = await import("./datasources");
      return await importWebsite(c.url);
    }
    case "sheets": {
      need(c, "url");
      if (c.via === "oauth") {
        const { freshCreds, importGoogleSheet } = await import("./oauth");
        const f = await freshCreds("sheets");
        return importGoogleSheet({ ...c, accessToken: f?.accessToken || c.accessToken });
      }
      const { importSheet } = await import("./datasources");
      return await importSheet(c.url, c.asContacts === "yes");
    }
    case "restapi": {
      need(c, "url");
      const [hk, ...hv] = (c.header || "").split(":");
      const r = await http(c.url, { headers: c.header ? { [hk.trim()]: hv.join(":").trim() } : {} });
      if (!r.ok || !r.json) throw new Error(`Endpoint returned ${r.status}${r.json ? "" : " (not JSON)"}`);
      return "Endpoint returns JSON";
    }
    case "notion": {
      need(c, "token", "parentId");
      const r = await http(`https://api.notion.com/v1/pages/${c.parentId.replace(/-/g, "")}`, { headers: { Authorization: `Bearer ${c.token}`, "Notion-Version": "2022-06-28" } });
      if (!r.ok) throw new Error(`Notion: ${String(r.json?.message || r.status)}`);
      return "Notion page connected";
    }
    case "hubspot": {
      need(c, "token");
      const r = await http("https://api.hubapi.com/crm/v3/objects/contacts?limit=1", { headers: { Authorization: `Bearer ${c.token}` } });
      if (!r.ok) throw new Error(`HubSpot returned ${r.status}`);
      return "HubSpot CRM connected";
    }
    case "airtable": {
      need(c, "token", "base", "table");
      const r = await http(`https://api.airtable.com/v0/${c.base}/${encodeURIComponent(c.table)}?maxRecords=1`, { headers: { Authorization: `Bearer ${c.token}` } });
      if (!r.ok) throw new Error(`Airtable returned ${r.status}`);
      return "Airtable table connected";
    }
    case "trello": {
      need(c, "key", "token", "listId");
      const r = await http(`https://api.trello.com/1/lists/${c.listId}?key=${c.key}&token=${c.token}`);
      if (!r.ok) throw new Error(`Trello returned ${r.status}`);
      return `List "${(r.json as { name?: string })?.name}" connected`;
    }
    case "webhook": {
      if (!c.url && !c.secret) throw new Error("Add an outgoing URL or an incoming secret");
      if (c.url) {
        const r = await http(c.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: "test", text: "Roxten AI-OS connected", at: Date.now() }) });
        if (!r.ok) throw new Error(`Webhook returned ${r.status}`);
      }
      return c.secret ? "Ready · trigger URL active" : "Test event delivered";
    }
  }
  throw new Error("Unknown integration");
}

export async function connectIntegration(id: string, input: Creds) {
  const def = CATALOG.find((d) => d.id === id);
  if (!def) throw new Error("Unknown integration");
  const prev = integrations()[id]?.creds || {};
  // re-saving a one-click connection (e.g. changing the sheet) keeps its tokens
  const c: Creds = prev.via === "oauth" ? Object.fromEntries(Object.entries(prev).filter(([k]) => !def.fields.some((f) => f.key === k))) : {};
  for (const f of def.fields) {
    const v = String(input[f.key] ?? "").trim();
    c[f.key] = v && !v.includes("••••") ? v : prev[f.key] || "";
  }
  const status = await test(id, c);
  saveIntegration(id, c, status);
  return status;
}

/** Saves a working connection (manual or one-click) and tells the app. `quiet` = token refresh. */
export function saveIntegration(id: string, c: Creds, status: string, quiet = false) {
  const def = CATALOG.find((d) => d.id === id);
  const prev = integrations()[id];
  const all = { ...integrations(), [id]: { creds: c, connectedAt: quiet && prev ? prev.connectedAt : Date.now(), status } };
  saveConfig({ integrations: all } as never);
  if (quiet) return;
  logEvent({ type: "config", actorId: "founder", text: `Connected ${def?.name || id}: ${status}` });
  touch("integration");
  if (id === "telegram") startTelegram();
}

export function disconnectIntegration(id: string) {
  const all = { ...integrations() };
  delete all[id];
  saveConfig({ integrations: all } as never);
  if (id === "email") saveConfig({ smtp: undefined });
  touch("integration");
}

// ---------- Outbound helpers used across the app ----------

/** Sends an alert to every connected alert channel. Never throws. */
export async function notify(text: string) {
  const all = integrations();
  const jobs: Promise<unknown>[] = [];
  if (all.slack) jobs.push(http(all.slack.creds.webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) }));
  if (all.discord) jobs.push(http(all.discord.creds.webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: text.slice(0, 1900) }) }));
  if (all.telegram?.creds.alertChatId) jobs.push(tgSend(all.telegram.creds.token, all.telegram.creds.alertChatId, text));
  if (all.whatsapp?.creds.alertTo) jobs.push(waSend(all.whatsapp.creds, all.whatsapp.creds.alertTo, text));
  if (all.webhook?.creds.url) jobs.push(http(all.webhook.creds.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: "alert", text, at: Date.now() }) }));
  await Promise.allSettled(jobs);
}

export async function emitEvent(event: string, payload: Record<string, unknown>) {
  const c = creds("webhook");
  if (c?.url) await http(c.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event, ...payload, at: Date.now() }) }).catch(() => undefined);
}

/** Saves a finished deliverable to Notion (if connected). */
export async function saveToNotion(title: string, markdown: string) {
  const c = creds("notion");
  if (!c) return null;
  const blocks = markdown.split(/\n{2,}/).slice(0, 90).map((p) => {
    const h = p.match(/^(#{1,3})\s+(.*)/);
    const type = h ? (h[1].length === 1 ? "heading_1" : h[1].length === 2 ? "heading_2" : "heading_3") : "paragraph";
    const content = (h ? h[2] : p).slice(0, 1900);
    return { object: "block", type, [type]: { rich_text: [{ type: "text", text: { content } }] } };
  });
  const r = await http("https://api.notion.com/v1/pages", { method: "POST", headers: { Authorization: `Bearer ${c.token}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" }, body: JSON.stringify({ parent: { page_id: c.parentId.replace(/-/g, "") }, properties: { title: { title: [{ text: { content: title.slice(0, 180) } }] } }, children: blocks }) });
  return r.ok ? String((r.json as { url?: string })?.url || "") : null;
}

export async function createTrelloCard(name: string, desc: string) {
  const c = creds("trello");
  if (!c) return null;
  const r = await http(`https://api.trello.com/1/cards?idList=${c.listId}&key=${c.key}&token=${c.token}&name=${encodeURIComponent(name.slice(0, 200))}&desc=${encodeURIComponent(desc.slice(0, 4000))}`, { method: "POST" });
  return r.ok ? String((r.json as { shortUrl?: string })?.shortUrl || "") : null;
}

export async function pushLeadToCRM(lead: { name: string; email: string; phone: string; notes?: string }) {
  const out: string[] = [];
  const hs = await freshCreds("hubspot").catch(() => creds("hubspot"));
  if (hs && lead.email) {
    const [firstname, ...rest] = (lead.name || "").split(" ");
    const r = await http("https://api.hubapi.com/crm/v3/objects/contacts", { method: "POST", headers: { Authorization: `Bearer ${hs.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ properties: { email: lead.email, firstname, lastname: rest.join(" "), phone: lead.phone } }) });
    out.push(r.ok || r.status === 409 ? "HubSpot" : `HubSpot failed (${r.status})`);
  }
  const at = await freshCreds("airtable").catch(() => creds("airtable"));
  if (at) {
    const r = await http(`https://api.airtable.com/v0/${at.base}/${encodeURIComponent(at.table)}`, { method: "POST", headers: { Authorization: `Bearer ${at.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ records: [{ fields: { Name: lead.name, Email: lead.email, Phone: lead.phone, Notes: lead.notes || "" } }], typecast: true }) });
    out.push(r.ok ? "Airtable" : `Airtable failed (${r.status})`);
  }
  return out;
}

async function tgSend(token: string, chatId: string | number, text: string) {
  return http(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000) }) });
}

async function waSend(c: Creds, to: string, text: string) {
  return http(`https://graph.facebook.com/v20.0/${c.phoneId}/messages`, { method: "POST", headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", to: to.replace(/[^\d]/g, ""), type: "text", text: { body: text.slice(0, 4000) } }) });
}

/** Delivers a founder's takeover reply on the customer's original channel. */
export async function deliverToChannel(conv: Conversation, text: string) {
  if (conv.channel === "telegram" && conv.channelRef) {
    const c = creds("telegram");
    if (c) await tgSend(c.token, conv.channelRef, text);
  } else if (conv.channel === "email" && conv.channelRef) {
    const { sendEmail } = await import("./email");
    await sendEmail(conv.channelRef, `Re: your message to ${db().company?.name || "us"}`, text, db().company?.name || "Support");
  }
  // web/voice/embed customers see it via polling.
}

/** Finds the Telegram chat id of whoever last messaged the bot (for alert setup). */
export async function detectTelegramChat(token: string) {
  const r = await http(`https://api.telegram.org/bot${token}/getUpdates?limit=5`);
  const res = (r.json?.result as { message?: { chat?: { id: number; first_name?: string } } }[]) || [];
  const last = res.reverse().find((u) => u.message?.chat);
  if (!last?.message?.chat) throw new Error("Send any message to your bot first, then press Detect again.");
  return { chatId: String(last.message.chat.id), name: last.message.chat.first_name || "" };
}

// ---------- Telegram customer channel (long polling, free, no public URL needed) ----------

const g = globalThis as unknown as { __roxTg?: { token: string; running: boolean; offset: number } };

export function startTelegram() {
  const c = creds("telegram");
  if (!c?.token) return;
  if (g.__roxTg?.running && g.__roxTg.token === c.token) return;
  const st = { token: c.token, running: true, offset: 0 };
  if (g.__roxTg) g.__roxTg.running = false;
  g.__roxTg = st;
  void (async () => {
    while (st.running) {
      try {
        const cur = creds("telegram");
        if (!cur || cur.token !== st.token) { st.running = false; break; }
        const r = await http(`https://api.telegram.org/bot${st.token}/getUpdates?timeout=25&offset=${st.offset}`, { timeout: 35000 });
        const ups = (r.json?.result as { update_id: number; message?: { chat: { id: number; first_name?: string; username?: string }; text?: string } }[]) || [];
        for (const u of ups) {
          st.offset = u.update_id + 1;
          const m = u.message;
          if (!m?.text || String(m.chat.id) === cur.alertChatId) continue;
          if (!cur.agentSlug) continue;
          if (m.text === "/start") {
            const { publicAgent } = await import("./frontdesk");
            const a = publicAgent(cur.agentSlug);
            if (a?.external) await tgSend(st.token, m.chat.id, a.external.greeting);
            continue;
          }
          const { customerMessage } = await import("./frontdesk");
          try {
            const res = await customerMessage({ slug: cur.agentSlug, text: m.text, channel: "telegram", channelRef: String(m.chat.id), customer: { name: m.chat.first_name || m.chat.username || "" } });
            if (res.reply) await tgSend(st.token, m.chat.id, res.reply);
          } catch (e) {
            await tgSend(st.token, m.chat.id, (e as Error).message);
          }
        }
        if (!r.ok) await new Promise((res) => setTimeout(res, 5000));
      } catch {
        await new Promise((res) => setTimeout(res, 5000));
      }
    }
  })();
}
