// /api/pilot/assessment: the server side of the "מדד הקליניקה שלי" pilot page (/pilot/assessment, 20/12/2026).
// POST { action: 'check', invite }                         → may this link start the questionnaire?
// POST { action: 'register', invite, name, email, consent: true, feedbackConsent: true }   (21/12/2026)
//      → the entry form: saves the participant (first name, email, both consents, when) so David can ask for feedback
//        later. The questionnaire opens only after this. Answers and reports are still not stored.
// POST { action: 'send', id, invite, name, email, answers, consent: true }
//      → checks every answer against the questionnaire, recomputes the report HERE (never trusts a score or HTML from the
//        browser), counts the completion in the aggregate statistics once, and emails the report through Brevo's
//        transactional API. The Brevo key (BREVO_API_KEY) lives only in Netlify's environment and is never sent anywhere
//        but to Brevo. Nobody is added to any Brevo list or contact.
// Environment: BREVO_API_KEY (required for email), PILOT_ASSESSMENT_INVITES (optional: comma-separated invite codes; when
// set, only links with ?k=<code> work), PILOT_ASSESSMENT_EMAIL_ALLOWLIST (optional: while set, email only to these
// addresses, for testing before the pilot opens).
import { Q } from '../../src/clinic-index/content.js';
import { validateAnswers } from '../../src/clinic-index/scoring.js';
import { buildReport, textReport, emailHtml, EMAIL_SUBJECT } from '../../src/clinic-index/report.js';
import {
  json, refuse, sameOrigin, UUID, cleanEmail, oneWay, inviteOk, allowlist, allowed, spans, LIMITS,
  opsStore, statsStore, participantsStore, completionKeys, count, cleanup, RECORD_DAYS,
} from '../lib/pilot-assessment.mjs';
import { cleanName } from '../../src/clinic-index/report.js';
import { CONSENT_VERSION, FEEDBACK_NOTE } from '../../src/clinic-index/flow.js';

export const config = { path: '/api/pilot/assessment' };

export const SENDER = { name: 'דוד פרנק | הכול בידיים', email: 'info@hakol-bayadaim.co.il' };
export const REPLY_TO = { email: 'hakolbayadaim@gmail.com' };
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const MAX_BODY = 8000;
const SENDING_MS = 2 * 60 * 1000;   // a send that started less than this ago is still running

