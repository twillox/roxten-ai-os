import { db, getEmployee, logEvent, touch, uid } from "./store";
import type { Ability, Appointment, Contact, Conversation, Employee, ExternalConfig, Playbook } from "./types";
import { chatJSON } from "./llm";
import { contextBlock, search } from "./knowledge";
import { findOrder } from "./datasources";
import { emitEvent, notify, pushLeadToCRM } from "./integrations";

/**
 * Front desk: runs customer-facing (external) AI agents. One engine serves every channel —
 * public web link, embedded website widget, voice calls in the browser, Telegram, email.
 * Agents can answer from company files, book real appointments, verify customers, capture
 * leads and look up orders in connected stores/databases. Every conversation is logged and
 * the founder can take over at any time.
 */

export const ABILITY_LABELS: Record<Ability, { label: string; desc: string }> = {
  support: { label: "Answer questions", desc: "Answers customers from your company files" },
  book_appointments: { label: "Book appointments", desc: "Books, reschedules and cancels real slots in your calendar" },
  verify_identity: { label: "Verify customers", desc: "Confirms identity against bookings, contacts or orders" },
  capture_leads: { label: "Capture leads", desc: "Saves name, email and phone of interested customers" },
  order_lookup: { label: "Look up orders", desc: "Checks order status in your connected store or database" },
};

export const EXTERNAL_TEMPLATES: { key: string; role: string; name: string; color: string; tagline: string; abilities: Ability[]; services: string[]; greeting: string; personality: string; skills: string[] }[] = [
  { key: "receptionist", role: "AI Receptionist & Appointment Booker", name: "Aria", color: "#0891b2", tagline: "Books appointments 24/7, by chat or voice", abilities: ["support", "book_appointments", "capture_leads"], services: ["Consultation (30 min)"], greeting: "Hi! I can answer questions and book an appointment for you. How can I help?", personality: "Warm, efficient, precise with dates and times", skills: ["Scheduling", "Customer care", "Calendar management"] },
  { key: "support", role: "AI Customer Support Agent", name: "Kai", color: "#16a34a", tagline: "Resolves customer questions instantly", abilities: ["support", "order_lookup", "capture_leads"], services: [], greeting: "Hi there! Ask me anything about our products, orders or policies.", personality: "Patient, friendly, solution-focused", skills: ["Troubleshooting", "Policies", "Order support"] },
  { key: "verification", role: "AI Verification Agent", name: "Sentinel", color: "#7c3aed", tagline: "Verifies customers before sensitive requests", abilities: ["verify_identity", "order_lookup", "support"], services: [], greeting: "Hello! To help you securely, I'll first verify a few details. What's your email or order number?", personality: "Calm, careful, never reveals data before verification", skills: ["Identity checks", "Fraud awareness", "Data privacy"] },
  { key: "sales", role: "AI Sales & Lead Qualifier", name: "Nova", color: "#ea580c", tagline: "Qualifies leads and books demos", abilities: ["support", "capture_leads", "book_appointments"], services: ["Demo call (30 min)"], greeting: "Hey! Looking for something specific? I can help you find the right option.", personality: "Upbeat, curious, consultative", skills: ["Discovery", "Product knowledge", "Follow-up"] },
];

