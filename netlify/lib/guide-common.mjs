// Shared by the server functions of the gift-guide generator (/api/guide/*): who is asking, may they, the call to
// Claude and the cost record. Nothing the person wrote is stored or logged here: only codes, statuses and counters.

// US dollars per million tokens (prompts far below Haiku's 100K-token price step)
export const PRICES = {
  'claude-haiku-5-5': { input: 0.10, output: 0.50, cacheWrite: 0.125, cacheRead: 0.01 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheWrite: 2.50, cacheRead: 0.10 },
};

// what the person is told. The first group are the answers of the database functions, passed on as they are
export const ANSWERS = {
  not_registered: [401, 'כדי להשתמש במחולל צריך להתחבר לאתר.'],
  no_consent: [403, 'כדי להשתמש במחולל צריך לאשר קבלת עדכונים.'],
  guide_quota: [429, 'כבר נוצרו בחשבון הזה כל המדריכים שאפשר ליצור.'],
  runs_quota: [429, 'הגעתם למספר המדריכים שאפשר להתחיל בחשבון הזה.'],
  directions_quota: [429, 'כבר ביקשתם הצעות פעמיים למדריך הזה.'],
  writing_already_started: [409, 'הכתיבה כבר התחילה, ולכן אי אפשר לבקש הצעות חדשות למדריך הזה.'],
  write_calls_quota: [429, 'הגעתם למכסת קריאות הכתיבה למדריך הזה.'],
  run_not_found: [404, 'הטיוטה הזאת לא נמצאה בחשבון שלכם. מחקו אותה והתחילו מדריך חדש.'],
  run_completed: [409, 'המדריך הזה כבר נסגר. כדי לכתוב שוב, התחילו מדריך חדש.'],
  no_directions: [409, 'קודם צריך לבקש הצעות למדריך.'],
  rate_limited: [429, 'נשלחו הרבה בקשות בשעה האחרונה. נסו שוב בעוד זמן מה.'],
  bad_request: [400, 'הבקשה לא תקינה.'],
  missing_answers: [400, 'חסרות תשובות לשאלות החובה.'],
  too_large: [413, 'הטקסט ארוך מדי. קצרו את התשובות ונסו שוב.'],
  forbidden: [403, 'הבקשה לא הגיעה מהאתר.'],
  method: [405, 'שיטה לא נתמכת.'],
  access_check: [503, 'המחולל לא זמין כרגע. נסו שוב בעוד רגע.'],
  unavailable: [503, 'המחולל לא זמין כרגע. נסו שוב מאוחר יותר.'],
  ai_busy: [503, 'יש כרגע עומס. נסו שוב בעוד רגע.'],
  timeout: [504, 'לקח יותר מדי זמן. נסו שוב.'],
  refused: [422, 'לא הצלחנו לכתוב מהתשובות האלה. נסחו אותן אחרת ונסו שוב.'],
  bad_output: [502, 'התשובה הגיעה במבנה לא תקין. נסו שוב.'],
  error: [500, 'משהו השתבש, נסו שוב בעוד רגע.'],
};

export const fail = (code) => Object.assign(new Error(code), { code });

export const json = (status, obj) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

export const refuse = (code, extra = {}) => {
  const [status, error] = ANSWERS[code] || ANSWERS.error;
  return json(status, { ...extra, code: ANSWERS[code] ? code : 'error', error });
};

export function cleanText(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

// browsers always send Origin on a POST: it has to be the site (or preview) the function itself runs on
export function sameOrigin(req) {
  try { return new URL(req.headers.get('origin')).host === new URL(req.url).host; } catch { return false; }
}

export function sbEnv() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;
  return { url, key, headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' } };
}

export async function userIdOf(env, req) {
  const jwt = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!jwt) return null;
  try {
    const r = await fetch(`${env.url}/auth/v1/user`, { headers: { apikey: env.key, Authorization: 'Bearer ' + jwt } });
    if (!r.ok) return null;
    const u = await r.json();
    return u && typeof u.id === 'string' && /^[0-9a-f-]{36}$/i.test(u.id) ? u.id : null;
  } catch { return null; }
}

