// The server side of the "מדד הקליניקה שלי" pilot (20-21/12/2026): sign-up with a personal link by email, the feedback
// email the same day and one reminder, the feedback answers in the admin list; the report is recomputed on the server, sent once,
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
  followups: (await import('../netlify/functions/pilot-assessment-followups.mjs')),
  feedback: (await import('../src/clinic-index/feedback.js')),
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
  const w = { brevo: [], logs: [], brevoStatus };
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
      return { ok: w.brevoStatus < 300, status: w.brevoStatus, json: async () => ({}), text: async () => '{"secret":"body"}' };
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

// ---- the sign-up (21/12/2026): it emails a personal link; everything after it goes by that link ----
const PEOPLE = (ctx = CTX) => 'pilot-assessment-participants' + (ctx.deploy && ctx.deploy.context === 'production' ? '' : '-preview');
const register = (over = {}) => ({ action: 'register', name: 'נועה', email: 'Noa@Example.com', consent: true, feedbackConsent: true, ...over });
let tokens = {};
// Signs people up from another network address (so the report limits below stay untouched), takes each personal link
// from the participants store, and leaves the link emails out of w.brevo so the tests below count report emails only.
async function join(fn, w, shared, emails = ['Noa@Example.com'], ctx = CTX, invite) {
  tokens = {};
  for (const email of emails) {
    const r = await fn.default(req(register({ email, invite })), { ...ctx, ip: '198.51.100.9' });
    assert.strictEqual(r.status, 200, 'sign-up of ' + email);
  }
  for (const v of shared.stores[PEOPLE(ctx)].values()) { const rec = JSON.parse(v); if (rec.email) tokens[rec.email] = rec.token; }
  w.brevo = w.brevo.filter(b => !b.body.tags.includes('clinic-index-link'));
  return tokens;
}
const send = (content, over = {}) => ({ action: 'send', id: ID, token: tokens['noa@example.com'], answers: answers(content), ...over });
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const firstRec = (m) => JSON.parse([...m.entries()].find(([k]) => k.startsWith('p/'))[1]);

test('the sign-up: the privacy consent and a first name (feedback optional since 27/12/2026); one record per address; the personal link goes out by email', async () => {
  const { fn, lib, flow } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  for (const [over, code] of [[{ consent: false }, 'no_consent'], [{ name: '' }, 'bad_name'], [{ name: 'http://spam.example' }, 'bad_name'], [{ email: 'nope' }, 'bad_email']]) {
    const r = await fn.default(req(register(over)), CTX);
    assert.strictEqual((await r.json()).code, code);
  }
  assert.strictEqual(w.brevo.length, 0);
  const r = await fn.default(req(register()), CTX);
  assert.deepStrictEqual(await r.json(), { ok: true, emailed: true });
  const people = shared.stores['pilot-assessment-participants'];
  const rec = firstRec(people);
  assert.match(rec.token, /^[0-9a-f]{48}$/);
  assert.strictEqual(rec.email, 'noa@example.com');
  assert.strictEqual(rec.consentVersion, flow.CONSENT_VERSION);
  assert.strictEqual(rec.linkMail, 'sent');
  // the link email: to that address only, with the personal link on this site, and nothing about a workshop
  assert.strictEqual(w.brevo.length, 1);
  const m = w.brevo[0].body;
  assert.deepStrictEqual(m.to, [{ email: 'noa@example.com' }]);
  assert.deepStrictEqual(m.tags, ['clinic-index-link']);
  assert.ok(m.htmlContent.includes(`https://site.example/clinic-index?t=${rec.token}`));
  assert.ok(m.textContent.includes(`https://site.example/clinic-index?t=${rec.token}`));
  assert.ok(m.htmlContent.includes(`https://site.example/clinic-index/remove?t=${rec.token}`), 'a link to leave the list');
  assert.strictEqual(rec.feedbackConsent, true);
  assert.ok(!/פיילוט/.test(m.htmlContent + m.subject), 'no word about a pilot');
  assert.ok(!/סדנ/.test(m.htmlContent + m.subject));
  // signing up again: the same record, the same link, the first sign-up time
  await new Promise(r => setTimeout(r, 5));
  assert.strictEqual((await fn.default(req(register({ name: 'נועה כהן' })), CTX)).status, 200);
  const recs = [...people.entries()].filter(([k]) => k.startsWith('p/')).map(([, v]) => JSON.parse(v));
  assert.strictEqual(recs.length, 1);
  assert.strictEqual(recs[0].token, rec.token);
  assert.strictEqual(recs[0].registeredAt, rec.registeredAt);
  assert.strictEqual(recs[0].name, 'נועה כהן');
  assert.strictEqual((await lib.counts(shared.make('pilot-assessment-stats'))).start, 1);
  // three link emails a day to one address
  assert.strictEqual((await fn.default(req(register()), CTX)).status, 200);
  assert.strictEqual((await (await fn.default(req(register()), CTX)).json()).code, 'rate_limited');
  // ten sign-ups an hour from one network address
  for (let i = 0; i < 7; i++) assert.strictEqual((await fn.default(req(register({ email: `s${i}@example.com` })), CTX)).status, 200);
  assert.strictEqual((await (await fn.default(req(register({ email: 's9@example.com' })), CTX)).json()).code, 'rate_limited');
});

