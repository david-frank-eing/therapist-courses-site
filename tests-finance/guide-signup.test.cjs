// Gift guide, stage 5: registration with a code by email, the consent, the hourly limit, the button in the assistant,
// the menu link and the privacy text. A fake database, model and store: no network.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

process.env.ASSISTANT_RETRY_MS = '0';
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const gate = read('src/guide/gate.js');
const page = read('src/guide/main.js');

test('the consent text is the same on both screens, unticked by default, with a link to the privacy page', () => {
  const text = /CONSENT_TEXT = ['"]([^'"]+)['"]/;
  assert.strictEqual(text.exec(gate)[1], text.exec(read('src/components/assistant/ChatPanel.tsx'))[1]);
  assert.match(gate, /const form = \{[^}]*consent: false/);
  assert.match(gate, /href: '\/privacy'/);
  assert.match(gate, /reg && !form\.consent \? 'כדי להשתמש/, 'no sign-up without the tick');
  assert.match(gate, /אל תכתבו פרטים מזהים של מטופלים/);
});

test('a code by email: no account is created from the sign-in side, consent is recorded after the address is proven', () => {
  assert.match(gate, /shouldCreateUser: pending\.mode === 'register'/);
  assert.match(gate, /verifyOtp\(\{ email: pending\.email, token, type: 'email' \}\)/);
  assert.ok(gate.indexOf('verifyOtp(') < gate.indexOf('if (pending.consent) await optIn()'));
  assert.match(gate, /therapy_field/);
  assert.ok(!/signUp\(|password:|localStorage|innerHTML|SERVICE_KEY/.test(gate));
});

test('the opt-in records where the box was ticked, from a closed list', async () => {
  const optIn = require(path.join(root, 'netlify/functions/ai-opt-in.js'));
  const seen = [];
  const real = global.fetch;
  Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_KEY: 'svc' });
  global.fetch = async (url, o = {}) => {
    if (String(url).includes('/auth/v1/user')) return { ok: true, json: async () => ({ id: '11111111-1111-1111-1111-111111111111' }) };
    seen.push(JSON.parse(o.body)); return { ok: true, json: async () => ({}) };
  };
  try {
    for (const source of ['guide', 'bot', undefined, 'admin']) {
      await optIn.handler({ httpMethod: 'POST', headers: { authorization: 'Bearer x' }, body: JSON.stringify({ consent: true, source }) });
    }
  } finally { global.fetch = real; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY; }
  assert.deepStrictEqual(seen.map(s => s.p_source), ['guide', 'bot', 'bot', 'bot']);
  assert.ok(seen.every(s => s.p_consent_version === 'v1-2026-11'));
});

test('until the mail server exists, registration is with a password, and the legal pages show no notes', () => {
  assert.match(gate, /export const EMAIL_CODE = false;/);
  assert.match(gate, /if \(!EMAIL_CODE\) return passwordPanel\(h\);/);
  assert.match(gate, /href: '\/auth\?mode=signup&redirect=\/guide'/);
  for (const p of ['Privacy', 'Terms', 'Accessibility']) {
    const shown = read(`src/pages/${p}.tsx`).replace(/\{\/\*[\s\S]*?\*\/\}|^\s*\/\/.*$/gm, '');
    assert.ok(!/\[[^\]]*(להשלים|עורך הדין|שם המפעיל)/.test(shown), p);
  }
  assert.match(read('src/components/LegalLayout.tsx'), /טיוטה, בבדיקה/);
});

