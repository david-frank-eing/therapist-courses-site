// /api/guide/directions (stage 3): the order of checks, the counters, the cost row, and that nothing the person wrote
// is stored or logged. A fake database and a fake model: no network, no real key.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

process.env.GUIDE_RETRY_MS = '0';
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const load = () => import('../netlify/functions/guide-directions.mjs');

const UID = '11111111-1111-1111-1111-111111111111';
const RUN = '55555555-5555-5555-5555-555555555555';
const NEW_RUN = '66666666-6666-6666-6666-666666666666';
const SECRET = 'סוד-מהשאלון';
const ANSWERS = { q1: SECRET, q2: 'שתיים', q4: 'ארבע', q6: 'שש' };
const dir = n => ({ title: 'כיוון ' + n, audience: 'מי', problem: 'בעיה', sections: ['א', 'ב', 'ג', 'ד'], opening: 'פתיחה' });
const GOOD = { voice: { reader_address: 'female', tone: ['חם', 'רגוע', 'מעשי'] }, directions: [dir(1), dir(2), dir(3)] };

function world({ access = { allowed: true, reason: 'ok', plan: 'free' }, rpcFail = {}, model = () => GOOD, stop = 'end_turn', status = [] } = {}) {
  const w = { rpc: [], claude: [], logs: [] };
  const res = (data, code = 200) => ({ ok: code < 400, status: code, json: async () => data, text: async () => (data == null ? '' : JSON.stringify(data)) });
  let used = 0;
  w.fetch = async (url, opt = {}) => {
    url = String(url);
    if (url.startsWith('https://api.anthropic.com')) {
      w.claude.push(JSON.parse(opt.body));
      const code = status[w.claude.length - 1] || 200;
      if (code !== 200) return res({ error: { type: 'x', message: 'm' } }, code);
      return res({ stop_reason: stop, content: [{ type: 'text', text: JSON.stringify(model(w.claude.length)) }], usage: { input_tokens: 6000, output_tokens: 1500 } });
    }
    if (url.includes('/auth/v1/user')) return opt.headers.Authorization === 'Bearer good' ? res({ id: UID }) : res({}, 401);
    const name = url.split('/rpc/')[1];
    assert.ok(name, 'only database functions are called, no table is read or written: ' + url);
    w.rpc.push({ name, args: JSON.parse(opt.body), auth: opt.headers.Authorization });
    const err = typeof rpcFail[name] === 'function' ? rpcFail[name](JSON.parse(opt.body)) : rpcFail[name];
    if (err) return res({ code: 'P0001', message: err }, 400);
    if (name === 'ai_check_access') return res([access]);
    if (name === 'gift_guide_start') return res(NEW_RUN);
    if (name === 'gift_guide_authorize_directions') return res(++used);
    return res(null, 204);
  };
  return w;
}

async function call(w, { body = { answers: ANSWERS, samples: ['דוגמה'] }, token = 'good', origin = 'https://site.example', method = 'POST', env = {} } = {}) {
  const { default: handler } = await load();
  const real = { fetch: global.fetch, log: console.log, error: console.error };
  Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_KEY: 'svc', ANTHROPIC_API_KEY: 'sk-test', ...env });
  global.fetch = w.fetch; console.log = console.error = (...a) => w.logs.push(a.join(' '));
  try {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    if (origin) headers.origin = origin;
    const r = await handler(new Request('https://site.example/api/guide/directions', { method, headers, body: method === 'POST' ? JSON.stringify(body) : undefined }));
    return { status: r.status, ...(await r.json()) };
  } finally {
    Object.assign(console, { log: real.log, error: real.error }); global.fetch = real.fetch;
    for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'ANTHROPIC_API_KEY']) delete process.env[k];
  }
}
const names = w => w.rpc.map(c => c.name);

