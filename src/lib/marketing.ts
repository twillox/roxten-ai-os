import { db, getEmployee, logEvent, touch, uid } from "./store";
import type { Campaign, Contact, Employee } from "./types";
import { chat, chatJSON } from "./llm";
import { VISUAL } from "./style";
import { contextBlock, search, addDocument } from "./knowledge";
import { webBlock, webResearch, readUrl } from "./web";
import { creds } from "./integrations";
import { sendEmail, smtpSettings } from "./email";
import { businessSnapshot } from "./datasources";

/**
 * Marketing hub: content calendars, email campaigns to your contacts, SEO audits of your
 * website, ad copy A/B variants, competitor research and single social posts — produced by
 * your marketing agent with company files, live web research and real business data.
 */

export const KINDS: Record<Campaign["kind"], { title: string; desc: string }> = {
  content_calendar: { title: "Content calendar", desc: "2-week plan for Instagram, Facebook, LinkedIn & WhatsApp with ready-to-post captions" },
  email_campaign: { title: "Email campaign", desc: "Newsletter or offer, written and sent to your contacts" },
  seo_audit: { title: "SEO audit", desc: "Checks your website and gives a prioritized fix list" },
  ad_copy: { title: "Ad copy (A/B)", desc: "Google & Meta ad variants with headlines, text and targeting" },
  competitor: { title: "Competitor research", desc: "What competitors do, where you can win" },
  social_post: { title: "Social post", desc: "One post with 3 caption options, hashtags and an image idea" },
};

function marketer(id?: string | null): Employee | undefined {
  const emps = db().employees;
  return (id && getEmployee(id)) || emps.find((e) => e.department === "Marketing") || emps.find((e) => /market|content|social|brand/i.test(e.role)) || emps[0];
}

function base(e: Employee | undefined) {
  const co = db().company;
  return `You are ${e?.name || "the marketing agent"}, ${e?.role || "AI marketing agent"} at ${co?.name || "the company"}.
Company: ${co?.blueprint.overview || ""}
Audience: ${co?.blueprint.targetAudience || ""}
Value proposition: ${co?.blueprint.valueProposition || ""}
Competitors: ${co?.blueprint.competitors || "unknown"}`;
}

async function seoFacts(url: string) {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 RoxtenAgent" } });
  const html = await r.text();
  const pick = (re: RegExp) => html.match(re)?.[1]?.trim() || "";
  const title = pick(/<title[^>]*>([^<]*)/i);
  const desc = pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i) || pick(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description/i);
  const h1 = Array.from(html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)).map((m) => m[1].replace(/<[^>]+>/g, "").trim());
  const h2 = (html.match(/<h2/gi) || []).length;
  const imgs = html.match(/<img[^>]*>/gi) || [];
  const noAlt = imgs.filter((i) => !/alt=["'][^"']+["']/i.test(i)).length;
  const words = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  const facts = {
    url, status: r.status, https: url.startsWith("https"), titleLength: title.length, title, metaDescriptionLength: desc.length, metaDescription: desc,
    h1Count: h1.length, h1: h1.slice(0, 3), h2Count: h2, images: imgs.length, imagesMissingAlt: noAlt, wordCount: words,
    viewportTag: /<meta[^>]+name=["']viewport/i.test(html), canonical: /rel=["']canonical/i.test(html), openGraph: /property=["']og:/i.test(html),
    structuredData: /application\/ld\+json/i.test(html), htmlKB: Math.round(html.length / 1024),
  };
  const robots = await fetch(new URL("/robots.txt", url)).then((x) => x.ok).catch(() => false);
  const sitemap = await fetch(new URL("/sitemap.xml", url)).then((x) => x.ok).catch(() => false);
  return { ...facts, robotsTxt: robots, sitemapXml: sitemap };
}