export default async function handler(req, context) {
  if (req.method !== 'POST') return refuse('method');
  if (!sameOrigin(req)) return refuse('forbidden');
  let body;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return refuse('too_large');
    body = JSON.parse(raw);
  } catch { return refuse('bad_request'); }
  if (!body || typeof body !== 'object') return refuse('bad_request');
  if (!inviteOk(body.invite)) return refuse('invite');

  const ops = opsStore(context);
  const ipCode = context && context.ip ? oneWay('ip|' + context.ip) : 'unknown';

  if (body.action === 'check') {
    if (!(await allowed(ops, [{ kind: 'check', id: ipCode, limit: LIMITS.checksPerHour, span: spans.HOUR }]))) return refuse('rate_limited');
    try { await count(statsStore(context), ['start']); } catch (e) { console.error('[pilot-assessment] count failed:', e && e.name); }
    return json(200, { ok: true });
  }
  if (body.action === 'register') return register(body, context, ops, ipCode);
  if (body.action !== 'send') return refuse('bad_request');

  // ---- check everything first ----
  const id = String(body.id || '');
  if (!UUID.test(id)) return refuse('bad_request');
  if (body.consent !== true) return refuse('no_consent');
  const email = cleanEmail(body.email);
  if (!email) return refuse('bad_email');
  const v = validateAnswers(body.answers);
  if (!v.ok) return refuse('missing_answers');
  const model = buildReport(v.answers, body.name);   // the name is reduced to letters only, or dropped
  const emailCode = oneWay('email|' + email);

  // ---- only participants who filled the entry form ----
  const people = participantsStore(context);
  let person = null;
  try { person = await people.get(`p/${emailCode}`, { type: 'json' }); } catch { person = null; }
  if (!person) return refuse('not_registered');
  const mark = async (status) => {
    const t = new Date().toISOString();
    await safeSet(people, `p/${emailCode}`, { ...person, completedAt: person.completedAt || t, report: status, reportAt: t });
  };

  // ---- one report, one send: the record of this id ----
  const key = `sub/${id}`;
  const now = Date.now();
  let rec = null;
  try { rec = await ops.get(key, { type: 'json' }); } catch { rec = null; }
  if (rec && now - rec.at > RECORD_DAYS * 24 * 3600 * 1000) rec = null;
  if (rec) {
    if (rec.email !== emailCode) return refuse('bad_request');                 // the same report goes to one address only
    if (rec.status === 'sent') { if (person.report !== 'sent') await mark('sent'); return json(200, { ok: true, emailed: true, already: true }); }
    if (rec.status === 'test_mode') return json(200, { ok: true, emailed: false, testMode: true });
    if (rec.status === 'sending' && now - rec.updated < SENDING_MS) return refuse('in_progress');
    if ((rec.tries || 0) >= LIMITS.triesPerReport) return refuse('too_many_tries');
  }

  const subjects = [
    { kind: 'ip', id: ipCode, limit: LIMITS.ipPerHour, span: spans.HOUR },
    { kind: 'email', id: emailCode, limit: LIMITS.emailPerDay, span: spans.DAY },
    { kind: 'all', id: 'all', limit: LIMITS.allPerDay, span: spans.DAY },
  ];
  if (!(await allowed(ops, subjects, now))) return refuse('rate_limited');

  rec = { at: rec ? rec.at : now, updated: now, email: emailCode, tries: (rec ? rec.tries || 0 : 0) + 1, counted: rec ? !!rec.counted : false, status: 'sending' };
  await safeSet(ops, key, rec);

  // the completion is counted once per report, whatever happens to the email
  if (!rec.counted) {
    try {
      await count(statsStore(context), completionKeys(model, v.answers, Q));
      rec.counted = true;
      await safeSet(ops, key, rec);
    } catch (e) { console.error('[pilot-assessment] statistics failed:', e && e.name); }
  }
  if (Math.random() < 0.05) await cleanup(ops, now);     // old records and rate entries go away now and then

  const stats = statsStore(context);
  const allow = allowlist();
  if (allow.length && !allow.includes(email)) {
    await safeSet(ops, key, { ...rec, status: 'test_mode', updated: Date.now() });
    await mark('test_mode');
    await count(stats, ['mail/test_mode']).catch(() => {});
    return json(200, { ok: true, emailed: false, testMode: true });
  }

  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) {
    console.error('[pilot-assessment] BREVO_API_KEY is not set');
    await safeSet(ops, key, { ...rec, status: 'failed', updated: Date.now() });
    await mark('failed');
    await count(stats, ['mail/failed']).catch(() => {});
    return refuse('email_unavailable');
  }

  let status = 0;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(BREVO_URL, {
        method: 'POST',
        headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(brevoPayload(email, model)),
        signal: ctl.signal,
      });
      status = r.status;
    } finally { clearTimeout(timer); }
  } catch (e) {
    status = 0;
    console.error('[pilot-assessment] Brevo unreachable:', e && e.name);
  }
  if (status >= 200 && status < 300) {
    await safeSet(ops, key, { ...rec, status: 'sent', updated: Date.now() });
    await mark('sent');
    await count(stats, ['mail/sent']).catch(() => {});
    return json(200, { ok: true, emailed: true });
  }
  if (status) console.error('[pilot-assessment] Brevo answered', status);   // the status only: never the body, the address or the report
  await safeSet(ops, key, { ...rec, status: 'failed', updated: Date.now() });
  await mark('failed');
  await count(stats, ['mail/failed']).catch(() => {});
  return refuse('email_failed', { retry: rec.tries < LIMITS.triesPerReport });
}

// The entry form. One record per email address (under its one-way code), holding what the form says it keeps.
// Signing up again with the same address updates the name and the consent time, and keeps the rest.
async function register(body, context, ops, ipCode) {
  if (body.consent !== true) return refuse('no_consent');
  if (body.feedbackConsent !== true) return refuse('no_feedback_consent');
  const email = cleanEmail(body.email);
  if (!email) return refuse('bad_email');
  const name = cleanName(body.name);
  if (!name) return refuse('bad_name');
  if (!(await allowed(ops, [{ kind: 'register', id: ipCode, limit: LIMITS.registersPerHour, span: spans.HOUR }]))) return refuse('rate_limited');
  const people = participantsStore(context);
  const key = `p/${oneWay('email|' + email)}`;
  let old = null;
  try { old = await people.get(key, { type: 'json' }); } catch { old = null; }
  const now = new Date().toISOString();
  const rec = {
    name, email,
    registeredAt: old ? old.registeredAt : now,
    consentAt: now, consentVersion: CONSENT_VERSION,
    completedAt: old ? old.completedAt || null : null,
    report: old ? old.report || null : null, reportAt: old ? old.reportAt || null : null,
  };
  try { await people.setJSON(key, rec); } catch (e) {
    console.error('[pilot-assessment] participant store failed:', e && e.name);
    return refuse('error');
  }
  if (!old) { try { await count(statsStore(context), ['start']); } catch (e) { console.error('[pilot-assessment] count failed:', e && e.name); } }
  return json(200, { ok: true });
}

export function brevoPayload(email, model) {
  return {
    sender: SENDER,
    replyTo: REPLY_TO,
    to: [{ email }],
    subject: EMAIL_SUBJECT,
    htmlContent: emailHtml(model),
    textContent: textReport(model) + '\n' + FEEDBACK_NOTE + '\n',
    tags: ['clinic-index-pilot'],
  };
}

async function safeSet(store, key, value) {
  try { await store.setJSON(key, value); } catch (e) { console.error('[pilot-assessment] store failed:', e && e.name); }
}