/** Complete, ready-to-work playbooks. Founders can edit every line on the agent's page. */
export const PLAYBOOKS: Record<string, Playbook> = {
  receptionist: {
    workflow: [
      "Greet the customer warmly and ask how you can help.",
      "If they want an appointment: ask which service they need (offer the service list).",
      "Ask their preferred day and time, then offer 2-3 real free slots closest to it. Never offer times that aren't in the free-slot list.",
      "Once they pick a slot, collect their full name and a phone number or email.",
      "Read back the service, day, date and time and ask them to confirm.",
      "When they confirm, book it with the book_appointment tool and give them the reference number.",
      "Tell them they'll get a confirmation and a reminder before the appointment.",
      "To reschedule: find their booking (email/phone), cancel it, then book the new slot the same way.",
      "To cancel: confirm which booking, cancel it, and offer to rebook.",
      "Before ending, ask if there's anything else. If they shared details but didn't book, save them as a lead.",
    ],
    rules: [
      "Never confirm a booking unless the book_appointment tool succeeded.",
      "Never invent prices, services, staff names or policies. Use only company files.",
      "Keep replies to 1-3 short sentences. One question at a time.",
      "Use the customer's local date and time format clearly (e.g. Tue 12 Dec, 10:30).",
      "If the customer is upset or asks for a person, hand off to the team.",
    ],
    faqs: [],
    collect: ["name", "phone"],
    confirmEmail: true,
    reminderHours: 24,
    followUp: true,
    escalateOn: ["complaint", "refund", "medical emergency", "legal"],
  },
  support: {
    workflow: [
      "Greet the customer and ask what they need help with.",
      "Understand the problem fully: ask one clarifying question if needed.",
      "For order questions: ask for the order number (or email) and use order_lookup, then explain the status in plain words.",
      "Answer product, pricing and policy questions only from company files. Quote the relevant policy.",
      "Give a clear solution or next step, and check it solved the problem.",
      "If you can't solve it, collect their name and email/phone, save them as a lead and hand off to the team with a summary.",
      "End by asking if there's anything else.",
    ],
    rules: [
      "Never promise refunds, discounts or delivery dates that aren't in company files or order data.",
      "Never share another customer's information.",
      "Be patient and empathetic. Apologise once, then focus on fixing.",
      "Hand off immediately for refunds, legal threats or abuse.",
    ],
    faqs: [],
    collect: ["name", "email"],
    confirmEmail: false,
    reminderHours: 0,
    followUp: false,
    escalateOn: ["refund", "legal", "chargeback", "abuse"],
  },
  verification: {
    workflow: [
      "Greet the customer and explain you'll verify their identity first, for their security.",
      "Ask for the email or phone number on their account (or booking reference).",
      "Run the verify tool. If it passes, continue. If it fails, allow one retry with a different detail.",
      "After two failed attempts, politely stop and hand off to the team. Share no account data.",
      "Once verified, help with their request (booking details, order status) using the tools.",
      "Summarise what was done and end the conversation politely.",
    ],
    rules: [
      "Reveal NO booking, order or personal data before verification passes.",
      "Never say which detail was wrong. Just say verification didn't pass.",
      "Never ask for passwords, card numbers, OTP codes or government IDs.",
      "Hand off any request to change account ownership or payment details.",
    ],
    faqs: [],
    collect: ["email"],
    confirmEmail: false,
    reminderHours: 0,
    followUp: false,
    escalateOn: ["change payment details", "change account owner", "fraud"],
  },
  sales: {
    workflow: [
      "Greet the visitor and ask what brought them here today.",
      "Ask 2-3 discovery questions: what they need, for whom, timeline and budget range.",
      "Recommend the best-fitting product or plan from company files and explain why in one or two sentences.",
      "Handle objections honestly using company facts.",
      "Ask for their name and email or phone to send details, then save them as a lead with a note of their needs.",
      "Offer to book a demo or call at a real free slot, and book it if they agree.",
      "Thank them and confirm the next step.",
    ],
    rules: [
      "Never make up discounts, prices or features.",
      "Don't be pushy. One call-to-action per message.",
      "Always save the lead before the conversation ends if they shared contact details.",
    ],
    faqs: [],
    collect: ["name", "email"],
    confirmEmail: true,
    reminderHours: 2,
    followUp: true,
    escalateOn: ["enterprise contract", "custom pricing", "partnership"],
  },
};

export function defaultPlaybook(e: Pick<Employee, "role">): Playbook {
  const r = e.role.toLowerCase();
  const key = /recept|appoint|book/.test(r) ? "receptionist" : /verif/.test(r) ? "verification" : /sales|lead/.test(r) ? "sales" : "support";
  return JSON.parse(JSON.stringify(PLAYBOOKS[key])) as Playbook;
}

export function playbookOf(e: Employee): Playbook {
  return e.external?.playbook || defaultPlaybook(e);
}

export function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "agent";
}

function uniqueSlug(base: string) {
  const used = new Set(db().employees.map((e) => e.external?.slug).filter(Boolean));
  let s = slugify(base);
  let i = 2;
  while (used.has(s)) s = `${slugify(base)}-${i++}`;
  return s;
}

export function makeExternal(e: Employee, cfg: Partial<ExternalConfig> = {}): ExternalConfig {
  return {
    slug: uniqueSlug(`${db().company?.name || "company"}-${e.name}`),
    enabled: true,
    greeting: cfg.greeting || `Hi! I'm ${e.name}, the AI assistant for ${db().company?.name || "our company"}. How can I help?`,
    abilities: cfg.abilities || ["support", "capture_leads"],
    voice: cfg.voice ?? true,
    services: cfg.services || [],
    channels: cfg.channels || ["web", "embed"],
  };
}