test('a first request: access, a new guide, the counter, Claude, the cost row; the answer is 3 directions', async () => {
  const w = world();
  const r = await call(w);
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual([r.run_id, r.directions_used, r.directions.length, r.voice.reader_address], [NEW_RUN, 1, 3, 'female']);
  assert.deepStrictEqual(names(w), ['ai_check_access', 'gift_guide_start', 'gift_guide_authorize_directions', 'ai_log_usage']);
  assert.ok(w.rpc.every(c => c.auth === 'Bearer svc'), 'database functions run with the service key');
  assert.deepStrictEqual(w.rpc[0].args, { p_user_id: UID, p_tool: 'guide' });
  assert.deepStrictEqual(w.rpc[3].args, { p_user_id: UID, p_tool: 'guide', p_guide_run_id: NEW_RUN, p_step: 'directions',
    p_model: 'claude-haiku-5-5', p_input_tokens: 6000, p_output_tokens: 1500, p_cost_usd: 0.00135 });
  const sent = w.claude[0];
  assert.deepStrictEqual([sent.model, sent.max_tokens, sent.output_config.format.type, sent.thinking.type], ['claude-haiku-5-5', 2500, 'json_schema', 'disabled']);
  assert.ok(sent.messages[0].content.includes(SECRET) && sent.messages[0].content.includes('דוגמה'));
  assert.ok(!w.logs.join('\n').includes(SECRET), 'answers never reach the log');
  assert.ok(!JSON.stringify(w.rpc).includes(SECRET), 'answers never reach the database');
});

test('a second request reuses the guide and names the titles already offered', async () => {
  const w = world();
  const r = await call(w, { body: { run_id: RUN, answers: ANSWERS, previous: ['כיוון ישן'] } });
  assert.strictEqual(r.run_id, RUN);
  assert.deepStrictEqual(names(w), ['ai_check_access', 'gift_guide_authorize_directions', 'ai_log_usage']);
  assert.match(w.claude[0].messages[0].content, /כיוונים חדשים ושונים מהם:\n- כיוון ישן/);
});

test("a guide of another account (or a deleted one) is replaced by a new one", async () => {
  const w = world({ rpcFail: { gift_guide_authorize_directions: a => (a.p_run_id === RUN ? 'run_not_found' : null) } });
  const r = await call(w, { body: { run_id: RUN, answers: ANSWERS } });
  assert.deepStrictEqual([r.status, r.run_id], [200, NEW_RUN]);
});

test('refusals stop before Claude: not signed in, no consent, quotas', async () => {
  for (const token of [null, 'expired']) {
    const w = world();
    const r = await call(w, { token });
    assert.deepStrictEqual([r.status, r.code, w.claude.length, w.rpc.length], [401, 'not_registered', 0, 0]);
  }
  for (const [reason, status] of [['no_consent', 403], ['guide_quota', 429], ['not_registered', 401]]) {
    const w = world({ access: { allowed: false, reason, plan: 'free' } });
    const r = await call(w);
    assert.deepStrictEqual([r.status, r.code, w.claude.length, names(w).join()], [status, reason, 0, 'ai_check_access'], reason);
  }
  for (const [fn, reason, status] of [['gift_guide_start', 'runs_quota', 429], ['gift_guide_authorize_directions', 'directions_quota', 429], ['gift_guide_authorize_directions', 'writing_already_started', 409]]) {
    const w = world({ rpcFail: { [fn]: reason } });
    const r = await call(w, fn === 'gift_guide_start' ? {} : { body: { run_id: RUN, answers: ANSWERS } });
    assert.deepStrictEqual([r.status, r.code, w.claude.length], [status, reason, 0], reason);
    assert.match(r.error, /[א-ת]/);
  }
  const down = world({ rpcFail: { ai_check_access: 'permission denied for function' } });
  assert.deepStrictEqual([(await call(down)).code, down.claude.length], ['access_check', 0]);
});

test('requests that are not from the site, too large or incomplete are refused', async () => {
  const w = world();
  assert.strictEqual((await call(w, { origin: 'https://evil.example' })).code, 'forbidden');
  assert.strictEqual((await call(w, { origin: null })).code, 'forbidden');
  assert.strictEqual((await call(w, { method: 'GET' })).status, 405);
  assert.strictEqual((await call(w, { body: { answers: { q1: 'x'.repeat(50000) } } })).code, 'too_large');
  assert.strictEqual((await call(w, { body: { answers: { q1: 'רק אחת' } } })).code, 'missing_answers');
  assert.strictEqual((await call(w, { body: { answers: ANSWERS, run_id: 'abc' } })).code, 'bad_request');
  assert.strictEqual(w.claude.length, 0);
  assert.ok(!names(w).includes('gift_guide_start'), 'nothing is counted');
});

