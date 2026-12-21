// The server side of the "מדד הקליניקה שלי" pilot (20/12/2026): the report is recomputed on the server, sent once,
// through Brevo only, with the key only in the request header to Brevo; nothing personal goes into the statistics,
// the logs or the page bundle; small groups stay hidden in the admin view. In-memory store, fake network, no real key.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const load = async () => ({
  fn: (await import('../netlify/functions/pilot-assessment.mjs')),
  stats: (await import('../netlify/functions/pilot-assessment-stats.mjs')),
  lib: (await import('../netlify/lib/pilot-assessment.mjs')),
  content: (await import('../src/clinic-index/content.js')),
  report: (await import('../src/clinic-index/report.js')),
  flow: (await import('../src/clinic-index/flow.js')),
  people: (await import('../netlify/functions/pilot-assessment-participants.mjs')),
});

const FAKE_KEY = 'xkeysib-test-not-a-real-key';
const ID = '6f0a7c1e-2b44-4c3d-9e1f-0a1b2c3d4e5f';

function memoryStores() {
  const stores = {};
  const make = (name) => {
    const m = stores[name] || (stores[name] = new Map());
    return {
      async set(k, v) { m.set(k, String(v)); },
      async setJSON(k, v) { m.set(k, JSON.stringify(v)); },
      async get(k, o) { if (!m.has(k)) return null; return o && o.type === 'json' ? JSON.parse(m.get(k)) : m.get(k); },
      async delete(k) { m.delete(k); },
      async list({ prefix = '' } = {}) { return { blobs: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key, etag: '1' })) }; },
    };
  };
  return { stores, make };
}

function world({ brevoStatus = 201, key = FAKE_KEY, allow = '', invites = '' } = {}) {
  const w = { brevo: [], logs: [] };
  const mem = memoryStores();
  w.stores = mem.stores;
  process.env.BREVO_API_KEY = key;
  process.env.PILOT_ASSESSMENT_EMAIL_ALLOWLIST = allow;
  process.env.PILOT_ASSESSMENT_INVITES = invites;
  process.env.SUPABASE_URL = 'https://db.example';
  process.env.SUPABASE_SERVICE_KEY = 'service';
  process.env.ADMIN_EMAIL = 'admin@example.com';
  global.fetch = async (url, opt = {}) => {
    url = String(url);
    if (url === 'https://api.brevo.com/v3/smtp/email') {
      w.brevo.push({ headers: opt.headers, body: JSON.parse(opt.body) });
      return { ok: brevoStatus < 300, status: brevoStatus, json: async () => ({}), text: async () => '{"secret":"body"}' };
    }
    if (url === 'https://db.example/auth/v1/user') {
      const jwt = opt.headers.Authorization.replace('Bearer ', '');
      const email = { admin: 'admin@example.com', user: 'someone@example.com' }[jwt];
      return { ok: !!email, status: email ? 200 : 401, json: async () => ({ id: 'u1', email }) };
    }
    throw new Error('unexpected fetch ' + url);
  };
  console.error = (...a) => w.logs.push(a.join(' '));
  return w;
}

const req = (body, { origin = 'https://site.example', method = 'POST' } = {}) => new Request('https://site.example/api/pilot/assessment', {
  method, headers: { origin, 'content-type': 'application/json' }, body: method === 'POST' ? JSON.stringify(body) : undefined,
});
const CTX = { ip: '203.0.113.7', deploy: { context: 'production' } };

function answers(content, action = 2) {
  const a = {};
  for (const q of content.Q) {
    if (q.when && !q.when(a)) continue;
    if (q.section === 'core') a[q.id] = q.kind === 'action' ? action : 3;
    else if (q.section === 'style') a[q.id] = 1;
    else a[q.id] = q.multi ? [0] : 0;
  }
  return a;
}
// the entry form (21/12/2026): a send needs a sign-up first. Signed up from another network address, so the sign-ups
// never touch the report limits that the tests below check.
const register = (over = {}) => ({ action: 'register', name: 'נועה', email: 'Noa@Example.com', consent: true, feedbackConsent: true, ...over });
async function join(fn, emails = ['Noa@Example.com'], ctx = CTX, invite) {
  for (const email of emails) {
    const r = await fn.default(req(register({ email, invite })), { ...ctx, ip: '198.51.100.9' });
    assert.strictEqual(r.status, 200, 'sign-up of ' + email);
  }
}
const send = (content, over = {}) => ({ action: 'send', id: ID, name: 'נועה', email: 'Noa@Example.com', consent: true, answers: answers(content), ...over });

