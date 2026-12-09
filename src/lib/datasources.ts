import { creds } from "./integrations";
import { addDocument } from "./knowledge";
import { readUrl } from "./web";
import { db } from "./store";

/**
 * Business data sources: the founder's store (Shopify/WooCommerce), payments (Stripe),
 * own database (Postgres/MySQL, read-only), website, sheets and custom JSON APIs.
 * Agents use these for order lookups, reports and grounded answers.
 */

async function getJSON(url: string, headers: Record<string, string> = {}, ms = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { headers, signal: ctrl.signal });
    if (!r.ok) throw new Error(`${new URL(url).hostname} returned ${r.status}`);
    return (await r.json()) as unknown;
  } finally {
    clearTimeout(t);
  }
}

// ---------- SQL (read-only) ----------

type Row = Record<string, unknown>;

async function sql(url: string, query: string, params: unknown[] = []): Promise<Row[]> {
  if (!/^\s*(select|with|show|describe|explain)\b/i.test(query) || /;\s*\S/.test(query)) throw new Error("Only single read-only queries are allowed");
  if (/^postgres(ql)?:\/\//i.test(url)) {
    const { Client } = await import("pg");
    const c = new Client({ connectionString: url, connectionTimeoutMillis: 8000, statement_timeout: 10000, ssl: /sslmode=require|neon\.tech|supabase|render\.com/i.test(url) ? { rejectUnauthorized: false } : undefined });
    await c.connect();
    try {
      await c.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");
      const r = await c.query(query, params);
      return r.rows.slice(0, 200);
    } finally {
      await c.end().catch(() => undefined);
    }
  }
  if (/^mysql:\/\//i.test(url)) {
    const mysql = await import("mysql2/promise");
    const c = await mysql.createConnection({ uri: url, connectTimeout: 8000 });
    try {
      await c.query("SET SESSION TRANSACTION READ ONLY");
      const [rows] = await c.query({ sql: query, timeout: 10000 }, params);
      return (rows as Row[]).slice(0, 200);
    } finally {
      await c.end().catch(() => undefined);
    }
  }
  throw new Error("Connection string must start with postgres:// or mysql://");
}

export async function dbPing(url: string) {
  const pg = /^postgres/i.test(url);
  const rows = await sql(url, pg ? "select table_name from information_schema.tables where table_schema='public' order by table_name limit 50" : "select table_name from information_schema.tables where table_schema=database() order by table_name limit 50");
  const names = rows.map((r) => String(r.table_name ?? r.TABLE_NAME));
  return `Connected · ${names.length} tables${names.length ? ` (${names.slice(0, 6).join(", ")}${names.length > 6 ? "…" : ""})` : ""}`;
}

export async function dbQuery(query: string) {
  const c = creds("database");
  if (!c) throw new Error("No database connected");
  return sql(c.url, query);
}

// ---------- Orders ----------

