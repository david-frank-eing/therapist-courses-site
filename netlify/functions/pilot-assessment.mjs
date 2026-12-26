// /api/pilot/assessment: the server side of the "מדד הקליניקה שלי" pilot (/pilot/assessment, 20-21/12/2026).
//
// The flow David approved on 21/12/2026:
//   1. the explainer page's form → 'register': saves the participant (first name, email, both consents) and emails a
//      personal link to the questionnaire (/pilot/assessment?t=<token>).
//   2. the questionnaire opens only from that link → 'open' checks the token.
//   3. at the end → 'send': the report goes to the address the participant signed up with (never one from the browser).
//   4. the same day, the feedback email; the next day, one reminder if no feedback came
//      (netlify/functions/pilot-assessment-followups.mjs, a scheduled function).
//   5. the feedback page (/pilot/feedback?t=<token>) → 'feedback_open' and 'feedback'.
//
// POST { action: 'check', invite }                              → may this invite code start? (kept for old pages)
// POST { action: 'register', invite, name, email, consent: true, feedbackConsent: true }
// POST { action: 'open', token }                                → { name }
// POST { action: 'send', id, token, answers }
//      → checks every answer against the questionnaire, recomputes the report HERE (never trusts a score or HTML from the
//        browser), counts the completion in the aggregate statistics once, and emails the report through Brevo.
// POST { action: 'feedback_open', token }                       → { name, done }
// POST { action: 'feedback', token, answers }
// POST { action: 'remove_open', token } → { name } ; POST { action: 'remove', token } → the record and its link are deleted
//      (27/12/2026: everyone can leave the list at any moment, from the link at the bottom of every email).
// The Brevo key (BREVO_API_KEY) lives only in Netlify's environment. Nobody is added to any Brevo list or contact.
// Environment: BREVO_API_KEY (required for email), PILOT_ASSESSMENT_INVITES (optional: comma-separated invite codes; when
// set, only the explainer page with ?k=<code> can sign people up), PILOT_ASSESSMENT_EMAIL_ALLOWLIST (optional: while set,
// email only to these addresses, for testing before the pilot opens).
import { Q } from '../../src/clinic-index/content.js';
import { validateAnswers } from '../../src/clinic-index/scoring.js';
import { buildReport, textReport, emailHtml, EMAIL_SUBJECT, cleanName } from '../../src/clinic-index/report.js';
import { CONSENT_VERSION, FEEDBACK_NOTE, FOLLOW, REMOVE_TEXT } from '../../src/clinic-index/flow.js';
import { validateFeedback, shortEmail, LINK_EMAIL, LINK_EMAIL_NO_FEEDBACK } from '../../src/clinic-index/feedback.js';
import {
  json, refuse, sameOrigin, UUID, cleanEmail, oneWay, inviteOk, allowed, spans, LIMITS,
  opsStore, statsStore, participantsStore, completionKeys, count, cleanup, RECORD_DAYS,
  brevoSend, newToken, tokenKey, personByToken, SENDER, REPLY_TO, links,
} from '../lib/pilot-assessment.mjs';

export { SENDER, REPLY_TO };
export const config = { path: '/api/pilot/assessment' };

