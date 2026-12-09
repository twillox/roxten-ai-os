import nodemailer from "nodemailer";
import { getConfig } from "./config";

export interface EmailResult {
  ok: boolean;
  real: boolean; // true when delivered by our SMTP; false when handed to the founder's mail app
  detail: string;
  mailto?: string;
}

export interface SmtpSettings {
  host: string;
  port: number;
  user: string;
  pass: string;
  from?: string;
  oauth?: "google"; // one-click Google sign-in: nodemailer uses (and refreshes) the OAuth token
  refreshToken?: string;
}

export function smtpSettings(): SmtpSettings | null {
  const c = getConfig().smtp;
  if (c?.user && (c?.pass || (c.oauth && c.refreshToken))) return c;
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    return { host: process.env.SMTP_HOST || "smtp.gmail.com", port: Number(process.env.SMTP_PORT || 465), user: process.env.SMTP_USER, pass: process.env.SMTP_PASS, from: process.env.SMTP_FROM };
  }
  return null;
}

function transport(s: SmtpSettings) {
  if (s.oauth === "google" && s.refreshToken) {
    return nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { type: "OAuth2", user: s.user, clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, refreshToken: s.refreshToken } });
  }
  return nodemailer.createTransport({ host: s.host || "smtp.gmail.com", port: s.port, secure: s.port === 465, auth: { user: s.user, pass: s.pass } });
}

export async function verifySmtp(s: SmtpSettings): Promise<{ ok: boolean; detail: string }> {
  try {
    await transport(s).verify();
    return { ok: true, detail: `Connected as ${s.user}` };
  } catch (e) {
    return { ok: false, detail: `Could not sign in: ${(e as Error).message}` };
  }
}

export function mailtoLink(to: string, subject: string, body: string) {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Delivers through the founder's SMTP account when connected. Otherwise the approved email is
 * handed to the founder's own mail app (mailto link) — a real send, just from their client.
 */
export async function sendEmail(to: string, subject: string, body: string, fromName: string): Promise<EmailResult> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { ok: false, real: false, detail: `Invalid recipient "${to}"` };
  const s = smtpSettings();
  if (!s) return { ok: true, real: false, detail: `Opened in your mail app, ready to send to ${to}.`, mailto: mailtoLink(to, subject, body) };
  try {
    const info = await transport(s).sendMail({ from: `"${fromName.replace(/"/g, "")}" <${s.from || s.user}>`, to, subject, text: body });
    return { ok: true, real: true, detail: `Delivered to ${to} (message id ${info.messageId})` };
  } catch (e) {
    return { ok: false, real: true, detail: `Email error: ${(e as Error).message}` };
  }
}
