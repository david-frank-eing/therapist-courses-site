// POST /api/board/decision {id}, admin only: after the admin approved or rejected a listing (the page changed its
// status), tells the owner by email: approved → the link to the listing for sharing; rejected → the reason.
import { json, sameOrigin, isAdmin, getListing, ownerEmail, sendMail, mailHtml, siteOrigin } from '../lib/board.mjs';

export const config = { path: '/api/board/decision' };

export default async function handler(req) {
  if (req.method !== 'POST') return json(405, { ok: false });
  if (!sameOrigin(req)) return json(403, { ok: false });
  if (!(await isAdmin(req))) return json(403, { ok: false, error: 'not_admin' });
  const body = await req.json().catch(() => ({}));
  try {
    const l = await getListing(body && body.id);
    if (!l || (l.status !== 'approved' && l.status !== 'rejected')) return json(404, { ok: false });
    const to = await ownerEmail(l);
    if (!to) return json(200, { ok: false, mail: 'no_address' });
    const site = siteOrigin(req);
    const mail = l.status === 'approved'
      ? {
          subject: `המודעה שלך עלתה ללוח: ${l.title}`,
          paragraphs: [
            'שלום,',
            `המודעה "${l.title}" אושרה ועלתה ללוח המודעות של הכול בידיים. היא תישאר בלוח 60 יום, ואפשר לחדש אותה מ"המודעות שלי".`,
            'הנה הקישור למודעה, לשיתוף בוואטסאפ ובקבוצות:',
            `${site}/board/${l.id}`,
          ],
          button: { href: `${site}/board/${l.id}`, label: 'למודעה' },
        }
      : {
          subject: `המודעה שלך לא אושרה: ${l.title}`,
          paragraphs: [
            'שלום,',
            `המודעה "${l.title}" לא אושרה לפרסום בלוח.` + (l.reject_reason ? `\nהסיבה: ${l.reject_reason}` : ''),
            'אפשר לתקן אותה ב"המודעות שלי" ולשלוח שוב, והיא תחזור לאישור.',
          ],
          button: { href: `${site}/board/mine`, label: 'להמודעות שלי' },
        };
    const result = await sendMail({
      to,
      subject: mail.subject,
      html: mailHtml(mail.paragraphs, mail.button),
      text: mail.paragraphs.join('\n\n'),
      tag: 'board-decision',
    });
    return json(200, { ok: result === 'sent' || result === 'test_mode', mail: result });
  } catch (e) {
    console.error('[board-decision] failed:', e && e.message);
    return json(500, { ok: false });
  }
}
