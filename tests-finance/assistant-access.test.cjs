// Access rules of the AI tools (25/11/2026): the bot asks the database before every call to Claude, records tokens and
// cost after it, and two small functions record the marketing consent and remove it. No network, no real key.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

process.env.ASSISTANT_RETRY_MS = '0';
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const chat = require(path.join(root, 'netlify/functions/assistant-chat.js'));
const optIn = require(path.join(root, 'netlify/functions/ai-opt-in.js'));
const unsubscribe = require(path.join(root, 'netlify/functions/ai-unsubscribe.js'));

const UID = '11111111-1111-1111-1111-111111111111';
const CONV = '44444444-4444-4444-4444-444444444444';
const PLAN = { business_summary: 's', channel: 'c', why: 'w', actions: ['1', '2', '3'], outreach_message: 'm', next_step: 'n' };

// a fake database + auth + model; every request is recorded in order
function world({ access = { allowed: true, reason: 'ok', plan: 'free' }, rpcFail = {}, usage = { input_tokens: 1000, output_tokens: 100 }, conv, model, removed = true, stop = 'end_turn' } = {}) {
  const w = { calls: [], rpc: [], claude: 0, errors: [] };
  const res = (data, status = 200) => ({ ok: status < 400, status, headers: { get: () => '0-0/0' }, json: async () => data, text: async () => (data == null ? '' : JSON.stringify(data)), clone() { return this; } });
  w.fetch = async (url, opt = {}) => {
    url = String(url);
    w.calls.push(url);
    if (url.startsWith('https://api.anthropic.com')) {
      w.claude++;
      const isPlan = JSON.parse(opt.body).output_config.format.schema.properties.actions;
      const out = model ? model(w.claude) : (isPlan ? PLAN : { kind: 'question', text: 'q?', options: [] });
      return res({ stop_reason: stop, content: [{ type: 'text', text: JSON.stringify(out) }], usage });
    }
    if (url.includes('/auth/v1/user')) return /Bearer good/.test(opt.headers.Authorization) ? res({ id: UID }) : res({}, 401);
    if (url.includes('/rest/v1/rpc/')) {
      const name = url.split('/rpc/')[1];
      w.rpc.push({ name, args: JSON.parse(opt.body), auth: opt.headers.Authorization });
      if (rpcFail[name]) return res({ message: rpcFail[name] }, 400);
      if (name === 'ai_check_access') return res(access ? [access] : []);
      if (name === 'ai_marketing_unsubscribe') return res(removed);
      return res(null, 204);
    }
    if (url.includes('/rest/v1/assistant_conversations')) {
      if (opt.method === 'POST') return res([{ id: CONV, status: 'open', messages: [], user_id: UID }]);
      if (opt.method === 'PATCH') return res(null);
      return res(conv ? [conv] : []);
    }
    return res([]);
  };
  return w;
}

async function run(w, body) {
  const real = global.fetch, realErr = console.error, realLog = console.log;
  Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_KEY: 'svc', ANTHROPIC_API_KEY: 'sk-test' });
  global.fetch = w.fetch; console.error = (...a) => w.errors.push(a.join(' ')); console.log = () => {};
  try { return await body(); } finally {
    global.fetch = real; console.error = realErr; console.log = realLog;
    for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'ANTHROPIC_API_KEY', 'ASSISTANT_MODEL_CHAT', 'ASSISTANT_MODEL_PLAN']) delete process.env[k];
  }
}
const say = (extra = {}, token = 'good') => chat.handler({ httpMethod: 'POST', headers: token ? { authorization: 'Bearer ' + token } : {}, body: JSON.stringify({ action: 'message', text: 'שלום', ...extra }) });
const logs = (w) => w.rpc.filter(c => c.name === 'ai_log_usage');
const readyConv = { id: CONV, user_id: UID, status: 'open', messages: [{ role: 'user', text: 'a' }, { role: 'assistant', text: 'מוכן', kind: 'ready' }] };

test('without an account (no token or a bad one): not_registered, and Claude is not called', async () => {
  for (const token of [null, 'expired']) {
    const w = world();
    await run(w, async () => {
      const r = await say({}, token);
      assert.strictEqual(r.statusCode, 401);
      assert.strictEqual(JSON.parse(r.body).code, 'not_registered');
      assert.strictEqual(JSON.parse(r.body).error, 'כדי להשתמש בעוזר העסקי צריך להירשם. זה לוקח דקה.');
      assert.strictEqual(w.claude, 0);
      assert.ok(!w.calls.some(u => /assistant_conversations|assistant_usage/.test(u)), 'nothing is read or written');
    });
  }
});