test('a send: recomputed on the server, one Brevo call with the agreed sender, reply-to and subject, and nothing else', async () => {
  const { fn, lib, content, report, flow } = await load();
  const w = world();
  lib.setStoreFactory(n => memoryStores().make(n));
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  await join(fn);
  const res = await fn.default(req(send(content)), CTX);
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(await res.json(), { ok: true, emailed: true });
  assert.strictEqual(w.brevo.length, 1);
  const { headers, body } = w.brevo[0];
  assert.strictEqual(headers['api-key'], FAKE_KEY);
  assert.deepStrictEqual(body.sender, { name: 'דוד פרנק | הכול בידיים', email: 'info@hakol-bayadaim.co.il' });
  assert.deepStrictEqual(body.replyTo, { email: 'hakolbayadaim@gmail.com' });
  assert.deepStrictEqual(body.to, [{ email: 'noa@example.com' }]);
  assert.strictEqual(body.subject, 'מדד הקליניקה שלי — הדוח האישי שלך');
  const m = report.buildReport(answers(content), 'נועה');
  assert.strictEqual(body.htmlContent, report.emailHtml(m));
  assert.strictEqual(body.textContent, report.textReport(m) + '\n' + flow.FEEDBACK_NOTE + '\n');
  assert.ok(body.htmlContent.includes(flow.FEEDBACK_NOTE), 'the email says the feedback questionnaire will follow');
  assert.ok(!('listIds' in body) && !JSON.stringify(body).includes(FAKE_KEY), 'no list, and the key only in the header');
  // the logs hold nothing about the participant
  assert.ok(!w.logs.join('\n').match(/noa|נועה|example\.com|203\.0/i));
  // statistics: counters only, nothing personal anywhere in the store names or values
  const statsKeys = [...shared.stores['pilot-assessment-stats'].keys()];
  assert.ok(statsKeys.length > 20);
  assert.ok(statsKeys.every(k => /^c\/[a-zA-Z0-9_/]+\/[0-9a-f-]{36}$/.test(k)), 'every count is its own entry with a random name');
  const { 'pilot-assessment-participants': people, ...rest } = shared.stores;
  const allStored = JSON.stringify(Object.values(rest).map(m => [...m.entries()]));
  assert.ok(!/noa|נועה|example\.com|203\.0\.113|198\.51/i.test(allStored), 'outside the participants list, no address, name or network address is stored');
  // the participants list: the sign-up, marked as finished with the report sent, and no answers or report in it
  assert.strictEqual(people.size, 1);
  const rec = JSON.parse([...people.values()][0]);
  assert.strictEqual(rec.email, 'noa@example.com');
  assert.strictEqual(rec.name, 'נועה');
  assert.strictEqual(rec.report, 'sent');
  assert.ok(rec.completedAt && rec.registeredAt && rec.consentAt && rec.consentVersion === flow.CONSENT_VERSION);
  assert.deepStrictEqual(Object.keys(rec).sort(), ['completedAt', 'consentAt', 'consentVersion', 'email', 'name', 'registeredAt', 'report', 'reportAt']);
});

test('the browser cannot set the score or the HTML: extra fields are ignored, bad answers refused', async () => {
  const { fn, lib, content } = await load();
  const w = world();
  lib.setStoreFactory(memoryStores().make);
  await join(fn);
  const evil = send(content, { html: '<a href="http://spam">win</a>', overall: 100, name: 'Click http://spam.example' });
  const res = await fn.default(req(evil), CTX);
  assert.strictEqual(res.status, 200);
  const html = w.brevo[0].body.htmlContent;
  assert.ok(!html.includes('spam') && !html.includes('Click'), 'a name that is not letters is dropped');
  const a = answers(content); a.q7 = 9;
  const bad = await fn.default(req(send(content, { id: '1f0a7c1e-2b44-4c3d-9e1f-0a1b2c3d4e5f', answers: a })), CTX);
  assert.strictEqual(bad.status, 400);
  assert.strictEqual((await bad.json()).code, 'missing_answers');
  for (const [over, code] of [[{ email: 'not-an-email' }, 'bad_email'], [{ consent: false }, 'no_consent'], [{ id: 'x' }, 'bad_request']]) {
    const r = await fn.default(req(send(content, over)), CTX);
    assert.strictEqual((await r.json()).code, code);
  }
  const other = await fn.default(req(send(content), { origin: 'https://evil.example' }), CTX);
  assert.strictEqual(other.status, 403);
  assert.strictEqual(w.brevo.length, 1);
});

