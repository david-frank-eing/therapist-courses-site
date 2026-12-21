// POST /api/board/notify {id}: the page calls it after a listing is sent for approval (new, or changed by its owner).
// Sends the admin one Telegram message per waiting version of the listing (notified_at marks it), with a link to the
// admin's listings tab. Anyone may call it: it only reads the listing and tells the admin; it changes nothing else.
import { json, sameOrigin, getListing, patchListing, telegram, siteOrigin, allow, clientIp } from '../lib/board.mjs';

export const config = { path: '/api/board/notify' };

export default async function handler(req, context) {
  if (req.method !== 'POST') return json(405, { ok: false });
  if (!sameOrigin(req)) return json(403, { ok: false });
  const body = await req.json().catch(() => ({}));
  try {
    if (!(await allow('notify|' + clientIp(req, context), 30))) return json(429, { ok: false });
    const l = await getListing(body && body.id);
    if (!l || l.status !== 'pending' || l.notified_at) return json(200, { ok: true, sent: false });
    // only a listing sent in the last hour (an old one waits in the admin's list anyway)
    if (Date.now() - Date.parse(l.updated_at) > 3600 * 1000) return json(200, { ok: true, sent: false });
    await patchListing(l.id, { notified_at: new Date().toISOString() });
    const where = [l.price, l.city].filter(Boolean).join(' · ');
    const text = `📋 מודעה חדשה בלוח מחכה לאישור\n${l.title}` + (where ? `\n${where}` : '')
      + `\n${String(l.description || '').slice(0, 300)}`
      + `\n\nלאישור: ${siteOrigin(req)}/admin?tab=listings`;
    const sent = await telegram(text);
    return json(200, { ok: true, sent });
  } catch (e) {
    console.error('[board-notify] failed:', e && e.message);
    return json(500, { ok: false });
  }
}