export async function findOrder(value: string): Promise<{ found: boolean; detail: string }> {
  const v = value.trim().replace(/^#/, "");
  if (!v) return { found: false, detail: "no order number given" };
  const shop = creds("shopify");
  if (shop) {
    const domain = shop.domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    const q = v.includes("@") ? `email=${encodeURIComponent(v)}` : `name=${encodeURIComponent("#" + v)}`;
    const j = (await getJSON(`https://${domain}/admin/api/2024-07/orders.json?status=any&limit=1&${q}`, { "X-Shopify-Access-Token": shop.token })) as { orders?: { name: string; financial_status: string; fulfillment_status: string | null; total_price: string; currency: string; created_at: string }[] };
    const o = j.orders?.[0];
    if (o) return { found: true, detail: `order ${o.name}: payment ${o.financial_status}, ${o.fulfillment_status || "not yet shipped"}, total ${o.total_price} ${o.currency}, placed ${new Date(o.created_at).toDateString()}` };
  }
  const woo = creds("woocommerce");
  if (woo) {
    const base = `${woo.url.replace(/\/$/, "")}/wp-json/wc/v3/orders`;
    const auth = `consumer_key=${encodeURIComponent(woo.key)}&consumer_secret=${encodeURIComponent(woo.secret)}`;
    const url = /^\d+$/.test(v) ? `${base}/${v}?${auth}` : `${base}?search=${encodeURIComponent(v)}&per_page=1&${auth}`;
    const j = (await getJSON(url).catch(() => null)) as ({ id: number; status: string; total: string; currency: string; date_created: string } | { id: number; status: string; total: string; currency: string; date_created: string }[]) | null;
    const o = Array.isArray(j) ? j[0] : j;
    if (o && o.id) return { found: true, detail: `order #${o.id}: ${o.status}, total ${o.total} ${o.currency}, placed ${new Date(o.date_created).toDateString()}` };
  }
  const dbc = creds("database");
  if (dbc?.ordersTable && /^[a-zA-Z_][\w.]*$/.test(dbc.ordersTable)) {
    const pg = /^postgres/i.test(dbc.url);
    const rows = await sql(dbc.url, pg ? `select * from ${dbc.ordersTable} where cast(id as text) = $1 limit 1` : `select * from ${dbc.ordersTable} where cast(id as char) = ? limit 1`, [v]).catch(() => []);
    if (rows[0]) return { found: true, detail: Object.entries(rows[0]).filter(([k]) => !/pass|token|secret|card/i.test(k)).slice(0, 8).map(([k, val]) => `${k}: ${String(val)}`).join(", ") };
  }
  if (!shop && !woo && !dbc) return { found: false, detail: "no store or database is connected yet" };
  return { found: false, detail: `no order matching "${value}"` };
}

// ---------- Imports into company files ----------

export async function importWebsite(url: string) {
  const home = await readUrl(url);
  if (!home) throw new Error("Couldn't read that website (is the URL public?)");
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 RoxtenAgent" } }).then((x) => x.text()).catch(() => "");
  const origin = new URL(url).origin;
  const links = Array.from(new Set(Array.from(r.matchAll(/href=["']([^"'#]+)["']/gi)).map((m) => { try { return new URL(m[1], origin).href; } catch { return ""; } })))
    .filter((h) => h.startsWith(origin) && !/\.(png|jpe?g|gif|svg|css|js|pdf|zip|webp|ico)(\?|$)/i.test(h) && h !== url)
    .slice(0, 8);
  const pages = [home, ...(await Promise.all(links.map(readUrl))).filter((x): x is NonNullable<typeof x> => !!x)];
  const body = pages.map((p) => `## ${p.title}\n${p.url}\n\n${p.text}`).join("\n\n");
  const d = db();
  d.docs = d.docs.filter((x) => !x.tags.includes("website"));
  addDocument(`Website: ${new URL(url).hostname}`, body, "upload", ["website"]);
  return `Imported ${pages.length} page${pages.length > 1 ? "s" : ""} into company files`;
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export async function importSheet(url: string, asContacts: boolean, csvText?: string, title?: string) {
  let text = csvText ?? "";
  if (csvText === undefined) {
    const r = await fetch(url, { redirect: "follow" });
    if (!r.ok) throw new Error(`Sheet returned ${r.status}. Use File → Share → Publish to web → CSV, or connect with Google.`);
    text = (await r.text()).slice(0, 2_000_000);
    if (/<html/i.test(text.slice(0, 200))) throw new Error("That link is a web page, not CSV. Publish the sheet as CSV, or use Connect with Google.");
  }
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error("The sheet looks empty");
  const [head, ...data] = rows;
  let added = 0;
  if (asContacts) {
    const { upsertContact } = await import("./frontdesk");
    const idx = (re: RegExp) => head.findIndex((h) => re.test(h.toLowerCase()));
    const ni = idx(/name/), ei = idx(/mail/), pi = idx(/phone|mobile|whatsapp/);
    for (const row of data.slice(0, 5000)) if (upsertContact({ name: row[ni] || "", email: row[ei] || "", phone: row[pi] || "", source: "import", status: "subscribed" })) added++;
  }
  const md = [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...data.slice(0, 400).map((r) => `| ${r.join(" | ")} |`)].join("\n");
  const d = db();
  const docTitle = title ? `Sheet data: ${title}` : `Sheet data ${new URL(url).pathname.slice(-12)}`;
  d.docs = d.docs.filter((x) => !(x.tags.includes("sheet") && x.title === docTitle));
  addDocument(docTitle, md, "upload", ["sheet"]);
  return `Imported ${data.length} rows${asContacts ? ` · ${added} contacts` : ""}`;
}

// ---------- Business snapshot for internal agents (finance, CEO, marketing) ----------

export async function businessSnapshot(): Promise<string> {
  const d = db();
  const lines: string[] = [];
  const since = Date.now() - 30 * 86400_000;
  const appts = d.appointments.filter((a) => a.createdAt > since);
  lines.push(`Contacts: ${d.contacts.length} (${d.contacts.filter((c) => c.status === "lead").length} leads, ${d.contacts.filter((c) => c.status === "customer").length} customers). Bookings last 30 days: ${appts.length} (${appts.filter((a) => a.status === "cancelled").length} cancelled). Customer conversations last 30 days: ${d.conversations.filter((c) => c.createdAt > since).length}.`);
  const jobs: Promise<void>[] = [];
  const shop = creds("shopify");
  if (shop) jobs.push((async () => {
    const domain = shop.domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    const j = (await getJSON(`https://${domain}/admin/api/2024-07/orders.json?status=any&limit=250&created_at_min=${new Date(since).toISOString()}&fields=total_price,currency,line_items,financial_status`, { "X-Shopify-Access-Token": shop.token })) as { orders?: { total_price: string; currency: string; line_items: { title: string; quantity: number }[] }[] };
    const os = j.orders || [];
    const rev = os.reduce((s, o) => s + Number(o.total_price || 0), 0);
    const top = new Map<string, number>();
    os.forEach((o) => o.line_items.forEach((li) => top.set(li.title, (top.get(li.title) || 0) + li.quantity)));
    lines.push(`Shopify last 30 days: ${os.length} orders, revenue ${rev.toFixed(2)} ${os[0]?.currency || ""}. Top products: ${Array.from(top.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, q]) => `${t} (${q})`).join(", ") || "n/a"}.`);
  })().catch((e) => { lines.push(`Shopify unavailable: ${(e as Error).message}`); }));
  const woo = creds("woocommerce");
  if (woo) jobs.push((async () => {
    const j = (await getJSON(`${woo.url.replace(/\/$/, "")}/wp-json/wc/v3/reports/sales?period=month&consumer_key=${encodeURIComponent(woo.key)}&consumer_secret=${encodeURIComponent(woo.secret)}`)) as { total_sales?: string; total_orders?: number; total_items?: number }[];
    const s = j[0] || {};
    lines.push(`WooCommerce this month: ${s.total_orders ?? "?"} orders, ${s.total_items ?? "?"} items, sales ${s.total_sales ?? "?"}.`);
  })().catch((e) => { lines.push(`WooCommerce unavailable: ${(e as Error).message}`); }));
  const stripe = creds("stripe");
  if (stripe) jobs.push((async () => {
    const h = { Authorization: `Bearer ${stripe.key}` };
    const [bal, ch] = await Promise.all([
      getJSON("https://api.stripe.com/v1/balance", h) as Promise<{ available?: { amount: number; currency: string }[] }>,
      getJSON(`https://api.stripe.com/v1/charges?limit=100&created[gte]=${Math.floor(since / 1000)}`, h) as Promise<{ data?: { amount: number; currency: string; paid: boolean; refunded: boolean }[] }>,
    ]);
    const paid = (ch.data || []).filter((c) => c.paid && !c.refunded);
    const cur = paid[0]?.currency || bal.available?.[0]?.currency || "";
    lines.push(`Stripe: available balance ${(bal.available || []).map((b) => `${(b.amount / 100).toFixed(2)} ${b.currency}`).join(", ") || "0"}; last 30 days ${paid.length} payments totalling ${(paid.reduce((s, c) => s + c.amount, 0) / 100).toFixed(2)} ${cur}.`);
  })().catch((e) => { lines.push(`Stripe unavailable: ${(e as Error).message}`); }));
  const api = creds("restapi");
  if (api) jobs.push((async () => {
    const [hk, ...hv] = (api.header || "").split(":");
    const j = await getJSON(api.url, api.header ? { [hk.trim()]: hv.join(":").trim() } : {});
    lines.push(`Custom API data: ${JSON.stringify(j).slice(0, 1500)}`);
  })().catch(() => undefined));
  await Promise.all(jobs);
  return lines.join("\n");
}

export function connectedSources() {
  return ["shopify", "woocommerce", "stripe", "database", "website", "sheets", "restapi"].filter((k) => !!creds(k));
}