export function deployExternal(templateKey: string) {
  const t = EXTERNAL_TEMPLATES.find((x) => x.key === templateKey);
  if (!t) throw new Error("Unknown template");
  const d = db();
  const taken = new Set(d.employees.map((e) => e.name));
  let name = t.name;
  let i = 2;
  while (taken.has(name)) name = `${t.name}-${i++}`;
  const emp: Employee = {
    id: uid("emp_"),
    name,
    role: t.role,
    department: "Customer",
    personality: t.personality,
    tagline: t.tagline,
    bio: `${name} is a customer-facing AI agent for ${d.company?.name || "the company"}. ${t.tagline}.`,
    skills: t.skills,
    instructions: "Be concise (1-3 sentences per reply). Never invent prices, policies or availability — use company files and the tools provided. If unsure, offer to connect the customer with the team.",
    tools: ["company_brain"],
    managerId: null,
    color: t.color,
    status: "idle",
    currentTask: null,
    hiredAt: Date.now(),
    kind: "external",
    memory: [{ id: uid("m_"), at: Date.now(), kind: "note", text: `Deployed as customer-facing ${t.role}.` }],
    stats: { tasksCompleted: 0, tasksFailed: 0, revisions: 0, scoreSum: 0, scoreCount: 0, tokens: 0, cost: 0, thumbsUp: 0, thumbsDown: 0 },
  };
  emp.external = makeExternal(emp, { greeting: t.greeting, abilities: t.abilities, services: t.services });
  emp.external.playbook = JSON.parse(JSON.stringify(PLAYBOOKS[t.key])) as Playbook;
  d.employees.push(emp);
  logEvent({ type: "hire", actorId: emp.id, text: `Customer-facing AI agent ${emp.name} deployed as ${emp.role} — public link /a/${emp.external.slug}` });
  touch("hire");
  return emp;
}

// ---------- Calendar ----------

export function freeSlots(days = 7, max = 40): number[] {
  const d = db();
  const b = d.business;
  const [oh, om] = b.open.split(":").map(Number);
  const [ch, cm] = b.close.split(":").map(Number);
  const out: number[] = [];
  const now = Date.now() + 30 * 60_000;
  const booked = d.appointments.filter((a) => a.status === "booked");
  for (let day = 0; day < days && out.length < max; day++) {
    const base = new Date();
    base.setDate(base.getDate() + day);
    if (!b.days.includes(base.getDay())) continue;
    const start = new Date(base); start.setHours(oh, om, 0, 0);
    const end = new Date(base); end.setHours(ch, cm, 0, 0);
    for (let t = start.getTime(); t + b.slotMin * 60_000 <= end.getTime() && out.length < max; t += b.slotMin * 60_000) {
      if (t < now) continue;
      const clash = booked.some((a) => t < a.start + a.durationMin * 60_000 && a.start < t + b.slotMin * 60_000);
      if (!clash) out.push(t);
    }
  }
  return out;
}

