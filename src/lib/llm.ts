import type { ProviderInfo } from "./types";
import { getConfig } from "./config";

/**
 * Model Router: one OpenAI-compatible client for every provider.
 * Agents never hard-code a provider — they only call `chat` / `chatJSON`.
 *
 * Every request walks a POOL of models, fastest first:
 *   1. the provider the workspace saved in Settings (its own key),
 *   2. the house keys the app owner put in .env.local — these are the built-in "Roxten AI" that every
 *      user gets without connecting anything. Each env var may hold several comma-separated keys, and
 *      several providers can be set at once; busy keys cool down and the next one takes over,
 *   3. the keyless shared model (1 reply / 45s per IP) as the last resort, so work never stops.
 */

export interface ProviderDef {
  id: string;
  label: string;
  baseUrl: string;
  keyEnv?: string;
  modelEnv?: string;
  defaultModel: string;
  needsKey: boolean;
  usdPerMTok: number; // rough blended price, used only for cost estimates
  keyUrl?: string;
  models: string[];
}

export const PROVIDERS: ProviderDef[] = [
  { id: "free", label: "Shared free model", baseUrl: "https://text.pollinations.ai/openai", defaultModel: "openai", needsKey: false, usdPerMTok: 0, models: ["openai"] },
  { id: "groq", label: "Groq", baseUrl: "https://api.groq.com/openai/v1", keyEnv: "GROQ_API_KEY", modelEnv: "GROQ_MODEL", defaultModel: "openai/gpt-oss-120b", needsKey: true, usdPerMTok: 0, keyUrl: "https://console.groq.com/keys", models: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"] },
  { id: "gemini", label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", keyEnv: "GEMINI_API_KEY", modelEnv: "GEMINI_MODEL", defaultModel: "gemini-2.5-flash", needsKey: true, usdPerMTok: 0, keyUrl: "https://aistudio.google.com/apikey", models: ["gemini-2.5-flash", "gemini-flash-latest", "gemini-flash-lite-latest"] },
  { id: "cerebras", label: "Cerebras", baseUrl: "https://api.cerebras.ai/v1", keyEnv: "CEREBRAS_API_KEY", modelEnv: "CEREBRAS_MODEL", defaultModel: "gpt-oss-120b", needsKey: true, usdPerMTok: 0, keyUrl: "https://cloud.cerebras.ai", models: ["gpt-oss-120b", "llama-3.3-70b", "llama3.1-8b"] },
  { id: "mistral", label: "Mistral", baseUrl: "https://api.mistral.ai/v1", keyEnv: "MISTRAL_API_KEY", modelEnv: "MISTRAL_MODEL", defaultModel: "mistral-small-latest", needsKey: true, usdPerMTok: 0, keyUrl: "https://console.mistral.ai/api-keys", models: ["mistral-small-latest", "open-mistral-nemo"] },
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", keyEnv: "OPENROUTER_API_KEY", modelEnv: "OPENROUTER_MODEL", defaultModel: "meta-llama/llama-3.3-70b-instruct:free", needsKey: true, usdPerMTok: 0, keyUrl: "https://openrouter.ai/keys", models: ["meta-llama/llama-3.3-70b-instruct:free", "openai/gpt-oss-120b:free", "meta-llama/llama-3.3-70b-instruct"] },
  { id: "nvidia", label: "NVIDIA NIM", baseUrl: "https://integrate.api.nvidia.com/v1", keyEnv: "NVIDIA_API_KEY", modelEnv: "NVIDIA_MODEL", defaultModel: "meta/llama-3.3-70b-instruct", needsKey: true, usdPerMTok: 0, keyUrl: "https://build.nvidia.com", models: ["meta/llama-3.3-70b-instruct"] },
  { id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", keyEnv: "OPENAI_API_KEY", modelEnv: "OPENAI_MODEL", defaultModel: "gpt-4o-mini", needsKey: true, usdPerMTok: 0.4, keyUrl: "https://platform.openai.com/api-keys", models: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4o"] },
  { id: "ollama", label: "Ollama (on this PC)", baseUrl: "http://localhost:11434/v1", defaultModel: "llama3.1", needsKey: false, usdPerMTok: 0, keyUrl: "https://ollama.com/download", models: ["llama3.1", "qwen2.5", "mistral"] },
];

const FREE = PROVIDERS[0];

interface Resolved {
  def: ProviderDef;
  key: string;
  model: string;
  baseUrl: string;
  source: "workspace" | "house" | "free";
}

const FREE_R: Resolved = { def: FREE, key: "", model: FREE.defaultModel, baseUrl: FREE.baseUrl, source: "free" };

/** Every usable model, fastest/most-preferred first. Never empty (the shared free model is last). */
function pool(): Resolved[] {
  const out: Resolved[] = [];
  const saved = getConfig().ai;
  if (saved) {
    const def = PROVIDERS.find((p) => p.id === saved.provider);
    if (def && def.id !== "free" && (!def.needsKey || saved.apiKey)) out.push({ def, key: saved.apiKey || "", model: saved.model || def.defaultModel, baseUrl: saved.baseUrl || def.baseUrl, source: "workspace" });
  }
  const forced = (process.env.AI_PROVIDER || "").trim().toLowerCase();
  const defs = [...PROVIDERS].sort((a, b) => (a.id === forced ? -1 : b.id === forced ? 1 : 0));
  for (const def of defs) {
    if (!def.keyEnv) continue;
    const keys = (process.env[def.keyEnv] || "").split(/[,\s]+/).map((k) => k.trim()).filter(Boolean);
    const model = (def.modelEnv && process.env[def.modelEnv]?.trim()) || def.defaultModel;
    for (const key of keys) if (!out.some((r) => r.key === key)) out.push({ def, key, model, baseUrl: def.baseUrl, source: "house" });
  }
  out.push(FREE_R);
  return out;
}

// ---- health: busy keys cool down, rejected keys are parked, retired models are skipped ----
const health = new Map<string, { until: number; dead?: boolean; model?: string }>();
const hkey = (r: Resolved) => `${r.def.id}:${r.key.slice(-8)}`;
function usable(r: Resolved) {
  const h = health.get(hkey(r));
  return !h || h.until < Date.now();
}
function cool(r: Resolved, ms: number, dead = false) {
  const prev = health.get(hkey(r));
  health.set(hkey(r), { ...prev, until: Date.now() + ms, dead });
}
function liveModel(r: Resolved) {
  return health.get(hkey(r))?.model || r.model;
}

/** The app always has a working AI model (the shared free one at minimum). */
export function isLive() {
  return true;
}

/** True when a fast (keyed) model is available, so callers can afford optional extra calls. */
export function isFast() {
  return pool().some((r) => r.source !== "free" && !health.get(hkey(r))?.dead);
}

// The shared free model allows ~1 reply per 45s per computer: run those calls one at a time, paced.
// Customer-facing calls jump the queue so a waiting customer is never stuck behind background work.
const FREE_GAP_MS = 46_000;
type Job = { run: () => Promise<unknown>; resolve: (v: unknown) => void; reject: (e: unknown) => void };
const freeQ = { last: 0, busy: false, jobs: [] as Job[] };
function paced<T>(fn: () => Promise<T>, priority = false): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const job: Job = { run: fn, resolve: resolve as (v: unknown) => void, reject };
    if (priority) freeQ.jobs.unshift(job);
    else freeQ.jobs.push(job);
    void pump();
  });
}
async function pump() {
  if (freeQ.busy) return;
  freeQ.busy = true;
  try {
    while (freeQ.jobs.length) {
      const wait = freeQ.last + FREE_GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      const job = freeQ.jobs.shift()!;
      try {
        job.resolve(await job.run());
      } catch (e) {
        job.reject(e);
      } finally {
        freeQ.last = Date.now();
      }
    }
  } finally {
    freeQ.busy = false;
  }
}

