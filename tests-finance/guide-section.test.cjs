// /api/guide/section and /api/guide/complete (stage 4): the order of checks, the stream, the retry, the cost row, and
// that nothing the person wrote is stored or logged. A fake database and a fake model: no network, no real key.
const test = require('node:test');
const assert = require('node:assert');

process.env.GUIDE_RETRY_MS = '0';
const load = () => import('../netlify/functions/guide-section.mjs');

const UID = '11111111-1111-1111-1111-111111111111';
const RUN = '55555555-5555-5555-5555-555555555555';
const SECRET = 'סוד-מהשאלון';
const BODY = {
  run_id: RUN, part: 0, name: 'דנה', gender: 'f', channels: ['טלפון', 'וואטסאפ', 'משהו אחר'],
  answers: { q1: SECRET, q2: 'שתיים', q4: 'ארבע', q6: 'שש', q8: 'סיפור' }, samples: ['דוגמה'],
  direction: { title: 'כותרת', audience: 'קהל', problem: 'בעיה', sections: ['ראשון', 'שני', 'שלישי', 'רביעי'] },
  voice: { reader_address: 'female', tone: ['חם'] },
};
const SECTION = { title: 'ת', body: 'גוף [לבדיקה]', do: 'עושים', steps: [], mistake: 'טעות' };
const FRAME = { cover_title: 'כריכה', cover_subtitle: 'משנה', byline: 'שורה', intro: 'פתיחה', first_week: [{ days: 'א', action: 'ב' }, { days: 'ג', action: 'ד' }], safety: '', cta: 'צרו קשר' };

function sse(textOut, { stop = 'end_turn', broken = false } = {}) {
  const ev = [{ type: 'message_start', message: { usage: { input_tokens: 1000, cache_creation_input_tokens: 2000, cache_read_input_tokens: 0, output_tokens: 1 } } }];
  for (let i = 0; i < textOut.length; i += 7) ev.push({ type: 'content_block_delta', delta: { type: 'text_delta', text: textOut.slice(i, i + 7) } });
  ev.push(broken ? { type: 'error', error: { type: 'overloaded_error' } } : { type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 800 } });
  const bytes = new TextEncoder().encode(ev.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''));
  // small chunks that cut lines and Hebrew letters in the middle
  return (async function* () { for (let i = 0; i < bytes.length; i += 11) yield bytes.slice(i, i + 11); })();
}

function world({ access = { allowed: true, reason: 'ok', plan: 'paid' }, rpcFail = {}, answers = [] } = {}) {
  const w = { rpc: [], claude: [], logs: [] };
  const res = (data, code = 200) => ({ ok: code < 400, status: code, json: async () => data, text: async () => (data == null ? '' : JSON.stringify(data)), headers: { get: () => null } });
  w.fetch = async (url, opt = {}) => {
    url = String(url);
    if (url.startsWith('https://api.anthropic.com')) {
      w.claude.push(JSON.parse(opt.body));
      const a = answers[w.claude.length - 1] || {};
      if (a.status) return res({ error: { type: 'x', message: 'm' } }, a.status);
      const frame = !!JSON.parse(opt.body).output_config.format.schema.properties.cta;
      return { ok: true, status: 200, body: sse(a.text ?? JSON.stringify(a.data || (frame ? FRAME : SECTION)), a) };
    }
    if (url.includes('/auth/v1/user')) return opt.headers.Authorization === 'Bearer good' ? res({ id: UID }) : res({}, 401);
    const name = url.split('/rpc/')[1];
    assert.ok(name, 'only database functions are called: ' + url);
    w.rpc.push({ name, args: JSON.parse(opt.body), auth: opt.headers.Authorization });
    if (rpcFail[name]) return res({ code: 'P0001', message: rpcFail[name] }, 400);
    if (name === 'ai_check_access') return res([access]);
    return res(null, 204);
  };
  return w;
}