async function produce(c: Campaign) {
  const e = c.agentId ? getEmployee(c.agentId) : undefined;
  if (e) { e.status = "working"; e.currentTask = `${KINDS[c.kind].title}: ${c.title}`; }
  touch("campaign");
  try {
    const hits = search(`${c.brief} ${c.kind}`, 4);
    const files = `Company files:\n${contextBlock(hits)}`;
    if (c.kind === "email_campaign") {
      const r = await chatJSON<{ subject: string; preview: string; body: string }>({
        system: `${base(e)}\n${files}\nWrite a marketing email. Plain text body (no HTML), 120-220 words, warm and specific, one clear call-to-action, short paragraphs. Use {{name}} where the customer's first name goes. Return JSON {"subject": "...", "preview": "one-line preview", "body": "..."}.`,
        messages: [{ role: "user", content: c.brief }],
        temperature: 0.7,
        maxTokens: 900,
      });
      c.email = { subject: String(r.data.subject || c.title).slice(0, 160), body: String(r.data.body || ""), audience: "subscribed", recipients: 0, sent: 0, failed: 0, sentAt: null };
      c.output = `**Subject:** ${c.email.subject}\n\n_${r.data.preview || ""}_\n\n${c.email.body}`;
    } else if (c.kind === "seo_audit") {
      const url = (c.brief.match(/https?:\/\/\S+/)?.[0]) || creds("website")?.url;
      if (!url) throw new Error("Add your website URL in the brief, or connect your website in Integrations.");
      const facts = await seoFacts(url);
      const r = await chat({
        system: `${base(e)}\nYou are doing an SEO audit. Using ONLY the measured facts, write Markdown: "# SEO audit — <domain>", a stats block with the score (x/100), issues found and images missing alt text, then "## Fix first" (max 5 numbered fixes, each one line: what + how), "## Better title & description" (write them), "## Content ideas" (table: idea | keyword, 5 rows).\n${VISUAL}`,
        messages: [{ role: "user", content: `Measured facts:\n${JSON.stringify(facts, null, 2)}\n\nExtra brief: ${c.brief}` }],
        temperature: 0.3,
        maxTokens: 1800,
      });
      c.output = r.text;
    } else {
      let extra = "";
      if (c.kind === "competitor") {
        const urls = c.brief.match(/https?:\/\/\S+/g) || [];
        const pages = (await Promise.all(urls.slice(0, 3).map(readUrl))).filter(Boolean) as { title: string; url: string; text: string }[];
        const web = await webResearch(`${db().company?.blueprint.competitors || ""} ${db().company?.industry || ""} market`, c.brief);
        extra = `Web research:\n${webBlock([...pages, ...web])}`;
      }
      if (c.kind === "content_calendar" || c.kind === "ad_copy") extra = `Business data:\n${await businessSnapshot().catch(() => "n/a")}`;
      const spec: Record<string, string> = {
        content_calendar: `Write a 2-week content calendar in Markdown: "# Content calendar — <theme>", "## Strategy" (goal, pillars, posting rhythm), a pie chart of posts per channel, then a table "Day | Channel | Format | Hook | Caption | Hashtags" with 14 rows across Instagram, Facebook, LinkedIn and WhatsApp Status (captions short and ready to post), then "## Targets" as a stats block.`,
        ad_copy: `Write ad copy in Markdown: "# Ad copy — <offer>", "## Google Search ads" (3 variants: 3 headlines ≤30 chars, 2 descriptions ≤90 chars each, keywords), "## Meta (Instagram/Facebook) ads" (3 variants: primary text, headline, CTA, audience targeting, creative idea), "## A/B test plan" (a pie chart of the budget split, then what to test and how to pick the winner in 2 bullets).`,
        competitor: `Write a competitor analysis in Markdown: "# Competitor research", "## Competitors at a glance" (table: name | positioning | pricing | strengths | weaknesses), a bar chart comparing their prices if known, "## Gaps we can win" (3 bullets), "## Our moves" (table: action | owner | when, 5 rows). Cite web sources as [W1] etc. Mark guesses as assumptions.`,
        social_post: `Write one social media post in Markdown: "# <post title>", "## Caption options" (3 options: short, storytelling, offer-driven), "## Hashtags" (15), "## Image idea" (detailed description a designer or AI image tool could use), "## Best time to post".`,
      };
      const r = await chat({ system: `${base(e)}\n${files}\n${extra}\n${spec[c.kind]}\n${VISUAL}`, messages: [{ role: "user", content: c.brief }], temperature: 0.7, maxTokens: 2200 });
      c.output = r.text;
    }
    c.status = "ready";
    c.error = null;
    if (c.kind !== "email_campaign") addDocument(`${KINDS[c.kind].title}: ${c.title}`, c.output, "deliverable", ["marketing"]);
    if (e) {
      e.stats.tasksCompleted++;
      e.memory.unshift({ id: uid("m_"), at: Date.now(), kind: "task", text: `Created ${KINDS[c.kind].title.toLowerCase()} "${c.title}".` });
    }
    logEvent({ type: "task", actorId: e?.id || "jarvis", text: `${e?.name || "Marketing"} finished ${KINDS[c.kind].title.toLowerCase()}: "${c.title}"` });
  } catch (err) {
    c.status = "failed";
    c.error = (err as Error).message;
    logEvent({ type: "error", actorId: e?.id || "jarvis", text: `${KINDS[c.kind].title} failed: ${c.error}` });
  } finally {
    if (e) { e.status = "idle"; e.currentTask = null; }
    touch("campaign");
  }
}

