# Roxten: hire AI employees

Type what you need. JARVIS plans it, your AI teammates do the work together, a quality check reviews it, and nothing leaves the company without your OK.

## Run it

```powershell
npm install
npm run dev
```

Open http://localhost:3000. Pick **Load sample company** for an instant demo, or chat with the AI Co-Founder to create your own company.

For the smoothest demo (no lag), use the production build:

```powershell
npm run build
npm start
```

## Go live with real AI (optional)

Copy `.env.example` to `.env.local`, add **one** key (Groq is fastest), then restart:

```
GROQ_API_KEY=your_key_here
```

With no key, the app runs in **Demo mode**: AI answers are simulated, and the app says so in the sidebar.

## Send real emails (optional)

Add `SMTP_USER` and `SMTP_PASS` (for Gmail, an App Password) to `.env.local`. Without them, approved emails are clearly marked as *simulated*.

## What's inside

- **Home**: one box to ask for anything, with ready-made ideas
- **Tasks**: live progress, who's doing what, team chat, final result, optional flow diagram
- **Inbox**: approve, edit or decline anything your team wants to send
- **My team / Hire / Org chart**: interview candidates, hire, chat, give feedback, change settings
- **Company files**: your team reads these before working and says which files they used
- **Insights / Activity**: quality, cost and a full history

Data is saved in `data/db.json`. Reset anytime in Settings.

## What's new: the full business OS

| Area | What it does | Setup |
|---|---|---|
| **AI brain** | Works out of the box on a free shared model (paced, ~1 reply / 45 s). Paste a free Groq key in the Home banner or **Settings** for instant answers. Gemini, OpenAI, OpenRouter, NVIDIA and local Ollama are also supported. | Optional key |
| **JARVIS** | Voice + text assistant on every page (bottom-right orb). Double-click to talk, hands-free mode, announces finished tasks. | None (Chrome/Edge) |
| **Customer-facing agents** | Receptionist/booker, support, verification, sales. Each comes with a complete, editable **playbook**, a public link `/a/<name>`, a website widget (`/embed.js`), browser voice calls and Telegram. They book real slots, verify customers, look up orders, capture leads and hand off to you. Confirmations, reminders and follow-ups go out automatically. | None |
| **Internal agents** | CEO, finance, marketing, ops. No public access. They use live business data (store, Stripe, DB, bookings) in their work. | None |
| **Customers** | Conversations (take over any chat), bookings (opening hours, iCal sync to Google/Outlook), contacts (CSV export). | None |
| **Email** | Reads your inbox (IMAP), AI triage (category, priority, sentiment), AI-drafted replies, auto-reply rules (draft-for-OK or send), weekly report, unsubscribe handling. | Email app password |
| **Marketing** | Content calendars, email campaigns sent to contacts, SEO audits of your site, A/B ad copy, competitor research, social posts. | Email for sending |
| **Integrations** | Email, Telegram, Slack, Discord, WhatsApp Cloud, Shopify, WooCommerce, Stripe (read-only), Postgres/MySQL (read-only), website import, Google Sheets/CSV, custom JSON API, Notion, HubSpot, Airtable, Trello, webhooks (Zapier/Make/n8n) in and out. All free tiers. | Your credentials, in **Integrations** |
| **Website studio / Automations / Boardroom** | Agents build websites, run scheduled jobs and hold meetings. | None |

**Going online:** set `ADMIN_PASSWORD` in `.env.local`. Your workspace then needs a login, while agent links, the widget and webhooks stay public.
