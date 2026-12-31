// "מדד הקליניקה שלי" pilot (/pilot/assessment, 20/12/2026): what the two server functions share. Kept in Netlify Blobs,
// not in the database, so the pilot needs no SQL.
//
// What is stored, where, for how long (the privacy text on the page and in /privacy says the same):
//  - store "pilot-assessment-ops": one entry per report sent, under a random id the browser made, holding the status
//    (sending / sent / failed / test_mode), the time, the number of tries and a one-way code of the address
//    (so a retry cannot be redirected to another address). Deleted after 7 days. Plus short-lived rate-limit entries:
//    one key per request, with a one-way code of the network address or of the email address, deleted after a day.
//  - store "pilot-assessment-stats": aggregate counters only. Every count is its own tiny entry with a random name, so
//    the counts of one participant cannot be put back together. No answers as a set, no email, no name, no report.
//  - nothing about the participant is written to the logs: only codes and HTTP statuses.
// Deploy previews and branch deploys use separate stores ("-preview"), so testing never touches the pilot's numbers.

import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';

const blobStore = (name) => getStore({ name, consistency: 'strong' });
let storeFactory = blobStore;
export const setStoreFactory = (f) => { storeFactory = f || blobStore; };       // for the tests

export const isProduction = (context) => {
  const c = (context && context.deploy && context.deploy.context) || process.env.CONTEXT || '';
  return c === 'production';
};
export const opsStore = (context) => storeFactory(isProduction(context) ? 'pilot-assessment-ops' : 'pilot-assessment-ops-preview');
export const statsStore = (context) => storeFactory(isProduction(context) ? 'pilot-assessment-stats' : 'pilot-assessment-stats-preview');
// 21/12/2026: the participants who signed up through the entry form (name, email, consents, and whether they finished).
export const participantsStore = (context) => storeFactory(isProduction(context) ? 'pilot-assessment-participants' : 'pilot-assessment-participants-preview');

export const json = (status, obj) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
});

// what the participant is told
export const ANSWERS = {
  invite: [403, 'הקישור לשאלון אינו תקין. אפשר לבקש קישור חדש מדוד.'],
  bad_request: [400, 'הבקשה לא תקינה. רעננו את הדף ונסו שוב.'],
  bad_email: [400, 'כתובת המייל לא נראית תקינה.'],
  no_consent: [400, 'כדי לקבל את הדוח במייל צריך לאשר את הודעת הפרטיות.'],
  bad_name: [400, 'צריך לכתוב שם פרטי, באותיות בלבד, עד 30 תווים.'],
  not_registered: [409, 'לא מצאנו את ההרשמה שלך. חזרו לדף הפתיחה ומלאו את טופס הכניסה שוב. התשובות שלך שמורות.'],
  not_found: [404, 'הרשומה לא נמצאה.'],
  bad_link: [403, 'הקישור האישי לא תקין או שכבר לא בתוקף. אפשר להירשם שוב בדף הפתיחה ולקבל קישור חדש.'],
  bad_feedback: [400, 'לא הצלחנו לקרוא את התשובות. אפשר לענות על שאלה אחת לפחות ולנסות שוב.'],
  link_failed: [502, 'לא הצלחנו לשלוח את הקישור למייל. נסו שוב בעוד רגע.'],
  missing_answers: [400, 'חסרות תשובות. חזרו לשאלון והשלימו את כל השאלות.'],
  too_large: [413, 'הבקשה גדולה מדי.'],
  forbidden: [403, 'הבקשה לא הגיעה מהאתר.'],
  method: [405, 'שיטה לא נתמכת.'],
  in_progress: [409, 'הדוח כבר בשליחה. נסו שוב בעוד דקה.'],
  too_many_tries: [429, 'ניסינו לשלוח את הדוח כמה פעמים בלי הצלחה. הדוח נשאר כאן בדף, ואפשר להדפיס או לשמור אותו.'],
  rate_limited: [429, 'נשלחו הרבה בקשות בזמן קצר. נסו שוב מאוחר יותר. הדוח נשאר כאן בדף.'],
  email_unavailable: [503, 'שליחת המייל לא זמינה כרגע. הדוח נשאר כאן בדף, ואפשר לנסות שוב מאוחר יותר.'],
  email_failed: [502, 'שליחת המייל לא הצליחה. הדוח נשאר כאן בדף, ואפשר לנסות שוב.'],
  unauthorized: [401, 'צריך להתחבר כמנהל.'],
  not_admin: [403, 'הנתונים זמינים למנהל האתר בלבד.'],
  error: [500, 'משהו השתבש. נסו שוב בעוד רגע.'],
};
export const refuse = (code, extra = {}) => {
  const [status, error] = ANSWERS[code] || ANSWERS.error;
  return json(status, { ...extra, ok: false, code: ANSWERS[code] ? code : 'error', error });
};

