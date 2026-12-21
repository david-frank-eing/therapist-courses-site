// Shared helpers of the bulletin board's server functions (21/12/2026):
//   /api/board/notify    → Telegram to the admin about a listing waiting for approval
//   /api/board/decision  → email to the owner when the admin approves or rejects a listing (admin only)
//   /api/board/message   → a visitor's message to the owner (by email), or a report about a listing (Telegram)
// The owner's email address never leaves the server: the function reads it with the service key and sends the mail.
import { createHash, randomUUID } from 'node:crypto';

export const json = (status, obj) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
});

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
export const cleanEmail = (v) => {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  return s.length <= 254 && EMAIL.test(s) && !s.includes('..') ? s : '';
};

// one line of text: no control characters, no runs of spaces
export const oneLine = (v, max) =>
  String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
// a few lines of text: line breaks kept (at most two in a row), other control characters removed
export const lines = (v, max) =>
  String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ')
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

export const escapeHtml = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// browsers always send Origin on a POST: it has to be the site (or preview) the function itself runs on
export function sameOrigin(req) {
  try { return new URL(req.headers.get('origin')).host === new URL(req.url).host; } catch { return false; }
}
export const siteOrigin = (req) => { try { return new URL(req.url).origin; } catch { return ''; } };

// ---- Supabase with the service key ---------------------------------------------------------------------------------
const env = () => ({ url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_KEY });
const headers = (key) => ({ apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' });

export async function getListing(id) {
  const { url, key } = env();
  if (!url || !key || !UUID.test(String(id || ''))) return null;
  const cols = 'id,user_id,title,description,category,price,city,status,reject_reason,is_active,expires_at,contact_email,notified_at,updated_at';
  const r = await fetch(`${url}/rest/v1/listings?select=${cols}&id=eq.${id}`, { headers: headers(key) });
  if (!r.ok) throw new Error('listing HTTP ' + r.status);
  const rows = await r.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

export async function patchListing(id, body) {
  const { url, key } = env();
  const r = await fetch(`${url}/rest/v1/listings?id=eq.${id}`, {
    method: 'PATCH', headers: { ...headers(key), Prefer: 'return=minimal' }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error('patch HTTP ' + r.status);
}

// the email the owner wrote in the listing, else the email of their account
export async function ownerEmail(listing) {
  const direct = cleanEmail(listing && listing.contact_email);
  if (direct) return direct;
  const { url, key } = env();
  if (!url || !key || !listing || !UUID.test(String(listing.user_id || ''))) return '';
  try {
    const r = await fetch(`${url}/auth/v1/admin/users/${listing.user_id}`, { headers: headers(key) });
    if (!r.ok) return '';
    const u = await r.json();
    return cleanEmail(u && u.email);
  } catch { return ''; }
}

export const isLive = (l, now = Date.now()) =>
  !!l && l.status === 'approved' && l.is_active === true && !!l.expires_at && Date.parse(l.expires_at) > now;

// the signed-in caller is an admin (the site's rule: a row in user_roles with role "admin")
export async function isAdmin(req) {
  const { url, key } = env();
  const jwt = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!url || !key || !jwt) return false;
  try {
    const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: 'Bearer ' + jwt } });
    if (!r.ok) return false;
    const u = await r.json();
    if (!u || !UUID.test(String(u.id || ''))) return false;
    const q = await fetch(`${url}/rest/v1/user_roles?select=role&user_id=eq.${u.id}&role=eq.admin`, { headers: headers(key) });
    if (!q.ok) return false;
    const rows = await q.json();
    return Array.isArray(rows) && rows.length > 0;
  } catch { return false; }
}

// ---- Telegram (the admin's alerts, the same bot as the lead forms) -------------------------------------------------
export async function telegram(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    });
    if (!r.ok) console.error('[board] telegram HTTP', r.status);
    return r.ok;
  } catch { console.error('[board] telegram failed'); return false; }
}

