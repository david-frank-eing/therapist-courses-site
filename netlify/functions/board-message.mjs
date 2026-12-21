// POST /api/board/message, from a listing's page:
//   {kind:"message", id, name, reply, message, website} → an email to the owner (the address the site never shows);
//   {kind:"report", id, message}                           → a Telegram message to the admin.
// Only for a listing that is on the board now. Limits: 5 messages and 5 reports an hour per network address,
// 20 messages an hour per listing. "website" is a hidden field people leave empty (a bot that fills it gets "ok").
import {
  json, sameOrigin, validateMessage, getListing, isLive, ownerEmail, sendMail, mailHtml, telegram, siteOrigin, allow, clientIp,
} from '../lib/board.mjs';

export const config = { path: '/api/board/message' };

export default async function handler(req, context) {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'שיטה לא נתמכת' });
  if (!sameOrigin(req)) return json(403, { ok: false, error: 'הבקשה לא תקינה' });
  const raw = await req.text().catch(() => '');
  if (raw.length > 6000) return json(413, { ok: false, error: 'ההודעה ארוכה מדי' });
  let body;
  try { body = JSON.parse(raw); } catch { return json(400, { ok: false, error: 'הבקשה לא תקינה' }); }
  if (body && typeof body === 'object' && String(body.website || '').trim() !== '') return json(200, { ok: true });

  const v = validateMessage(body);
  if (!v.ok) return json(400, { ok: false, error: v.error });
  const m = v.msg;
  const site = siteOrigin(req);

  try {
    const ip = clientIp(req, context);
    if (!(await allow(`${m.kind}|ip|${ip}`, 5))) {
      return json(429, { ok: false, error: 'נשלחו מכאן כמה הודעות בשעה האחרונה. נסו שוב מאוחר יותר.' });
    }
    const l = await getListing(m.id);
    if (!isLive(l)) return json(404, { ok: false, error: 'המודעה כבר לא בלוח' });

    if (m.kind === 'report') {
      await telegram(`🚩 דיווח על מודעה בלוח\n${l.title}\n${site}/board/${l.id}\n\nמה כתבו: ${m.message}\n\nלניהול: ${site}/admin?tab=listings`);
      return json(200, { ok: true });
    }

    if (!(await allow(`message|listing|${l.id}`, 20))) {
      return json(429, { ok: false, error: 'המפרסם קיבל הרבה הודעות בשעה האחרונה. נסו שוב מאוחר יותר.' });
    }
    const to = await ownerEmail(l);
    if (!to) {
      console.error('[board-message] no address for listing', l.id);
      return json(500, { ok: false, error: 'לא הצלחנו להעביר את ההודעה. נסו שוב מאוחר יותר.' });
    }
    const paragraphs = [
      'שלום,',
      `התקבלה פנייה על המודעה שלך "${l.title}" בלוח המודעות של הכול בידיים:`,
      m.message,
      `מאת: ${m.name}\nלחזרה: ${m.reply}`,
      m.replyEmail
        ? 'אפשר לענות ישירות למייל הזה, והתשובה תגיע לפונה.'
        : 'כדי לענות, אפשר להתקשר או לשלוח וואטסאפ למספר שהפונה השאיר.',
      'כתובת המייל שלך לא נמסרה לפונה. אם ההודעה נראית כמו ספאם, אפשר להתעלם ממנה.',
    ];
    const result = await sendMail({
      to,
      subject: `פנייה על המודעה שלך: ${l.title}`,
      html: mailHtml(paragraphs, { href: `${site}/board/${l.id}`, label: 'למודעה' }),
      text: paragraphs.join('\n\n'),
      replyTo: m.replyEmail ? { email: m.replyEmail, name: m.name } : undefined,
      tag: 'board-message',
    });
    if (result !== 'sent' && result !== 'test_mode') {
      return json(502, { ok: false, error: 'לא הצלחנו להעביר את ההודעה. נסו שוב בעוד רגע.' });
    }
    return json(200, { ok: true });
  } catch (e) {
    console.error('[board-message] failed:', e && e.message);
    return json(500, { ok: false, error: 'משהו השתבש. נסו שוב בעוד רגע.' });
  }
}
