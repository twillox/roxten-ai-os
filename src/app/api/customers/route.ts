import { body, fail, ok } from "@/lib/api";
import { bookAppointment, defaultPlaybook, sendConfirmation, deployExternal, humanReply, makeExternal, setConversationStatus, upsertContact } from "@/lib/frontdesk";
import { db, getEmployee, logEvent, touch } from "@/lib/store";
import type { Ability, BusinessSettings, Contact, ExternalConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

type Req =
  | { action: "deploy"; template: string }
  | { action: "make-external"; agentId: string }
  | { action: "make-internal"; agentId: string }
  | { action: "update-external"; agentId: string; patch: Partial<ExternalConfig> & { resetPlaybook?: boolean } }
  | { action: "reply"; conversationId: string; text: string }
  | { action: "status"; conversationId: string; status: "open" | "handoff" | "resolved" }
  | { action: "read"; conversationId: string }
  | { action: "book"; name: string; email?: string; phone?: string; service?: string; start: number; notes?: string }
  | { action: "appointment-status"; id: string; status: "booked" | "cancelled" | "done" }
  | { action: "contact-save"; contact: Partial<Contact> & { id?: string } }
  | { action: "contact-delete"; id: string }
  | { action: "business"; business: BusinessSettings };

const ABILITIES: Ability[] = ["support", "book_appointments", "verify_identity", "capture_leads", "order_lookup"];

export async function POST(req: Request) {
  try {
    const b = await body<Req>(req);
    const d = db();
    switch (b.action) {
      case "deploy":
        return ok({ id: deployExternal(b.template).id });
      case "make-external": {
        const e = getEmployee(b.agentId);
        if (!e) throw new Error("Agent not found");
        e.kind = "external";
        e.external = e.external || makeExternal(e);
        if (!e.external.playbook) e.external.playbook = defaultPlaybook(e);
        logEvent({ type: "config", actorId: "founder", text: `${e.name} is now customer-facing (public link /a/${e.external.slug})` });
        touch("config");
        return ok({ id: e.id });
      }
      case "make-internal": {
        const e = getEmployee(b.agentId);
        if (!e) throw new Error("Agent not found");
        e.kind = "internal";
        if (e.external) e.external.enabled = false;
        logEvent({ type: "config", actorId: "founder", text: `${e.name} is now internal-only (public link disabled)` });
        touch("config");
        return ok({ id: e.id });
      }
      case "update-external": {
        const e = getEmployee(b.agentId);
        if (!e?.external) throw new Error("Not a customer-facing agent");
        const p = b.patch || {};
        if (typeof p.enabled === "boolean") e.external.enabled = p.enabled;
        if (typeof p.voice === "boolean") e.external.voice = p.voice;
        if (typeof p.greeting === "string") e.external.greeting = p.greeting.slice(0, 400);
        if (Array.isArray(p.abilities)) e.external.abilities = p.abilities.filter((a): a is Ability => ABILITIES.includes(a as Ability));
        if (p.playbook && typeof p.playbook === "object") {
          const pb = p.playbook;
          const lines = (x: unknown) => (Array.isArray(x) ? x : []).map(String).map((v) => v.trim()).filter(Boolean).slice(0, 30);
          e.external.playbook = {
            workflow: lines(pb.workflow),
            rules: lines(pb.rules),
            faqs: (Array.isArray(pb.faqs) ? pb.faqs : []).filter((f) => f && f.q && f.a).slice(0, 40).map((f) => ({ q: String(f.q).slice(0, 300), a: String(f.a).slice(0, 800) })),
            collect: (Array.isArray(pb.collect) ? pb.collect : []).filter((k): k is "name" | "phone" | "email" => ["name", "phone", "email"].includes(k)),
            confirmEmail: !!pb.confirmEmail,
            reminderHours: Math.max(0, Math.min(168, Number(pb.reminderHours) || 0)),
            followUp: !!pb.followUp,
            escalateOn: lines(pb.escalateOn),
          };
        }
        if ((p as { resetPlaybook?: boolean }).resetPlaybook) e.external.playbook = defaultPlaybook(e);
        if (Array.isArray(p.services)) e.external.services = p.services.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 12);
        touch("config");
        return ok({ id: e.id });
      }
      case "reply":
        return ok(await humanReply(b.conversationId, String(b.text || "")));
      case "status":
        return ok(setConversationStatus(b.conversationId, b.status));
      case "read": {
        const c = d.conversations.find((x) => x.id === b.conversationId);
        if (c) { c.unread = false; touch("conversation"); }
        return ok({ ok: true });
      }
      case "book": {
        const r = bookAppointment({ ...b, start: Number(b.start) });
        if (!r.ok) throw new Error(r.error);
        void sendConfirmation(r.appt);
        return ok(r.appt);
      }
      case "appointment-status": {
        const a = d.appointments.find((x) => x.id === b.id);
        if (!a) throw new Error("Appointment not found");
        a.status = b.status;
        touch("appointment");
        return ok(a);
      }
      case "contact-save": {
        const c = b.contact || {};
        if (c.id) {
          const ex = d.contacts.find((x) => x.id === c.id);
          if (!ex) throw new Error("Contact not found");
          Object.assign(ex, { name: c.name ?? ex.name, email: c.email ?? ex.email, phone: c.phone ?? ex.phone, status: c.status ?? ex.status, notes: c.notes ?? ex.notes, tags: c.tags ?? ex.tags, updatedAt: Date.now() });
          touch("contact");
          return ok(ex);
        }
        const ct = upsertContact({ name: c.name, email: c.email, phone: c.phone, source: "manual", status: c.status, notes: c.notes });
        if (!ct) throw new Error("Add an email or phone number");
        return ok(ct);
      }
      case "contact-delete":
        d.contacts = d.contacts.filter((x) => x.id !== b.id);
        touch("contact");
        return ok({ ok: true });
      case "business": {
        const x = b.business;
        if (!/^\d{2}:\d{2}$/.test(x.open) || !/^\d{2}:\d{2}$/.test(x.close) || x.open >= x.close) throw new Error("Check opening hours");
        d.business = { days: (x.days || []).map(Number).filter((n) => n >= 0 && n <= 6), open: x.open, close: x.close, slotMin: Math.max(10, Math.min(240, Number(x.slotMin) || 30)) };
        touch("config");
        return ok(d.business);
      }
    }
    throw new Error("Unknown action");
  } catch (e) {
    return fail(e);
  }
}