// ---- email through Brevo (the same account and sender as the pilot's emails) ---------------------------------------
export const SENDER = { name: 'הכול בידיים | לוח המודעות', email: 'info@hakol-bayadaim.co.il' };
export const ADMIN_REPLY = { email: 'hakolbayadaim@gmail.com' };
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
// BOARD_EMAIL_ALLOWLIST (comma separated): when set, mail goes only to these addresses (for testing)
const allowlist = () => String(process.env.BOARD_EMAIL_ALLOWLIST || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

// 'sent' | 'test_mode' | 'no_key' | 'failed'. Only the HTTP status is ever logged.
export async function sendMail({ to, subject, html, text, replyTo, tag }) {
  const allow = allowlist();
  if (allow.length && !allow.includes(to)) return 'test_mode';
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) { console.error('[board] BREVO_API_KEY is not set'); return 'no_key'; }
  let status = 0;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(BREVO_URL, {
        method: 'POST',
        headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          sender: SENDER, replyTo: replyTo || ADMIN_REPLY, to: [{ email: to }], subject, htmlContent: html, textContent: text, tags: [tag],
        }),
        signal: ctl.signal,
      });
      status = r.status;
    } finally { clearTimeout(timer); }
  } catch (e) { console.error('[board] Brevo unreachable:', e && e.name); }
  if (status >= 200 && status < 300) return 'sent';
  if (status) console.error('[board] Brevo answered', status);
  return 'failed';
}

// a short Hebrew email: paragraphs of plain text (escaped here), an optional button
export function mailHtml(paragraphs, button) {
  const ps = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.7;white-space:pre-line">${escapeHtml(p)}</p>`).join('');
  const btn = button
    ? `<p style="margin:20px 0"><a href="${escapeHtml(button.href)}" style="background:#6B2600;color:#ffffff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">${escapeHtml(button.label)}</a></p>`
    : '';
  return `<div dir="rtl" style="font-family:Arial,Helvetica,sans-serif;font-size:16px;color:#2B1608;max-width:560px">${ps}${btn}`
    + `<p style="margin:24px 0 0;font-size:13px;color:#614A38">לוח המודעות של הכול בידיים</p></div>`;
}

// ---- limits per hour, kept in Netlify Blobs (the address only as a one-way code) ----------------------------------
const HOUR = 3600 * 1000;
// loaded when first needed, so the helpers above can be tested without the Netlify packages
const rateStore = async () => (await import('@netlify/blobs')).getStore({ name: 'board-rate', consistency: 'strong' });
let storeFactory = rateStore;
export const setRateStore = (factory) => { storeFactory = factory || rateStore; };   // for the tests

export const oneWay = (v) =>
  createHash('sha256').update(String(process.env.SUPABASE_SERVICE_KEY || 'board') + '|' + String(v)).digest('hex').slice(0, 32);

// true when the call may go on; when the store cannot be reached the call goes on
export async function allow(subject, perHour, now = Date.now()) {
  const hour = String(Math.floor(now / HOUR));
  const prefix = `${oneWay(subject)}/`;
  try {
    const store = await storeFactory();
    const key = `${prefix}${hour}/${randomUUID()}`;
    await store.set(key, '1');
    const { blobs } = await store.list({ prefix });
    const current = blobs.filter((b) => b.key.startsWith(`${prefix}${hour}/`));
    await Promise.all(blobs.filter((b) => !b.key.startsWith(`${prefix}${hour}/`)).map((b) => store.delete(b.key)));
    if (current.length > perHour) { await store.delete(key); return false; }
    return true;
  } catch (e) {
    console.error('[board] hourly limit unavailable:', e && e.name);
    return true;
  }
}

export const clientIp = (req, context) =>
  (context && context.ip) || String(req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || '').split(',')[0].trim();

// ---- what a visitor sends ---------------------------------------------------------------------------------------------
// returns {ok:true, msg} or {ok:false, error}
export function validateMessage(b) {
  if (!b || typeof b !== 'object') return { ok: false, error: 'הבקשה לא תקינה' };
  const kind = b.kind === 'report' ? 'report' : b.kind === 'message' ? 'message' : '';
  if (!kind) return { ok: false, error: 'הבקשה לא תקינה' };
  if (!UUID.test(String(b.id || ''))) return { ok: false, error: 'הבקשה לא תקינה' };
  const message = lines(b.message, kind === 'report' ? 500 : 1500);
  if (kind === 'report') {
    if (message.length < 3) return { ok: false, error: 'נא לכתוב מה לא בסדר במודעה' };
    return { ok: true, msg: { kind, id: b.id, message } };
  }
  const name = oneLine(b.name, 80);
  if (name.length < 2) return { ok: false, error: 'נא לכתוב שם' };
  const reply = oneLine(b.reply, 120);
  const replyEmail = cleanEmail(reply);
  const replyPhone = /^[+0-9][0-9 ()-]{7,18}$/.test(reply) && reply.replace(/\D/g, '').length >= 9 ? reply : '';
  if (!replyEmail && !replyPhone) return { ok: false, error: 'נא לכתוב טלפון או מייל לחזרה' };
  if (message.length < 2) return { ok: false, error: 'נא לכתוב הודעה' };
  return { ok: true, msg: { kind, id: b.id, name, reply: replyEmail || replyPhone, replyEmail, message } };
}
