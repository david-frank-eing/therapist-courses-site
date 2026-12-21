// The bulletin board opens to the public (21/12/2026): approval before publishing, 60 days on the board, contact
// details really hidden, the phone only when the owner chose to show it, messages to the owner by email, a lead box,
// its own header with no link to the closed parts of the site, and its own link previews.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const url = (f) => require('url').pathToFileURL(path.join(root, f)).href;

const SQL = read('supabase/migrations/20261222000000_board_public_launch.sql');

test('the migration hides the contact columns for real and keeps the owner from approving their own listing', () => {
  assert.match(SQL, /REVOKE SELECT ON public\.listings FROM anon, authenticated;/, 'the table-level grant is taken away');
  const grant = /GRANT SELECT \(([^)]*)\)\s+ON public\.listings TO anon, authenticated;/.exec(SQL);
  assert.ok(grant, 'columns are granted one by one');
  for (const c of ['contact_name', 'contact_phone', 'contact_email', 'notified_at']) assert.ok(!grant[1].includes(c), c + ' is not readable');
  assert.match(SQL, /CREATE TRIGGER listings_guard\s+BEFORE INSERT OR UPDATE ON public\.listings/);
  assert.match(SQL, /NEW\.status := 'pending';/, 'a new or changed listing waits for approval');
  assert.match(SQL, /recent >= 3/, 'at most 3 listings a day');
  assert.match(SQL, /INTERVAL '60 days'/);
  assert.match(SQL, /status = 'approved' AND expires_at > now\(\)/, 'visitors see only live listings');
  assert.match(SQL, /FUNCTION public\.listing_phone[\s\S]*?l\.show_phone = true/, 'the phone only when the owner chose to show it');
  assert.match(SQL, /GRANT EXECUTE ON FUNCTION public\.listing_contact\(UUID\) TO authenticated;/);
  assert.ok(!/listing_contact\(UUID\) TO anon/.test(SQL), 'visitors never get the email');
  assert.ok(!/[\u0590-\u05FF]/.test(SQL), 'no Hebrew in the SQL file (pasted into the SQL editor)');
  assert.ok(!/\bDROP TABLE\b|\bDELETE FROM\b|\bTRUNCATE\b/i.test(SQL), 'deletes nothing');
});

test('no page reads the contact columns of listings directly', () => {
  const files = ['src/pages/Board.tsx', 'src/pages/ListingPage.tsx', 'src/pages/MyListings.tsx',
    'src/components/admin/ListingsManager.tsx', 'src/components/board/ListingFormDialog.tsx'];
  for (const f of files) {
    const src = read(f);
    assert.ok(!/from\("listings"\)\s*\.select\("\*"\)/.test(src), f + ' selects "*"');
    assert.ok(!/select\(user \? "\*"/.test(src), f);
  }
  const { PUBLIC } = { PUBLIC: /PUBLIC_COLS =\s*"([^"]+)"/.exec(read('src/lib/board.ts'))[1] };
  for (const c of ['contact_name', 'contact_phone', 'contact_email']) assert.ok(!PUBLIC.split(',').includes(c), c);
  const grant = /GRANT SELECT \(([^)]*)\)/.exec(SQL)[1].split(',').map((s) => s.trim());
  for (const c of PUBLIC.split(',')) assert.ok(grant.includes(c), c + ' is read by the pages, so it must be granted');
});

test('the board is open to everyone, and its frame has no link to the closed parts of the site', () => {
  const app = read('src/App.tsx');
  assert.match(app, /location\.pathname === "\/board" \|\|/);
  assert.match(app, /location\.pathname\.startsWith\("\/board\/"\)/);
  assert.ok(app.indexOf('path="/board/mine"') < app.indexOf('path="/board/:id"'));
  const frame = read('src/components/board/BoardLayout.tsx');
  for (const closed of ['/courses', '/home', '/crm', '/assistant', '/my-courses', '/account', '/pricing', 'carlos-dashboard'])
    assert.ok(!frame.includes(`"${closed}`), 'the board frame links to ' + closed);
  for (const f of ['src/pages/Board.tsx', 'src/pages/ListingPage.tsx', 'src/pages/MyListings.tsx']) {
    const src = read(f);
    assert.ok(src.includes('<BoardLayout>'), f + ' uses the board frame');
    assert.ok(!/<Header\b|<Footer\b/.test(src), f + ' must not use the site header or footer');
  }
});

test('signing up from the board comes back to the board, and the redirect stays on this site', () => {
  const auth = read('src/pages/Auth.tsx');
  assert.match(auth, /const redirectTo = \/\^\\\/\(\?!\[\\\/\\\\\]\)\/\.test\(asked\) \? asked : "\/home";/);
  const re = /^\/(?![\/\\])/;
  for (const ok of ['/board', '/board?new=1', '/carlos-dashboard/']) assert.ok(re.test(ok), ok);
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'evil']) assert.ok(!re.test(bad), bad);
  assert.match(read('src/contexts/AuthContext.tsx'), /needsConfirm: !error && !data\.session/);
});