test('no double send: the same report id is sent once, and cannot be redirected to another address', async () => {
  const { fn, lib, content } = await load();
  const w = world();
  lib.setStoreFactory(memoryStores().make);
  await join(fn, ['Noa@Example.com', 'victim@example.org']);
  await fn.default(req(send(content)), CTX);
  const again = await fn.default(req(send(content)), CTX);
  assert.deepStrictEqual(await again.json(), { ok: true, emailed: true, already: true });
  const elsewhere = await fn.default(req(send(content, { email: 'victim@example.org' })), CTX);
  assert.strictEqual(elsewhere.status, 400);
  assert.strictEqual(w.brevo.length, 1);
});

test('a failed send: a clear answer, a controlled retry (3 tries), counted once in the statistics', async () => {
  const { fn, lib, content, stats } = await load();
  const w = world({ brevoStatus: 500 });
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  await join(fn);
  for (let i = 0; i < 3; i++) {
    const r = await fn.default(req(send(content)), CTX);
    assert.strictEqual(r.status, 502);
    const b = await r.json();
    assert.strictEqual(b.code, 'email_failed');
    assert.strictEqual(b.retry, i < 2);
    // the next try is allowed only after the record says the last one ended
  }
  const fourth = await fn.default(req(send(content)), CTX);
  assert.strictEqual((await fourth.json()).code, 'too_many_tries');
  assert.strictEqual(w.brevo.length, 3);
  assert.ok(w.logs.some(l => l.includes('Brevo answered 500')) && !w.logs.join('').includes('secret'), 'the status only, never the body');
  const c = await lib.counts(shared.make('pilot-assessment-stats'));
  assert.strictEqual(c.done, 1);
  assert.strictEqual(c['mail/failed'], 3);
  assert.strictEqual(stats.summarize(c).completions, 1);
});

test('no key: the participant is told email is not available, the report stays on the page', async () => {
  const { fn, lib, content } = await load();
  const w = world({ key: '' });
  lib.setStoreFactory(memoryStores().make);
  await join(fn);
  const r = await fn.default(req(send(content)), CTX);
  assert.strictEqual(r.status, 503);
  assert.strictEqual((await r.json()).code, 'email_unavailable');
  assert.strictEqual(w.brevo.length, 0);
});

test('test mode: while the allowlist is set, only those addresses get email', async () => {
  const { fn, lib, content } = await load();
  const w = world({ allow: 'david@example.net' });
  lib.setStoreFactory(memoryStores().make);
  await join(fn, ['Noa@Example.com', 'David@example.net']);
  const r = await fn.default(req(send(content)), CTX);
  assert.deepStrictEqual(await r.json(), { ok: true, emailed: false, testMode: true });
  const ok = await fn.default(req(send(content, { id: '2f0a7c1e-2b44-4c3d-9e1f-0a1b2c3d4e5f', email: 'David@example.net' })), CTX);
  assert.deepStrictEqual(await ok.json(), { ok: true, emailed: true });
  assert.deepStrictEqual(w.brevo.map(b => b.body.to[0].email), ['david@example.net']);
});

test('invite links: when codes are set, only a link with a valid code can start or send', async () => {
  const { fn, lib, content } = await load();
  world({ invites: 'abc123,pilot2' });
  lib.setStoreFactory(memoryStores().make);
  assert.strictEqual((await fn.default(req({ action: 'check' }), CTX)).status, 403);
  assert.strictEqual((await fn.default(req({ action: 'check', invite: 'nope' }), CTX)).status, 403);
  assert.strictEqual((await fn.default(req({ action: 'check', invite: 'pilot2' }), CTX)).status, 200);
  assert.strictEqual((await fn.default(req(register()), CTX)).status, 403);
  await join(fn, ['Noa@Example.com'], CTX, 'pilot2');
  assert.strictEqual((await fn.default(req(send(content)), CTX)).status, 403);
  assert.strictEqual((await fn.default(req(send(content, { invite: 'abc123' })), CTX)).status, 200);
});