// browsers always send Origin on a POST: it has to be the site (or preview) the function itself runs on
export function sameOrigin(req) {
  try { return new URL(req.headers.get('origin')).host === new URL(req.url).host; } catch { return false; }
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
export const cleanEmail = (v) => {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  return s.length <= 254 && EMAIL.test(s) && !s.includes('..') ? s : '';
};

const salt = () => process.env.PILOT_ASSESSMENT_SALT || process.env.SUPABASE_SERVICE_KEY || 'pilot-assessment';
export const oneWay = (v) => createHash('sha256').update(salt() + '|' + String(v)).digest('hex').slice(0, 32);

// The admin: the signed-in Supabase account whose email is ADMIN_EMAIL (the same rule as admin-users). Checked here.
export async function isAdmin(req) {
  const admin = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  const jwt = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!url || !key || !jwt) return 'unauthorized';
  let who = null;
  try {
    const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: 'Bearer ' + jwt } });
    if (r.ok) { const u = await r.json(); who = u && u.id && typeof u.email === 'string' ? u.email.toLowerCase() : null; }
  } catch { who = null; }
  if (!who) return 'unauthorized';
  return admin && who === admin ? 'ok' : 'not_admin';
}

// comma-separated lists in the environment
const list = (name) => String(process.env[name] || '').split(',').map(s => s.trim()).filter(Boolean);
export const invites = () => list('PILOT_ASSESSMENT_INVITES');
export const inviteOk = (code) => {
  const all = invites();
  return all.length === 0 || all.includes(String(code || '').trim());
};
// while this is set, the report is emailed only to these addresses (for testing before the pilot opens)
export const allowlist = () => list('PILOT_ASSESSMENT_EMAIL_ALLOWLIST').map(s => s.toLowerCase());

export const LIMITS = { removesPerHour: 20, ipPerHour: 10, emailPerDay: 3, allPerDay: 300, checksPerHour: 60, triesPerReport: 3, registersPerHour: 10, linksPerDay: 3, opensPerHour: 60, feedbackPerHour: 20 };
const HOUR = 3600 * 1000, DAY = 24 * HOUR;

// One key per request, under a prefix per subject and window; the request is refused when the window already holds the
// limit. Entries of older windows are removed on the way. When the store cannot be reached the request goes on.
export async function allowed(store, subjects, now = Date.now()) {
  const mine = [];
  try {
    for (const { kind, id, limit, span } of subjects) {
      const win = String(Math.floor(now / span));
      const prefix = `rate/${kind}/${id}/`;
      const key = `${prefix}${win}/${randomUUID()}`;
      await store.set(key, '1');
      mine.push(key);
      const { blobs } = await store.list({ prefix });
      const current = blobs.filter(b => b.key.startsWith(`${prefix}${win}/`));
      await Promise.all(blobs.filter(b => !b.key.startsWith(`${prefix}${win}/`)).map(b => store.delete(b.key)));
      if (current.length > limit) {
        await Promise.all(mine.map(k => store.delete(k)));       // a refused request does not count
        return false;
      }
    }
    return true;
  } catch (e) {
    console.error('[pilot-assessment] rate limit unavailable:', e && e.name);
    return true;
  }
}
export const spans = { HOUR, DAY };

// ---- aggregate statistics ----------------------------------------------------------------------------------------
// One entry per count, with a random name. The admin view counts entries by prefix.

export function completionKeys(m, answers, Q) {
  const keys = ['done'];
  const r = m.result;
  // the overall score is the mean of 16 answers (0-4); kept as their sum, 0-64, so the mean is exact
  keys.push(r.overall === null ? 'overall/na' : `overall/${Math.round(r.overall * 64 / 100)}`);
  for (const s of r.scores) {
    keys.push(s.score === null ? `dom/${s.key}/na` : `dom/${s.key}/${Math.round(s.score * 8 / 100)}`);
    if (Number.isInteger(s.confidence)) keys.push(`conf/${s.key}/${s.confidence / 25}`);
    if (s.score !== null && Math.abs(s.confidence - s.score) >= 30) keys.push(`gap/${s.key}`);
  }
  for (const s of r.strengths) keys.push(`strength/${s.key}`);
  for (const s of r.priorities) keys.push(`priority/${s.key}`);
  keys.push(r.dominant.length === 0 ? 'dominant/none' : r.dominant.length === 1 ? 'dominant/one' : 'dominant/two');
  for (const k of r.dominant) keys.push(`style/${k}`);
  for (const q of Q) {
    if (q.section !== 'profile' || !(q.id in answers)) continue;
    keys.push(`p/${q.id}/n`);
    const v = answers[q.id];
    for (const i of (Array.isArray(v) ? v : [v])) keys.push(`p/${q.id}/${i}`);
  }
  return keys;
}

export async function count(store, keys) {
  const all = keys.map(k => `c/${k}/${randomUUID()}`);
  for (let i = 0; i < all.length; i += 25) await Promise.all(all.slice(i, i + 25).map(k => store.set(k, '1')));
}

export async function counts(store) {
  const { blobs } = await store.list({ prefix: 'c/' });
  const out = {};
  for (const b of blobs) {
    const name = b.key.slice(2, b.key.lastIndexOf('/'));
    out[name] = (out[name] || 0) + 1;
  }
  return out;
}