test('the lead box sends the marketing consent with source "board", and the admin sees where it came from', () => {
  const box = read('src/components/board/BoardLeadBox.tsx');
  assert.match(box, /consent_version: CONSENT_VERSION/);
  assert.match(box, /source: "board"/);
  assert.match(box, /lead-submit/);
  assert.match(read('src/components/admin/LeadsManager.tsx'), /s === "board"/);
});

test('a listing page has its own link preview; /board has the board preview, not the workshop', async () => {
  const lib = await import(url('netlify/edge-functions/lib/seo-apply.mjs'));
  const html = read('index.html');
  const id = '12345678-1234-1234-1234-123456789abc';
  assert.strictEqual(lib.boardListingId('/board/' + id), id);
  assert.strictEqual(lib.boardListingId('/board/mine'), null);
  assert.strictEqual(lib.boardListingId('/board/' + id + '/x'), null);
  const out = lib.applyListingSeo(html, { title: 'חדר "טיפולים"', description: 'תיאור', price: '90 ₪', city: 'חיפה', image_path: 'u/a.jpg' },
    'https://site.example', 'https://sb.example.co');
  const head = out.slice(0, out.indexOf('</head>'));
  assert.match(head, /og:title" content="חדר &quot;טיפולים&quot;"/);
  assert.match(head, /og:description" content="90 ₪ · חיפה · לוח המודעות של הכול בידיים"/);
  assert.match(head, /og:image" content="https:\/\/sb\.example\.co\/storage\/v1\/object\/public\/listing-images\/u\/a\.jpg"/);
  assert.ok(!/og:image:width/.test(head), 'a picture of unknown size has no width tag');
  const noPic = lib.applyListingSeo(html, { title: 'כיסא', image_path: '../x' }, 'https://site.example', 'https://sb.example.co');
  assert.match(noPic, /og:image" content="https:\/\/site\.example\/logo\.png"/);
  const board = lib.applyFixedSeo(html, '/board', 'https://site.example');
  assert.match(board, /og:title" content="לוח מודעות למטפלים \| הכול בידיים"/);
  assert.ok(!/סדנה פרונטלית|29\.12|79 ₪/.test(board.slice(0, board.indexOf('</head>'))));
  const edge = read('netlify/edge-functions/seo-meta.js');
  assert.match(edge, /status=eq\.approved&is_active=eq\.true&expires_at=gt\./, 'the preview reads only a live listing');
});

test('a message to the owner is checked before anything is sent', async () => {
  const { validateMessage, escapeHtml, mailHtml, isLive } = await import(url('netlify/lib/board.mjs'));
  const id = '12345678-1234-1234-1234-123456789abc';
  assert.ok(validateMessage({ kind: 'message', id, name: 'דנה', reply: 'dana@example.com', message: 'פנוי?' }).ok);
  assert.ok(validateMessage({ kind: 'message', id, name: 'דנה', reply: '050-1234567', message: 'פנוי?' }).ok);
  assert.ok(!validateMessage({ kind: 'message', id, name: 'דנה', reply: 'abc', message: 'פנוי?' }).ok, 'needs a way back');
  assert.ok(!validateMessage({ kind: 'message', id: 'x', name: 'דנה', reply: '050-1234567', message: 'פנוי?' }).ok);
  assert.ok(!validateMessage({ kind: 'other', id }).ok);
  assert.ok(validateMessage({ kind: 'report', id, message: 'מודעה מטעה' }).ok);
  const m = validateMessage({ kind: 'message', id, name: 'a\nBcc: x', reply: 'dana@example.com', message: 'x'.repeat(5000) }).msg;
  assert.ok(!m.name.includes('\n'), 'one line for the name');
  assert.strictEqual(m.message.length, 1500);
  assert.strictEqual(escapeHtml('<a href="x">'), '&lt;a href=&quot;x&quot;&gt;');
  assert.ok(!mailHtml(['<script>alert(1)</script>']).includes('<script>'));
  const future = new Date(Date.now() + 864e5).toISOString();
  assert.ok(isLive({ status: 'approved', is_active: true, expires_at: future }));
  assert.ok(!isLive({ status: 'pending', is_active: true, expires_at: future }));
  assert.ok(!isLive({ status: 'approved', is_active: true, expires_at: new Date(Date.now() - 1000).toISOString() }));
});

test('the message function never sends the owner\'s address to the page', () => {
  const fn = read('netlify/functions/board-message.mjs');
  assert.ok(!/json\([^)]*\bto\b/.test(fn), 'the address is not in any answer');
  assert.match(fn, /isLive\(l\)/, 'only for a listing on the board now');
  assert.match(fn, /website/, 'the hidden field for bots');
  assert.match(read('netlify/functions/board-decision.mjs'), /isAdmin\(req\)/, 'decision emails are for the admin only');
});