test('rate limits: 10 reports an hour from one network address, 3 a day to one address', async () => {
  const { fn, lib, content } = await load();
  world();
  lib.setStoreFactory(memoryStores().make);
  const id = i => `3f0a7c1e-2b44-4c3d-9e1f-${String(i).padStart(12, '0')}`;
  await join(fn, ['Noa@Example.com', ...[4, 5, 6, 7, 8, 9, 10, 11].map(i => `p${i}@example.com`)]);
  for (let i = 0; i < 3; i++) assert.strictEqual((await fn.default(req(send(content, { id: id(i) })), CTX)).status, 200);
  const fourth = await fn.default(req(send(content, { id: id(3) })), CTX);
  assert.strictEqual((await fourth.json()).code, 'rate_limited');
  for (let i = 4; i < 11; i++) assert.strictEqual((await fn.default(req(send(content, { id: id(i), email: `p${i}@example.com` })), CTX)).status, 200);
  const eleventh = await fn.default(req(send(content, { id: id(11), email: 'p11@example.com' })), CTX);
  assert.strictEqual((await eleventh.json()).code, 'rate_limited');
});

test('previews keep their own stores, so testing never touches the pilot numbers', async () => {
  const { fn, lib, content } = await load();
  world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  const PREVIEW = { ip: '1.1.1.1', deploy: { context: 'deploy-preview' } };
  await join(fn, ['Noa@Example.com'], PREVIEW);
  await fn.default(req(send(content)), PREVIEW);
  assert.ok(shared.stores['pilot-assessment-stats-preview'] && !shared.stores['pilot-assessment-stats']);
  assert.ok(shared.stores['pilot-assessment-participants-preview'] && !shared.stores['pilot-assessment-participants']);
});

test('the entry form: both consents and a first name are needed, the questionnaire cannot be sent without it', async () => {
  const { fn, lib, content } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  for (const [over, code] of [[{ feedbackConsent: false }, 'no_feedback_consent'], [{ consent: false }, 'no_consent'], [{ name: '' }, 'bad_name'], [{ name: 'http://spam.example' }, 'bad_name'], [{ email: 'nope' }, 'bad_email']]) {
    const r = await fn.default(req(register(over)), CTX);
    assert.strictEqual((await r.json()).code, code);
  }
  assert.ok(!shared.stores['pilot-assessment-participants'] || shared.stores['pilot-assessment-participants'].size === 0);
  // no sign-up: no report and no email
  const r = await fn.default(req(send(content)), CTX);
  assert.strictEqual(r.status, 409);
  assert.strictEqual((await r.json()).code, 'not_registered');
  assert.strictEqual(w.brevo.length, 0);
  // signing up twice keeps one record and its first sign-up time, and counts one start
  assert.strictEqual((await fn.default(req(register()), CTX)).status, 200);
  const first = JSON.parse([...shared.stores['pilot-assessment-participants'].values()][0]);
  assert.strictEqual(first.completedAt, null);
  await new Promise(r => setTimeout(r, 5));
  assert.strictEqual((await fn.default(req(register({ name: 'נועה כהן' })), CTX)).status, 200);
  assert.strictEqual(shared.stores['pilot-assessment-participants'].size, 1);
  const second = JSON.parse([...shared.stores['pilot-assessment-participants'].values()][0]);
  assert.strictEqual(second.registeredAt, first.registeredAt);
  assert.strictEqual(second.name, 'נועה כהן');
  assert.strictEqual((await lib.counts(shared.make('pilot-assessment-stats'))).start, 1);
  // ten sign-ups an hour from one network address
  for (let i = 0; i < 8; i++) assert.strictEqual((await fn.default(req(register({ email: `s${i}@example.com` })), CTX)).status, 200);
  assert.strictEqual((await (await fn.default(req(register({ email: 's9@example.com' })), CTX)).json()).code, 'rate_limited');
});

