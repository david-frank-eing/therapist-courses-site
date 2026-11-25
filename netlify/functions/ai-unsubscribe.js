// ai-unsubscribe.js
// Netlify function behind the unsubscribe link (25/11/2026):  /.netlify/functions/ai-unsubscribe?token=<uuid>
// The token is profiles.marketing_unsubscribe_token. Opening the link (GET) only shows a button, so mail scanners
// that open links do not remove people by mistake; pressing it (POST) calls ai_marketing_unsubscribe.

const CONTACT = 'hakolbayadaim@gmail.com';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const page = (statusCode, title, extra = '') => ({
  statusCode,
  headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',     // the token is in the address
    'X-Robots-Tag': 'noindex, nofollow',
  },
  body: `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>רשימת העדכונים | הכול בידיים</title>
<style>
  body { margin: 0; font-family: Heebo, Arial, sans-serif; background: #faf8f5; color: #222; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 16px; }
  main { background: #fff; border: 1px solid #e8e2da; border-top: 4px solid #e8792b; border-radius: 12px; padding: 32px 24px; max-width: 420px; width: 100%; text-align: center; }
  h1 { font-size: 1.35rem; margin: 0 0 16px; }
  button { font: inherit; font-weight: 700; background: #e8792b; color: #fff; border: 0; border-radius: 8px; padding: 12px 28px; cursor: pointer; }
  a { color: #b45309; }
</style>
</head>
<body><main><h1>${title}</h1>${extra}</main></body>
</html>`,
});

const help = `<p>אפשר לכתוב אלינו: <a href="mailto:${CONTACT}">${CONTACT}</a></p>`;
const badLink = () => page(400, 'קישור ההסרה לא תקין.', help);

exports.handler = async (event) => {
  const method = event.httpMethod;
  if (method !== 'GET' && method !== 'POST') return page(405, 'שיטה לא נתמכת.');
  let token = String((event.queryStringParameters || {}).token || '');
  if (!token && method === 'POST') {
    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : String(event.body || '');
    if (raw.length <= 500) token = new URLSearchParams(raw).get('token') || '';
  }
  if (!UUID.test(token)) return badLink();

  if (method === 'GET') {
    return page(200, 'להסיר אותך מרשימת העדכונים?',
      `<form method="post" action="/.netlify/functions/ai-unsubscribe?token=${token}"><button type="submit">הסר אותי</button></form>`);
  }

  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  const failed = () => page(500, 'לא הצלחנו להסיר אותך כרגע. נסו שוב בעוד רגע.', help);
  if (!url || !key) { console.error('[ai-unsubscribe] Missing Supabase env vars'); return failed(); }
  try {
    const r = await fetch(`${url}/rest/v1/rpc/ai_marketing_unsubscribe`, {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token }),
    });
    if (!r.ok) { console.error('[ai-unsubscribe] rpc HTTP', r.status); return failed(); }
    const removed = await r.json();
    if (removed === true) return page(200, 'הוסרת מרשימת העדכונים.');
    return page(200, 'לא מצאנו רישום להסרה. ייתכן שכבר הוסרת.', help);
  } catch (err) {
    console.error('[ai-unsubscribe] failed:', err && err.message);
    return failed();
  }
};