const MAX_BODY = 16000;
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

  const ops = opsStore(context);
  const ipCode = context && context.ip ? oneWay('ip|' + context.ip) : 'unknown';
  const people = participantsStore(context);

  // signing up needs the invite code when codes are set; everything after it needs the personal link
  if (body.action === 'check' || body.action === 'register') {
    if (!inviteOk(body.invite)) return refuse('invite');
    if (body.action === 'register') return register(body, req, context, ops, people, ipCode);
    if (!(await allowed(ops, [{ kind: 'check', id: ipCode, limit: LIMITS.checksPerHour, span: spans.HOUR }]))) return refuse('rate_limited');
    return json(200, { ok: true });
  }

  if (body.action === 'open' || body.action === 'feedback_open') {
    if (!(await allowed(ops, [{ kind: 'open', id: ipCode, limit: LIMITS.opensPerHour, span: spans.HOUR }]))) return refuse('rate_limited');
    const who = await personByToken(people, body.token);
    if (!who) return refuse('bad_link');
    return json(200, body.action === 'open'
      ? { ok: true, name: who.rec.name, feedback: who.rec.feedbackConsent !== false }
      : { ok: true, name: who.rec.name, done: !!who.rec.feedbackAt });
  }

  if (body.action === 'remove_open' || body.action === 'remove') {
    if (!(await allowed(ops, [{ kind: 'remove', id: ipCode, limit: LIMITS.removesPerHour, span: spans.HOUR }]))) return refuse('rate_limited');
    const who = await personByToken(people, body.token);
    if (!who) return body.action === 'remove' ? json(200, { ok: true, gone: true }) : refuse('bad_link');
    if (body.action === 'remove_open') return json(200, { ok: true, name: who.rec.name });
    try {
      await people.delete(tokenKey(who.rec.token));
      await people.delete(who.key);
    } catch (e) { console.error('[pilot-assessment] remove failed:', e && e.name); return refuse('error'); }
    await count(statsStore(context), ['removed']).catch(() => {});
    return json(200, { ok: true });
  }

  if (body.action === 'feedback') {
    const v = validateFeedback(body.answers);
    if (!v.ok) return refuse('bad_feedback');
    if (!(await allowed(ops, [{ kind: 'feedback', id: ipCode, limit: LIMITS.feedbackPerHour, span: spans.HOUR }]))) return refuse('rate_limited');
    const who = await personByToken(people, body.token);
    if (!who) return refuse('bad_link');
    const first = !who.rec.feedbackAt;
    try { await people.setJSON(who.key, { ...who.rec, feedback: v.answers, feedbackAt: new Date().toISOString() }); }
    catch (e) { console.error('[pilot-assessment] feedback store failed:', e && e.name); return refuse('error'); }
    if (first) await count(statsStore(context), ['feedback']).catch(() => {});
    return json(200, { ok: true });
  }

  if (body.action !== 'send') return refuse('bad_request');

  // ---- check everything first ----
  const id = String(body.id || '');
  if (!UUID.test(id)) return refuse('bad_request');
  const v = validateAnswers(body.answers);
  if (!v.ok) return refuse('missing_answers');
  const who = await personByToken(people, body.token);
  if (!who) return refuse('bad_link');
  const person = who.rec;
  const email = person.email;
  const model = buildReport(v.answers, person.name);   // the name is reduced to letters only, or dropped
  const emailCode = oneWay('email|' + email);
  const mark = async (status) => {
    const t = new Date().toISOString();
    let cur = person;
    try { cur = (await people.get(who.key, { type: 'json' })) || person; } catch { cur = person; }
    await safeSet(people, who.key, { ...cur, completedAt: cur.completedAt || t, report: status, reportAt: t });
  };

  // ---- one report, one send: the record of this id ----
  const key = `sub/${id}`;
  const now = Date.now();
  let rec = null;
  try { rec = await ops.get(key, { type: 'json' }); } catch { rec = null; }
  if (rec && now - rec.at > RECORD_DAYS * 24 * 3600 * 1000) rec = null;
  if (rec) {
    if (rec.email !== emailCode) return refuse('bad_request');                 // the same report goes to one address only
    if (rec.status === 'sent') return json(200, { ok: true, emailed: true, already: true });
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
  const result = await brevoSend({ to: email, ...reportEmail(model, { feedback: person.feedbackConsent !== false, removeUrl: links(siteOrigin(req), person.token).remove }), tag: 'clinic-index-pilot' });
  if (result === 'test_mode') {
    await safeSet(ops, key, { ...rec, status: 'test_mode', updated: Date.now() });
    await mark('test_mode');
    await count(stats, ['mail/test_mode']).catch(() => {});
    return json(200, { ok: true, emailed: false, testMode: true });
  }
  if (result === 'sent') {
    await safeSet(ops, key, { ...rec, status: 'sent', updated: Date.now() });
    await mark('sent');
    await count(stats, ['mail/sent']).catch(() => {});
    return json(200, { ok: true, emailed: true });
  }
  await safeSet(ops, key, { ...rec, status: 'failed', updated: Date.now() });
  await mark('failed');
  await count(stats, ['mail/failed']).catch(() => {});
  if (result === 'no_key') return refuse('email_unavailable');
  return refuse('email_failed', { retry: rec.tries < LIMITS.triesPerReport });
}

