import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { db, getEmployee, logEvent, touch, uid } from "./store";
import type { Approval, InboxEmail } from "./types";
import { chat, chatJSON } from "./llm";
import { VISUAL } from "./style";
import { contextBlock, search, addDocument } from "./knowledge";
import { creds, notify } from "./integrations";
import { freshCreds } from "./oauth";
import { sendEmail, smtpSettings } from "./email";

/**
 * Email center: syncs the founder's inbox over IMAP (free, app password), has an AI agent
 * triage every message (category, priority, sentiment, summary), drafts grounded replies,
 * auto-replies by rule (draft for approval or send), and writes inbox reports.
 */

type C = Record<string, string>;

function client(c: C) {
  // one-click Google sign-in uses an OAuth access token (XOAUTH2) instead of an app password
  const auth = c.accessToken ? { user: c.user, accessToken: c.accessToken } : { user: c.user, pass: c.pass };
  return new ImapFlow({ host: c.imapHost || "imap.gmail.com", port: 993, secure: true, auth, logger: false, socketTimeout: 30000 });
}

export async function verifyImap(c: C): Promise<number> {
  const cl = client(c);
  await cl.connect();
  try {
    const box = await cl.mailboxOpen("INBOX", { readOnly: true });
    return box.exists;
  } finally {
    await cl.logout().catch(() => undefined);
  }
}

const g = globalThis as unknown as { __roxInboxBusy?: boolean };

export async function syncInbox(limit = 25): Promise<number> {
  const c = await freshCreds("email");
  if (!c) throw new Error("Connect your email in Integrations first");
  if (g.__roxInboxBusy) return 0;
  g.__roxInboxBusy = true;
  const d = db();
  const known = new Set(d.inbox.map((e) => e.messageId));
  let added = 0;
  const cl = client(c);
  try {
    await cl.connect();
    const box = await cl.mailboxOpen("INBOX", { readOnly: true });
    if (box.exists === 0) return 0;
    const from = Math.max(1, box.exists - limit + 1);
    // Pass 1: headers only (cheap), so a live check every minute stays light.
    const fresh: { uid: number; mid: string; seen: boolean }[] = [];
    for await (const msg of cl.fetch(`${from}:*`, { uid: true, envelope: true, flags: true })) {
      const mid = msg.envelope?.messageId || `uid-${msg.uid}`;
      if (!known.has(mid)) fresh.push({ uid: msg.uid, mid, seen: !!msg.flags?.has("\\Seen") });
    }
    // Pass 2: full message only for new mail.
    for (const f of fresh) {
      const msg = await cl.fetchOne(String(f.uid), { source: true }, { uid: true });
      if (!msg || !msg.source) continue;
      const p = await simpleParser(msg.source);
      const fromAddr = p.from?.value?.[0];
      const text = (p.text || (typeof p.html === "string" ? p.html.replace(/<[^>]+>/g, " ") : "") || "").replace(/\s+\n/g, "\n").trim();
      const e: InboxEmail = {
        id: uid("em_"),
        uid: f.uid,
        messageId: f.mid,
        from: (fromAddr?.address || "").toLowerCase(),
        fromName: fromAddr?.name || fromAddr?.address || "Unknown",
        subject: p.subject || "(no subject)",
        date: (p.date || new Date()).getTime(),
        snippet: text.slice(0, 220),
        text: text.slice(0, 6000),
        seen: f.seen,
        analysis: null,
        status: "new",
        reply: "",
        approvalId: null,
      };
      d.inbox.push(e);
      added++;
      if (/^\s*(unsubscribe|stop)(\s|$)/i.test(text)) {
        const ct = d.contacts.find((x) => x.email.toLowerCase() === e.from);
        if (ct) { ct.status = "unsubscribed"; e.status = "archived"; logEvent({ type: "email", actorId: "system", text: `${e.from} unsubscribed from emails` }); }
      }
    }
    d.inbox.sort((a, b) => b.date - a.date);
    if (d.inbox.length > 300) d.inbox.length = 300;
    d.inboxMeta.lastSync = Date.now();
    d.inboxMeta.error = null;
    if (added) logEvent({ type: "email", actorId: "system", text: `Synced ${added} new email${added > 1 ? "s" : ""}` });
    touch("inbox");
  } catch (e) {
    d.inboxMeta.error = (e as Error).message;
    touch("inbox");
    throw e;
  } finally {
    await cl.logout().catch(() => undefined);
    g.__roxInboxBusy = false;
  }
  return added;
}