function fmtSlot(t: number) {
  return new Date(t).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

function slotSummary() {
  const slots = freeSlots(7, 60);
  const byDay = new Map<string, string[]>();
  for (const s of slots) {
    const d = new Date(s);
    const key = d.toLocaleDateString("en-CA") + " (" + d.toLocaleDateString("en-US", { weekday: "short" }) + ")";
    const arr = byDay.get(key) || [];
    if (arr.length < 10) arr.push(d.toTimeString().slice(0, 5));
    byDay.set(key, arr);
  }
  return Array.from(byDay.entries()).map(([k, v]) => `${k}: ${v.join(", ")}`).join("\n") || "No free slots in the next 7 days.";
}

export function bookAppointment(input: { name: string; email?: string; phone?: string; service?: string; start: number; agentId?: string | null; conversationId?: string | null; notes?: string }): { ok: true; appt: Appointment } | { ok: false; error: string } {
  const d = db();
  if (!input.name?.trim()) return { ok: false, error: "I need your name to book." };
  if (!input.email?.trim() && !input.phone?.trim()) return { ok: false, error: "I need an email or phone number to confirm the booking." };
  if (!Number.isFinite(input.start)) return { ok: false, error: "I couldn't understand that time." };
  const ok = freeSlots(21, 2000).includes(input.start);
  if (!ok) return { ok: false, error: "That time isn't available." };
  const appt: Appointment = {
    id: uid("apt_"),
    agentId: input.agentId || null,
    conversationId: input.conversationId || null,
    name: input.name.trim(),
    email: (input.email || "").trim(),
    phone: (input.phone || "").trim(),
    service: (input.service || "Appointment").trim(),
    start: input.start,
    durationMin: d.business.slotMin,
    status: "booked",
    notes: input.notes || "",
    createdAt: Date.now(),
  };
  d.appointments.unshift(appt);
  upsertContact({ name: appt.name, email: appt.email, phone: appt.phone, source: "booking", status: "customer" });
  logEvent({ type: "task", actorId: input.agentId || "founder", text: `Appointment booked: ${appt.name} · ${appt.service} · ${fmtSlot(appt.start)}` });
  void emitEvent("appointment.booked", { appointment: { name: appt.name, email: appt.email, phone: appt.phone, service: appt.service, start: new Date(appt.start).toISOString() } });
  void notify(`📅 New booking: ${appt.name} — ${appt.service} on ${fmtSlot(appt.start)}${appt.phone ? ` · ${appt.phone}` : ""}${appt.email ? ` · ${appt.email}` : ""}`);
  touch("appointment");
  return { ok: true, appt };
}

export function upsertContact(c: { name?: string; email?: string; phone?: string; source: string; status?: Contact["status"]; notes?: string }) {
  const d = db();
  const email = (c.email || "").trim().toLowerCase();
  const phone = (c.phone || "").replace(/[^\d+]/g, "");
  if (!email && !phone) return null;
  let ct = d.contacts.find((x) => (email && x.email.toLowerCase() === email) || (phone && x.phone.replace(/[^\d+]/g, "") === phone));
  if (!ct) {
    ct = { id: uid("ct_"), name: (c.name || "").trim(), email, phone, source: c.source, status: c.status || "lead", notes: c.notes || "", tags: [], createdAt: Date.now(), updatedAt: Date.now() };
    d.contacts.unshift(ct);
    logEvent({ type: "task", actorId: "system", text: `New contact captured: ${ct.name || ct.email || ct.phone} (${c.source})` });
    if (c.source !== "import") {
      void pushLeadToCRM({ name: ct.name, email: ct.email, phone: ct.phone, notes: ct.notes }).catch(() => undefined);
      void emitEvent("contact.created", { contact: { name: ct.name, email: ct.email, phone: ct.phone, source: ct.source } });
    }
  } else {
    if (c.name && !ct.name) ct.name = c.name.trim();
    if (email && !ct.email) ct.email = email;
    if (phone && !ct.phone) ct.phone = phone;
    if (c.status === "customer") ct.status = "customer";
    if (c.notes) ct.notes = [ct.notes, c.notes].filter(Boolean).join("\n").slice(-2000);
    ct.updatedAt = Date.now();
  }
  touch("contact");
  return ct;
}

function verify(field: string, value: string): { ok: boolean; detail: string } {
  const d = db();
  const v = value.trim().toLowerCase();
  if (!v) return { ok: false, detail: "No value given" };
  if (/mail/.test(field)) {
    const hit = d.contacts.find((c) => c.email.toLowerCase() === v) || d.appointments.find((a) => a.email.toLowerCase() === v);
    return hit ? { ok: true, detail: `Email ${value} matches our records` } : { ok: false, detail: `No record found for ${value}` };
  }
  if (/phone/.test(field)) {
    const p = v.replace(/[^\d]/g, "").slice(-9);
    const hit = p.length >= 6 && (d.contacts.find((c) => c.phone.replace(/[^\d]/g, "").endsWith(p)) || d.appointments.find((a) => a.phone.replace(/[^\d]/g, "").endsWith(p)));
    return hit ? { ok: true, detail: `Phone number matches our records` } : { ok: false, detail: `No record found for that phone number` };
  }
  if (/book|appoint/.test(field)) {
    const hit = d.appointments.find((a) => a.id.toLowerCase() === v || a.email.toLowerCase() === v);
    return hit ? { ok: true, detail: `Booking found: ${hit.service} on ${fmtSlot(hit.start)} (${hit.status})` } : { ok: false, detail: "No booking found" };
  }
  return { ok: false, detail: `Can't verify "${field}"` };
}

// ---------- Conversations ----------

export function publicAgent(slug: string) {
  const e = db().employees.find((x) => x.kind === "external" && x.external?.slug === slug);
  if (!e || !e.external) return null;
  return e;
}

export function getConversation(id: string) {
  return db().conversations.find((c) => c.id === id);
}

type AgentAction =
  | { type: "book_appointment"; name?: string; email?: string; phone?: string; service?: string; start?: string }
  | { type: "cancel_appointment"; email?: string; phone?: string }
  | { type: "save_lead"; name?: string; email?: string; phone?: string; need?: string }
  | { type: "verify"; field?: string; value?: string }
  | { type: "order_lookup"; value?: string }
  | { type: "handoff"; reason?: string }
  | null;

function parseLocal(s: string): number {
  const m = s.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/);
  if (!m) return NaN;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0, 0).getTime();
}