export function reportEmail(model, opts = {}) {
  const { feedback = false, removeUrl = '' } = opts;
  const text = textReport(model) + (feedback ? '\n' + FEEDBACK_NOTE + '\n' : '')
    + '\n' + FOLLOW.title + '\n' + FOLLOW.links.map(l => l.label + (l.key === 'email' ? '' : ': ' + l.url)).join('\n') + '\n'
    + (removeUrl ? '\n' + REMOVE_TEXT + ': ' + removeUrl + '\n' : '');
  return { subject: EMAIL_SUBJECT, html: emailHtml(model, { feedback, removeUrl }), text };
}

// The address a link points to: the site (or preview) this request came to, which sameOrigin already checked.
const siteOrigin = (req) => new URL(req.url).origin;

// The entry form. One record per email address (under its one-way code), holding what the form says it keeps, and a
// personal link. Signing up again with the same address keeps the same link and sends it again (up to 3 a day).
async function register(body, req, context, ops, people, ipCode) {
  if (body.consent !== true) return refuse('no_consent');
  const email = cleanEmail(body.email);
  if (!email) return refuse('bad_email');
  const name = cleanName(body.name);
  if (!name) return refuse('bad_name');
  const emailCode = oneWay('email|' + email);
  if (!(await allowed(ops, [
    { kind: 'register', id: ipCode, limit: LIMITS.registersPerHour, span: spans.HOUR },
    { kind: 'link', id: emailCode, limit: LIMITS.linksPerDay, span: spans.DAY },
  ]))) return refuse('rate_limited');
  const key = `p/${emailCode}`;
  let old = null;
  try { old = await people.get(key, { type: 'json' }); } catch { old = null; }
  const now = new Date().toISOString();
  const token = old && old.token ? old.token : newToken();
  const rec = {
    ...(old || {}),
    name, email, token,
    registeredAt: old ? old.registeredAt : now,
    consentAt: now, consentVersion: CONSENT_VERSION,
    feedbackConsent: body.feedbackConsent === true,      // optional since 27/12/2026
    completedAt: old ? old.completedAt || null : null,
    report: old ? old.report || null : null, reportAt: old ? old.reportAt || null : null,
  };
  try {
    await people.setJSON(key, rec);
    await people.setJSON(tokenKey(token), { key });
  } catch (e) {
    console.error('[pilot-assessment] participant store failed:', e && e.name);
    return refuse('error');
  }
  if (!old) { try { await count(statsStore(context), ['start']); } catch (e) { console.error('[pilot-assessment] count failed:', e && e.name); } }

  const to = links(siteOrigin(req), token);
  const mail = shortEmail(rec.feedbackConsent ? LINK_EMAIL : LINK_EMAIL_NO_FEEDBACK, name, to.questionnaire, to.remove);
  const result = await brevoSend({ to: email, subject: mail.subject, html: mail.html, text: mail.text, tag: 'clinic-index-link' });
  await safeSet(people, key, { ...rec, linkMail: result, linkMailAt: new Date().toISOString() });
  if (result === 'sent') return json(200, { ok: true, emailed: true });
  if (result === 'test_mode') return json(200, { ok: true, emailed: false, testMode: true });
  if (result === 'no_key') return refuse('email_unavailable');
  return refuse('link_failed');
}

async function safeSet(store, key, value) {
  try { await store.setJSON(key, value); } catch (e) { console.error('[pilot-assessment] store failed:', e && e.name); }
}
