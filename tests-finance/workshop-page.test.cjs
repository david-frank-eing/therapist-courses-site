// tests-finance/workshop-page.test.cjs — the workshop page /workshop (15/12/2026)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const page = read('src/pages/Workshop.tsx').replace(/\u00a0/g, ' ');

test('the page is routed and open to guests while the site is in maintenance mode', () => {
  const app = read('src/App.tsx');
  assert.ok(app.includes('location.pathname === "/workshop"'));
  assert.ok(app.includes('<Route path="/workshop"'));
});

test('the only links are the policy pages, the contact email and the registration link from the admin screen', () => {
  const links = [...page.matchAll(/(?:href|to)="([^"]*)"/g)].map((m) => m[1]);
  assert.deepStrictEqual([...new Set(links)].sort(), ['/join?src=ws', 'mailto:hakolbayadaim@gmail.com']);
  assert.match(page, /const REGISTER_URL = "https:\/\/pay\.grow\.link\//);
  assert.match(page, /const REGISTER_URL_FULL = "https:\/\/pay\.grow\.link\//);
  assert.match(page, /safeUrl\(texts\.register_url\)/);   // https only, never javascript:
  assert.ok(!/WorkshopPopup|<Header|<Link /.test(page));
  assert.ok(!/\b0\d{1,2}-?\d{7}\b/.test(page));            // no phone number: the public contact is the email
});

test('the approved facts are on the page, and the plan names are not', () => {
  for (const t of ['29.12', '17:00 עד 21:30', 'אורנים 1', 'גבעת שמואל', '64 ₪', '92 ₪', 'מתאימה למטפלות ולמטפלים כאחד']) assert.ok(page.includes(t), t);
  assert.ok(!/מרחב למטפלים|מרכז מידע/.test(page));
  assert.ok(!/זר\b/.test(page.replace(/זרה|זרות/g, '')));  // "מתעניין", not "אדם זר"
});

test('the page is counted, and people who cannot come are sent to /join, which collects details', () => {
  assert.ok(!/LandingForm/.test(page));
  assert.match(page, /useLandingPage\("ws"/);
  const { validateView } = require(path.join(root, 'netlify/functions/page-view.js'));
  assert.ok(validateView({ page: 'ws' }));
  const sql = read('supabase/migrations/20261215000000_workshop_page_stats.sql').replace(/--.*$/gm, '');
  assert.match(sql, /IN \('welcome', 'assistant', 'join', 'start', 'ws'\)/);
  assert.ok(!/(DELETE|DROP TABLE|TRUNCATE)/.test(sql));
  assert.ok(!/[֐-׿]/.test(sql));
});

test('the two photos are served by this site and are light enough for a phone', () => {
  for (const f of ['public/landing/ws-1.webp', 'public/landing/ws-2.webp']) {
    assert.ok(page.includes(f.replace('public', '')), f);
    assert.ok(fs.statSync(path.join(root, f)).size < 200 * 1024, f);
  }
});

test('Meta Pixel: only on the landing pages, under the CSP, with the three events', () => {
  const px = read('src/lib/metaPixel.ts');
  assert.match(px, /PIXEL_ID = "1510036824562628"/);
  assert.match(read('src/components/landing/LandingParts.tsx'), /trackPixel\("PageView"\)/);
  assert.match(page, /trackPixel\("InitiateCheckout"/);
  const thanks = read('src/pages/WorkshopThanks.tsx');
  assert.match(thanks, /trackPixel\("Purchase"/);
  assert.match(thanks, /noindex/);
  assert.ok(!/fbq|metaPixel/.test(read('index.html')));            // not on the whole site
  const csp = read('public/_headers').match(/Content-Security-Policy: (.*)/)[1];
  assert.match(csp, /script-src 'self' https:\/\/connect\.facebook\.net;/);
  assert.match(csp, /connect-src [^;]*https:\/\/www\.facebook\.com/);
  assert.ok(!/unsafe-inline'[^;]*;?\s*img/.test(csp.split('script-src')[1].split(';')[0]));   // scripts stay without unsafe-inline
  assert.match(read('src/pages/Privacy.tsx'), /Meta/);
});

test('the thank-you page has the meeting details and reports the purchase', () => {
  const t = read('src/pages/WorkshopThanks.tsx').replace(/ /g, ' ');
  for (const x of ['29.12', '17:00 עד 21:30', 'אורנים 1', 'גבעת שמואל', 'trackPixel("Purchase"']) assert.ok(t.includes(x), x);
  assert.match(t, /sessionStorage/);   // once per session
});
