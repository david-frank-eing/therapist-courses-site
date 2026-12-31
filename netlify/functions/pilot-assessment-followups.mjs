// The "מדד הקליניקה שלי" pilot's follow-up emails (21/12/2026), a Netlify scheduled function that runs every 15 minutes
// (the schedule is in netlify.toml, like the site's other scheduled functions).
// For each participant whose report was emailed:
//  - the feedback email, the same day as the report (about 3 hours after it, by 21:00 Israel time at the latest);
//  - one reminder a day later, only if no feedback came. Nothing is sent after that.
// When is due: followupDue() in netlify/lib/pilot-assessment.mjs. The texts: src/clinic-index/feedback.js.
// Scheduled functions run only on the published production site, never on previews.
// Environment: URL (set by Netlify: the site's address, used in the link), BREVO_API_KEY, the allowlist as for the report,
// and PILOT_ASSESSMENT_FOLLOWUPS=off to stop these emails without a deploy of code.
import { shortEmail, FEEDBACK_EMAIL, REMINDER_EMAIL } from '../../src/clinic-index/feedback.js';
import { participantsStore, brevoSend, followupDue, links } from '../lib/pilot-assessment.mjs';

export const MAX_TRIES = 3;

export default async function handler(req, context) {
  const out = await sweep(participantsStore(context));
  return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

export async function sweep(store, now = Date.now()) {
  const done = { feedback: 0, reminder: 0, failed: 0, skipped: 0 };
  if (String(process.env.PILOT_ASSESSMENT_FOLLOWUPS || '').trim().toLowerCase() === 'off') return { ...done, off: true };
  const site = String(process.env.URL || '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(site)) { console.error('[pilot-assessment] followups: URL is not set'); return { ...done, noSite: true }; }
  let blobs = [];
  try { ({ blobs } = await store.list({ prefix: 'p/' })); } catch (e) { console.error('[pilot-assessment] followups list failed:', e && e.name); return done; }
  for (const b of blobs) {
    let rec = null;
    try { rec = await store.get(b.key, { type: 'json' }); } catch { rec = null; }
    const kind = followupDue(rec, now);
    if (!kind || !rec.token || !rec.email) continue;
    const field = kind === 'feedback' ? 'feedbackMail' : 'reminderMail';
    const tries = (rec[field + 'Tries'] || 0) + 1;
    // claim it before sending, so a run that overlaps this one cannot send it twice
    await store.setJSON(b.key, { ...rec, [field]: 'sending', [field + 'Tries']: tries });
    const to = links(site, rec.token);
    const mail = shortEmail(kind === 'feedback' ? FEEDBACK_EMAIL : REMINDER_EMAIL, rec.name, to.feedback, to.remove);
    const result = await brevoSend({ to: rec.email, subject: mail.subject, html: mail.html, text: mail.text, tag: 'clinic-index-' + kind });
    let cur = rec;
    try { cur = (await store.get(b.key, { type: 'json' })) || rec; } catch { cur = rec; }
    const t = new Date(now).toISOString();
    if (result === 'sent' || result === 'test_mode') {
      await store.setJSON(b.key, { ...cur, [field]: result, [field + 'At']: t });
      if (result === 'sent') done[kind]++; else done.skipped++;
    } else {
      // try again on the next run, up to MAX_TRIES; then give up on this email
      await store.setJSON(b.key, { ...cur, [field]: tries >= MAX_TRIES ? 'failed' : undefined, [field + 'At']: tries >= MAX_TRIES ? t : undefined });
      done.failed++;
    }
  }
  return done;
}