export function providerInfo(): ProviderInfo {
  const list = pool();
  const r = list.find((x) => x.source !== "free" && usable(x)) || list.find((x) => x.source !== "free") || FREE_R;
  const cfg = getConfig();
  const email = (cfg.smtp?.user && cfg.smtp?.pass) || (process.env.SMTP_USER && process.env.SMTP_PASS) ? "smtp" : "mailapp";
  const fast = r.source !== "free";
  const keys = list.filter((x) => x.source === "house").length;
  return {
    mode: "live",
    providerId: r.def.id,
    provider: r.source === "house" ? "Roxten AI" : r.source === "workspace" ? r.def.label : "Shared free model",
    model: fast ? liveModel(r) : "Free shared model",
    own: fast,
    source: r.source,
    poolSize: list.length - 1,
    houseKeys: keys,
    email,
  };
}

export interface ChatMsg {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatResult {
  text: string;
  tokens: number;
  cost: number;
  /** Friendly name of the model that actually answered, e.g. "Gemini Flash". */
  model?: string;
}

/** Short, friendly model names for the UI. */
export function prettyModel(providerId: string, model: string): string {
  const m = model.toLowerCase();
  if (providerId === "free") return "Free model";
  if (m.includes("gpt-oss-120b")) return "GPT-OSS 120B";
  if (m.includes("gpt-oss-20b")) return "GPT-OSS 20B";
  if (m.includes("qwen")) return "Qwen";
  if (m.includes("llama")) return "Llama";
  if (m.includes("gemini") && m.includes("lite")) return "Gemini Lite";
  if (m.includes("gemini")) return "Gemini Flash";
  if (m.includes("mistral")) return "Mistral";
  if (m.includes("gpt-4o-mini")) return "GPT-4o mini";
  if (m.includes("gpt-4o")) return "GPT-4o";
  return model.split("/").pop() || model;
}

/**
 * The distinct AI models agents can run on ("lanes"). Spreading agents across lanes makes a mission real
 * multi-model collaboration: one model writes, a different model checks it.
 */
export function lanes(): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = [];
  for (const r of pool()) {
    if (r.source === "free" || health.get(hkey(r))?.dead) continue;
    const models = [liveModel(r), ...r.def.models.filter((m) => m !== liveModel(r) && !/latest|lite/i.test(m))].slice(0, 2);
    for (const m of models) {
      const label = prettyModel(r.def.id, m);
      if (!out.some((x) => x.label === label)) out.push({ key: `${r.def.id}|${m}`, label });
    }
  }
  return out;
}