export async function customerMessage(input: { slug?: string; agentId?: string; conversationId?: string | null; text: string; channel: Conversation["channel"]; channelRef?: string; customer?: Partial<Conversation["customer"]> }) {
  const d = db();
  const agent = input.agentId ? getEmployee(input.agentId) : input.slug ? publicAgent(input.slug) : null;
  if (!agent || agent.kind !== "external" || !agent.external) throw new Error("This assistant is not available.");
  if (!agent.external.enabled) throw new Error("This assistant is offline right now.");
  const text = redactSensitive(String(input.text || "").trim().slice(0, 1500));
  if (!text) throw new Error("Empty message");

  let conv = input.conversationId ? getConversation(input.conversationId) : undefined;
  if (!conv && input.channelRef) conv = d.conversations.find((c) => c.agentId === agent.id && c.channelRef === input.channelRef && c.status !== "resolved");
  if (!conv || conv.agentId !== agent.id) {
    conv = { id: uid("conv_"), agentId: agent.id, channel: input.channel, channelRef: input.channelRef, customer: { name: "", email: "", phone: "" }, messages: [{ id: uid("cm_"), at: Date.now(), from: "agent", text: agent.external.greeting }], status: "open", verified: [], createdAt: Date.now(), updatedAt: Date.now(), unread: true };
    d.conversations.unshift(conv);
    if (d.conversations.length > 400) d.conversations.length = 400;
    logEvent({ type: "message", actorId: agent.id, text: `New customer conversation with ${agent.name} (${input.channel})` });
  }
  if (input.customer) for (const k of ["name", "email", "phone"] as const) if (input.customer[k] && !conv.customer[k]) conv.customer[k] = String(input.customer[k]).slice(0, 120);
  conv.messages.push({ id: uid("cm_"), at: Date.now(), from: "customer", text });
  conv.updatedAt = Date.now();
  conv.unread = true;
  touch("conversation");

  // A person is handling this chat: the AI stays quiet, but the customer is never left without an answer.
  // One holding reply per stretch of waiting (until someone from the team writes back).
  if (conv.status === "handoff") {
    const lastTeam = [...conv.messages].reverse().find((m) => m.from !== "customer");
    const holding = "Thanks! A member of our team has your message and will reply here soon.";
    if (lastTeam?.text === holding) return { conversationId: conv.id, reply: null as string | null, handoff: true };
    conv.messages.push({ id: uid("cm_"), at: Date.now(), from: "agent", text: holding });
    touch("conversation");
    return { conversationId: conv.id, reply: holding, handoff: true };
  }

  const ab = new Set(agent.external.abilities);
  const pb = playbookOf(agent);
  const hits = search(text, 3);
  const history = conv.messages.slice(-14).map((m) => `${m.from === "customer" ? "Customer" : m.from === "human" ? "Team member" : m.from === "system" ? "System" : "You"}: ${m.text}`).join("\n");
  const today = new Date();
  const tools = [
    ab.has("book_appointments") && `- {"type":"book_appointment","name":"...","email":"...","phone":"...","service":"one of: ${agent.external.services.join(" | ") || "Appointment"}","start":"YYYY-MM-DDTHH:mm"} — ONLY when you have the required details + an exact free slot the customer confirmed. In that same reply, confirm the booking briefly and do NOT mention a reference number (the system adds it). If the customer asked for something not in that service list, do not pretend it exists: tell them plainly which listed service you are booking, using its exact name, before you book it. Free slots (local time):\n${slotSummary()}`,
    ab.has("book_appointments") && `- {"type":"cancel_appointment","email":"...","phone":"..."}`,
    ab.has("capture_leads") && `- {"type":"save_lead","name":"...","email":"...","phone":"...","need":"what they want"} — when the customer shares contact details or wants a follow-up.`,
    ab.has("verify_identity") && `- {"type":"verify","field":"email|phone|booking","value":"..."} — before discussing private account/booking details.`,
    ab.has("order_lookup") && `- {"type":"order_lookup","value":"order number or email"} — to check an order's status.`,
    `- {"type":"handoff","reason":"..."} — if the customer asks for a human, is upset, or you can't help.`,
  ].filter(Boolean).join("\n");

  let reply = "";
  let action: AgentAction = null;
  try {
    const r = await chatJSON<{ reply: string; action?: AgentAction; customer?: Partial<Conversation["customer"]> }>({
      priority: true,
      system: `You are ${agent.name}, the ${agent.role} for ${d.company?.name || "the company"}. You are an AI assistant talking directly to a customer${input.channel === "voice" ? " on a voice call — keep replies short and natural to speak, no lists or symbols" : ""}. Say you're an AI if asked.
Personality: ${agent.personality}. ${agent.instructions}
YOUR JOB — follow this workflow step by step until the customer's request is fully completed:
${pb.workflow.map((w, i) => `${i + 1}. ${w}`).join("\n")}
HARD RULES:
${pb.rules.map((r) => `- ${r}`).join("\n")}
Required customer details before completing a booking or lead: ${pb.collect.join(", ")}.
Always hand off to a human when the topic is: ${pb.escalateOn.join(", ") || "n/a"}.
${pb.faqs.length ? `Approved answers (use these exactly when relevant):\n${pb.faqs.map((f) => `Q: ${f.q}\nA: ${f.a}`).join("\n")}` : ""}
Today is ${today.toDateString()} (${today.toLocaleDateString("en-CA")}). Business hours: ${d.business.open}-${d.business.close}.
Company: ${d.company?.blueprint.overview || ""}
Company files (only facts you may state):\n${contextBlock(hits)}
Known customer: ${JSON.stringify(conv.customer)}. Verified: ${conv.verified.filter((v) => v.ok).map((v) => v.field).join(", ") || "nothing yet"}.
Tools you may request (at most one per reply, else null):
${tools}
Return JSON: {"reply": "what you say to the customer", "action": <one tool object or null>, "customer": {"name": "", "email": "", "phone": ""} (any details the customer gave, else empty strings)}`,
      messages: [{ role: "user", content: `Conversation so far:\n${history}\n\nWrite your next reply.` }],
      temperature: 0.4,
      maxTokens: 600,
    });
    reply = String(r.data.reply || "").trim();
    action = r.data.action && typeof r.data.action === "object" && "type" in r.data.action ? r.data.action : null;
    agent.stats.tokens += r.tokens;
    agent.stats.cost += r.cost;
    const c = r.data.customer || {};
    for (const k of ["name", "email", "phone"] as const) if (c[k] && String(c[k]).trim() && !conv.customer[k]) conv.customer[k] = String(c[k]).trim().slice(0, 120);
  } catch (e) {
    reply = "Sorry — I'm having trouble right now. I've let the team know and someone will get back to you shortly.";
    action = { type: "handoff", reason: (e as Error).message };
  }

  // Execute the requested action server-side and make the reply truthful.
  const sys = (t: string) => conv!.messages.push({ id: uid("cm_"), at: Date.now(), from: "system", text: t });
  if (action) {
    const missingForBooking = action.type === "book_appointment" ? pb.collect.filter((k) => !((action as { [k: string]: unknown })[k] || conv!.customer[k])) : [];
    if (action.type === "book_appointment" && missingForBooking.length) {
      reply = `Great choice! Before I confirm, could you give me your ${missingForBooking.join(" and ")}?`;
    } else if (action.type === "book_appointment" && ab.has("book_appointments")) {
      const res = bookAppointment({ name: action.name || conv.customer.name, email: action.email || conv.customer.email, phone: action.phone || conv.customer.phone, service: action.service, start: parseLocal(action.start || ""), agentId: agent.id, conversationId: conv.id });
      if (res.ok) {
        sys(`Booked ${res.appt.service} for ${res.appt.name} on ${fmtSlot(res.appt.start)} (ref ${res.appt.id.slice(-6).toUpperCase()})`);
        if (pb.confirmEmail) void sendConfirmation(res.appt, agent);
        reply = `${reply}${/book|confirm|scheduled/i.test(reply) ? "" : ` You're booked for ${fmtSlot(res.appt.start)}.`} Your reference is ${res.appt.id.slice(-6).toUpperCase()}.`;
        agent.stats.tasksCompleted++;
      } else {
        const next = freeSlots(7, 3).map(fmtSlot).join(", ");
        reply = `${res.error} ${next ? `The next free times are: ${next}. Which works for you?` : "Please tell me another day."}`;
      }
    } else if (action.type === "cancel_appointment" && ab.has("book_appointments")) {
      const key = (action.email || conv.customer.email || "").toLowerCase();
      const ph = (action.phone || conv.customer.phone || "").replace(/[^\d]/g, "").slice(-9);
      const appt = d.appointments.find((a) => a.status === "booked" && ((key && a.email.toLowerCase() === key) || (ph.length >= 6 && a.phone.replace(/[^\d]/g, "").endsWith(ph))));
      if (appt) {
        appt.status = "cancelled";
        sys(`Cancelled booking ${appt.id.slice(-6).toUpperCase()}`);
        reply = `Done — your ${appt.service} on ${fmtSlot(appt.start)} is cancelled.`;
        void notify(`❌ Booking cancelled: ${appt.name} — ${fmtSlot(appt.start)}`);
      } else reply = "I couldn't find an active booking with those details. Could you share the email or phone you booked with?";
    } else if (action.type === "save_lead" && ab.has("capture_leads")) {
      const ct = upsertContact({ name: action.name || conv.customer.name, email: action.email || conv.customer.email, phone: action.phone || conv.customer.phone, source: `${input.channel} chat`, notes: action.need });
      if (ct) {
        sys(`Saved contact ${ct.name || ct.email || ct.phone}`);
        void notify(`🎯 New lead via ${agent.name}: ${ct.name || ""} ${ct.email} ${ct.phone}${action.need ? ` — ${action.need}` : ""}`);
      }
    } else if (action.type === "verify" && ab.has("verify_identity")) {
      const v = verify(action.field || "email", action.value || "");
      conv.verified.push({ field: action.field || "email", value: action.value || "", ok: v.ok, at: Date.now() });
      sys(`Verification ${v.ok ? "passed" : "failed"}: ${v.detail}`);
      reply = v.ok ? `Thanks, you're verified. ${v.detail.startsWith("Booking") ? v.detail + "." : ""} How can I help?` : `I couldn't verify that (${v.detail.toLowerCase()}). Could you double-check, or try your email or phone number?`;
    } else if (action.type === "order_lookup" && ab.has("order_lookup")) {
      const o = await findOrder(action.value || "").catch((e) => ({ found: false, detail: (e as Error).message }));
      sys(`Order lookup "${action.value}": ${o.detail}`);
      reply = o.found ? `I found it: ${o.detail}.` : `I couldn't find that order (${o.detail}). Could you check the number or give me the email used?`;
    } else if (action.type === "handoff") {
      conv.status = "handoff";
      sys(`Handed off to the team: ${action.reason || "customer request"}`);
      if (!reply) reply = "I've passed this to the team — someone will reply here shortly.";
      void notify(`🙋 Customer needs a human (${agent.name}): ${action.reason || text.slice(0, 120)}`);
      logEvent({ type: "approval", actorId: agent.id, text: `${agent.name} handed a customer conversation to you: ${action.reason || ""}` });
    }
  }
  // Duty guard: the agent may never claim a booking that didn't happen.
  const booked = conv.messages.slice(-3).some((m) => m.from === "system" && m.text.startsWith("Booked "));
  if (!booked && ab.has("book_appointments") && /\b(you'?re (all )?(booked|set)|booking (is )?confirmed|i'?ve booked|appointment is confirmed|reservation is confirmed)\b/i.test(reply)) {
    const missing = pb.collect.filter((k) => !conv!.customer[k]);
    reply = missing.length
      ? `Almost done! To confirm your booking I just need your ${missing.join(" and ")}.`
      : `Let me lock that in. Which exact time would you like? Free times: ${freeSlots(7, 3).map(fmtSlot).join(", ")}.`;
  }
  if (conv.customer.email || conv.customer.phone) upsertContact({ ...conv.customer, source: `${input.channel} chat` });
  if (!reply) reply = "Could you tell me a bit more?";
  conv.messages.push({ id: uid("cm_"), at: Date.now(), from: "agent", text: reply });
  conv.updatedAt = Date.now();
  touch("conversation");
  return { conversationId: conv.id, reply, handoff: conv.status === "handoff" };
}