test('ai_check_access runs with the service key before the model; a refusal returns the reason and stops there', async () => {
  const ok = world();
  await run(ok, async () => {
    assert.strictEqual((await say()).statusCode, 200);
    assert.deepStrictEqual(ok.rpc[0], { name: 'ai_check_access', args: { p_user_id: UID, p_tool: 'bot' }, auth: 'Bearer svc' });
    assert.ok(ok.calls.findIndex(u => u.includes('ai_check_access')) < ok.calls.findIndex(u => u.includes('anthropic')));
  });
  for (const [reason, status] of [['no_consent', 403], ['bot_daily_quota', 429], ['not_registered', 401], ['something_new', 403]]) {
    const w = world({ access: { allowed: false, reason, plan: 'free' } });
    await run(w, async () => {
      const r = await say();
      assert.strictEqual(r.statusCode, status, reason);
      assert.strictEqual(JSON.parse(r.body).code, reason);
      assert.strictEqual(w.claude, 0, reason);
      assert.strictEqual(logs(w).length, 0);
      assert.ok(!w.calls.some(u => /assistant_usage$/.test(u) || /assistant_conversations$/.test(u)), 'no conversation or usage row for a refused message');
    });
  }
  const quota = world({ access: { allowed: false, reason: 'bot_daily_quota', plan: 'free' } });
  await run(quota, async () => assert.strictEqual(JSON.parse((await say()).body).error, 'הגעת למכסת ההודעות היומית. אפשר לחזור מחר.'));
});

test('if the access check cannot be read, Claude is not called', async () => {
  for (const w of [world({ rpcFail: { ai_check_access: 'boom' } }), world({ access: null })]) {
    await run(w, async () => {
      const r = await say();
      assert.strictEqual(r.statusCode, 503);
      assert.strictEqual(JSON.parse(r.body).code, 'access_check');
      assert.strictEqual(w.claude, 0);
    });
  }
});

test('writing the plan checks registration and consent but is not stopped by the daily quota', async () => {
  const quota = world({ access: { allowed: false, reason: 'bot_daily_quota', plan: 'free' }, conv: readyConv });
  await run(quota, async () => {
    const r = await say({ action: 'plan', conversation_id: CONV });
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(logs(quota).length, 1);
    assert.strictEqual(logs(quota)[0].args.p_model, 'claude-sonnet-5-5');
    assert.strictEqual(logs(quota)[0].args.p_cost_usd, 0.003);   // 1000 x $2 + 100 x $10, per million
  });
  const noConsent = world({ access: { allowed: false, reason: 'no_consent', plan: 'free' }, conv: readyConv });
  await run(noConsent, async () => {
    assert.strictEqual((await say({ action: 'plan', conversation_id: CONV })).statusCode, 403);
    assert.strictEqual(noConsent.claude, 0);
  });
});

test('after the answer: one ai_log_usage row with model, tokens and cost (cache included)', async () => {
  const w = world({ usage: { input_tokens: 1000, cache_creation_input_tokens: 2000, cache_read_input_tokens: 4000, output_tokens: 100 } });
  await run(w, async () => {
    await say();
    assert.strictEqual(logs(w).length, 1);
    assert.deepStrictEqual(logs(w)[0].args, {
      p_user_id: UID, p_tool: 'bot', p_guide_run_id: null, p_step: 'bot_message', p_model: 'claude-haiku-5-5',
      p_input_tokens: 7000, p_output_tokens: 100,
      p_cost_usd: 0.00044,   // (1000x0.10 + 2000x0.125 + 4000x0.01 + 100x0.50) / 1e6
    });
    assert.strictEqual(logs(w)[0].auth, 'Bearer svc');
    assert.ok(w.calls.some(u => /assistant_usage$/.test(u)), 'the existing usage row is still written');
  });
});

test('an inner retry is summed into the same row; a paid but unusable answer is recorded too', async () => {
  const retry = world({ model: (n) => (n === 1 ? { kind: 'nonsense' } : { kind: 'question', text: 'q?', options: [] }) });
  await run(retry, async () => {
    assert.strictEqual((await say()).statusCode, 200);
    assert.strictEqual(logs(retry).length, 1);
    assert.strictEqual(logs(retry)[0].args.p_input_tokens, 2000);
    assert.strictEqual(logs(retry)[0].args.p_output_tokens, 200);
  });
  const cut = world({ stop: 'max_tokens' });
  await run(cut, async () => {
    assert.strictEqual((await say()).statusCode, 500);
    assert.strictEqual(logs(cut).length, 1);
  });
});

test('a failing log does not take the answer away; an unknown model is recorded with cost 0 (never empty)', async () => {
  const w = world({ rpcFail: { ai_log_usage: 'boom' } });
  await run(w, async () => {
    assert.strictEqual((await say()).statusCode, 200);
    assert.ok(w.errors.some(e => e.includes('ai_log_usage failed')));
  });
  const other = world();
  await run(other, async () => {
    process.env.ASSISTANT_MODEL_CHAT = 'claude-other';
    await say();
    assert.strictEqual(logs(other)[0].args.p_cost_usd, 0);
    assert.ok(other.errors.some(e => e.includes('no price for model')));
  });
});

