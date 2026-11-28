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

test("the page talks only to the site's server, and never writes text as HTML", () => {
  assert.strictEqual(js.match(/\bfetch\(/g).length, 1, 'one door: callModel');
  assert.ok(!/XMLHttpRequest|sendBeacon|window\.claude/.test(js));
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

// ------------------------------------------------------------------ stage 2: contact details become correct links
const contact = () => import('../src/guide/contact.js');

test('phone and WhatsApp: Israeli and international forms; two numbers or letters are refused', async () => {
  const { telHref, waHref } = await contact();
  for (const p of ['050-123-4567', '050 1234567', '(050) 1234567', '+972-50-123-4567', '+972 (0)50-1234567', '00972501234567', '9720501234567']) {
    assert.strictEqual(waHref(p), 'https://wa.me/972501234567', p);
  }
  assert.strictEqual(telHref('050-123-4567'), 'tel:0501234567');
  assert.strictEqual(telHref('+972 (0)50-1234567'), 'tel:+972501234567');
  assert.strictEqual(telHref('08-9461234'), 'tel:089461234');
  for (const bad of ['', '12345', '050-1234567 / 052-7654321', 'התקשרו 0501234567', '1234567890123456']) assert.strictEqual(telHref(bad), null, bad);
});

test('social networks: a name or a profile link; a link to another site or to one post is refused', async () => {
  const { handleOf, facebookUrl } = await contact();
  for (const v of ['@noa.massage', 'noa.massage', 'instagram.com/noa.massage', 'https://www.instagram.com/noa.massage/?hl=he']) {
    assert.strictEqual(handleOf(v, 'instagram.com'), 'noa.massage', v);
  }
  for (const v of ['https://www.example.com/noa', 'https://instagram.com.evil.com/noa', 'https://www.instagram.com/p/Cxyz/', 'נועה']) {
    assert.strictEqual(handleOf(v, 'instagram.com'), null, v);
  }
  for (const v of ['@noa_m', 'https://www.tiktok.com/@noa_m', 'tiktok.com/@noa_m?lang=he']) assert.strictEqual(handleOf(v, 'tiktok.com'), 'noa_m', v);
  assert.strictEqual(handleOf('https://vm.tiktok.com/ZMabc/', 'tiktok.com'), null, 'a short video link is not a profile');
  assert.strictEqual(facebookUrl('noa.massage').href, 'https://facebook.com/noa.massage');
  assert.strictEqual(facebookUrl('https://www.facebook.com/profile.php?id=100012345').href, 'https://www.facebook.com/profile.php?id=100012345');
  assert.strictEqual(facebookUrl('m.facebook.com/noa').hostname, 'm.facebook.com');
  for (const v of ['https://example.com/noa', 'facebook.com', 'https://facebook.com.evil.com/x', 'הדף שלי']) assert.strictEqual(facebookUrl(v), null, v);
});

test('website, email and the list for the last page', async () => {
  const { toUrl, contactLinks, contactOk, shortUrl } = await contact();
  assert.strictEqual(toUrl('www.noa.co.il/book').href, 'https://www.noa.co.il/book');
  for (const v of ['name@gmail.com', 'javascript:alert(1)', 'לא אתר', 'localhost']) assert.strictEqual(toUrl(v), null, v);
  assert.strictEqual(shortUrl(toUrl('https://www.noa.co.il/קביעת-תור/')), toUrl('https://www.noa.co.il').host.replace('www.', '') + '/קביעת-תור', 'Hebrew in an address stays readable');
  const all = contactLinks({ phone: '050-1234567', whatsapp: true, site: 'noa.co.il', instagram: '@noa', facebook: 'noa', tiktok: '@noa', email: 'noa@noa.co.il' });
  assert.deepStrictEqual(all.map(l => l.label), ['טלפון', 'וואטסאפ', 'אתר וקביעת תור', 'אינסטגרם', 'פייסבוק', 'טיקטוק', 'מייל']);
  assert.ok(all.every(l => /^(tel:|mailto:|https:\/\/)/.test(l.href)));
  assert.deepStrictEqual(contactLinks({ phone: '050-1234567', whatsapp: false, instagram: 'https://other.com/x', email: 'bad' }).map(l => l.label), ['טלפון']);
  assert.strictEqual(contactLinks({ facebook: 'facebook.com/profile.php?id=5' })[0].text, 'לפרופיל בפייסבוק');
  assert.strictEqual(contactOk('instagram', ''), true, 'an empty field is not an error');
  assert.strictEqual(contactOk('site', 'name@gmail.com'), false);
});
