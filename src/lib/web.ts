/**
 * Web research tool for agents: reads links the founder shares and looks up live facts
 * on Wikipedia. Every source is returned with its URL so answers stay citable.
 */

export interface WebSource {
  title: string;
  url: string;
  text: string;
}

const UA = "Mozilla/5.0 (compatible; RoxtenAgent/1.0; +https://localhost)";

async function get(url: string, ms = 8000): Promise<Response | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,application/json;q=0.9,*/*;q=0.5" }, signal: ctrl.signal, redirect: "follow" });
    return r.ok ? r : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function htmlToText(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<(br|p|div|li|h[1-6]|tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function isPublicHttp(u: string) {
  try {
    const url = new URL(u);
    if (!/^https?:$/.test(url.protocol)) return false;
    const h = url.hostname;
    return !(h === "localhost" || h.endsWith(".local") || /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === "[::1]");
  } catch {
    return false;
  }
}

export async function readUrl(url: string): Promise<WebSource | null> {
  if (!isPublicHttp(url)) return null;
  const r = await get(url);
  if (!r) return null;
  const type = r.headers.get("content-type") || "";
  if (!/text|html|json/.test(type)) return null;
  const raw = (await r.text()).slice(0, 400_000);
  const title = raw.match(/<title[^>]*>([^<]{1,140})/i)?.[1]?.trim() || new URL(url).hostname;
  return { title: htmlToText(title), url, text: htmlToText(raw).slice(0, 3000) };
}

const STOP = new Set("a an the and or for to of in on with by at from is are be our my your we i me make write create plan draft give find get do it this that next 30 60 90 days week month how what why who".split(" "));

function keywords(q: string) {
  return q
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .slice(0, 6)
    .join(" ");
}

export async function wikiSearch(query: string, limit = 2): Promise<WebSource[]> {
  const q = keywords(query);
  if (!q) return [];
  const r = await get(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=${limit}&srsearch=${encodeURIComponent(q)}`);
  if (!r) return [];
  const data = (await r.json().catch(() => null)) as { query?: { search?: { title: string }[] } } | null;
  const titles = (data?.query?.search || []).map((s) => s.title).slice(0, limit);
  const out = await Promise.all(
    titles.map(async (t) => {
      const s = await get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, "_"))}`);
      if (!s) return null;
      const j = (await s.json().catch(() => null)) as { title?: string; extract?: string; content_urls?: { desktop?: { page?: string } } } | null;
      if (!j?.extract) return null;
      return { title: `${j.title} (Wikipedia)`, url: j.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(t)}`, text: j.extract.slice(0, 1500) };
    }),
  );
  return out.filter((x): x is WebSource => !!x);
}

/** Researches a task: links mentioned in it first, then encyclopedia facts. */
export async function webResearch(query: string, extraText = ""): Promise<WebSource[]> {
  const urls = Array.from(new Set(`${query} ${extraText}`.match(/https?:\/\/[^\s)"'<>]+/g) || [])).slice(0, 2);
  const [pages, wiki] = await Promise.all([Promise.all(urls.map(readUrl)), wikiSearch(query, urls.length ? 1 : 2)]);
  return [...pages.filter((x): x is WebSource => !!x), ...wiki];
}

export function webBlock(sources: WebSource[]) {
  if (!sources.length) return "(no web results)";
  return sources.map((s, i) => `[W${i + 1}] ${s.title} — ${s.url}\n${s.text}`).join("\n\n");
}