// ---- the report's send record --------------------------------------------------------------------------------------
export const RECORD_DAYS = 7;
export async function cleanup(store, now = Date.now()) {
  try {
    const { blobs } = await store.list({ prefix: 'sub/' });
    for (const b of blobs) {
      const rec = await store.get(b.key, { type: 'json' }).catch(() => null);
      if (!rec || !rec.at || now - rec.at > RECORD_DAYS * DAY) await store.delete(b.key);
    }
    const rate = await store.list({ prefix: 'rate/' });
    const old = rate.blobs.filter(b => {
      const parts = b.key.split('/');                          // rate/kind/id/window/uuid
      const span = ['ip', 'check', 'register', 'open', 'feedback', 'remove'].includes(parts[1]) ? HOUR : DAY;
      return (Number(parts[3]) + 2) * span < now;
    });
    await Promise.all(old.map(b => store.delete(b.key)));
  } catch (e) {
    console.error('[pilot-assessment] cleanup failed:', e && e.name);
  }
}

// ---- 21/12/2026: personal links, Brevo, and the feedback emails ------------------------------------------------------

export const SENDER = { name: 'דוד פרנק | הכול בידיים', email: 'info@hakol-bayadaim.co.il' };
export const REPLY_TO = { email: 'hakolbayadaim@gmail.com' };
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

// One email through Brevo. Returns 'sent', 'test_mode' (the allowlist is set and leaves this address out),
// 'no_key' or 'failed'. Only the HTTP status is ever logged.
export async function brevoSend({ to, subject, html, text, tag }) {
  const allow = allowlist();
  if (allow.length && !allow.includes(to)) return 'test_mode';
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) { console.error('[pilot-assessment] BREVO_API_KEY is not set'); return 'no_key'; }
  let status = 0;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(BREVO_URL, {
        method: 'POST',
        headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ sender: SENDER, replyTo: REPLY_TO, to: [{ email: to }], subject, htmlContent: html, textContent: text, tags: [tag] }),
        signal: ctl.signal,
      });
      status = r.status;
    } finally { clearTimeout(timer); }
  } catch (e) { console.error('[pilot-assessment] Brevo unreachable:', e && e.name); }
  if (status >= 200 && status < 300) return 'sent';
  if (status) console.error('[pilot-assessment] Brevo answered', status);
  return 'failed';
}

// A personal link holds a random token. The participant's record keeps it, and "t/<one-way code>" points to the record.
export const TOKEN = /^[0-9a-f]{48}$/;
export const newToken = () => randomBytes(24).toString('hex');
export const tokenKey = (token) => `t/${oneWay('token|' + token)}`;
// The addresses in the emails (27/12/2026: /clinic-index instead of /pilot/assessment; old links are redirected).
export const PAGE = '/clinic-index';
export const links = (site, token) => ({
  questionnaire: `${site}${PAGE}?t=${token}`,
  feedback: `${site}${PAGE}/feedback?t=${token}`,
  remove: `${site}${PAGE}/remove?t=${token}`,
});
export async function personByToken(store, token) {
  if (!TOKEN.test(String(token || ''))) return null;
  try {
    const ref = await store.get(tokenKey(token), { type: 'json' });
    if (!ref || !ref.key) return null;
    const rec = await store.get(ref.key, { type: 'json' });
    return rec && rec.token === token ? { key: ref.key, rec } : null;
  } catch { return null; }
}

// ---- when the feedback email and the reminder go out ----
// The feedback email: about FEEDBACK_AFTER_HOURS after the report, on the same day in Israel. A report sent late in the
// day gets it by FEEDBACK_LATEST_HOUR, or half an hour after the report if that is later still.
// The reminder: a day after the feedback email, once, only if no feedback came. Nothing after that.
export const FEEDBACK_AFTER_HOURS = 3;
export const FEEDBACK_LATEST_HOUR = 21;
export const REMINDER_AFTER_HOURS = 24;
const TZ = 'Asia/Jerusalem';
function israelOffsetMs(t) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return { offset: asUtc - Math.floor(t / 1000) * 1000, y: +p.year, m: +p.month, d: +p.day };
}
export function feedbackDueAt(reportAt) {
  const { offset, y, m, d } = israelOffsetMs(reportAt);
  const latest = Date.UTC(y, m - 1, d, FEEDBACK_LATEST_HOUR, 0, 0) - offset;
  return Math.min(reportAt + FEEDBACK_AFTER_HOURS * HOUR, Math.max(latest, reportAt + 30 * 60 * 1000));
}
// what is due for one participant now: 'feedback', 'reminder' or null
export function followupDue(rec, now = Date.now()) {
  if (!rec || rec.report !== 'sent' || !rec.reportAt || rec.feedbackAt) return null;
  // 27/12/2026: the feedback questionnaire became optional. Sign-ups from before kept no flag, and all of them had agreed.
  if (rec.feedbackConsent === false) return null;
  if (!rec.feedbackMail) return now >= feedbackDueAt(Date.parse(rec.reportAt)) ? 'feedback' : null;
  if (rec.feedbackMail === 'sent' && !rec.reminderMail && rec.feedbackMailAt && now >= Date.parse(rec.feedbackMailAt) + REMINDER_AFTER_HOURS * HOUR) return 'reminder';
  return null;
}
