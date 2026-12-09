import { db, getEmployee, logEvent, touch, uid } from "./store";
import type { Employee, Site } from "./types";
import { chat } from "./llm";
import { search, contextBlock } from "./knowledge";

/**
 * Website Studio: an AI agent designs and codes a complete, self-contained web page
 * (HTML + CSS, optional vanilla JS) for the company. Founders iterate by asking for changes;
 * every version is kept and can be restored or downloaded.
 */

function pickBuilder(): Employee | undefined {
  const emps = db().employees;
  return (
    emps.find((e) => /engineer|developer|cto|technology|web|designer/i.test(e.role)) ||
    emps.find((e) => e.department === "Marketing") ||
    emps[0]
  );
}

function extractHtml(text: string) {
  const t = text.replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/i, "");
  const start = t.search(/<!doctype html|<html/i);
  const end = t.toLowerCase().lastIndexOf("</html>");
  if (start >= 0 && end > start) return t.slice(start, end + 7);
  if (start >= 0) return t.slice(start) + "\n</html>";
  if (/<(section|div|header|body)/i.test(t)) return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${t}</body></html>`;
  throw new Error("The agent did not return a web page. Try again with a bit more detail.");
}

const RULES = `Rules:
- Output ONE complete HTML5 document only (start with <!DOCTYPE html>, end with </html>). No explanations, no markdown fences.
- All CSS in a single <style> tag. Modern, polished design: clear visual hierarchy, generous spacing, a coherent colour palette, rounded cards, subtle shadows, responsive (mobile-first, flex/grid, media queries).
- You may load Google Fonts via <link>. No other external CSS/JS frameworks. Small vanilla <script> allowed for interactions (menu toggle, FAQ accordion, form thank-you message).
- Use real, specific copy for this company (no lorem ipsum). Use emoji or inline SVG for icons; for images use CSS gradients or https://picsum.photos/seed/<word>/800/600.
- Include: sticky header with nav, hero with a clear call-to-action, the sections the founder asked for, and a footer.`;

async function generate(builder: Employee | undefined, prompt: string, current?: string) {
  const co = db().company;
  const hits = search(prompt, 3);
  const r = await chat({
    system: `You are ${builder?.name || "Atlas"}, an AI agent working as ${builder?.role || "web designer"} at ${co?.name || "the company"}. You design and code production-quality websites.
Company: ${co?.name || ""} — ${co?.blueprint.overview || ""}
Audience: ${co?.blueprint.targetAudience || ""}
Value proposition: ${co?.blueprint.valueProposition || ""}
Company files:\n${contextBlock(hits)}
${RULES}`,
    messages: current
      ? [{ role: "user", content: `Here is the current page:\n\n${current.slice(0, 24000)}\n\nApply this change request and return the FULL updated document: ${prompt}` }]
      : [{ role: "user", content: `Build this website: ${prompt}` }],
    temperature: 0.7,
    maxTokens: 8000,
    timeoutMs: 180_000,
  });
  return { html: extractHtml(r.text), tokens: r.tokens, cost: r.cost };
}

function find(id: string) {
  const s = db().sites.find((x) => x.id === id);
  if (!s) throw new Error("Site not found");
  return s;
}

function addUsage(builder: Employee | undefined, tokens: number, cost: number) {
  if (!builder) return;
  builder.stats.tokens += tokens;
  builder.stats.cost += cost;
}

async function run(site: Site, prompt: string, note: string, current?: string) {
  const builder = site.builderId ? getEmployee(site.builderId) : undefined;
  if (builder) {
    builder.status = "working";
    builder.currentTask = `Building website "${site.name}"`;
  }
  touch("site");
  try {
    const out = await generate(builder, prompt, current);
    site.html = out.html;
    site.versions.unshift({ at: Date.now(), note, html: out.html });
    if (site.versions.length > 15) site.versions.length = 15;
    site.status = "ready";
    site.error = null;
    site.updatedAt = Date.now();
    addUsage(builder, out.tokens, out.cost);
    if (builder) {
      builder.stats.tasksCompleted++;
      builder.memory.unshift({ id: uid("m_"), at: Date.now(), kind: "task", text: `Built website "${site.name}" (${note}).` });
    }
    logEvent({ type: "task", actorId: builder?.id || "jarvis", text: `${builder?.name || "JARVIS"} ${current ? "updated" : "built"} the website "${site.name}"` });
  } catch (e) {
    site.status = site.html ? "ready" : "failed";
    site.error = (e as Error).message;
    logEvent({ type: "error", actorId: builder?.id || "jarvis", text: `Website "${site.name}" failed: ${site.error}` });
  } finally {
    if (builder && builder.currentTask?.startsWith("Building website")) {
      builder.status = "idle";
      builder.currentTask = null;
    }
    touch("site");
  }
}

export function buildSite(prompt: string, name?: string, builderId?: string) {
  const p = prompt.trim();
  if (p.length < 8) throw new Error("Describe the website you want (a sentence is enough).");
  const builder = builderId ? getEmployee(builderId) : pickBuilder();
  const site: Site = {
    id: uid("site_"),
    name: (name || "").trim() || p.replace(/\s+/g, " ").slice(0, 48),
    prompt: p,
    builderId: builder?.id || null,
    status: "building",
    html: "",
    versions: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    error: null,
  };
  db().sites.unshift(site);
  logEvent({ type: "task", actorId: "founder", text: `Asked ${builder?.name || "JARVIS"} to build a website: "${site.name}"` });
  void run(site, p, "First version");
  return site;
}

export function reviseSite(id: string, request: string) {
  const site = find(id);
  if (site.status === "building") throw new Error("This site is still being built");
  if (!site.html) return buildSite(site.prompt + "\n" + request, site.name, site.builderId || undefined);
  const r = request.trim();
  if (!r) throw new Error("Say what to change");
  site.status = "building";
  site.error = null;
  void run(site, r, r.slice(0, 80), site.html);
  return site;
}

export function restoreVersion(id: string, index: number) {
  const site = find(id);
  const v = site.versions[index];
  if (!v) throw new Error("Version not found");
  site.html = v.html;
  site.versions.unshift({ at: Date.now(), note: `Restored: ${v.note}`, html: v.html });
  site.updatedAt = Date.now();
  touch("site");
  return site;
}

export function deleteSite(id: string) {
  const d = db();
  d.sites = d.sites.filter((s) => s.id !== id);
  touch("site");
}

export function siteHtml(id: string) {
  return find(id).html;
}