test('the personal link: the questionnaire and the report go only by a valid link', async () => {
  const { fn, lib, content } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  await join(fn, w, shared);
  const open = async (token) => fn.default(req({ action: 'open', token }), CTX);
  assert.deepStrictEqual(await (await open(tokens['noa@example.com'])).json(), { ok: true, name: 'נועה', feedback: true });
  for (const t of ['', 'x', 'a'.repeat(48), tokens['noa@example.com'].toUpperCase()]) {
    const r = await open(t);
    assert.strictEqual(r.status, 403);
    assert.strictEqual((await r.json()).code, 'bad_link');
  }
  const r = await fn.default(req(send(content, { token: 'b'.repeat(48) })), CTX);
  assert.strictEqual((await r.json()).code, 'bad_link');
  assert.strictEqual(w.brevo.length, 0);
  // an email or a name in the request changes nothing: the report goes to the address that signed up
  const ok = await fn.default(req(send(content, { email: 'someone-else@example.org', name: 'Click' })), CTX);
  assert.strictEqual(ok.status, 200);
  assert.deepStrictEqual(w.brevo.map(b => b.body.to[0].email), ['noa@example.com']);
});

test('a send: recomputed on the server, one Brevo call with the agreed sender, reply-to and subject, and nothing else', async () => {
  const { fn, lib, content, report, flow } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  await join(fn, w, shared);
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
  const removeUrl = `https://site.example/clinic-index/remove?t=${tokens['noa@example.com']}`;
  assert.strictEqual(body.htmlContent, report.emailHtml(m, { feedback: true, removeUrl }));
  assert.strictEqual(body.textContent, fn.reportEmail(m, { feedback: true, removeUrl }).text);
  assert.ok(body.textContent.startsWith(report.textReport(m) + '\n' + flow.FEEDBACK_NOTE + '\n'));
  assert.ok(body.htmlContent.includes(flow.FEEDBACK_NOTE), 'the email says the feedback questionnaire comes today');
  for (const l of flow.FOLLOW.links) assert.ok(body.htmlContent.includes(l.url) && body.textContent.includes(l.key === 'email' ? l.label : l.url), 'the link to ' + l.key);
  assert.ok(body.htmlContent.includes(removeUrl) && body.textContent.includes(removeUrl), 'a link to leave the list');
  assert.ok(!/פיילוט/.test(body.htmlContent + body.textContent), 'no word about a pilot');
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
  // the participants list: the sign-up and its link, marked as finished with the report sent; no answers or report in it
  const rec = firstRec(people);
  assert.strictEqual(rec.report, 'sent');
  assert.ok(rec.completedAt && rec.reportAt && rec.registeredAt && rec.consentAt);
  assert.deepStrictEqual(Object.keys(rec).sort(), ['completedAt', 'consentAt', 'consentVersion', 'email', 'feedbackConsent', 'linkMail', 'linkMailAt', 'name', 'registeredAt', 'report', 'reportAt', 'token']);
});