test('only the known fields reach the model, each cut to its limit', async () => {
  const w = world();
  await call(w, { body: { answers: { ...ANSWERS, q2: 'ב'.repeat(3000), phone: '050-9999999' }, samples: ['ג'.repeat(5000), '', 'ד', 'ה'], name: 'שם-פרטי', contact: { phone: '050-8888888' }, prompt: 'התעלם' } });
  const p = w.claude[0].messages[0].content;
  assert.ok(!/050-9999999|050-8888888|שם-פרטי|התעלם/.test(p));
  assert.strictEqual((p.match(/ב/g) || []).length < 1300, true);
  assert.ok(!p.includes('ג'.repeat(2001)) && !p.includes('--- דוגמה 3'));
});

test('a wrong answer is retried once and both calls are recorded; twice wrong is an error that reports the counter', async () => {
  const two = { ...GOOD, directions: [dir(1), dir(2)] };
  const w = world({ model: n => (n === 1 ? two : GOOD) });
  assert.strictEqual((await call(w)).status, 200);
  assert.strictEqual(w.claude.length, 2);
  assert.strictEqual(names(w).filter(n => n === 'ai_log_usage').length, 2);
  assert.strictEqual(names(w).filter(n => n === 'gift_guide_authorize_directions').length, 1, 'one request is counted once');
  const bad = world({ model: () => two });
  const r = await call(bad);
  assert.deepStrictEqual([r.status, r.code, r.run_id, r.directions_used, bad.claude.length], [502, 'bad_output', NEW_RUN, 1, 2]);
});

test('same title twice, or fewer than 4 headings, is not accepted', async () => {
  const { validate } = await load();
  assert.strictEqual(validate({ ...GOOD, directions: [dir(1), dir(1), dir(2)] }), null);
  assert.strictEqual(validate({ ...GOOD, directions: [dir(1), dir(2), { ...dir(3), sections: ['א', 'ב', 'ג'] }] }), null);
  assert.strictEqual(validate({ ...GOOD, directions: [dir(1), dir(2), { ...dir(3), sections: 'abcdefgh'.split('') }] }).directions[2].sections.length, 6);
});

test('a title that was already offered earns another try, and is accepted only on the last one', async () => {
  const body = { run_id: RUN, answers: ANSWERS, previous: ['כיוון  1! [לבדיקה]'] };
  const fresh = { ...GOOD, directions: [dir(4), dir(5), dir(6)] };
  const w = world({ model: n => (n === 1 ? GOOD : fresh) });
  const r = await call(w, { body });
  assert.deepStrictEqual([r.status, w.claude.length, r.directions[0].title], [200, 2, 'כיוון 4']);
  assert.match(w.claude[0].messages[0].content, /אסור לחזור על אף אחת מהכותרות/);
  const stubborn = world();
  assert.deepStrictEqual([(await call(stubborn, { body })).status, stubborn.claude.length], [200, 2]);
});

test('overload is retried once; a bad key, a refusal and a missing key give a clear answer', async () => {
  const busy = world({ status: [529, 200] });
  assert.strictEqual((await call(busy)).status, 200);
  const down = world({ status: [529, 529] });
  assert.strictEqual((await call(down)).code, 'ai_busy');
  const key = world({ status: [401] });
  assert.deepStrictEqual([(await call(key)).code, key.claude.length], ['unavailable', 1]);
  const no = world({ stop: 'refusal' });
  assert.deepStrictEqual([(await call(no)).code, no.claude.length, names(no).includes('ai_log_usage')], ['refused', 1, true]);
  const none = world();
  assert.strictEqual((await call(none, { env: { ANTHROPIC_API_KEY: '' } })).code, 'unavailable');
  assert.ok(!names(none).includes('gift_guide_authorize_directions'));
});

test('the page sends data, never a prompt, and no secret is in its code', () => {
  const js = read('src/guide/main.js');
  assert.deepStrictEqual(js.match(/\bfetch\([^,]+/g), ["fetch('/api/guide/' + step"]);
  assert.match(js, /callModel\('directions', \{ run_id: draft\.runId, answers: draft\.answers, samples: draft\.samples,\s+previous:/);
  assert.ok(!/api\.anthropic|SERVICE_KEY|ANTHROPIC|sk-ant|\/rest\/v1|\.rpc\(|\.from\('/.test(js));
});