export function createCampaign(kind: Campaign["kind"], brief: string, agentId?: string | null) {
  if (!KINDS[kind]) throw new Error("Unknown campaign type");
  const b = brief.trim();
  if (b.length < 4) throw new Error("Write a short brief");
  const e = marketer(agentId);
  const c: Campaign = { id: uid("cmp_"), kind, title: b.replace(/https?:\/\/\S+/g, "").trim().slice(0, 70) || KINDS[kind].title, brief: b, status: "working", output: "", agentId: e?.id || null, createdAt: Date.now(), error: null };
  db().campaigns.unshift(c);
  void produce(c);
  return c;
}

function audienceList(audience: string): Contact[] {
  const all = db().contacts.filter((c) => c.email && c.status !== "unsubscribed");
  if (audience === "all") return all;
  return all.filter((c) => c.status === audience);
}

export function audienceCount(audience: string) {
  return audienceList(audience).length;
}

/** Sends an email campaign through the founder's SMTP, one at a time (polite rate). */
export async function sendCampaign(id: string, audience: string, edits?: { subject?: string; body?: string }) {
  const c = db().campaigns.find((x) => x.id === id);
  if (!c || !c.email) throw new Error("Email campaign not found");
  if (c.status === "sent") throw new Error("This campaign was already sent");
  if (!smtpSettings()) throw new Error("Connect your email account in Integrations to send campaigns.");
  if (edits?.subject) c.email.subject = edits.subject;
  if (edits?.body) c.email.body = edits.body;
  const list = audienceList(audience);
  if (!list.length) throw new Error("No contacts with email in that audience yet.");
  c.email.audience = audience;
  c.email.recipients = list.length;
  c.status = "working";
  touch("campaign");
  const co = db().company?.name || "us";
  void (async () => {
    for (const ct of list) {
      const first = (ct.name || "").split(" ")[0] || "there";
      const body = `${c.email!.body.replace(/\{\{\s*name\s*\}\}/g, first)}\n\n—\nYou're receiving this because you're in touch with ${co}. Reply "unsubscribe" to stop these emails.`;
      const r = await sendEmail(ct.email, c.email!.subject.replace(/\{\{\s*name\s*\}\}/g, first), body, co);
      if (r.ok) c.email!.sent++; else c.email!.failed++;
      touch("campaign");
      await new Promise((res) => setTimeout(res, 1200));
    }
    c.status = "sent";
    c.email!.sentAt = Date.now();
    logEvent({ type: "email", actorId: c.agentId || "founder", text: `Email campaign "${c.email!.subject}" sent to ${c.email!.sent}/${c.email!.recipients} contacts` });
    touch("campaign");
  })();
  return c;
}

export function deleteCampaign(id: string) {
  const d = db();
  d.campaigns = d.campaigns.filter((c) => c.id !== id);
  touch("campaign");
}