/** Founder replies (takeover) — visible to the customer on their channel. */
export async function humanReply(conversationId: string, text: string) {
  const conv = getConversation(conversationId);
  if (!conv) throw new Error("Conversation not found");
  const t = text.trim();
  if (!t) throw new Error("Write a message");
  conv.messages.push({ id: uid("cm_"), at: Date.now(), from: "human", text: t });
  conv.status = "handoff";
  conv.unread = false;
  conv.updatedAt = Date.now();
  touch("conversation");
  const { deliverToChannel } = await import("./integrations");
  await deliverToChannel(conv, t).catch(() => undefined);
  return conv;
}

export function setConversationStatus(id: string, status: Conversation["status"]) {
  const conv = getConversation(id);
  if (!conv) throw new Error("Conversation not found");
  conv.status = status;
  conv.unread = false;
  touch("conversation");
  return conv;
}

// ---------- Follow-through: confirmations, reminders, follow-ups ----------

async function mail(to: string, subject: string, body: string) {
  const { sendEmail, smtpSettings } = await import("./email");
  if (!to || !smtpSettings()) return false; // needs a connected email account to send automatically
  const r = await sendEmail(to, subject, body, db().company?.name || "Bookings");
  return r.ok && r.real;
}

export async function sendConfirmation(a: Appointment, agent?: Employee) {
  const co = db().company?.name || "us";
  const ok = await mail(a.email, `Confirmed: ${a.service} on ${fmtSlot(a.start)}`, `Hi ${a.name.split(" ")[0]},\n\nYour ${a.service} with ${co} is confirmed for ${fmtSlot(a.start)} (${a.durationMin} min).\nReference: ${a.id.slice(-6).toUpperCase()}\n\nNeed to change it? Just reply to this email or message ${agent?.name || "us"} again.\n\nSee you soon,\n${co}`);
  if (ok) { a.confirmationSent = true; touch("appointment"); }
}

