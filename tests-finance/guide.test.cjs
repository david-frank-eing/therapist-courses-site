// The gift-guide generator (/guide), stage 1 (28/11/2026): the page stands alone, obeys the site's security policy,
// sends nothing anywhere and prints only an approved guide. Source checks, no network.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const js = read('src/guide/main.js');
const css = read('src/guide/guide.css');
const html = read('guide.html');

test('/guide is its own page: built, routed before the site catch-all, and its title is left alone', () => {
  assert.match(read('vite.config.ts'), /guide: path\.resolve\(__dirname, "guide\.html"\)/);
  const redirects = read('public/_redirects');
  assert.ok(redirects.indexOf('/guide ') >= 0 && redirects.indexOf('/guide ') < redirects.indexOf('/*'), 'the guide line comes first');
  assert.match(read('netlify/edge-functions/seo-meta.js'), /excludedPath: \["\/guide", "\/guide\.html",/);
  assert.match(html, /<meta name="robots" content="noindex" \/>/, 'not public before the launch (remove in stage 5)');
});

test('the security policy: no script inside the page, nothing from other sites, fonts served from the site', () => {
  assert.deepStrictEqual(html.match(/<script[^>]*>/g), ['<script type="module" src="/src/guide/main.js">']);
  assert.ok(!/<style|googleapis|gstatic/.test(html + css + js));
  const fonts = [...css.matchAll(/url\('(\/fonts\/[^']+)'\)/g)].map(m => m[1]);
  assert.strictEqual(fonts.length, 4);
  for (const f of fonts) assert.ok(fs.existsSync(path.join(root, 'public', f)), f);
  assert.match(js, /f\.load\(x, 'אבגד abc 123'\)/, 'the Hebrew font files are really loaded before printing');
});

test('nothing is sent anywhere in this stage, and the page never writes text as HTML', () => {
  assert.ok(!/\bfetch\(|XMLHttpRequest|sendBeacon|window\.claude/.test(js));
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(js));
});

test("Noa's example never calls the AI", () => {
  assert.match(js, /const aiUsable = \(\) => !S\.example && /);
});

test('printing: only an approved guide reaches the print area, and any change empties it', () => {
  assert.match(js, /async function doPrint\(\) \{\s+if \(flagCount\(\) \|\| !allDone\(\)\) return;/);
  assert.match(js, /function save\(\) \{ clearPrint\(\);/);
  assert.match(css, /body>\*\{display:none!important\}\s+body>#print-root\{display:block!important\}/);
  assert.match(css, /@page\{size:A4;margin:0\}/);
  assert.match(js, /window\.print\(\)/);
  assert.match(js, /שמרתי, סיימתי/, 'the draft is deleted only when the person says the file was saved');
});
