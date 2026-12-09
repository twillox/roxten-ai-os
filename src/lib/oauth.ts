import crypto from "node:crypto";
import { creds, saveIntegration, type Creds } from "./integrations";

/**
 * One-click "Connect" (OAuth 2.0). The app owner registers Roxten ONCE with each provider and puts the
 * client ID / secret in .env.local. After that every user just clicks Connect, signs in and presses Allow:
 * no keys, no app passwords. Tokens are saved server-side in the same shape the manual connectors use,
 * so every feature works the same either way. Expiring tokens are refreshed automatically.
 */

export interface OAuthProvider {
  id: string; // integration id it fills
  label: string; // "Slack"
  env: { id: string; secret?: string };
  setupUrl: string; // where the owner registers the app
  authorize?: (p: { clientId: string; redirect: string; state: string; challenge: string }) => string;
  /** Exchange the code and return the integration's creds + a status line. */
  finish: (p: { code: string; redirect: string; verifier: string; extra: Record<string, string>; clientId: string; secret: string }) => Promise<{ creds: Creds; status: string }>;
  refresh?: (c: Creds, clientId: string, secret: string) => Promise<Record<string, string>>;
  needsHttps?: boolean;
}

async function form(url: string, data: Record<string, string>, headers: Record<string, string> = {}) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", ...headers }, body: new URLSearchParams(data).toString() });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (j.error === "invalid_client" || j.error === "unauthorized_client") throw new Error("The app's client ID or secret is wrong. App owner: check the values in .env.local.");
  if (j.error === "invalid_grant") throw new Error("That sign-in expired. Press Connect again.");
  if (!r.ok || j.error) throw new Error(String(j.error_description || (j.error as { message?: string })?.message || j.error || j.message || `Sign-in failed (${r.status})`));
  return j;
}