const CATEGORIES = ["customer question", "sales lead", "booking", "complaint", "invoice/finance", "partnership", "newsletter/promo", "personal", "spam", "other"];

/** Triage unanalyzed emails in batches (one AI call per 6 emails). */
export async function analyzeInbox(max = 18) {
  const d = db();
  const todo = d.inbox.filter((e) => !e.analysis).slice(0, max);
  for (let i = 0; i < todo.length; i += 6) {
    const batch = todo.slice(i, i + 6);
    const r = await chatJSON<{ items: { i: number; category: string; priority: "high" | "medium" | "low"; sentiment: "positive" | "neutral" | "negative"; summary: string; needsReply: boolean; action: string }[] }>({
      system: `You triage the inbox of ${d.company?.name || "a small business"} (${d.company?.blueprint.overview || ""}). For each email return JSON {"items":[{"i": index, "category": one of ${JSON.stringify(CATEGORIES)}, "priority": "high"|"medium"|"low", "sentiment": "positive"|"neutral"|"negative", "summary": "one sentence", "needsReply": boolean (false for newsletters, promos, notifications, spam), "action": "short suggested next step"}]}`,
      messages: [{ role: "user", content: batch.map((e, j) => `#${j} FROM: ${e.fromName} <${e.from}>\nSUBJECT: ${e.subject}\n${e.text.slice(0, 1200)}`).join("\n\n---\n\n") }],
      temperature: 0.1,
      maxTokens: 1400,
    });
    for (const it of r.data.items || []) {
      const e = batch[Number(it.i)];
      if (!e) continue;
      e.analysis = { category: CATEGORIES.includes(it.category) ? it.category : "other", priority: ["high", "medium", "low"].includes(it.priority) ? it.priority : "medium", sentiment: ["positive", "neutral", "negative"].includes(it.sentiment) ? it.sentiment : "neutral", summary: String(it.summary || "").slice(0, 300), needsReply: !!it.needsReply, action: String(it.action || "").slice(0, 200) };
      if (e.analysis.priority === "high") void notify(`📧 High-priority email from ${e.fromName}: ${e.subject} — ${e.analysis.summary}`);
    }
    touch("inbox");
  }
  return todo.length;
}

export async function draftReply(id: string) {
  const d = db();
  const e = d.inbox.find((x) => x.id === id);
  if (!e) throw new Error("Email not found");
  const agent = d.inboxMeta.agentId ? getEmployee(d.inboxMeta.agentId) : d.employees.find((x) => /support|customer|success|sales/i.test(x.role)) || d.employees[0];
  const hits = search(`${e.subject} ${e.text.slice(0, 400)}`, 3);
  const r = await chat({
    system: `You are ${agent?.name || "the assistant"}, ${agent?.role || "an AI agent"} at ${d.company?.name || "the company"}. Write a reply email to the message below. Be helpful, specific and brief (60-160 words). Use ONLY facts from the company files; if information is missing, say the team will follow up. Sign off as "${agent?.name || "The team"}, ${d.company?.name || ""} (AI assistant)". Return only the email body.\nCompany files:\n${contextBlock(hits)}`,
    messages: [{ role: "user", content: `FROM: ${e.fromName} <${e.from}>\nSUBJECT: ${e.subject}\n\n${e.text.slice(0, 3000)}` }],
    temperature: 0.4,
    maxTokens: 500,
  });
  e.reply = r.text.trim();
  e.status = e.status === "new" ? "drafted" : e.status;
  touch("inbox");
  return e;
}

export async function sendReply(id: string, body?: string) {
  const d = db();
  const e = d.inbox.find((x) => x.id === id);
  if (!e) throw new Error("Email not found");
  const text = (body ?? e.reply).trim();
  if (!text) throw new Error("Write a reply first");
  const res = await sendEmail(e.from, e.subject.startsWith("Re:") ? e.subject : `Re: ${e.subject}`, text, d.company?.name || "Team");
  if (!res.ok) throw new Error(res.detail);
  e.reply = text;
  e.status = "replied";
  e.repliedBy = "you";
  e.repliedAt = Date.now();
  logEvent({ type: "email", actorId: "founder", text: `Replied to ${e.fromName}: "${e.subject}"` });
  touch("inbox");
  return { ...res, email: e };
}

/** Emails the AI may answer on its own. Money, complaints, urgent or upset emails always wait. */
const NEVER_AUTO = ["complaint", "invoice/finance", "partnership", "personal"];
export function safeToAutoSend(e: InboxEmail, allowed: string[]) {
  const a = e.analysis;
  if (!a) return false;
  return allowed.includes(a.category) && !NEVER_AUTO.includes(a.category) && a.priority !== "high" && a.sentiment !== "negative";
}

