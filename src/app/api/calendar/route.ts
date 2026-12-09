import { db } from "@/lib/store";
import { getConfig, saveConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

function token() {
  const c = getConfig() as { calendarToken?: string };
  if (c.calendarToken) return c.calendarToken;
  const t = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  saveConfig({ calendarToken: t } as never);
  return t;
}

const fmt = (t: number) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/[\;,]/g, (m) => "\\" + m).replace(/\n/g, "\\n");

/** iCal feed of bookings — subscribe from Google Calendar / Outlook / Apple Calendar (free). */
export async function GET(req: Request) {
  const u = new URL(req.url);
  if (u.searchParams.get("info") === "1") return Response.json({ token: token() });
  if (u.searchParams.get("t") !== token()) return new Response("Forbidden", { status: 403 });
  const d = db();
  const ev = d.appointments.filter((a) => a.status !== "cancelled").map((a) => [
    "BEGIN:VEVENT", `UID:${a.id}@roxten`, `DTSTAMP:${fmt(a.createdAt)}`, `DTSTART:${fmt(a.start)}`, `DTEND:${fmt(a.start + a.durationMin * 60_000)}`,
    `SUMMARY:${esc(`${a.service} — ${a.name}`)}`, `DESCRIPTION:${esc([a.email, a.phone, a.notes].filter(Boolean).join("\n"))}`, "END:VEVENT",
  ].join("\r\n"));
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Roxten AI-OS//Bookings//EN", `X-WR-CALNAME:${esc(d.company?.name || "Roxten")} bookings`, ...ev, "END:VCALENDAR"].join("\r\n");
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8" } });
}
