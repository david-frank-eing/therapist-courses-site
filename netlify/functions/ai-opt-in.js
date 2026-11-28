// ai-opt-in.js
// Netlify function: a signed-in user ticked "I agree to receive updates" (25/11/2026). Who it is comes only from
// Supabase JWT; the database function ai_marketing_opt_in records it. The version of the wording is fixed here;
// the source is one of the two places that show the box (the assistant, or the gift guide).
//
// POST body:  { consent: true, source?: "bot" | "guide" }
// Header:     Authorization: Bearer <supabase jwt>

const CONSENT_SOURCE = 'bot';
const SOURCES = ['bot', 'guide'];
const CONSENT_VERSION = 'v1-2026-11';   // change together with the wording shown next to the checkbox

const json = (statusCode, obj) => ({ statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(obj) });

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'שיטה לא נתמכת' });
  const raw = event.body || '';
  if (raw.length > 200) return json(413, { error: 'הבקשה גדולה מדי' });
  let body;
  try { body = JSON.parse(raw); } catch { return json(400, { error: 'הבקשה לא תקינה' }); }
  if (!body || body.consent !== true) return json(400, { error: 'צריך לסמן את תיבת האישור' });

  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) { console.error('[ai-opt-in] Missing Supabase env vars'); return json(500, { error: 'משהו השתבש, נסו שוב בעוד רגע' }); }

  try {
    const h = event.headers || {};
    const jwt = String(h.authorization || h.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    let userId = null;
    if (jwt) {
      const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: 'Bearer ' + jwt } });
      if (r.ok) { const u = await r.json(); if (u && typeof u.id === 'string' && /^[0-9a-f-]{36}$/i.test(u.id)) userId = u.id; }
    }
    if (!userId) return json(401, { error: 'כדי להשתמש בעוזר העסקי צריך להירשם. זה לוקח דקה.', code: 'not_registered' });

    const r = await fetch(`${url}/rest/v1/rpc/ai_marketing_opt_in`, {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_user_id: userId, p_source: SOURCES.includes(body.source) ? body.source : CONSENT_SOURCE, p_consent_version: CONSENT_VERSION }),
    });
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      console.error('[ai-opt-in] rpc failed:', r.status, String((e && e.message) || '').slice(0, 200));
      return json(500, { error: 'לא הצלחנו לשמור את האישור. נסו שוב', code: 'opt_in_failed' });
    }
    return json(200, { ok: true });
  } catch (err) {
    console.error('[ai-opt-in] failed:', err && err.message);
    return json(500, { error: 'לא הצלחנו לשמור את האישור. נסו שוב', code: 'opt_in_failed' });
  }
};

exports.CONSENT = { CONSENT_SOURCE, CONSENT_VERSION };