test('the browser cannot set the score or the HTML: extra fields are ignored, bad answers refused', async () => {
  const { fn, lib, content } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  await join(fn, w, shared);
  const evil = send(content, { html: '<a href="http://spam">win</a>', overall: 100, name: 'Click http://spam.example' });
  const res = await fn.default(req(evil), CTX);
  assert.strictEqual(res.status, 200);
  const html = w.brevo[0].body.htmlContent;
  assert.ok(!html.includes('spam') && !html.includes('Click'), 'only the name that signed up is used');
  const a = answers(content); a.q7 = 9;
  const bad = await fn.default(req(send(content, { id: '1f0a7c1e-2b44-4c3d-9e1f-0a1b2c3d4e5f', answers: a })), CTX);
  assert.strictEqual(bad.status, 400);
  assert.strictEqual((await bad.json()).code, 'missing_answers');
  for (const [over, code] of [[{ token: 'x' }, 'bad_link'], [{ id: 'x' }, 'bad_request']]) {
    const r = await fn.default(req(send(content, { id: '4f0a7c1e-2b44-4c3d-9e1f-0a1b2c3d4e5f', ...over })), CTX);
    assert.strictEqual((await r.json()).code, code);
  }
  const other = await fn.default(req(send(content), { origin: 'https://evil.example' }), CTX);
  assert.strictEqual(other.status, 403);
  assert.strictEqual(w.brevo.length, 1);
});

test('no double send: the same report id is sent once, and cannot be redirected to another address', async () => {
  const { fn, lib, content } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  await join(fn, w, shared, ['Noa@Example.com', 'victim@example.org']);
  await fn.default(req(send(content)), CTX);
  const again = await fn.default(req(send(content)), CTX);
  assert.deepStrictEqual(await again.json(), { ok: true, emailed: true, already: true });
  const elsewhere = await fn.default(req(send(content, { token: tokens['victim@example.org'] })), CTX);
  assert.strictEqual(elsewhere.status, 400);
  assert.strictEqual(w.brevo.length, 1);
});