async function call(w, { body = BODY, token = 'good', origin = 'https://site.example', handler } = {}) {
  handler = handler || (await load()).default;
  const real = { fetch: global.fetch, log: console.log, error: console.error };
  Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_KEY: 'svc', ANTHROPIC_API_KEY: 'sk-test' });
  global.fetch = w.fetch; console.log = console.error = (...a) => w.logs.push(a.join(' '));
  try {
    const headers = {};
    if (token) headers.authorization = 'Bearer ' + token;
    if (origin) headers.origin = origin;
    const r = await handler(new Request('https://site.example/api/guide/x', { method: 'POST', headers, body: JSON.stringify(body) }));
    const raw = await r.text();                  // reads the stream to its end
    if (!/ndjson/.test(r.headers.get('content-type'))) return { status: r.status, ...JSON.parse(raw) };
    const events = raw.trim().split('\n').map(l => JSON.parse(l));
    return { status: r.status, events, last: events[events.length - 1] };
  } finally {
    Object.assign(console, { log: real.log, error: real.error }); global.fetch = real.fetch;
    for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'ANTHROPIC_API_KEY']) delete process.env[k];
  }
}
const names = w => w.rpc.map(c => c.name);
const count = (w, n) => names(w).filter(x => x === n).length;

test('a section: access, the write counter, a stream of text, the part, the cost row', async () => {
  const w = world();
  const r = await call(w);
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(names(w), ['ai_check_access', 'gift_guide_authorize_write', 'ai_log_usage']);
  assert.deepStrictEqual(w.rpc[1].args, { p_run_id: RUN, p_user_id: UID });
  assert.ok(w.rpc.every(c => c.auth === 'Bearer svc'));
  assert.deepStrictEqual(r.events.filter(e => e.t === 'delta').map(e => e.text).join(''), JSON.stringify(SECTION), 'the text arrives whole although chunks cut letters');
  assert.deepStrictEqual(r.last.data, { type: 'section', index: 1, ...SECTION });
  assert.deepStrictEqual(w.rpc[2].args, { p_user_id: UID, p_tool: 'guide', p_guide_run_id: RUN, p_step: 'section', p_model: 'claude-sonnet-5-5',
    p_input_tokens: 3000, p_output_tokens: 800, p_cost_usd: 0.015 });
  const sent = w.claude[0];
  assert.deepStrictEqual([sent.model, sent.max_tokens, sent.stream, sent.thinking, sent.output_config.effort], ['claude-sonnet-5-5', 1800, true, { type: 'between_tools' }, 'low']);
  assert.deepStrictEqual(sent.messages[0].content[0].cache_control, { type: 'ephemeral' });
  assert.ok(!w.logs.join('\n').includes(SECRET) && !JSON.stringify(w.rpc).includes(SECRET));
});

test('all sections share the same beginning (cache); the frame asks for its own structure without numbers', async () => {
  const a = world(), b = world(), f = world();
  await call(a); await call(b, { body: { ...BODY, part: 2 } }); const r = await call(f, { body: { ...BODY, part: 'frame' } });
  assert.strictEqual(a.claude[0].messages[0].content[0].text, b.claude[0].messages[0].content[0].text);
  assert.deepStrictEqual(a.claude[0].output_config, b.claude[0].output_config);
  assert.strictEqual(f.claude[0].messages[0].content[0].cache_control, undefined);
  assert.match(f.claude[0].messages[0].content[1].text, /דרכי הקשר שיופיעו: טלפון, וואטסאפ\./);
  assert.strictEqual(r.last.data.type, 'frame');
  assert.strictEqual(count(f, 'ai_log_usage'), 1);
  assert.strictEqual(f.rpc.find(c => c.name === 'ai_log_usage').args.p_step, 'frame');
});

test('the clinic story belongs to one section only', async () => {
  const { taskPrompt, readInput } = await load();
  const uses = [0, 1, 2, 3].map(part => /אפשר לשלב בקצרה את הסיפור/.test(taskPrompt(readInput({ ...BODY, part }))));
  assert.deepStrictEqual(uses, [false, true, false, false]);
});