test('the page: registration first, a draft belongs to one account, no consent shows the box', () => {
  assert.match(page, /if \(signedIn !== true\) \{\s+main\.replaceChildren\(signedIn === null/);
  assert.match(page, /if \(userId && S\.owner && S\.owner !== userId\) \{ stopAll\(\); clearDraft\(\); S = exampleState\(false\); \}/);
  assert.match(page, /e\.code === 'no_consent'\) ui\.needConsent = true/);
});

const memoryStore = () => {
  const keys = new Set();
  return { keys, set: async k => { keys.add(k); }, delete: async k => { keys.delete(k); },
    list: async ({ prefix }) => ({ blobs: [...keys].filter(k => k.startsWith(prefix)).map(key => ({ key })) }) };
};

test('the hourly limit: 20 for an account, 200 for an address, a new hour starts again, no raw address is kept', async () => {
  const { allowCall, setRateStore } = await import('../netlify/lib/guide-rate.mjs');
  const store = memoryStore(); setRateStore(() => store);
  const now = Date.UTC(2026, 10, 29, 10, 5);
  const ip = '203.0.113.7';
  try {
    for (let i = 0; i < 20; i++) assert.strictEqual(await allowCall({ userId: 'u1', ip, salt: 's', now }), true, 'call ' + (i + 1));
    assert.strictEqual(await allowCall({ userId: 'u1', ip, salt: 's', now }), false);
    assert.strictEqual(store.keys.size, 40, 'a refused call leaves nothing');
    assert.ok(![...store.keys].some(k => k.includes(ip)));
    for (let u = 2; u <= 10; u++) for (let i = 0; i < 20; i++) assert.ok(await allowCall({ userId: 'u' + u, ip, salt: 's', now }));
    assert.strictEqual(await allowCall({ userId: 'u11', ip, salt: 's', now }), false, '201st call from one address');
    assert.strictEqual(await allowCall({ userId: 'u1', ip, salt: 's', now: now + 3600 * 1000 }), true);
    assert.ok(![...store.keys].some(k => k.startsWith('user/u1/') && k.includes('/' + Math.floor(now / 3600000) + '/')), 'the old hour is cleared');
  } finally { setRateStore(null); }
});

test('calls that run together cannot pass the limit; a broken store does not stop the work', async () => {
  const { allowCall, setRateStore } = await import('../netlify/lib/guide-rate.mjs');
  const store = memoryStore(); setRateStore(() => store);
  const real = console.error; console.error = () => {};
  try {
    const all = await Promise.all(Array.from({ length: 30 }, () => allowCall({ userId: 'u', salt: 's' })));
    assert.ok(all.filter(Boolean).length <= 20);
    setRateStore(() => { throw new Error('no store'); });
    assert.strictEqual(await allowCall({ userId: 'u', salt: 's' }), true);
  } finally { console.error = real; setRateStore(null); }
});

test('both paid functions ask the limit before counting, and the admin is not limited', () => {
  for (const f of ['netlify/functions/guide-directions.mjs', 'netlify/functions/guide-section.mjs']) {
    const s = read(f);
    assert.match(s, /plan !== 'admin' && !\(await allowCall\(/, f);
    assert.ok(s.indexOf('await allowCall(') < s.indexOf("'gift_guide_authorize_") , f);
  }
});

test('the assistant answers a request for a guide with a fixed line and a button, outside the question count', async () => {
  const chat = require(path.join(root, 'netlify/functions/assistant-chat.js'));
  const out = chat.validateChatOutput({ kind: 'guide', text: 'המדריך: 1. פתיחה...', options: ['x'] });
  assert.strictEqual(out.kind, 'guide');
  assert.deepStrictEqual(out.options, []);
  assert.match(out.text, /^אפשר ליצור מדריך מתנה/);
  assert.match(chat.buildChatSystem({}), /- guide: המטפל מבקש ליצור מדריך מתנה/);
  const panel = read('src/components/assistant/ChatPanel.tsx');
  assert.match(panel, /b\.kind === "guide" && \([\s\S]{0,200}<a href="\/guide">יצירת מדריך מתנה<\/a>/);
  const src = read('netlify/functions/assistant-chat.js');
  assert.match(src, /const aside = offTopic \|\| out\.kind === 'guide';/);
});

test('the menu has a normal link to the generator, and the privacy page covers it', () => {
  const header = read('src/components/Header.tsx');
  assert.match(header, /label: "מחולל מדריך מתנה", short: "מדריך מתנה", href: "\/guide", standalone: true/);
  assert.strictEqual((header.match(/startsWith\("\/"\) && !link\.standalone/g) || []).length, 2);
  assert.match(read('src/pages/Privacy.tsx'), /מחולל מדריכי המתנה:[\s\S]*איננו שומרים אותם/);
});