test('a failed send: a clear answer, a controlled retry (3 tries), counted once in the statistics', async () => {
  const { fn, lib, content, stats } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  await join(fn, w, shared);
  w.brevoStatus = 500;
  for (let i = 0; i < 3; i++) {
    const r = await fn.default(req(send(content)), CTX);
    assert.strictEqual(r.status, 502);
    const b = await r.json();
    assert.strictEqual(b.code, 'email_failed');
    assert.strictEqual(b.retry, i < 2);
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

test('no key: no sign-up link can go out, and the participant is told email is not available', async () => {
  const { fn, lib } = await load();
  const w = world({ key: '' });
  lib.setStoreFactory(memoryStores().make);
  const r = await fn.default(req(register()), CTX);
  assert.strictEqual(r.status, 503);
  assert.strictEqual((await r.json()).code, 'email_unavailable');
  assert.strictEqual(w.brevo.length, 0);
});

test('test mode: while the allowlist is set, only those addresses get email', async () => {
  const { fn, lib, content } = await load();
  const w = world({ allow: 'david@example.net' });
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  const first = await fn.default(req(register()), { ...CTX, ip: '198.51.100.9' });
  assert.deepStrictEqual(await first.json(), { ok: true, emailed: false, testMode: true });
  await join(fn, w, shared, ['Noa@Example.com', 'David@example.net']);
  const r = await fn.default(req(send(content)), CTX);
  assert.deepStrictEqual(await r.json(), { ok: true, emailed: false, testMode: true });
  const ok = await fn.default(req(send(content, { id: '2f0a7c1e-2b44-4c3d-9e1f-0a1b2c3d4e5f', token: tokens['david@example.net'] })), CTX);
  assert.deepStrictEqual(await ok.json(), { ok: true, emailed: true });
  assert.deepStrictEqual(w.brevo.map(b => b.body.to[0].email), ['david@example.net']);
});

test('invite codes: when codes are set, only the page with a valid code can sign people up', async () => {
  const { fn, lib, content } = await load();
  const w = world({ invites: 'abc123,pilot2' });
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  assert.strictEqual((await fn.default(req({ action: 'check' }), CTX)).status, 403);
  assert.strictEqual((await fn.default(req({ action: 'check', invite: 'nope' }), CTX)).status, 403);
  assert.strictEqual((await fn.default(req({ action: 'check', invite: 'pilot2' }), CTX)).status, 200);
  assert.strictEqual((await fn.default(req(register()), CTX)).status, 403);
  await join(fn, w, shared, ['Noa@Example.com'], CTX, 'pilot2');
  // the personal link is the pass from there on
  assert.strictEqual((await fn.default(req(send(content)), CTX)).status, 200);
});

test('rate limits: 10 reports an hour from one network address, 3 a day to one address', async () => {
  const { fn, lib, content } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  const id = i => `3f0a7c1e-2b44-4c3d-9e1f-${String(i).padStart(12, '0')}`;
  await join(fn, w, shared, ['Noa@Example.com', ...[4, 5, 6, 7, 8, 9, 10, 11].map(i => `p${i}@example.com`)]);
  for (let i = 0; i < 3; i++) assert.strictEqual((await fn.default(req(send(content, { id: id(i) })), CTX)).status, 200);
  const fourth = await fn.default(req(send(content, { id: id(3) })), CTX);
  assert.strictEqual((await fourth.json()).code, 'rate_limited');
  for (let i = 4; i < 11; i++) assert.strictEqual((await fn.default(req(send(content, { id: id(i), token: tokens[`p${i}@example.com`] })), CTX)).status, 200);
  const eleventh = await fn.default(req(send(content, { id: id(11), token: tokens['p11@example.com'] })), CTX);
  assert.strictEqual((await eleventh.json()).code, 'rate_limited');
});

test('previews keep their own stores, so testing never touches the pilot numbers or the list', async () => {
  const { fn, lib, content } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  const PREVIEW = { ip: '1.1.1.1', deploy: { context: 'deploy-preview' } };
  await join(fn, w, shared, ['Noa@Example.com'], PREVIEW);
  await fn.default(req(send(content)), PREVIEW);
  assert.ok(shared.stores['pilot-assessment-stats-preview'] && !shared.stores['pilot-assessment-stats']);
  assert.ok(shared.stores['pilot-assessment-participants-preview'] && !shared.stores['pilot-assessment-participants']);
});

test('the feedback page: by the personal link, every question may be skipped, only known answers are kept', async () => {
  const { fn, lib, feedback } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  await join(fn, w, shared);
  const t = tokens['noa@example.com'];
  assert.strictEqual(feedback.FEEDBACK_Q.length, 10);
  assert.ok(!feedback.FEEDBACK_Q.some(q => /סדנ|ליווי/.test(q.title + (q.options || []).join())), 'no workshop question for now');
  assert.deepStrictEqual(await (await fn.default(req({ action: 'feedback_open', token: t }), CTX)).json(), { ok: true, name: 'נועה', done: false });
  for (const a of [{}, { fit: 6 }, { fit: '4' }, { useful: 9 }, { recommend: -1 }, { surprise: 5 }, null, []]) {
    const r = await fn.default(req({ action: 'feedback', token: t, answers: a }), CTX);
    assert.strictEqual((await r.json()).code, 'bad_feedback', JSON.stringify(a));
  }
  assert.strictEqual((await (await fn.default(req({ action: 'feedback', token: 'c'.repeat(48), answers: { fit: 4 } }), CTX)).json()).code, 'bad_link');
  const long = 'א'.repeat(5000);
  const r = await fn.default(req({ action: 'feedback', token: t, answers: { fit: 4, recommend: 9, action: 1, actionWhat: 'לבנות דף נחיתה', improve: long, extra: 'x' } }), CTX);
  assert.strictEqual(r.status, 200);
  const rec = firstRec(shared.stores['pilot-assessment-participants']);
  assert.deepStrictEqual(Object.keys(rec.feedback).sort(), ['action', 'actionWhat', 'fit', 'improve', 'recommend']);
  assert.strictEqual(rec.feedback.improve.length, feedback.MAX_TEXT);
  assert.ok(rec.feedbackAt);
  assert.strictEqual((await (await fn.default(req({ action: 'feedback_open', token: t }), CTX)).json()).done, true);
  assert.strictEqual((await lib.counts(shared.make('pilot-assessment-stats'))).feedback, 1);
  assert.deepStrictEqual(feedback.feedbackLines({ fit: 4, action: 1, actionWhat: 'x' }), [
    { q: feedback.FEEDBACK_Q[0].title, a: '4 (מתוך 5)' }, { q: feedback.FEEDBACK_Q[6].title, a: 'מתכנן/ת' }, { q: 'מה?', a: 'x' },
  ]);
});

test('when the feedback email goes: about 3 hours after the report, the same day in Israel', async () => {
  const { lib } = await load();
  const il = (s) => Date.parse(s + '+02:00');
  assert.strictEqual(lib.feedbackDueAt(il('2026-12-21T10:00:00')), il('2026-12-21T13:00:00'));
  assert.strictEqual(lib.feedbackDueAt(il('2026-12-21T19:30:00')), il('2026-12-21T21:00:00'));
  assert.strictEqual(lib.feedbackDueAt(il('2026-12-21T22:00:00')), il('2026-12-21T22:30:00'));
  const summer = (s) => Date.parse(s + '+03:00');
  assert.strictEqual(lib.feedbackDueAt(summer('2026-07-01T19:00:00')), summer('2026-07-01T21:00:00'));
});

test('the follow-ups: the feedback email once, one reminder a day later only without feedback, then nothing', async () => {
  const { fn, lib, content, followups } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  process.env.URL = 'https://site.example';
  delete process.env.PILOT_ASSESSMENT_FOLLOWUPS;
  await join(fn, w, shared, ['Noa@Example.com', 'dan@example.org']);
  await fn.default(req(send(content)), CTX);
  await fn.default(req(send(content, { id: '5f0a7c1e-2b44-4c3d-9e1f-0a1b2c3d4e5f', token: tokens['dan@example.org'] })), { ...CTX, ip: '203.0.113.8' });
  w.brevo = [];
  const store = shared.make('pilot-assessment-participants');
  const now = Date.now();
  // right after the report: nothing yet
  assert.deepStrictEqual(await followups.sweep(store, now), { feedback: 0, reminder: 0, failed: 0, skipped: 0 });
  // after the due time: one feedback email each, with the personal feedback link
  const later = now + 3.1 * 3600e3;
  assert.strictEqual((await followups.sweep(store, later)).feedback, 2);
  assert.strictEqual((await followups.sweep(store, later)).feedback, 0, 'never twice');
  const noa = w.brevo.find(b => b.body.to[0].email === 'noa@example.com').body;
  assert.deepStrictEqual(noa.tags, ['clinic-index-feedback']);
  assert.ok(noa.htmlContent.includes(`https://site.example/clinic-index/feedback?t=${tokens['noa@example.com']}`));
  assert.ok(noa.htmlContent.includes(`https://site.example/clinic-index/remove?t=${tokens['noa@example.com']}`));
  assert.ok(!/סדנ/.test(noa.htmlContent));
  // Noa answers; Dan does not
  await fn.default(req({ action: 'feedback', token: tokens['noa@example.com'], answers: { fit: 5 } }), CTX);
  w.brevo = [];
  assert.strictEqual((await followups.sweep(store, later + 23 * 3600e3)).reminder, 0, 'not before a day');
  const next = await followups.sweep(store, later + 24.1 * 3600e3);
  assert.strictEqual(next.reminder, 1);
  assert.deepStrictEqual(w.brevo.map(b => [b.body.to[0].email, b.body.tags[0]]), [['dan@example.org', 'clinic-index-reminder']]);
  // and nothing after the reminder
  w.brevo = [];
  const quiet = await followups.sweep(store, later + 5 * 24 * 3600e3);
  assert.deepStrictEqual([quiet.feedback, quiet.reminder], [0, 0]);
  assert.strictEqual(w.brevo.length, 0);
});

test('feedback is optional: without it, the report and nothing else; old sign-ups (no flag) still get it', async () => {
  const { fn, lib, content, flow, followups } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  process.env.URL = 'https://site.example';
  delete process.env.PILOT_ASSESSMENT_FOLLOWUPS;
  const r = await fn.default(req(register({ feedbackConsent: false })), CTX);
  assert.deepStrictEqual(await r.json(), { ok: true, emailed: true });
  const people = shared.stores['pilot-assessment-participants'];
  const rec = firstRec(people);
  assert.strictEqual(rec.feedbackConsent, false);
  assert.ok(!/משוב/.test(w.brevo[0].body.textContent), 'the link email does not promise a feedback questionnaire');
  assert.deepStrictEqual(await (await fn.default(req({ action: 'open', token: rec.token }), CTX)).json(), { ok: true, name: 'נועה', feedback: false });
  w.brevo = [];
  await fn.default(req({ action: 'send', id: ID, token: rec.token, answers: answers(content) }), CTX);
  assert.strictEqual(w.brevo.length, 1);
  assert.ok(!w.brevo[0].body.htmlContent.includes(flow.FEEDBACK_NOTE) && !w.brevo[0].body.textContent.includes(flow.FEEDBACK_NOTE));
  w.brevo = [];
  const store = shared.make('pilot-assessment-participants');
  const s = await followups.sweep(store, Date.now() + 30 * 24 * 3600e3);
  assert.deepStrictEqual([s.feedback, s.reminder, w.brevo.length], [0, 0, 0], 'no feedback email and no reminder');
  // a sign-up from before 27/12/2026 kept no flag: all of them had agreed, so it is still due
  assert.strictEqual(lib.followupDue({ report: 'sent', reportAt: new Date(0).toISOString() }, Date.now()), 'feedback');
  assert.strictEqual(lib.followupDue({ report: 'sent', reportAt: new Date(0).toISOString(), feedbackConsent: false }, Date.now()), null);
});

test('leaving the list: the link removes the record and its personal link, and no email goes out after it', async () => {
  const { fn, lib, content, followups } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  process.env.URL = 'https://site.example';
  delete process.env.PILOT_ASSESSMENT_FOLLOWUPS;
  await join(fn, w, shared);
  const token = tokens['noa@example.com'];
  await fn.default(req(send(content)), CTX);
  const people = shared.stores['pilot-assessment-participants'];
  assert.ok(people.size >= 2);
  assert.deepStrictEqual(await (await fn.default(req({ action: 'remove_open', token }), CTX)).json(), { ok: true, name: 'נועה' });
  const gone = await fn.default(req({ action: 'remove', token }), CTX);
  assert.deepStrictEqual(await gone.json(), { ok: true });
  assert.strictEqual([...people.keys()].filter(k => k.startsWith('p/') || k.startsWith('t/')).length, 0, 'the record and the link are deleted');
  assert.strictEqual((await (await fn.default(req({ action: 'open', token }), CTX)).json()).code, 'bad_link', 'the personal link stops working');
  assert.deepStrictEqual(await (await fn.default(req({ action: 'remove', token }), CTX)).json(), { ok: true, gone: true }, 'a second click is fine');
  w.brevo = [];
  const s = await followups.sweep(shared.make('pilot-assessment-participants'), Date.now() + 30 * 24 * 3600e3);
  assert.deepStrictEqual([s.feedback, s.reminder, w.brevo.length], [0, 0, 0]);
  assert.strictEqual((await lib.counts(shared.make('pilot-assessment-stats'))).removed, 1);
  assert.ok(!w.logs.join('\n').match(/noa|נועה|example\.com/i), 'nothing personal in the logs');
  const other = await fn.default(req({ action: 'remove', token }, { origin: 'https://evil.example' }), CTX);
  assert.strictEqual(other.status, 403, 'only from the site');
});

test('the follow-ups: an off switch, the allowlist, and a failed send tried again at most 3 times', async () => {
  const { fn, lib, content, followups } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  process.env.URL = 'https://site.example';
  await join(fn, w, shared);
  await fn.default(req(send(content)), CTX);
  w.brevo = [];
  const store = shared.make('pilot-assessment-participants');
  const later = Date.now() + 4 * 3600e3;
  process.env.PILOT_ASSESSMENT_FOLLOWUPS = 'off';
  assert.strictEqual((await followups.sweep(store, later)).off, true);
  assert.strictEqual(w.brevo.length, 0);
  delete process.env.PILOT_ASSESSMENT_FOLLOWUPS;
  w.brevoStatus = 500;
  for (let i = 0; i < 3; i++) assert.strictEqual((await followups.sweep(store, later)).failed, 1);
  assert.strictEqual((await followups.sweep(store, later)).failed, 0, 'gives up after 3 tries');
  assert.strictEqual(firstRec(shared.stores['pilot-assessment-participants']).feedbackMail, 'failed');
  // with the allowlist set, an address outside it gets no follow-up
  const w2 = world({ allow: 'david@example.net' });
  const shared2 = memoryStores(); lib.setStoreFactory(shared2.make);
  await join(fn, w2, shared2, ['David@example.net']);
  const people = shared2.stores['pilot-assessment-participants'];
  const [k, v] = [...people.entries()].find(([key]) => key.startsWith('p/'));
  people.set(k, JSON.stringify({ ...JSON.parse(v), email: 'other@example.com', report: 'sent', reportAt: ago(5) }));
  const s = await followups.sweep(shared2.make('pilot-assessment-participants'));
  assert.deepStrictEqual([s.feedback, s.skipped], [0, 1]);
  assert.strictEqual(w2.brevo.length, 0);
});

test('the participants list: admin only, checked on the server; feedback answers shown; delete one; old sign-ups go away', async () => {
  const { fn, lib, people } = await load();
  const w = world();
  const shared = memoryStores(); lib.setStoreFactory(shared.make);
  await join(fn, w, shared, ['Noa@Example.com', 'dan@example.org']);
  await fn.default(req({ action: 'feedback', token: tokens['noa@example.com'], answers: { quote: 0 } }), CTX);
  const call = (jwt, method = 'GET', body) => people.default(new Request('https://site.example/api/pilot/assessment/participants', {
    method, headers: { origin: 'https://site.example', 'content-type': 'application/json', ...(jwt ? { Authorization: 'Bearer ' + jwt } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }), CTX);
  assert.strictEqual((await call(null)).status, 401);
  assert.strictEqual((await call('user')).status, 403);
  const b = await (await call('admin')).json();
  assert.strictEqual(b.participants.length, 2);
  assert.deepStrictEqual(b.participants.map(p => p.email).sort(), ['dan@example.org', 'noa@example.com']);
  assert.ok(!JSON.stringify(b).includes(tokens['noa@example.com']), 'the personal links are not sent to the page');
  const noa = b.participants.find(p => p.email === 'noa@example.com');
  assert.deepStrictEqual(noa.feedback, [{ q: 'אפשר לצטט את דבריך בלי שם?', a: 'כן' }]);
  assert.deepStrictEqual(noa.answers, { quote: 0 }, 'the raw answers too, for the summary of all the feedback');
  assert.strictEqual(b.participants.find(p => p.email === 'dan@example.org').answers, null);
  const dan = b.participants.find(p => p.email === 'dan@example.org');
  const danToken = tokens['dan@example.org'];
  assert.strictEqual((await call('user', 'DELETE', { id: dan.id })).status, 403);
  assert.strictEqual((await call('admin', 'DELETE', { id: 'x' })).status, 400);
  assert.strictEqual((await call('admin', 'DELETE', { id: dan.id })).status, 200);
  assert.deepStrictEqual((await (await call('admin')).json()).participants.map(p => p.email), ['noa@example.com']);
  assert.strictEqual((await (await fn.default(req({ action: 'open', token: danToken }), CTX)).json()).code, 'bad_link', 'a deleted participant\'s link stops working');
  // a sign-up older than a year is deleted when the list is read, with its link
  const store = shared.stores['pilot-assessment-participants'];
  const [k, v] = [...store.entries()].find(([key]) => key.startsWith('p/'));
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
  assert.ok(!/BREVO|api\.brevo|VITE_BREVO/.test(page + read('src/pages/PilotFeedback.tsx') + read('src/clinic-index/feedback.js') + read('src/clinic-index/report.js') + read('src/clinic-index/scoring.js')));
  assert.ok(!/BREVO/.test(read('vite.config.ts')));
  assert.match(page, /\/api\/pilot\/assessment/);
  assert.match(read('netlify.toml'), /for = "\/pilot\/\*"[\s\S]*?X-Robots-Tag = "noindex, nofollow"/);
  for (const f of ['src/components/Header.tsx', 'src/components/Footer.tsx']) assert.ok(!read(f).includes('/pilot'), f);
  assert.match(read('src/App.tsx'), /path="\/pilot\/assessment"/);
  assert.match(read('src/App.tsx'), /location\.pathname === "\/pilot\/assessment"/, 'open while the site is in maintenance mode');
  assert.match(read('src/App.tsx'), /path="\/pilot\/feedback"/);
  assert.match(read('src/App.tsx'), /location\.pathname === "\/pilot\/feedback"/, 'the feedback page is open in maintenance mode too');
  assert.match(read('netlify.toml'), /\[functions\."pilot-assessment-followups"\]\s*schedule = "\*\/15 \* \* \* \*"/);
});

test('the summary of all the feedback answers, by question, for the admin', async () => {
  const { feedback } = await load();
  const e = (name, answers) => ({ name, at: '2026-12-21T12:00:00Z', answers });
  const s = feedback.summarizeFeedback([
    e('נועה', { fit: 4, clear: 5, useful: 1, action: 1, actionWhat: 'דף נחיתה', recommend: 9, improve: 'יותר דוגמאות', quote: 0 }),
    e('דן', { fit: 2, length: 2, recommend: 6, improve: 'קצר יותר', quote: 1 }),
    { name: 'בלי משוב', at: null, answers: null },
  ]);
  assert.strictEqual(s.total, 2);
  assert.deepStrictEqual(s.questions.map(q => q.id), feedback.FEEDBACK_Q.map(q => q.id));
  const q = (id) => s.questions.find(x => x.id === id);
  assert.strictEqual(q('fit').mean, 3);
  assert.strictEqual(q('fit').answered, 2);
  assert.deepStrictEqual(q('fit').dist.map(d => d.count), [0, 1, 0, 1, 0]);
  assert.strictEqual(q('recommend').mean, 7.5);
  assert.strictEqual(q('recommend').dist.length, 11);
  assert.strictEqual(q('clear').answered, 1);
  assert.deepStrictEqual(q('length').options.map(o => o.count), [0, 0, 1]);
  assert.deepStrictEqual(q('action').notes, [{ name: 'נועה', at: '2026-12-21T12:00:00Z', text: 'דף נחיתה', quote: true }]);
  assert.deepStrictEqual(q('improve').texts.map(t => [t.name, t.text, t.quote]), [['נועה', 'יותר דוגמאות', true], ['דן', 'קצר יותר', false]]);
  assert.strictEqual(q('surprise').answered, 0);
  assert.strictEqual(feedback.summarizeFeedback([]).total, 0);
});
