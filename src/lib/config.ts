import fs from "fs";
import path from "path";

/**
 * Server-side settings saved from the in-app Settings screen (AI provider key, SMTP login).
 * Stored in data/config.json, which is git-ignored and never sent to the browser.
 * Environment variables (.env.local) still work and are used when nothing is saved here.
 */

export interface AppConfig {
  ai?: { provider: string; apiKey?: string; model?: string; baseUrl?: string };
  smtp?: { host: string; port: number; user: string; pass: string; from?: string; oauth?: "google"; refreshToken?: string };
}

const FILE = path.join(process.cwd(), "data", "config.json");
const g = globalThis as unknown as { __roxCfg?: AppConfig };

export function getConfig(): AppConfig {
  if (!g.__roxCfg) {
    try {
      g.__roxCfg = fs.existsSync(FILE) ? (JSON.parse(fs.readFileSync(FILE, "utf8")) as AppConfig) : {};
    } catch {
      g.__roxCfg = {};
    }
  }
  return g.__roxCfg;
}

export function saveConfig(patch: Partial<AppConfig>) {
  const next = { ...getConfig(), ...patch };
  for (const k of Object.keys(next) as (keyof AppConfig)[]) if (next[k] === undefined) delete next[k];
  g.__roxCfg = next;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(next, null, 2));
}

export function mask(s?: string) {
  if (!s) return "";
  return s.length <= 8 ? "••••" : `${s.slice(0, 4)}••••${s.slice(-4)}`;
}