async function getJSON(url: string, token: string, extra: Record<string, string> = {}) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}`, ...extra } });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(String((j.error as { message?: string })?.message || j.message || `Request failed (${r.status})`));
  return j;
}

const basic = (id: string, secret: string) => `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`;
const q = (o: Record<string, string>) => new URLSearchParams(o).toString();
const expiry = (s: unknown) => String(Date.now() + (Number(s) || 3600) * 1000);

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const googleRefresh = async (c: Creds, clientId: string, secret: string) => {
  const j = await form(GOOGLE_TOKEN, { grant_type: "refresh_token", refresh_token: c.refreshToken, client_id: clientId, client_secret: secret });
  return { accessToken: String(j.access_token), expiresAt: expiry(j.expires_in) };
};
const googleEnv = { id: "GOOGLE_CLIENT_ID", secret: "GOOGLE_CLIENT_SECRET" };

export const OAUTH: OAuthProvider[] = [
  {
    id: "slack", label: "Slack", env: { id: "SLACK_CLIENT_ID", secret: "SLACK_CLIENT_SECRET" }, setupUrl: "https://api.slack.com/apps", needsHttps: true,
    authorize: ({ clientId, redirect, state }) => `https://slack.com/oauth/v2/authorize?${q({ client_id: clientId, scope: "incoming-webhook", redirect_uri: redirect, state })}`,
    finish: async ({ code, redirect, clientId, secret }) => {
      const j = await form("https://slack.com/api/oauth.v2.access", { code, redirect_uri: redirect, client_id: clientId, client_secret: secret });
      if (!j.ok) throw new Error(String(j.error || "Slack sign-in failed"));
      const hook = j.incoming_webhook as { url: string; channel: string };
      const team = (j.team as { name?: string })?.name || "Slack";
      return { creds: { webhook: hook.url }, status: `Posting to ${hook.channel} in ${team}` };
    },
  },
  {
    id: "discord", label: "Discord", env: { id: "DISCORD_CLIENT_ID", secret: "DISCORD_CLIENT_SECRET" }, setupUrl: "https://discord.com/developers/applications",
    authorize: ({ clientId, redirect, state }) => `https://discord.com/oauth2/authorize?${q({ client_id: clientId, response_type: "code", scope: "webhook.incoming", redirect_uri: redirect, state })}`,
    finish: async ({ code, redirect, clientId, secret }) => {
      const j = await form("https://discord.com/api/oauth2/token", { grant_type: "authorization_code", code, redirect_uri: redirect, client_id: clientId, client_secret: secret });
      const hook = j.webhook as { url: string; name?: string };
      if (!hook?.url) throw new Error("Discord didn't return a channel webhook");
      return { creds: { webhook: hook.url }, status: `Posting to a Discord channel${hook.name ? ` as ${hook.name}` : ""}` };
    },
  },
  {
    id: "notion", label: "Notion", env: { id: "NOTION_CLIENT_ID", secret: "NOTION_CLIENT_SECRET" }, setupUrl: "https://www.notion.so/profile/integrations",
    authorize: ({ clientId, redirect, state }) => `https://api.notion.com/v1/oauth/authorize?${q({ client_id: clientId, response_type: "code", owner: "user", redirect_uri: redirect, state })}`,
    finish: async ({ code, redirect, clientId, secret }) => {
      const r = await fetch("https://api.notion.com/v1/oauth/token", { method: "POST", headers: { Authorization: basic(clientId, secret), "Content-Type": "application/json" }, body: JSON.stringify({ grant_type: "authorization_code", code, redirect_uri: redirect }) });
      const j = (await r.json()) as { access_token?: string; workspace_name?: string; message?: string };
      if (!r.ok || !j.access_token) throw new Error(j.message || "Notion sign-in failed");
      // the page the user picked on Notion's consent screen becomes the home for saved reports
      const s = await fetch("https://api.notion.com/v1/search", { method: "POST", headers: { Authorization: `Bearer ${j.access_token}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" }, body: JSON.stringify({ filter: { property: "object", value: "page" }, page_size: 1 }) });
      const page = ((await s.json()) as { results?: { id: string; url?: string }[] }).results?.[0];
      if (!page) throw new Error("Pick at least one page on Notion's screen so Roxten has somewhere to save reports");
      return { creds: { token: j.access_token, parentId: page.id }, status: `Saving reports to ${j.workspace_name || "Notion"}` };
    },
  },
  {
    id: "hubspot", label: "HubSpot", env: { id: "HUBSPOT_CLIENT_ID", secret: "HUBSPOT_CLIENT_SECRET" }, setupUrl: "https://developers.hubspot.com",
    authorize: ({ clientId, redirect, state }) => `https://app.hubspot.com/oauth/authorize?${q({ client_id: clientId, redirect_uri: redirect, scope: "crm.objects.contacts.read crm.objects.contacts.write", state })}`,
    finish: async ({ code, redirect, clientId, secret }) => {
      const j = await form("https://api.hubapi.com/oauth/v1/token", { grant_type: "authorization_code", client_id: clientId, client_secret: secret, redirect_uri: redirect, code });
      const info = await fetch(`https://api.hubapi.com/oauth/v1/access-tokens/${j.access_token}`).then((r) => r.json()).catch(() => ({})) as { hub_domain?: string };
      return { creds: { token: String(j.access_token), refreshToken: String(j.refresh_token), expiresAt: expiry(j.expires_in) }, status: `CRM ${info.hub_domain || "account"} connected` };
    },
    refresh: async (c, clientId, secret) => {
      const j = await form("https://api.hubapi.com/oauth/v1/token", { grant_type: "refresh_token", client_id: clientId, client_secret: secret, refresh_token: c.refreshToken });
      return { token: String(j.access_token), refreshToken: String(j.refresh_token || c.refreshToken), expiresAt: expiry(j.expires_in) };
    },
  },
  {
    id: "airtable", label: "Airtable", env: { id: "AIRTABLE_CLIENT_ID", secret: "AIRTABLE_CLIENT_SECRET" }, setupUrl: "https://airtable.com/create/oauth",
    authorize: ({ clientId, redirect, state, challenge }) => `https://airtable.com/oauth2/v1/authorize?${q({ client_id: clientId, redirect_uri: redirect, response_type: "code", scope: "data.records:read data.records:write schema.bases:read", state, code_challenge: challenge, code_challenge_method: "S256" })}`,
    finish: async ({ code, redirect, verifier, clientId, secret }) => {
      const j = await form("https://airtable.com/oauth2/v1/token", { code, redirect_uri: redirect, grant_type: "authorization_code", code_verifier: verifier, client_id: clientId }, secret ? { Authorization: basic(clientId, secret) } : {});
      const token = String(j.access_token);
      const bases = ((await getJSON("https://api.airtable.com/v0/meta/bases", token)).bases as { id: string; name: string }[]) || [];
      if (!bases.length) throw new Error("Give Roxten access to at least one base on Airtable's screen");
      const base = bases[0];
      const tables = ((await getJSON(`https://api.airtable.com/v0/meta/bases/${base.id}/tables`, token)).tables as { name: string }[]) || [];
      const table = tables.find((t) => /lead|contact|customer/i.test(t.name)) || tables[0];
      return { creds: { token, refreshToken: String(j.refresh_token), expiresAt: expiry(j.expires_in), base: base.id, table: table?.name || "Leads" }, status: `Leads go to "${table?.name || "Leads"}" in ${base.name}` };
    },
    refresh: async (c, clientId, secret) => {
      const j = await form("https://airtable.com/oauth2/v1/token", { grant_type: "refresh_token", refresh_token: c.refreshToken, client_id: clientId }, secret ? { Authorization: basic(clientId, secret) } : {});
      return { token: String(j.access_token), refreshToken: String(j.refresh_token || c.refreshToken), expiresAt: expiry(j.expires_in) };
    },
  },
  {
    // Trello hands the token back in the URL fragment, so the browser page /connect/trello posts it to us.
    id: "trello", label: "Trello", env: { id: "TRELLO_API_KEY" }, setupUrl: "https://trello.com/power-ups/admin",
    finish: async ({ code: token, clientId: key }) => {
      const boards = (await fetch(`https://api.trello.com/1/members/me/boards?filter=open&fields=name&key=${key}&token=${token}`).then((r) => r.json())) as { id: string; name: string }[];
      if (!Array.isArray(boards) || !boards.length) throw new Error("Create a Trello board first, then connect again");
      const lists = (await fetch(`https://api.trello.com/1/boards/${boards[0].id}/lists?fields=name&key=${key}&token=${token}`).then((r) => r.json())) as { id: string; name: string }[];
      if (!lists.length) throw new Error(`Add a list to the board "${boards[0].name}" first`);
      return { creds: { key, token, listId: lists[0].id }, status: `Cards go to "${lists[0].name}" on ${boards[0].name}` };
    },
  },
  {
    id: "email", label: "Google", env: googleEnv, setupUrl: "https://console.cloud.google.com/apis/credentials",
    authorize: ({ clientId, redirect, state }) => `${GOOGLE_AUTH}?${q({ client_id: clientId, redirect_uri: redirect, response_type: "code", scope: "openid email https://mail.google.com/", access_type: "offline", prompt: "consent", state })}`,
    finish: async ({ code, redirect, clientId, secret }) => {
      const j = await form(GOOGLE_TOKEN, { code, client_id: clientId, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code" });
      if (!j.refresh_token) throw new Error("Google didn't grant offline access. Remove Roxten at myaccount.google.com/permissions and connect again.");
      const me = await getJSON("https://www.googleapis.com/oauth2/v3/userinfo", String(j.access_token));
      const c: Creds = { user: String(me.email), pass: "", imapHost: "imap.gmail.com", smtpHost: "smtp.gmail.com", oauth: "google", accessToken: String(j.access_token), refreshToken: String(j.refresh_token), expiresAt: expiry(j.expires_in) };
      const { verifyImap } = await import("./inbox");
      const n = await verifyImap(c);
      return { creds: c, status: `Connected as ${c.user} · ${n} messages in inbox` };
    },
    refresh: googleRefresh,
  },
  {
    id: "sheets", label: "Google", env: googleEnv, setupUrl: "https://console.cloud.google.com/apis/credentials",
    authorize: ({ clientId, redirect, state }) => `${GOOGLE_AUTH}?${q({ client_id: clientId, redirect_uri: redirect, response_type: "code", scope: "https://www.googleapis.com/auth/spreadsheets.readonly", access_type: "offline", prompt: "consent", state })}`,
    finish: async ({ code, redirect, clientId, secret, extra }) => {
      const j = await form(GOOGLE_TOKEN, { code, client_id: clientId, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code" });
      const c: Creds = { url: extra.url || "", asContacts: extra.asContacts || "no", oauth: "google", accessToken: String(j.access_token), refreshToken: String(j.refresh_token || ""), expiresAt: expiry(j.expires_in) };
      const status = await importGoogleSheet(c);
      return { creds: c, status };
    },
    refresh: googleRefresh,
  },
];

export const oauthFor = (id: string) => OAUTH.find((p) => p.id === id);

export function clientOf(p: OAuthProvider) {
  const id = process.env[p.env.id]?.trim() || "";
  const secret = p.env.secret ? process.env[p.env.secret]?.trim() || "" : "";
  return { id, secret, ready: !!id && (!p.env.secret || !!secret) };
}

/** Which integrations offer one-click connect, and whether the owner has set them up. */
export function oauthStatus(): Record<string, { label: string; ready: boolean; setupUrl: string; env: string[]; needsHttps: boolean }> {
  return Object.fromEntries(OAUTH.map((p) => [p.id, { label: p.label, ready: clientOf(p).ready, setupUrl: p.setupUrl, env: [p.env.id, ...(p.env.secret ? [p.env.secret] : [])], needsHttps: !!p.needsHttps }]));
}

export function pkce() {
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge, state: crypto.randomBytes(18).toString("base64url") };
}

export function redirectUri(origin: string, id: string) {
  const base = (process.env.APP_URL || origin).replace(/\/$/, "");
  return id === "trello" ? `${base}/connect/trello` : `${base}/api/oauth/${id}/callback`;
}

/** Completes a sign-in and saves the connection. */
export async function completeOAuth(id: string, input: { code: string; redirect: string; verifier: string; extra: Record<string, string> }) {
  const p = oauthFor(id);
  if (!p) throw new Error("This app has no one-click connect");
  const cl = clientOf(p);
  if (!cl.ready) throw new Error(`${p.label} one-click connect isn't set up on this server yet`);
  const { creds: c, status } = await p.finish({ ...input, clientId: cl.id, secret: cl.secret });
  if (id === "email") {
    const { saveConfig } = await import("./config");
    saveConfig({ smtp: { host: "smtp.gmail.com", port: 465, user: c.user, pass: "", oauth: "google", refreshToken: c.refreshToken } } as never);
  }
  saveIntegration(id, { ...c, via: "oauth" }, status);
  return status;
}

/**
 * Credentials with a valid access token. Manual (pasted) credentials pass through unchanged;
 * OAuth tokens are refreshed a minute before they expire and saved.
 */
export async function freshCreds(id: string): Promise<Creds | null> {
  const c = creds(id);
  if (!c) return null;
  if (c.via !== "oauth" || !c.refreshToken || Number(c.expiresAt || 0) > Date.now() + 60_000) return c;
  const p = oauthFor(id);
  if (!p?.refresh) return c;
  const cl = clientOf(p);
  if (!cl.ready) return c;
  const next: Creds = { ...c, ...(await p.refresh(c, cl.id, cl.secret)) } as Creds;
  const { integrations } = await import("./integrations");
  const prev = integrations()[id];
  saveIntegration(id, next, prev?.status || "Connected", true);
  return next;
}

/** Reads a normal (unpublished) Google Sheet link with the Sheets API and imports it. */
export async function importGoogleSheet(c: Creds) {
  const id = c.url.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1];
  if (!id) throw new Error("Paste the sheet's link first (the normal link from your browser's address bar)");
  const gid = c.url.match(/[#&?]gid=(\d+)/)?.[1];
  const meta = await getJSON(`https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=properties.title,sheets.properties`, c.accessToken);
  const sheets = (meta.sheets as { properties: { title: string; sheetId: number } }[]) || [];
  const tab = sheets.find((s) => String(s.properties.sheetId) === gid) || sheets[0];
  const vals = await getJSON(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(`'${tab.properties.title}'`)}?majorDimension=ROWS`, c.accessToken);
  const rows = ((vals.values as string[][]) || []).map((r) => r.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const { importSheet } = await import("./datasources");
  return importSheet(c.url, c.asContacts === "yes", rows, `${(meta.properties as { title?: string })?.title || "Sheet"} · ${tab.properties.title}`);
}