/** A stable model lane for an agent (or any seed); undefined when only the shared free model is available. */
export function laneFor(seed: string, avoid?: string): string | undefined {
  const all = lanes();
  if (!all.length) return undefined;
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pick = all[h % all.length];
  if (avoid && pick.key === avoid && all.length > 1) return all[(h + 1) % all.length].key;
  return pick.key;
}

export function laneLabel(key?: string) {
  if (!key) return "Free model";
  const [p, ...m] = key.split("|");
  return prettyModel(p, m.join("|"));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Concurrency gate so parallel agents don't trip provider rate limits.
const gate = { active: 0, queue: [] as (() => void)[] };
const MAX_PARALLEL = 4;
async function acquire() {
  if (gate.active < MAX_PARALLEL) {
    gate.active++;
    return;
  }
  await new Promise<void>((r) => gate.queue.push(r));
  gate.active++;
}
function release() {
  gate.active--;
  gate.queue.shift()?.();
}

type CallErr = Error & { fatal?: boolean; busyMs?: number; badModel?: boolean; overloaded?: boolean };
const err = (msg: string, extra: Partial<CallErr>) => Object.assign(new Error(msg), extra) as CallErr;

/**
 * One provider call. With `quick` (there are other models to fall back to) a busy/rate-limited answer
 * fails fast so the pool can move on instead of sleeping.
 */
async function callProvider(r: Resolved, body: Record<string, unknown>, timeoutMs: number, quick = false): Promise<ChatResult> {
  const label = r.def.label;
  let lastErr: unknown = null;
  const payload: Record<string, unknown> = { ...body, model: liveModel(r) };
  if (r.def.id === "free") {
    payload.private = true; // don't list prompts in the public feed
    delete payload.response_format;
  }
  // Reasoning models spend tokens "thinking" before answering: keep that short and leave room for the answer,
  // otherwise small budgets come back empty.
  if (/gpt-oss|gemini-2\.5|gemini-.*latest|gemini-3/i.test(String(payload.model))) {
    payload.reasoning_effort = "low";
    payload.max_tokens = Math.max(Number(payload.max_tokens) || 0, 1200) + 600;
  }
  const started = Date.now();
  const tries = quick ? 2 : 3;
  for (let attempt = 0; attempt < tries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (r.key) headers.Authorization = `Bearer ${r.key}`;
      if (r.def.id === "openrouter") {
        headers["HTTP-Referer"] = "http://localhost";
        headers["X-Title"] = "Roxten";
      }
      const url = r.def.id === "free" ? r.baseUrl : `${r.baseUrl.replace(/\/$/, "")}/chat/completions`;
      const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload), signal: ctrl.signal });
      if (res.status === 402 && r.def.id === "free") {
        const t = await res.text();
        const secs = Number(t.match(/Retry after (\d+)s/i)?.[1] || 45);
        lastErr = new Error("The shared free model is busy. Add a free key in Settings for instant answers.");
        await sleep((secs + 2) * 1000);
        attempt = Math.max(0, attempt - 1); // waiting for the free slot doesn't count as a failure
        if (Date.now() - started > 6 * 60_000) break;
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        const t = await res.text();
        const retry = Number(res.headers.get("retry-after")) || Number(t.match(/try again in ([\d.]+)s/i)?.[1]) || 0;
        if (quick) throw err(`${label} is busy (${res.status})`, { busyMs: Math.max(4_000, Math.min(60_000, retry * 1000 || 12_000)), overloaded: res.status >= 500 });
        lastErr = new Error(`${label} is busy (${res.status}). ${t.slice(0, 160)}`);
        await sleep(Math.max(retry * 1000, 1500 * (attempt + 1)) + Math.random() * 600);
        continue;
      }
      if (!res.ok) {
        const t = await res.text();
        if (payload.response_format && res.status === 400 && !/model/i.test(t)) {
          delete payload.response_format; // some models reject JSON mode
          continue;
        }
        if (res.status === 401 || res.status === 403) throw err(`${label} rejected the API key (${res.status}). Check it in Settings.`, { fatal: true });
        if ((res.status === 404 || res.status === 400) && /model/i.test(t)) throw err(`${label}: model "${payload.model}" is not available`, { fatal: true, badModel: true });
        throw err(`${label} ${res.status}: ${t.slice(0, 240)}`, { fatal: true });
      }
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { total_tokens?: number } };
      const text = (data.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
      if (!text) {
        lastErr = new Error(`${label} returned an empty answer`);
        await sleep(600);
        continue;
      }
      const tokens = data.usage?.total_tokens ?? Math.ceil((JSON.stringify(payload).length + text.length) / 4);
      return { text, tokens, cost: (tokens / 1_000_000) * r.def.usdPerMTok, model: prettyModel(r.def.id, String(payload.model)) };
    } catch (e) {
      const ce = e as CallErr;
      if (ce.fatal || ce.busyMs) throw e;
      lastErr = ce.name === "AbortError" ? new Error(`${label} took too long to answer`) : e;
      if (quick && attempt >= 1) break;
      await sleep(900 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Tries one keyed model, switching to its next model when the configured one was retired. */
async function tryKeyed(r: Resolved, body: Record<string, unknown>, timeoutMs: number, first?: string): Promise<ChatResult> {
  const start = first || liveModel(r);
  const models = [start, ...[liveModel(r), ...r.def.models].filter((m, i, a) => m !== start && a.indexOf(m) === i)];
  let last: unknown;
  for (const model of models.slice(0, 3)) {
    try {
      const res = await callProvider({ ...r, model }, body, timeoutMs, true);
      if (model !== r.model && !first) health.set(hkey(r), { until: 0, model });
      return res;
    } catch (e) {
      last = e;
      const ce = e as CallErr;
      if (ce.overloaded) continue; // this model is overloaded right now (503): try the provider's next model
      if (!ce.badModel) throw e;
      health.set(hkey(r), { until: 0, model: models[models.indexOf(model) + 1] });
    }
  }
  throw last;
}

/** Added to every prompt: people hate long, fancy AI text. */
const PLAIN = "\n\nLanguage: plain everyday English that a 12-year-old understands. Short sentences. No jargon, buzzwords or filler (never: leverage, synergy, holistic, robust, seamless, delve, elevate, unlock, empower). Get to the point; never pad.";

export async function chat(opts: {
  system: string;
  messages: ChatMsg[];
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  /** Customer-facing: jumps the queue on the shared free model. */
  priority?: boolean;
  /** Preferred model lane ("providerId|model", from laneFor) so each agent thinks with its own model. */
  lane?: string;
}): Promise<ChatResult> {
  const body: Record<string, unknown> = {
    temperature: opts.temperature ?? 0.6,
    max_tokens: opts.maxTokens ?? 1400,
    messages: [{ role: "system", content: opts.system + PLAIN + (opts.json ? "\nRespond with a single valid JSON object only — no prose, no code fences." : "") }, ...opts.messages],
  };
  if (opts.json) body.response_format = { type: "json_object" };
  const keyed = pool().filter((r) => r.source !== "free");
  const alive = () => keyed.filter((r) => !health.get(hkey(r))?.dead);
  // Up to 3 passes over the keyed models. When they're all briefly rate-limited (free tiers allow only so many
  // tokens a minute), wait for the first to free up: a few seconds beats the shared model's 45s queue.
  for (let pass = 0; pass < 3 && alive().length; pass++) {
    const ready = alive().filter(usable);
    if (!ready.length) {
      const soonest = Math.min(...alive().map((r) => health.get(hkey(r))?.until || 0)) - Date.now();
      if (soonest > 30_000) break;
      await sleep(Math.max(500, soonest));
      continue;
    }
    const [laneProvider, ...laneModel] = (opts.lane || "").split("|");
    const ordered = opts.lane ? [...ready].sort((a, b) => (a.def.id === laneProvider ? -1 : 0) - (b.def.id === laneProvider ? -1 : 0)) : ready;
    for (const r of ordered) {
      await acquire();
      try {
        return await tryKeyed(r, body, opts.timeoutMs ?? 90_000, opts.lane && r.def.id === laneProvider ? laneModel.join("|") : undefined);
      } catch (e) {
        const ce = e as CallErr;
        if (ce.busyMs) cool(r, ce.busyMs);
        else if (ce.fatal && !ce.badModel) cool(r, 60 * 60_000, true);
        else cool(r, 8_000);
        console.warn(`[llm] ${r.def.label} (${r.source}) failed, trying the next model:`, ce.message);
      } finally {
        release();
      }
    }
  }
  return paced(() => callProvider(FREE_R, body, opts.timeoutMs ?? 120_000), opts.priority);
}

/** Verifies a provider/key pair with a tiny real request. Used by Settings before saving. */
export async function testProvider(providerId: string, apiKey: string, model?: string): Promise<{ ok: boolean; detail: string; model: string }> {
  const def = PROVIDERS.find((p) => p.id === providerId);
  if (!def) return { ok: false, detail: "Unknown provider", model: "" };
  if (def.needsKey && !apiKey.trim()) return { ok: false, detail: "Paste your API key first", model: "" };
  const m = model?.trim() || def.defaultModel;
  try {
    const res = await callProvider({ def, key: apiKey.trim(), model: m, baseUrl: def.baseUrl, source: "workspace" }, { temperature: 0, max_tokens: 20, messages: [{ role: "user", content: "Reply with the single word: ready" }] }, 25_000);
    return { ok: true, detail: `Connected — model answered "${res.text.slice(0, 40)}"`, model: m };
  } catch (e) {
    return { ok: false, detail: (e as Error).message, model: m };
  }
}

/** Extracts the first JSON object from a model reply, tolerating code fences and chatter. */
export function parseJSON<T>(text: string): T {
  // Strip only a wrapping code fence: fences INSIDE string values (```stats / ```chart blocks) must survive.
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1)) as T;
    throw new Error("Model did not return valid JSON");
  }
}

export async function chatJSON<T>(opts: {
  system: string;
  messages: ChatMsg[];
  temperature?: number;
  maxTokens?: number;
  priority?: boolean;
  lane?: string;
}): Promise<{ data: T; tokens: number; cost: number; model?: string }> {
  let tokens = 0;
  let cost = 0;
  let lastErr: unknown;
  for (let i = 0; i < 3; i++) {
    const r = await chat({ ...opts, json: true, temperature: i === 0 ? opts.temperature : 0.2 });
    tokens += r.tokens;
    cost += r.cost;
    try {
      return { data: parseJSON<T>(r.text), tokens, cost, model: r.model };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Invalid JSON from model");
}

export const estimateTokens = (s: string) => Math.ceil(s.length / 4);
