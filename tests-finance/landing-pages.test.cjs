// tests-finance/landing-pages.test.cjs — the two lead pages /join and /start
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const pages = ['src/pages/Join.tsx', 'src/pages/Start.tsx'].map(read).join('\n');
const parts = read('src/components/landing/LandingParts.tsx');
const form = read('src/components/landing/LandingForm.tsx');

test('both pages are routed and open to guests while the site is in maintenance mode', () => {
  const app = read('src/App.tsx');
  for (const p of ['/join', '/start']) {
    assert.ok(app.includes(`location.pathname === "${p}"`), p);
    assert.ok(app.includes(`<Route path="${p}"`), p);
  }
});

test('nothing takes the focus away: no links to products, sign-up or the site, and no popup', () => {
  const all = pages + parts + form;
  const links = [...all.matchAll(/(?:href|to)="(\/[^"]*)"/g)].map((m) => m[1]);
  assert.deepStrictEqual([...new Set(links)].sort(), ['/accessibility', '/privacy', '/terms']);
  assert.ok(!/WorkshopPopup|<Header|<Link /.test(all));
});

test('the form asks consent, posts to lead-submit and says which page it came from', () => {
  assert.match(form, /\/\.netlify\/functions\/lead-submit/);
  assert.match(form, /type="checkbox"/);
  assert.match(form, /useState\(false\);\s*\n\s*const \[website/);
  assert.match(form, /source: src \? `\$\{page\}-\$\{src\}` : page/);
  const { validateLead } = require(path.join(root, 'netlify/functions/lead-submit.js'));
  const v = validateLead({ name: 'Test Person', phone: '0501234567', email: 'a@b.co', consent: true, source: 'start-fb' });
  assert.strictEqual(v.lead.source, 'start-fb');
});

test('visits are counted per page, in the function and in the database file', () => {
  const { validateView } = require(path.join(root, 'netlify/functions/page-view.js'));
  for (const page of ['join', 'start']) {
    assert.ok(validateView({ page }), page);
    assert.ok(pages.includes(`useLandingPage("${page}"`), page);
  }
  assert.match(read('supabase/migrations/20261201000000_landing_page_views.sql'), /'welcome', 'assistant', 'join', 'start'/);
});

test('fonts and the illustration are served by this site (the security policy blocks other hosts)', () => {
  const css = read('src/components/landing/landing.css');
  assert.ok(!/https?:\/\//.test(css));
  for (const m of css.matchAll(/url\('(\/[^']+)'\)/g)) assert.ok(fs.existsSync(path.join(root, 'public', m[1])), m[1]);
  assert.ok(fs.existsSync(path.join(root, 'public/landing/hands.webp')));
});

test('"what worked": the numbers function is for admins only and changes nothing', () => {
  const sql = read('supabase/migrations/20261201010000_ad_stats.sql');
  assert.match(sql, /auth\.uid\(\) IS NULL OR NOT public\.has_role\(auth\.uid\(\), 'admin'\)/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_ad_stats\(INTEGER\) FROM PUBLIC, anon;/);
  assert.ok(!/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/.test(sql.replace(/--.*$/gm, '')));
  assert.ok(!/[\u0590-\u05FF]/.test(sql));
  // it gives back counts only
  assert.match(sql, /RETURNS TABLE \(ad_page TEXT, ad_tag TEXT, visit_count BIGINT, lead_count BIGINT\)/);
});

test('the reset of "what worked" deletes nothing, can be cancelled, and is for admins only', () => {
  const sql = read('supabase/migrations/20261201020000_ad_stats_reset.sql').replace(/--.*$/gm, '');
  assert.ok(!/(DELETE|DROP|TRUNCATE)/.test(sql));
  assert.ok(!/(INSERT INTO|UPDATE|ALTER TABLE) public\.(leads|page_views)/.test(sql));
  assert.strictEqual((sql.match(/NOT public\.has_role\(auth\.uid\(\), 'admin'\)/g) || []).length, 3);
  assert.strictEqual((sql.match(/FROM PUBLIC, anon;/g) || []).length, 3);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.ok(!/[֐-׿]/.test(sql));
});