const consent = (token = 'good', body = { consent: true }) => optIn.handler({ httpMethod: 'POST', headers: token ? { authorization: 'Bearer ' + token } : {}, body: JSON.stringify(body) });

test('consent: the user comes from the token only; source and version are fixed on the server', async () => {
  const w = world();
  await run(w, async () => {
    assert.strictEqual((await consent('good', { consent: true, p_user_id: 'x', user_id: 'x', version: 'v9' })).statusCode, 200);
    assert.deepStrictEqual(w.rpc, [{ name: 'ai_marketing_opt_in', args: { p_user_id: UID, p_source: 'bot', p_consent_version: 'v1-2026-11' }, auth: 'Bearer svc' }]);
  });
  const no = world();
  await run(no, async () => {
    assert.strictEqual((await consent(null)).statusCode, 401);
    assert.strictEqual((await consent('good', { consent: 'yes' })).statusCode, 400);
    assert.strictEqual((await consent('good', {})).statusCode, 400);
    assert.strictEqual((await optIn.handler({ httpMethod: 'GET' })).statusCode, 405);
    assert.strictEqual(no.rpc.length, 0);
  });
  const fail = world({ rpcFail: { ai_marketing_opt_in: 'profile_missing' } });
  await run(fail, async () => {
    const r = await consent();
    assert.strictEqual(r.statusCode, 500);
    assert.ok(!r.body.includes('profile_missing'));
  });
});

test('unsubscribe: opening the link only shows a button; pressing it removes', async () => {
  const token = '55555555-5555-5555-5555-555555555555';
  const w = world();
  await run(w, async () => {
    const open = await unsubscribe.handler({ httpMethod: 'GET', queryStringParameters: { token } });
    assert.strictEqual(open.statusCode, 200);
    assert.match(open.body, /<form method="post"/);
    assert.match(open.body, /הסר אותי/);
    assert.strictEqual(w.rpc.length, 0, 'a mail scanner opening the link removes nobody');
    assert.strictEqual(open.headers['Referrer-Policy'], 'no-referrer');
    const done = await unsubscribe.handler({ httpMethod: 'POST', queryStringParameters: { token } });
    assert.match(done.body, /הוסרת מרשימת העדכונים\./);
    assert.deepStrictEqual(w.rpc, [{ name: 'ai_marketing_unsubscribe', args: { p_token: token }, auth: 'Bearer svc' }]);
    const inBody = await unsubscribe.handler({ httpMethod: 'POST', queryStringParameters: {}, isBase64Encoded: true, body: Buffer.from('token=' + token).toString('base64') });
    assert.match(inBody.body, /הוסרת מרשימת העדכונים\./);
  });
  const none = world({ removed: false });
  await run(none, async () => {
    const r = await unsubscribe.handler({ httpMethod: 'POST', queryStringParameters: { token } });
    assert.ok(!r.body.includes('הוסרת מרשימת העדכונים.'));
    assert.match(r.body, /ייתכן שכבר הוסרת/);
  });
  const bad = world();
  await run(bad, async () => {
    for (const t of ['', 'abc', '"><script>alert(1)</script>']) {
      const r = await unsubscribe.handler({ httpMethod: 'GET', queryStringParameters: { token: t } });
      assert.strictEqual(r.statusCode, 400);
      assert.ok(!r.body.includes('<script>'));
    }
    assert.strictEqual(bad.rpc.length, 0);
  });
});

test('the screen: sign-up card, the exact consent wording in an unticked box next to the privacy link, no service key', () => {
  const ui = read('src/components/assistant/ChatPanel.tsx');
  assert.ok(ui.includes('כדי להשתמש בעוזר העסקי צריך להירשם. זה לוקח דקה.'));
  assert.ok(ui.includes('אני מאשר/ת לקבל מ״הכל בידיים״ עדכונים, מידע ותוכן שיווקי במייל ובוואטסאפ. אפשר להסיר את עצמי בכל רגע. השימוש בכלים החינמיים באתר מיועד לנרשמים לעדכונים.'));
  assert.match(ui, /navigate\("\/auth\?mode=signup&redirect=\/assistant"\)/);
  assert.match(ui, /<Checkbox id="assistant-consent"[^>]*checked=\{agreeing\}/);
  assert.match(ui, /const \[agreeing, setAgreeing\] = useState\(false\)/, 'never ticked in advance');
  assert.match(ui, /href="\/privacy" target="_blank"/);
  for (const f of ['src/lib/assistant.ts', 'src/components/assistant/ChatPanel.tsx', 'src/pages/BusinessAssistant.tsx']) {
    assert.ok(!/SERVICE_KEY|service_role|\.rpc\("ai_/i.test(read(f)), f);
  }
});