// a database function. A refusal it raises (for example runs_quota) becomes an error with that code
export async function rpc(env, name, args) {
  const r = await fetch(`${env.url}/rest/v1/rpc/${name}`, { method: 'POST', headers: env.headers, body: JSON.stringify(args) });
  const t = await r.text();
  let data = null;
  try { data = t ? JSON.parse(t) : null; } catch { /* not JSON: treated below */ }
  if (!r.ok) {
    const reason = String((data && data.message) || '');
    if (/^[a-z_]{3,40}$/.test(reason)) throw fail(reason);
    console.error(`[guide] rpc ${name} HTTP ${r.status}`);
    throw fail('access_check');
  }
  return data;
}

// the decision itself lives in the database. Throws its reason when the answer is no
export async function requireAccess(env, userId) {
  const rows = await rpc(env, 'ai_check_access', { p_user_id: userId, p_tool: 'guide' });
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row || typeof row.allowed !== 'boolean') throw fail('access_check');
  if (!row.allowed) throw fail(row.reason);
  return row;
}

// one row for every call that reached Claude. Never throws: the call is already paid for
export async function logUsage(env, { userId, runId, step, model, usage }) {
  const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  const input = n(usage.input_tokens), write = n(usage.cache_creation_input_tokens), read = n(usage.cache_read_input_tokens), output = n(usage.output_tokens);
  const p = PRICES[model];
  if (!p) console.error('[guide] no price for model', model, '- recorded with cost 0');
  const cost = p ? (input * p.input + write * p.cacheWrite + read * p.cacheRead + output * p.output) / 1e6 : 0;
  try {
    await rpc(env, 'ai_log_usage', {
      p_user_id: userId, p_tool: 'guide', p_guide_run_id: runId, p_step: step, p_model: model,
      p_input_tokens: input + write + read, p_output_tokens: output, p_cost_usd: Number(cost.toFixed(8)),
    });
  } catch (e) { console.error('[guide] ai_log_usage failed:', e && e.code); }
}

const TIMEOUT_MS = 25000;                // two attempts stay inside Netlify's 60 seconds

// Asks Claude for JSON that `validate` accepts. A wrong answer, an overload or a rate limit get one more try.
export async function askClaude({ env, userId, runId, step, model, system, prompt, schema, maxTokens, validate }) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw fail('unavailable');
  const pause = Number(process.env.GUIDE_RETRY_MS ?? 1500);
  let last = 'bad_output';
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    const t0 = Date.now();
    let r, data;
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: prompt }],
          thinking: { type: 'disabled' },
          output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        }),
        signal: ctl.signal,
      });
      data = await r.json().catch(() => null);
    } catch (e) {
      throw fail(e && e.name === 'AbortError' ? 'timeout' : 'ai_busy');
    } finally { clearTimeout(timer); }
    // statuses and error types only: the log never holds anything the person wrote
    console.log(`[guide] ${step} ${model} status=${r.status} ms=${Date.now() - t0} stop=${(data && data.stop_reason) || (data && data.error && data.error.type) || ''}`);
    if (!r.ok) {
      const msg = String((data && data.error && data.error.message) || '');
      if (r.status === 401 || r.status === 403 || /credit balance|billing/i.test(msg)) throw fail('unavailable');
      if (![429, 500, 502, 503, 529].includes(r.status)) throw fail('error');
      last = 'ai_busy';
      await new Promise((res) => setTimeout(res, pause));
      continue;
    }
    if (data.usage) await logUsage(env, { userId, runId, step, model, usage: data.usage });
    if (data.stop_reason === 'refusal') throw fail('refused');
    const block = (data.content || []).find((b) => b.type === 'text');
    let out = null;
    try { out = block && data.stop_reason !== 'max_tokens' ? validate(JSON.parse(block.text), attempt === 1) : null; } catch { out = null; }
    if (out) return out;
    last = 'bad_output';
  }
  throw fail(last);
}
