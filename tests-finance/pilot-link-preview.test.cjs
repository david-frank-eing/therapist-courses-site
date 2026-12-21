// The "מדד הקליניקה שלי" pilot's link preview (21/12/2026): a shared /pilot/... link shows the questionnaire, with the
// logo as its picture, and nothing about the workshop (the site-wide preview is the workshop's).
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
  for (const p of ['/pilot/assessment', '/pilot/assessment/', '/pilot/feedback', '/pilot/other']) assert.ok(pilotPage(p), p);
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
  assert.ok(out.includes('<div id="root">'), 'the rest of the page is untouched');
  const fb = applyPilotSeo(html, '/pilot/feedback', 'https://site.example');
  assert.match(fb, /og:title" content="שאלון משוב: מדד הקליניקה שלי"/);
  assert.strictEqual(applyPilotSeo(html, '/workshop', 'https://site.example'), html, 'other pages are left to site_seo');
});

test('the edge function uses the pilot preview before the site_seo rows', () => {
  const fn = read('netlify/edge-functions/seo-meta.js');
  assert.ok(fn.indexOf('applyPilotSeo(') < fn.indexOf('await loadRows()'));
  assert.match(fn, /catch \{\s*return response;/);
  assert.match(read('public/logo.png').slice(1, 4), /PNG/);
});