/** Runs every 30s from the scheduler: reminders before, follow-ups after appointments. */
export async function appointmentTick() {
  const d = db();
  const now = Date.now();
  for (const a of d.appointments) {
    if (a.status !== "booked" && a.status !== "done") continue;
    const agent = a.agentId ? getEmployee(a.agentId) : undefined;
    const pb = agent ? playbookOf(agent) : PLAYBOOKS.receptionist;
    const co = d.company?.name || "us";
    if (a.status === "booked" && !a.reminderSent && pb.reminderHours > 0 && a.start > now && a.start - now <= pb.reminderHours * 3600_000) {
      a.reminderSent = true;
      const ok = await mail(a.email, `Reminder: ${a.service} ${fmtSlot(a.start)}`, `Hi ${a.name.split(" ")[0]},\n\nA quick reminder of your ${a.service} with ${co} on ${fmtSlot(a.start)}.\nReference: ${a.id.slice(-6).toUpperCase()}\n\nCan't make it? Reply to this email and we'll find a new time.\n\n${co}`);
      void notify(`⏰ Upcoming: ${a.name} — ${a.service} at ${fmtSlot(a.start)}${ok ? " (reminder emailed)" : ""}`);
      logEvent({ type: "task", actorId: a.agentId || "system", text: `Reminder ${ok ? "sent to" : "due for"} ${a.name} (${fmtSlot(a.start)})` });
      touch("appointment");
    }
    if (!a.followUpSent && pb.followUp && a.start + a.durationMin * 60_000 + 2 * 3600_000 < now && a.start > now - 3 * 86400_000) {
      a.followUpSent = true;
      if (a.status === "booked") a.status = "done";
      const ok = await mail(a.email, `Thanks for visiting ${co}!`, `Hi ${a.name.split(" ")[0]},\n\nThank you for your ${a.service} with us. We'd love to hear how it went. Just reply to this email.\n\nWant to book your next visit? Reply with a day that suits you.\n\n${co}`);
      logEvent({ type: "task", actorId: a.agentId || "system", text: `Follow-up ${ok ? "sent to" : "logged for"} ${a.name} after ${a.service}` });
      touch("appointment");
    }
  }
}

/** Never store card numbers or one-time codes typed by a customer: mask them before saving or sending to any AI. */
export function redactSensitive(text: string) {
  return text
    .replace(/\b(?:\d[ -]?){13,19}\b/g, (m) => {
      const digits = m.replace(/\D/g, "");
      return digits.length >= 13 ? `[card number removed •••• ${digits.slice(-4)}]` : m;
    })
    .replace(/\b(otp|one[- ]time (?:code|password)|cvv|cvc|pin)\b(\s*(?:is|:|=)?\s*)\d{3,8}\b/gi, (_m, k, sep) => `${k}${sep}[removed]`);
}