function queueForOK(e: InboxEmail, why: string) {
  const d = db();
  const m = d.inboxMeta;
  const a: Approval = { id: uid("apr_"), createdAt: Date.now(), missionId: null, employeeId: m.agentId || d.employees[0]?.id || "jarvis", action: { type: "send_email", to: e.from, subject: e.subject.startsWith("Re:") ? e.subject : `Re: ${e.subject}`, body: e.reply }, reason: `Reply to ${e.fromName} (${e.analysis?.category}). ${why}`, status: "pending", resolvedAt: null, note: "", result: "" };
  d.approvals.unshift(a);
  e.approvalId = a.id;
  e.status = "drafted";
  logEvent({ type: "approval", actorId: a.employeeId, text: `Reply to ${e.fromName} drafted and waiting for your OK` });
}

/**
 * Auto-reply. Smart mode: safe, simple emails are answered right away; everything else is
 * drafted and waits in "Needs your OK". Ask mode: every reply waits. Each email is handled once.
 */
export async function autoProcess() {
  const d = db();
  const m = d.inboxMeta;
  if (m.autoReply === "off") return 0;
  const smart = m.autoReply === "smart" || m.autoReply === "send";
  const canSend = !!smtpSettings();
  const todo = d.inbox.filter((e) => e.status === "new" && !e.approvalId && e.analysis?.needsReply && e.date > (m.enabledAt || 0)).slice(0, 5);
  for (const e of todo) {
    try {
      await draftReply(e.id);
    } catch (err) {
      logEvent({ type: "error", actorId: "system", text: `Could not draft a reply to ${e.from}: ${(err as Error).message}` });
      continue;
    }
    if (smart && canSend && safeToAutoSend(e, m.categories)) {
      try {
        await sendReply(e.id);
        e.repliedBy = "ai";
        e.repliedAt = Date.now();
        logEvent({ type: "email", actorId: m.agentId || "jarvis", text: `AI replied to ${e.fromName}: "${e.subject}"` });
      } catch (err) {
        logEvent({ type: "error", actorId: "system", text: `Auto-reply to ${e.from} failed: ${(err as Error).message}` });
        queueForOK(e, "Sending failed, so it waits for you.");
      }
    } else {
      queueForOK(e, smart ? "Needs a human look before sending." : "Approve to send.");
    }
  }
  touch("inbox");
  return todo.length;
}

export async function inboxReport() {
  const d = db();
  const since = Date.now() - 7 * 86400_000;
  const recent = d.inbox.filter((e) => e.date > since);
  if (!recent.length) throw new Error("No emails from the last 7 days to report on. Sync your inbox first.");
  const lines = recent.slice(0, 80).map((e) => `- ${new Date(e.date).toDateString()} | ${e.fromName} | ${e.subject} | ${e.analysis ? `${e.analysis.category}, ${e.analysis.priority}, ${e.analysis.sentiment}: ${e.analysis.summary}` : e.snippet.slice(0, 120)} | ${e.status}`);
  const r = await chat({
    system: `You are the operations analyst of ${d.company?.name || "the company"}. Write a short weekly inbox report in Markdown: "# Inbox report — <dates>", a stats block (total emails, need a reply, urgent, replied), a bar chart of emails by category, "## Needs your attention" (max 5 bullets: who + what), "## Do next" (max 3 bullets). Only use the data given.\n${VISUAL}`,
    messages: [{ role: "user", content: `${recent.length} emails:\n${lines.join("\n")}` }],
    temperature: 0.3,
    maxTokens: 1500,
  });
  const doc = addDocument(`Inbox report ${new Date().toLocaleDateString()}`, r.text, "deliverable", ["report", "email"]);
  d.inboxMeta.lastReport = r.text;
  logEvent({ type: "email", actorId: "jarvis", text: "Weekly inbox report generated" });
  touch("inbox");
  return { report: r.text, docId: doc.id };
}

/** Live loop: checks for new mail every minute while email is connected (also right at start-up). */
export const SYNC_EVERY_MS = 60_000;
export async function inboxTick() {
  const d = db();
  if (!creds("email") || !d.company) return;
  if (Date.now() - (d.inboxMeta.lastSync || 0) < SYNC_EVERY_MS - 5_000) return;
  try {
    await syncInbox();
    await analyzeInbox();
    await autoProcess();
  } catch (e) {
    console.error("[inbox]", (e as Error).message);
  }
}