test('rewrite: the current text and the request go to the model, cut to 200 characters', async () => {
  const w = world();
  await call(w, { body: { ...BODY, part: 3, previous: { ...SECTION, title: 'הישנה' }, change: 'ק'.repeat(500) } });
  const task = w.claude[0].messages[0].content[1].text;
  assert.ok(task.includes('הישנה') && task.includes('כתיבה מחדש') && task.includes('ק'.repeat(200)) && !task.includes('ק'.repeat(201)));
  assert.match(task, /חלק 4 מתוך 4/);
});

test('guide_quota does not stop a guide that is being written; the database decides at the first write', async () => {
  const going = world({ access: { allowed: false, reason: 'guide_quota', plan: 'free' } });
  assert.strictEqual((await call(going)).last.t, 'done');
  const third = world({ access: { allowed: false, reason: 'guide_quota', plan: 'free' }, rpcFail: { gift_guide_authorize_write: 'guide_quota' } });
  const r = await call(third);
  assert.deepStrictEqual([r.status, r.code, third.claude.length], [429, 'guide_quota', 0]);
});

test('refusals stop before Claude and before counting', async () => {
  const anon = world();
  assert.strictEqual((await call(anon, { token: null })).code, 'not_registered');
  const no = world({ access: { allowed: false, reason: 'no_consent', plan: 'free' } });
  assert.deepStrictEqual([(await call(no)).code, names(no).join()], ['no_consent', 'ai_check_access']);
  for (const reason of ['write_calls_quota', 'run_not_found', 'run_completed', 'no_directions']) {
    const w = world({ rpcFail: { gift_guide_authorize_write: reason } });
    const r = await call(w);
    assert.deepStrictEqual([r.code, w.claude.length], [reason, 0]);
    assert.match(r.error, /[א-ת]/);
  }
  for (const body of [{ ...BODY, run_id: 'x' }, { ...BODY, part: 4 }, { ...BODY, part: 'cover' }, { ...BODY, name: '' }, { ...BODY, direction: { title: 't', sections: [] } }]) {
    const w = world();
    assert.strictEqual((await call(w, { body })).code, 'bad_request');
    assert.strictEqual(w.rpc.length, 0);
  }
  const far = world();
  assert.strictEqual((await call(far, { origin: 'https://evil.example' })).code, 'forbidden');
});

test('a wrong answer, a cut answer or an overload get one more try; each answered call is recorded', async () => {
  for (const first of [{ text: '{"title":' }, { stop: 'max_tokens' }, { broken: true }]) {
    const w = world({ answers: [first] });
    const r = await call(w);
    assert.deepStrictEqual([r.last.t, w.claude.length, r.events.some(e => e.t === 'retry')], ['done', 2, true], JSON.stringify(first));
    assert.strictEqual(count(w, 'ai_log_usage'), 2);
    assert.strictEqual(count(w, 'gift_guide_authorize_write'), 1);
  }
  const busy = world({ answers: [{ status: 429 }, { status: 529 }] });
  const r = await call(busy);
  assert.deepStrictEqual([r.last.t, r.last.code, count(busy, 'ai_log_usage')], ['error', 'ai_busy', 0]);
  const bad = world({ answers: [{ data: { title: 'x' } }, { data: { title: 'x' } }] });
  assert.strictEqual((await call(bad)).last.code, 'bad_output');
  const no = world({ answers: [{ stop: 'refusal' }] });
  assert.deepStrictEqual([(await call(no)).last.code, no.claude.length, count(no, 'ai_log_usage')], ['refused', 1, 1]);
});

test('complete closes only the caller\'s guide', async () => {
  const { default: handler } = await import('../netlify/functions/guide-complete.mjs');
  const w = world();
  assert.strictEqual((await call(w, { handler, body: { run_id: RUN } })).ok, true);
  assert.deepStrictEqual(w.rpc, [{ name: 'gift_guide_complete', args: { p_run_id: RUN, p_user_id: UID }, auth: 'Bearer svc' }]);
  assert.strictEqual((await call(world(), { handler, body: { run_id: 'x' } })).code, 'bad_request');
  assert.strictEqual((await call(world(), { handler, body: { run_id: RUN }, token: null })).code, 'not_registered');
});