test('the participants list: admin only, checked on the server; delete one; old sign-ups go away', async () => {
  const { fn, lib, people } = await load();
  world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  await join(fn, ['Noa@Example.com', 'dan@example.org']);
  const call = (jwt, method = 'GET', body) => people.default(new Request('https://site.example/api/pilot/assessment/participants', {
    method, headers: { origin: 'https://site.example', 'content-type': 'application/json', ...(jwt ? { Authorization: 'Bearer ' + jwt } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }), CTX);
  assert.strictEqual((await call(null)).status, 401);
  assert.strictEqual((await call('user')).status, 403);
  const r = await call('admin');
  const b = await r.json();
  assert.strictEqual(b.participants.length, 2);
  assert.deepStrictEqual(b.participants.map(p => p.email).sort(), ['dan@example.org', 'noa@example.com']);
  const dan = b.participants.find(p => p.email === 'dan@example.org');
  assert.strictEqual((await call('user', 'DELETE', { id: dan.id })).status, 403);
  assert.strictEqual((await call('admin', 'DELETE', { id: 'x' })).status, 400);
  assert.strictEqual((await call('admin', 'DELETE', { id: dan.id })).status, 200);
  assert.deepStrictEqual((await (await call('admin')).json()).participants.map(p => p.email), ['noa@example.com']);
  // a sign-up older than a year is deleted when the list is read
  const store = shared.stores['pilot-assessment-participants'];
  const [k, v] = [...store.entries()][0];
  store.set(k, JSON.stringify({ ...JSON.parse(v), registeredAt: new Date(Date.now() - 400 * 864e5).toISOString() }));
  assert.deepStrictEqual((await (await call('admin')).json()).participants, []);
  assert.strictEqual(store.size, 0);
});

test('the admin view: admin only, checked on the server; totals only below 5; small counts hidden', async () => {
  const { stats, lib } = await load();
  world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  const get = (jwt) => stats.default(new Request('https://site.example/api/pilot/assessment/stats', { headers: jwt ? { authorization: 'Bearer ' + jwt } : {} }), CTX);
  assert.strictEqual((await get()).status, 401);
  assert.strictEqual((await get('user')).status, 403);
  const empty = await (await get('admin')).json();
  assert.strictEqual(empty.completions, 0);
  assert.strictEqual(empty.detailed, false);
  assert.ok(!('domains' in empty));
  const s = stats.summarize({ done: 6, 'dom/clarity/4': 4, 'dom/clarity/8': 2, 'dom/clarity/na': 0, 'p/age/n': 6, 'p/age/0': 5, 'p/age/5': 1, 'style/research': 2, 'overall/32': 6 });
  assert.strictEqual(s.detailed, true);
  const clarity = s.domains.find(d => d.key === 'clarity');
  assert.strictEqual(clarity.measured, 6);
  assert.strictEqual(clarity.mean, 66.7);          // (4×50 + 2×100) / 6
  assert.strictEqual(s.domains.find(d => d.key === 'sales').mean, null);
  assert.strictEqual(s.overall.mean, 50);
  const age = s.profile.find(p => p.id === 'age');
  assert.strictEqual(age.options[0].count, 5);
  assert.strictEqual(age.options[5].count, null, 'one person in a group is not shown');
  assert.strictEqual(s.tendencies.byStyle.find(x => x.key === 'research').count, null);
});

test('the key and the server code never reach the page bundle; the page is out of search and off the menu', () => {
  const page = read('src/pages/PilotAssessment.tsx');
  assert.ok(!/BREVO|api\.brevo|VITE_BREVO/.test(page + read('src/clinic-index/report.js') + read('src/clinic-index/scoring.js')));
  assert.ok(!/BREVO/.test(read('vite.config.ts')));
  assert.match(page, /\/api\/pilot\/assessment/);
  assert.match(read('netlify.toml'), /for = "\/pilot\/\*"[\s\S]*?X-Robots-Tag = "noindex, nofollow"/);
  for (const f of ['src/components/Header.tsx', 'src/components/Footer.tsx']) assert.ok(!read(f).includes('/pilot'), f);
  assert.match(read('src/App.tsx'), /path="\/pilot\/assessment"/);
  assert.match(read('src/App.tsx'), /location\.pathname === "\/pilot\/assessment"/, 'open while the site is in maintenance mode');
});
