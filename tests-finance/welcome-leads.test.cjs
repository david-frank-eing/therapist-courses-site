// The /welcome landing page and its leads (18/11/2026).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const { validateLead, normalizePhone, normalizeEmail, handler } = require(path.join(root, 'netlify/functions/lead-submit.js'));

const good = { name: 'דנה כהן', phone: '050-123 4567', email: 'Dana@Example.com', note: 'שיווק', consent: true, source: 'wa' };

test('the migration closes the table to the public and keeps the consent', () => {
  const sql = read('supabase/migrations/20261118000000_leads.sql');
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON public\.leads FROM anon/);
  assert.match(sql, /consent\s+BOOLEAN NOT NULL CHECK \(consent = true\)/);
  assert.match(sql, /email\s+TEXT NOT NULL/);
  assert.ok(!/FOR (SELECT|INSERT)[^;]*(true|anon)/i.test(sql.replace(/--.*$/gm, '')), 'no public policy');
  assert.ok(!/DROP TABLE|TRUNCATE|DELETE FROM/i.test(sql.replace(/--.*$/gm, '')));
  assert.ok(!/[֐-׿]/.test(sql), 'no Hebrew in SQL that David pastes');
});

test('a valid lead is cleaned: phone to local format, email to lower case', () => {
  const r = validateLead(good);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.lead.phone, '0501234567');
  assert.strictEqual(r.lead.email, 'dana@example.com');
  assert.strictEqual(r.lead.consent, true);
  assert.strictEqual(r.lead.source, 'wa');
});

test('+972 numbers become 0-numbers, bad numbers are refused', () => {
  assert.strictEqual(normalizePhone('+972 50-123-4567'), '0501234567');
  assert.strictEqual(normalizePhone('03-1234567'), '031234567');
  for (const bad of ['123', '', 'abc', '05012', '0501234567890', null]) assert.strictEqual(normalizePhone(bad), '', String(bad));
});

test('a lead is refused without a name, a phone, an email or the consent', () => {
  assert.strictEqual(validateLead({ ...good, name: 'א' }).ok, false);
  assert.strictEqual(validateLead({ ...good, phone: '12' }).ok, false);
  assert.strictEqual(validateLead({ ...good, email: 'nope' }).ok, false);
  assert.strictEqual(validateLead({ ...good, email: 'a@b' }).ok, false);
  assert.strictEqual(validateLead({ ...good, consent: false }).ok, false);
  assert.strictEqual(validateLead({ ...good, consent: 'true' }).ok, false, 'only a real true counts');
  assert.strictEqual(validateLead({ ...good, consent: undefined }).ok, false);
  assert.strictEqual(validateLead(null).ok, false);
});

test('long text is cut and control characters removed; source keeps only safe characters', () => {
  const r = validateLead({ ...good, name: 'x'.repeat(300), note: 'y'.repeat(900) + '\u0000', source: 'Ad<script>1_a-b' });
  assert.strictEqual(r.lead.name.length, 80);
  assert.strictEqual(r.lead.note.length, 500);
  assert.strictEqual(r.lead.source, 'adscript1_a-b');
  assert.strictEqual(normalizeEmail('a'.repeat(120) + '@b.co'), '', 'email over 120 characters');
});

test('the function answers 405, 413, 400 and the honeypot without touching the database', async () => {
  const saved = { u: process.env.SUPABASE_URL, k: process.env.SUPABASE_SERVICE_KEY };
  delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY;
  const realFetch = global.fetch;
  global.fetch = () => { throw new Error('the function must not call the network here'); };
  try {
    assert.strictEqual((await handler({ httpMethod: 'GET' })).statusCode, 405);
    assert.strictEqual((await handler({ httpMethod: 'POST', body: 'x'.repeat(5000) })).statusCode, 413);
    assert.strictEqual((await handler({ httpMethod: 'POST', body: '{not json' })).statusCode, 400);
    assert.strictEqual((await handler({ httpMethod: 'POST', body: JSON.stringify({ ...good, consent: false }) })).statusCode, 400);
    const bot = await handler({ httpMethod: 'POST', body: JSON.stringify({ ...good, website: 'http://spam' }) });
    assert.strictEqual(bot.statusCode, 200, 'a bot is told ok and nothing is saved');
    assert.deepStrictEqual(JSON.parse(bot.body), { ok: true });
    const noEnv = await handler({ httpMethod: 'POST', body: JSON.stringify(good) });
    assert.strictEqual(noEnv.statusCode, 500);
    assert.ok(!/50123|dana/i.test(noEnv.body), 'an error never echoes the visitor details');
  } finally {
    global.fetch = realFetch;
    if (saved.u) process.env.SUPABASE_URL = saved.u;
    if (saved.k) process.env.SUPABASE_SERVICE_KEY = saved.k;
  }
});

