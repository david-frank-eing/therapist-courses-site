// /api/guide/complete: the person said the PDF was saved ("שמרתי, סיימתי"), so the guide is closed in the database.
// POST body: { run_id }   Header: Authorization: Bearer <supabase jwt>
import { json, refuse, rpc, sameOrigin, sbEnv, userIdOf } from '../lib/guide-common.mjs';

export const config = { path: '/api/guide/complete' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req) {
  if (req.method !== 'POST') return refuse('method');
  if (!sameOrigin(req)) return refuse('forbidden');
  const env = sbEnv();
  if (!env) { console.error('[guide] Missing Supabase env vars'); return refuse('error'); }
  try {
    const raw = await req.text();
    if (raw.length > 200) return refuse('too_large');
    const userId = await userIdOf(env, req);
    if (!userId) return refuse('not_registered');
    let runId = '';
    try { runId = String(JSON.parse(raw).run_id || ''); } catch { /* refused below */ }
    if (!UUID.test(runId)) return refuse('bad_request');
    await rpc(env, 'gift_guide_complete', { p_run_id: runId, p_user_id: userId });   // touches only the caller's own guide
    return json(200, { ok: true });
  } catch (e) {
    if (!e || !e.code) console.error('[guide] complete failed:', e && e.name);
    return refuse(e && e.code);
  }
}
