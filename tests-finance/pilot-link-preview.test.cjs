// The "מדד הקליניקה שלי" pilot's link preview (21/12/2026): a shared /pilot/... link shows the questionnaire, with the
// logo as its picture, and nothing about the workshop (the site-wide preview is the workshop's). /workshop-2's preview
// matches its own offer: 59 ₪ until Thursday 24.12, then 92 ₪.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const lib = () => import(require('url').pathToFileURL(path.join(root, 'netlify/edge-functions/lib/seo-apply.mjs')).href);

test('a /pilot/ page gets its own title, description and picture, with no workshop in them', async () => {
  const { applyPilotSeo, pilotPage } = await lib();
  const html = read('index.html');
  assert.match(html, /סדנה/, 'the site-wide preview is the workshop one');
  for (const p of ['/pilot/assessment', '/pilot/assessment/', '/pilot/feedback', '/pilot/other', '/clinic-index', '/clinic-index/', '/clinic-index/feedback', '/clinic-index/remove']) assert.ok(pilotPage(p), p);
  // 27/12/2026: the questionnaire moved to /clinic-index; an old address gets the same preview
  assert.strictEqual(pilotPage('/pilot/assessment'), '/clinic-index');
  assert.strictEqual(pilotPage('/pilot/feedback'), '/clinic-index/feedback');
  assert.strictEqual(pilotPage('/clinic-index-x'), null);
  for (const p of ['/', '/workshop', '/workshop-2', '/pilotx', '/welcome']) assert.strictEqual(pilotPage(p), null, p);
  const out = applyPilotSeo(html, '/pilot/assessment', 'https://site.example');
  const head = out.slice(0, out.indexOf('</head>'));
  assert.match(head, /<title>מדד הקליניקה שלי \| הכול בידיים<\/title>/);
  assert.match(head, /og:title" content="מדד הקליניקה שלי"/);
  assert.match(head, /og:image" content="https:\/\/site\.example\/logo\.png"/);
  assert.match(head, /twitter:image" content="https:\/\/site\.example\/logo\.png"/);
  assert.match(head, /og:image:width" content="323"/);
  assert.match(head, /twitter:card" content="summary"/);
  assert.ok(!/סדנ|₪|og-image\.png|29\.12/.test(head), 'nothing about the workshop is left in the head');
  assert.ok(!/פיילוט/.test(head), 'nothing about a pilot');
  assert.ok(out.includes('<div id="root">'), 'the rest of the page is untouched');
  const fb = applyPilotSeo(html, '/pilot/feedback', 'https://site.example');
  assert.match(fb, /og:title" content="שאלון משוב: מדד הקליניקה שלי"/);
  assert.ok(!/פיילוט/.test(fb.slice(0, fb.indexOf('</head>'))));
  assert.strictEqual(applyPilotSeo(html, '/workshop', 'https://site.example'), html, 'other pages are left to site_seo');
});

test('/workshop-2: 59 ₪ until Thursday 24.12 with its own picture, then 92 ₪ with the logo', async () => {
  const { applyFixedSeo, fixedSeo, WS2_DEADLINE } = await lib();
  const html = read('index.html');
  assert.strictEqual(WS2_DEADLINE, Date.parse('2026-12-24T23:59:59+02:00'));
  const early = applyFixedSeo(html, '/workshop-2', 'https://site.example', Date.parse('2026-12-21T10:00:00+02:00'));
  assert.match(early, /og:description" content="[^"]*59 ₪ בהרשמה מוקדמת עד יום חמישי 24\.12[^"]*"/);
  assert.match(early, /og:image" content="https:\/\/site\.example\/og-image-workshop-2\.png"/);
  assert.match(early, /twitter:card" content="summary_large_image"/);
  assert.ok(!/79 ₪/.test(early.slice(0, early.indexOf('</head>'))));
  const late = applyFixedSeo(html, '/workshop-2', 'https://site.example', Date.parse('2026-12-25T00:00:01+02:00'));
  assert.match(late, /og:description" content="[^"]*92 ₪[^"]*"/);
  assert.match(late, /og:image" content="https:\/\/site\.example\/logo\.png"/);
  assert.ok(!/בהרשמה מוקדמת|79 ₪/.test(late.slice(0, late.indexOf('</head>'))));
  assert.ok(fs.statSync(path.join(root, 'public/og-image-workshop-2.png')).size > 10000);
});

test('/workshop: 64 ₪ until Monday 21.12 23:59 with its own picture, then 92 ₪ with the logo; other pages are left alone', async () => {
  const { applyFixedSeo, fixedSeo, WS_DEADLINE } = await lib();
  const html = read('index.html');
  assert.strictEqual(WS_DEADLINE, Date.parse('2026-12-21T23:59:59+02:00'));
  assert.match(read('src/pages/Workshop.tsx'), /const DEADLINE = new Date\("2026-12-21T23:59:59\+02:00"\)/, 'the same deadline as the page');
  const early = applyFixedSeo(html, '/workshop', 'https://site.example', Date.parse('2026-12-21T23:59:00+02:00'));
  assert.match(early, /og:description" content="[^"]*64 ₪ בהרשמה מוקדמת עד יום שני 21\.12[^"]*"/);
  assert.match(early, /og:image" content="https:\/\/site\.example\/og-image-workshop\.png"/);
  assert.ok(!/79 ₪/.test(early.slice(0, early.indexOf('</head>'))));
  const late = applyFixedSeo(html, '/workshop/', 'https://site.example', Date.parse('2026-12-22T00:00:01+02:00'));
  assert.match(late, /og:description" content="[^"]*92 ₪[^"]*"/);
  assert.match(late, /og:image" content="https:\/\/site\.example\/logo\.png"/);
  assert.ok(!/בהרשמה מוקדמת|79 ₪/.test(late.slice(0, late.indexOf('</head>'))));
  for (const p of ['/', '/welcome', '/workshop/thanks', '/join']) assert.strictEqual(fixedSeo(p, 'https://site.example'), null, p);
  assert.ok(fs.statSync(path.join(root, 'public/og-image-workshop.png')).size > 10000);
});

test('the edge function puts the fixed previews on top of the site_seo rows', () => {
  const fn = read('netlify/edge-functions/seo-meta.js');
  assert.ok(fn.indexOf('applySeo(html, row)') > 0 && fn.indexOf('applyFixedSeo(out') > fn.indexOf('applySeo(html, row)'), 'the fixed preview goes on top of the owner\'s texts');
  assert.match(fn, /catch \{\s*return response;/);
  assert.match(read('public/logo.png').slice(1, 4), /PNG/);
});