test('the function saves a good lead, then sends Telegram, and a Telegram failure keeps the lead', async () => {
  process.env.SUPABASE_URL = 'https://db.example'; process.env.SUPABASE_SERVICE_KEY = 'k';
  process.env.TELEGRAM_BOT_TOKEN = 't'; process.env.TELEGRAM_CHAT_ID = '1';
  const realFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, opt = {}) => {
    calls.push({ url: String(url), method: opt.method || 'GET', body: opt.body });
    if (String(url).includes('api.telegram.org')) throw new Error('telegram down');
    if (opt.method === 'POST') return { ok: true, status: 201, headers: { get: () => null } };
    return { ok: true, status: 200, headers: { get: () => '*/0' } };
  };
  try {
    const res = await handler({ httpMethod: 'POST', body: JSON.stringify(good) });
    assert.strictEqual(res.statusCode, 200);
    const insert = calls.find(c => c.method === 'POST' && c.url.endsWith('/rest/v1/leads'));
    assert.ok(insert, 'the lead was inserted');
    assert.strictEqual(JSON.parse(insert.body).email, 'dana@example.com');
    assert.ok(calls.some(c => c.url.includes('api.telegram.org')), 'telegram was tried');
    assert.ok(!calls.some(c => /or=\(/.test(c.url)), 'no or=(...) filter built from the email');
  } finally {
    global.fetch = realFetch;
    for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID']) delete process.env[k];
  }
});

test('the rate limit refuses a fourth lead from the same phone in a day', async () => {
  process.env.SUPABASE_URL = 'https://db.example'; process.env.SUPABASE_SERVICE_KEY = 'k';
  const realFetch = global.fetch;
  let inserted = false;
  global.fetch = async (url, opt = {}) => {
    if (opt.method === 'POST') { inserted = true; return { ok: true, status: 201, headers: { get: () => null } }; }
    return { ok: true, status: 200, headers: { get: () => '0-0/3' } };
  };
  try {
    const res = await handler({ httpMethod: 'POST', body: JSON.stringify(good) });
    assert.strictEqual(res.statusCode, 429);
    assert.strictEqual(inserted, false);
  } finally {
    global.fetch = realFetch;
    delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY;
  }
});

