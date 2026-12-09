# How to connect every app to Roxten

There are two ways an app gets connected:

- **One-click (best for your users).** The user clicks **Connect with Slack / Google / …**, signs in on that app's own page and presses **Allow**. No keys. For this to work, you, the app owner, register Roxten once with each app (**Part A**).
- **Paste a key (always available).** The user pastes a token or password (**Part B**). Used for apps with no sign-in option (Telegram, databases, WhatsApp, Shopify custom apps), and as a fallback.

---

# Part A — Switch on one-click Connect (owner, once per app)

For every app below you'll get a **client ID** and a **client secret**. Paste them into `.env.local`, then restart the app. The card in **Connect apps** then shows **1-click**.

**The redirect URL** each app asks for is always:

```
<APP_URL>/api/oauth/<app>/callback
```

On your computer `APP_URL` is `http://localhost:3000`, so Discord's would be `http://localhost:3000/api/oauth/discord/callback`. When you deploy, set `APP_URL=https://your-domain.com` and add the https version in each app as well.

### Google (Gmail + Google Sheets): one setup covers both
1. https://console.cloud.google.com → create a project called "Roxten".
2. **APIs & Services → Library**: enable **Gmail API** and **Google Sheets API**.
3. **OAuth consent screen** (also called **Google Auth Platform → Branding**): app name "Roxten", your email, User type **External**.
4. **Audience → Test users** → add your own Gmail and anyone else who should test (up to 100).
5. **Clients → Create client** → type **Web application** → Authorized redirect URIs:
   - `http://localhost:3000/api/oauth/email/callback`
   - `http://localhost:3000/api/oauth/sheets/callback`
6. Copy them into `.env.local` as `GOOGLE_CLIENT_ID=…` and `GOOGLE_CLIENT_SECRET=…`.

> While Google lists the app as **Testing**, only your test users can connect, and Google asks them to sign in again every 7 days. To open it to everyone, Google must verify the app. Full Gmail access is a "restricted" permission, which needs a paid security assessment and takes weeks. Sheets (read-only) only needs normal verification, which is free.

### Slack
1. https://api.slack.com/apps → **Create New App → From scratch** → name "Roxten", pick your workspace.
2. **OAuth & Permissions → Redirect URLs** → add your redirect URL (`…/api/oauth/slack/callback`). Under **Scopes → Bot Token Scopes** add `incoming-webhook`.
3. **Basic Information** → copy **Client ID** and **Client Secret** → `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`.
4. **Manage Distribution → Activate Public Distribution** so other workspaces can connect.

> Slack only accepts **https** redirect URLs. On your computer, use a tunnel (`cloudflared tunnel --url http://localhost:3000`), set `APP_URL` to the tunnel's https address and use that address in Slack. Once deployed, this isn't an issue.

### Discord
1. https://discord.com/developers/applications → **New Application** → "Roxten".
2. **OAuth2** → copy **Client ID** and **Client Secret** (Reset Secret) → `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`.
3. **OAuth2 → Redirects** → add `…/api/oauth/discord/callback` → Save.

