// /api/pilot/assessment/participants: the participants list of the "מדד הקליניקה שלי" pilot (21/12/2026), for the
// site's admin only (ADMIN_EMAIL, checked here on the server).
// GET                      → every participant who filled the entry form: name, email, consents, sign-up time, whether
//                            they finished, what happened to each email, and their feedback answers. No questionnaire
//                            answers and no report.
// DELETE { id }            → removes one participant (for a request to be deleted).
// Records older than KEEP_DAYS are deleted on the way, as the privacy policy says.
import { json, refuse, sameOrigin, participantsStore, isAdmin, tokenKey } from '../lib/pilot-assessment.mjs';
import { feedbackLines } from '../../src/clinic-index/feedback.js';

export const config = { path: '/api/pilot/assessment/participants' };
export const KEEP_DAYS = 365;
const ID = /^[0-9a-f]{32}$/;

export default async function handler(req, context) {
  if (req.method !== 'GET' && req.method !== 'DELETE') return refuse('method');
  if (req.method === 'DELETE' && !sameOrigin(req)) return refuse('forbidden');
  const who = await isAdmin(req);
  if (who !== 'ok') return refuse(who);
  const store = participantsStore(context);
  try {
    if (req.method === 'DELETE') {
      const body = await req.json().catch(() => ({}));
      const id = String((body && body.id) || '');
      if (!ID.test(id)) return refuse('bad_request');
      const rec = await store.get(`p/${id}`, { type: 'json' }).catch(() => null);
      if (!rec) return refuse('not_found');
      await store.delete(`p/${id}`);
      if (rec.token) await store.delete(tokenKey(rec.token)).catch(() => {});
      return json(200, { ok: true });
    }
    return json(200, { ok: true, participants: await list(store) });
  } catch (e) {
    console.error('[pilot-assessment] participants failed:', e && e.name);
    return refuse('error');
  }
}

export async function list(store, now = Date.now()) {
  const { blobs } = await store.list({ prefix: 'p/' });
  const out = [];
  for (const b of blobs) {
    const rec = await store.get(b.key, { type: 'json' }).catch(() => null);
    if (!rec) continue;
    if (rec.registeredAt && now - Date.parse(rec.registeredAt) > KEEP_DAYS * 864e5) {
      await store.delete(b.key).catch(() => {});
      if (rec.token) await store.delete(tokenKey(rec.token)).catch(() => {});
      continue;
    }
    out.push({
      id: b.key.slice(2),
      name: rec.name || '', email: rec.email || '',
      registeredAt: rec.registeredAt || null, consentAt: rec.consentAt || null, consentVersion: rec.consentVersion || null,
      completedAt: rec.completedAt || null, report: rec.report || null,
      linkMail: rec.linkMail || null,
      feedbackMail: rec.feedbackMail || null, feedbackMailAt: rec.feedbackMailAt || null,
      reminderMail: rec.reminderMail || null, reminderMailAt: rec.reminderMailAt || null,
      feedbackAt: rec.feedbackAt || null, feedback: rec.feedback ? feedbackLines(rec.feedback) : [],
      answers: rec.feedback || null,   // the raw answers, for the summary of all the feedback (summarizeFeedback)
    });
  }
  out.sort((a, b) => String(b.registeredAt).localeCompare(String(a.registeredAt)));
  return out;
}