test('the page: consent box is empty by default and required, email field exists, no direct database write', () => {
  const page = read('src/pages/Welcome.tsx');
  assert.match(page, /useState\(false\);\s*\n\s*const \[website/, 'consent starts unchecked');
  assert.match(page, /if \(!consent\) return setError/);
  assert.match(page, /id="lead-email"/);
  assert.match(page, /id="lead-phone"/);
  assert.match(page, /lead-submit/);
  assert.ok(!/supabase/i.test(page), 'the page never talks to Supabase directly');
  assert.match(page, /aria-hidden="true"[^>]*>\s*\n?\s*<label htmlFor="lead-website"/, 'honeypot hidden from screen readers');
  assert.ok(!/left:\s*"-\d+px"/.test(page), 'a far-off-screen honeypot makes the RTL page scroll sideways');
  const app = read('src/App.tsx');
  assert.match(app, /location\.pathname === "\/welcome"/, 'the maintenance gate must let guests see /welcome');
});

test('the page speaks about business and never calls itself a therapy course or training', () => {
  const page = read('src/pages/Welcome.tsx');
  assert.ok(!/קורס טיפולי|הכשרה מקצועית/.test(page), 'the page does not describe itself as a therapy course or a professional training');
  for (const phrase of ['תוכן מקצועי', 'ללמוד לטפל', 'הכשרה טיפולית', 'קורס הכשרה']) {
    assert.ok(!page.includes(phrase), 'must not promise: ' + phrase);
  }
});

test('the route, the admin tab and the leads screen exist', () => {
  assert.match(read('src/App.tsx'), /<Route path="\/welcome" element=\{<Welcome \/>\} \/>/);
  const admin = read('src/pages/Admin.tsx');
  assert.match(admin, /<TabsTrigger value="leads">/);
  assert.match(admin, /<LeadsManager /);
  const mgr = read('src/components/admin/LeadsManager.tsx');
  assert.match(mgr, /mailto:\$\{r\.email\}/);
  assert.match(mgr, /consent_at/);
});

// 21/12/2026: the consent wording is saved with every new lead, by version, and the wording comes from the server.
const { CONSENT_TEXTS } = require(path.join(root, 'netlify/functions/lead-submit.js'));

test('consent: the server keeps the version and its wording; an unknown or missing version is the old contact wording', () => {
  const join = validateLead({ ...good, consent_version: 'marketing-v1' }).lead;
  assert.strictEqual(join.consent_version, 'marketing-v1');
  assert.strictEqual(join.consent_text, 'אני מאשר/ת לקבל מהכול בידיים עדכונים, תוכן ודברי פרסומת במייל, ב-SMS ובוואטסאפ. אפשר להסיר את עצמי בכל עת.');
  for (const v of [undefined, '', 'made-up', 'toString', '__proto__', { x: 1 }]) {
    const l = validateLead({ ...good, consent_version: v }).lead;
    assert.strictEqual(l.consent_version, 'contact-v1', String(v));
    assert.strictEqual(l.consent_text, CONSENT_TEXTS['contact-v1']);
  }
  const forged = validateLead({ ...good, consent_version: 'marketing-v1', consent_text: 'something else' }).lead;
  assert.strictEqual(forged.consent_text, CONSENT_TEXTS['marketing-v1'], 'the page cannot write its own wording');
});

test('consent: every form shows exactly the wording of the version it sends', () => {
  const form = read('src/components/landing/LandingForm.tsx');
  const version = /CONSENT_VERSION = "([^"]+)"/.exec(form)[1];
  const text = /CONSENT_TEXT = "([^"]+)"/.exec(form)[1];
  assert.strictEqual(version, 'marketing-v1');
  assert.strictEqual(text, CONSENT_TEXTS[version]);
  assert.match(form, /<span>\{CONSENT_TEXT\}<\/span>/);
  assert.match(form, /consent_version: CONSENT_VERSION/);
  // the /welcome form and the workshop window send no version: they still show the contact wording
  for (const p of ['src/pages/Welcome.tsx', 'src/components/WorkshopPopup.tsx']) {
    const s = read(p);
    assert.ok(!s.includes('consent_version'), p);
    assert.ok(s.replace(/\s+/g, ' ').includes(CONSENT_TEXTS['contact-v1']), p);
  }
});

test('consent: the database file only adds the two columns, and the admin list loads before it is run', () => {
  const sql = read('supabase/migrations/20261221000000_leads_consent_text.sql');
  const code = sql.replace(/--.*$/gm, '');
  assert.match(code, /ADD COLUMN IF NOT EXISTS consent_version TEXT NOT NULL DEFAULT ''/);
  assert.match(code, /ADD COLUMN IF NOT EXISTS consent_text\s+TEXT NOT NULL DEFAULT ''/);
  assert.ok(!/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT)\b/i.test(code), 'existing leads are not touched');
  assert.ok(!/[֐-׿]/.test(sql), 'no Hebrew in SQL that David pastes');
  const mgr = read('src/components/admin/LeadsManager.tsx');
  assert.match(mgr, /COLUMNS \+ ",consent_version,consent_text"/);
  assert.match(mgr, /\/consent_\(text\|version\)\/\.test\(error\.message/);
  assert.match(mgr, /r\.consent_text/);
});

test('consent: before the database file is run, the lead is still saved without the two columns', async () => {
  process.env.SUPABASE_URL = 'https://db.example'; process.env.SUPABASE_SERVICE_KEY = 'k';
  const realFetch = global.fetch;
  const inserts = [];
  global.fetch = async (url, opt = {}) => {
    if (opt.method === 'POST' && String(url).endsWith('/rest/v1/leads')) {
      const row = JSON.parse(opt.body);
      inserts.push(row);
      if ('consent_text' in row) return { ok: false, status: 400, text: async () => '{"code":"PGRST204","message":"Could not find the \'consent_text\' column of \'leads\'"}' };
      return { ok: true, status: 201 };
    }
    return { ok: true, status: 200, headers: { get: () => '*/0' } };
  };
  try {
    const res = await handler({ httpMethod: 'POST', body: JSON.stringify({ ...good, consent_version: 'marketing-v1' }) });
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(inserts.length, 2);
    assert.strictEqual(inserts[0].consent_version, 'marketing-v1');
    assert.ok(!('consent_text' in inserts[1]) && !('consent_version' in inserts[1]));
    assert.strictEqual(inserts[1].email, 'dana@example.com');
  } finally {
    global.fetch = realFetch;
    delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY;
  }
});