### Notion
1. https://www.notion.so/profile/integrations → **New integration** → type **Public**.
2. Fill in name, website and privacy/terms links (your site's pages are fine), and add the redirect URI `…/api/oauth/notion/callback`.
3. Capabilities: Read, Update and Insert content.
4. Copy **OAuth client ID** and **OAuth client secret** → `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET`.
   (When users connect, Notion asks which page Roxten may use. Reports are saved there.)

### HubSpot
1. https://developers.hubspot.com → create a free developer account → **Apps → Create app** (on newer accounts: **Development → Legacy apps → Create → Public**).
2. **Auth** tab: add the redirect URL `…/api/oauth/hubspot/callback` and the scopes `crm.objects.contacts.read` and `crm.objects.contacts.write`.
3. Copy **Client ID** and **Client secret** → `HUBSPOT_CLIENT_ID`, `HUBSPOT_CLIENT_SECRET`.

### Airtable
1. https://airtable.com/create/oauth → **Register new OAuth integration** → name "Roxten", redirect URL `…/api/oauth/airtable/callback`.
2. Scopes: `data.records:read`, `data.records:write`, `schema.bases:read`.
3. Generate a client secret → copy **Client ID** and **Client secret** → `AIRTABLE_CLIENT_ID`, `AIRTABLE_CLIENT_SECRET`.
   (Leads go to a table in the chosen base whose name contains "lead", "contact" or "customer", otherwise the first table.)

### Trello
1. https://trello.com/power-ups/admin → **New** → name "Roxten", pick a workspace → Create.
2. **API key** tab → **Generate a new API key** → copy it → `TRELLO_API_KEY`.
3. Under **Allowed origins** add your app's address (`http://localhost:3000`, then your real domain later).
   (Cards go to the first list of the user's first open board.)

After adding any of these, restart the app with `npm run dev`. A card with a **1-click** badge is live.

---

# Part B — Paste a key (works without Part A)

Everything here is **free**. You do it once. Keys stay on your computer (`data/config.json` / `.env.local`), never in the code.

**Where to paste:** open the app → sidebar **Connect apps** → click the app → fill the fields → **Connect**.
Every connection is tested live before it saves; if something is wrong you'll see the exact error.

Recommended order: **1 AI → 2 Email → 3 Website → 4 Telegram → 5 your store → the rest as needed.**

---

## 0. AI keys (do this first: makes every agent fast)

Not in Connect apps: these go in **`.env.local`** (copy `.env.example` to `.env.local`, fill, restart the app).
Add as many as you like; several keys per line are allowed, separated by commas.

| Provider | Where | Steps |
|---|---|---|
| **Groq** (best) | https://console.groq.com/keys | Sign in with Google → **Create API Key** → copy `gsk_…` → `GROQ_API_KEY=gsk_…` |
| **Gemini** | https://aistudio.google.com/apikey | Sign in → **Create API key** → copy `AIza…` → `GEMINI_API_KEY=AIza…` |
| **Cerebras** | https://cloud.cerebras.ai | Sign up → **API Keys** → create → `CEREBRAS_API_KEY=…` |
| **Mistral** | https://console.mistral.ai/api-keys | Sign up → choose the free "Experiment" plan → create key → `MISTRAL_API_KEY=…` |
| **OpenRouter** | https://openrouter.ai/keys | Sign up → **Create key** → `OPENROUTER_API_KEY=sk-or-…` |

Restart the app with `npm run dev`. **Settings** should show "Built-in Roxten AI is on".

---

## 1. Email inbox (Gmail): read, sort, auto-reply, send

1. Turn on **2-Step Verification**: https://myaccount.google.com/security
2. Create an **App password**: https://myaccount.google.com/apppasswords → name it "Roxten" → copy the 16-letter code (remove spaces).
3. Gmail → ⚙ **See all settings** → **Forwarding and POP/IMAP** → **Enable IMAP** → Save.
4. In Roxten → Connect apps → **Email inbox**:
   - Email address: `you@gmail.com`
   - App password: the 16-letter code
   - IMAP server: `imap.gmail.com`
   - SMTP server: `smtp.gmail.com`

**Outlook / Hotmail:** IMAP `outlook.office365.com`, SMTP `smtp.office365.com` (app password from https://account.live.com/proofs/AppPassword).
**Zoho:** IMAP `imap.zoho.in`, SMTP `smtp.zoho.in`.

**Then:** open **Email** in the sidebar → choose the auto-reply mode (off / drafts for your OK / fully automatic).

---

## 2. Your website: agents learn your products, prices and policies

Connect apps → **Your website** → paste `https://yourbusiness.com` → Connect.
It imports your pages into Company files. Re-connect any time you update the site.

---

## 3. Telegram bot: customers chat with your agent on Telegram, and you get alerts

1. In Telegram, open **@BotFather** → send `/newbot` → choose a name and a username ending in `bot`.
2. Copy the **token** (looks like `7123456789:AAH…`).
3. Connect apps → **Telegram bot**:
   - Bot token: paste it
   - Agent that answers customers: the link name of your customer agent (e.g. `crumb-co-aria`; find it on that agent's page under its public link)
4. For alerts to your phone: send any message to your new bot, then press **Detect** next to "Your chat ID".

Test it by messaging your bot "I want to book an appointment".

---

## 4. Your store (pick the one you use)

### Shopify
1. Shopify admin → **Settings → Apps and sales channels → Develop apps** → **Allow custom app development** → **Create an app** ("Roxten").
2. **Configure Admin API scopes**: tick `read_orders`, `read_products`, `read_customers` → Save.
3. **Install app** → copy the **Admin API access token** (`shpat_…`; shown only once).
4. Connect apps → **Shopify**: Store domain `your-store.myshopify.com`, Token `shpat_…`.

### WooCommerce (WordPress)
1. WordPress admin → **WooCommerce → Settings → Advanced → REST API** → **Add key**.
2. Description "Roxten", Permissions **Read** → Generate.
3. Connect apps → **WooCommerce**: Store URL, Consumer key `ck_…`, Consumer secret `cs_…`.
   (Your site must use https.)

### Stripe (revenue in finance reports)
1. https://dashboard.stripe.com/apikeys → **Create restricted key**.
2. Set **Read** on: Balance, Charges, Customers, Payment Intents. Leave the rest as None → Create.
3. Connect apps → **Stripe**: paste `rk_live_…` (or `rk_test_…` to try it first).

---

## 5. Database (your own app's PostgreSQL / MySQL)

Agents only run **read-only** queries.
1. Recommended: create a read-only user. PostgreSQL example:
   ```sql
   CREATE USER roxten WITH PASSWORD 'choose-a-password';
   GRANT CONNECT ON DATABASE yourdb TO roxten;
   GRANT USAGE ON SCHEMA public TO roxten;
   GRANT SELECT ON ALL TABLES IN SCHEMA public TO roxten;
   ```
2. Connect apps → **Database**:
   - Connection string: `postgres://roxten:password@host:5432/yourdb` or `mysql://roxten:password@host:3306/yourdb`
     (Supabase / Neon: copy the connection string from the project's Database settings.)
   - Orders table: e.g. `orders` (needs an `id` column; this lets customer agents look up orders)

---

## 6. Google Sheets / CSV: price list, menu, inventory, customer list

1. Open the sheet → **File → Share → Publish to web**.
2. Choose the tab → format **Comma-separated values (.csv)** → **Publish** → copy the link.
3. Connect apps → **Google Sheets**: paste the link. Choose "Import rows as contacts" = **yes** only for a customer list (needs Name / Email / Phone columns).

---

## 7. Alerts to your team chat

### Slack
https://api.slack.com/apps → **Create New App → From scratch** → **Incoming Webhooks** → On → **Add New Webhook to Workspace** → pick a channel → copy `https://hooks.slack.com/services/…` → paste it in Connect apps → Slack.

### Discord
Channel ⚙ **Edit Channel → Integrations → Webhooks → New Webhook** → **Copy Webhook URL** → paste it in Connect apps → Discord.

---

## 8. WhatsApp Business (Meta Cloud API, free tier)

1. https://developers.facebook.com → **My Apps → Create app** → type **Business** → add **WhatsApp**.
2. **WhatsApp → API Setup**: copy the **Phone number ID** and the **temporary access token**. Under "To", add and verify your own phone number.
3. Connect apps → **WhatsApp**: Access token, Phone number ID, and your number for alerts (`+91…`).
4. The temporary token expires in 24 h. For a permanent one: Business Settings → **System users** → Add → generate a token with `whatsapp_business_messaging` → paste it in place of the temporary one.

---

## 9. Save work and leads into your tools

### Notion (finished deliverables become pages)
1. https://www.notion.so/my-integrations → **New integration** → copy the **Internal Integration Secret** (`ntn_…` / `secret_…`).
2. Create a page "Roxten reports" → **⋯ → Connections → add your integration**.
3. Page ID = the 32-character code at the end of the page's URL.
4. Connect apps → **Notion**: token + page ID.

### HubSpot (free CRM; leads sync automatically)
HubSpot → ⚙ Settings → **Integrations → Private Apps** (newer accounts: **Development → Legacy apps**) → **Create** → Scopes: `crm.objects.contacts.read` and `crm.objects.contacts.write` → Create → copy the token (`pat-…`) → paste it in Connect apps → HubSpot.

### Airtable (leads into a table)
1. Make a table named `Leads` with columns **Name, Email, Phone, Notes**.
2. https://airtable.com/create/tokens → **Create token** → scopes `data.records:write` and `schema.bases:read` → access: your base → copy it (`pat…`).
3. Base ID = the `app…` part of the base URL.
4. Connect apps → **Airtable**: token, base ID, table `Leads`.

### Trello (action items become cards)
1. https://trello.com/power-ups/admin → **New** Power-Up → copy the **API key**.
2. On the same page click **Token** → Allow → copy the token.
3. List ID: open your board, add `.json` to the board URL, search for `"lists"` and copy the `id` of the list you want.
4. Connect apps → **Trello**: key, token, list ID.

---

## 10. Webhooks (Zapier, Make, n8n): connect anything else

- **Outgoing:** in Zapier choose **Webhooks by Zapier → Catch Hook** (or a Make/n8n "Webhook" trigger), copy its URL, paste it as "Outgoing webhook URL". Every booking, lead and finished task is sent there.
- **Incoming:** set any secret (e.g. `my-long-random-secret`). Other tools can then give your team a job:
  ```
  POST http://YOUR-APP/api/hooks/my-long-random-secret
  {"command": "Write a weekly sales report"}
  ```

---

## Customer-facing agents (no connection needed)

Your receptionist, support, verification or sales agent works without any app:
- **Link:** share `http://YOUR-APP/a/<agent-link-name>` (WhatsApp status, Instagram bio, QR code).
- **Website chat bubble:** copy the embed code from the agent's page into your site before `</body>`.
- **Voice:** customers press **Call** on the link page.

For customers outside your computer to reach these, the app must be online (deploy to a server or Vercel, or use a tunnel such as `cloudflared tunnel --url http://localhost:3000` for testing).

---

## If something fails

| Error | Fix |
|---|---|
| 401 / "rejected the key" | Copied wrong or expired; create a new key |
| Gmail "Invalid credentials" | Use the app password, not your normal password; IMAP must be enabled |
| Shopify 403 | Missing scopes: add them, then **reinstall** the custom app |
| Telegram no replies | Check the agent link name; only one app can poll a bot at a time |
| Database timeout | The host must allow your IP (Supabase/Neon: use the pooled connection string) |
