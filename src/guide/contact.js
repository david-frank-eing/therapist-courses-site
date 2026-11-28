// Contact details of the gift guide: checking what the therapist typed and turning it into clickable links.
// Pure functions (no page, no state), so they are tested directly in tests-finance/guide.test.cjs.
// A value that cannot be turned into a correct link is left out of the guide, and the field says so.

const str = v => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

export const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

// digits of one phone number (with a leading + when typed), or null. Israeli numbers have 9-10 digits, others up to 15.
function phoneDigits(p) {
  let s = str(p);
  if (!s || !/^\+?[\d\s().-]+$/.test(s)) return null;      // letters, "/" or two numbers in one field
  if (s.startsWith('+') || s.startsWith('00')) s = s.replace(/\(0\)/, '');   // +972 (0)50-...
  const plus = s.startsWith('+');
  let d = s.replace(/\D/g, '');
  if (d.startsWith('9720')) d = '972' + d.slice(4);
  if (d.length < 9 || d.length > 15) return null;
  return (plus ? '+' : '') + d;
}
export function telHref(p) { const d = phoneDigits(p); return d ? 'tel:' + d : null; }
export function waHref(p) {
  let d = phoneDigits(p);
  if (!d) return null;
  d = d.replace(/^\+/, '').replace(/^00/, '');
  if (d.startsWith('0')) d = '972' + d.slice(1);
  return 'https://wa.me/' + d;
}

export function toUrl(s) {
  s = str(s);
  if (!s || /\s/.test(s)) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    // "name@gmail.com" would otherwise become a link to gmail.com with a user name
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') || u.username || u.password) return null;
    return u;
  } catch (e) { return null; }
}

const looksLikeLink = (v, hosts) => v.includes('/') || hosts.test(v);
const onHost = (u, hosts) => hosts.test(u.hostname);

// the user name on Instagram or TikTok: typed as "@name", "name" or a link to the profile itself
const PROFILE = {
  'instagram.com': { host: /(^|\.)instagram\.com$/i, mention: /instagram\.com/i, notProfiles: ['p', 'reel', 'reels', 'stories', 'explore', 'tv'] },
  'tiktok.com': { host: /^(www\.|m\.)?tiktok\.com$/i, mention: /tiktok\.com/i, notProfiles: ['video', 'tag', 'music'] },
};
export function handleOf(s, site) {
  const p = PROFILE[site];
  s = str(s);
  if (!s || !p) return null;
  if (looksLikeLink(s, p.mention)) {
    const u = toUrl(s);
    if (!u || !onHost(u, p.host)) return null;               // a link to another site is not this profile
    s = u.pathname.split('/').filter(Boolean)[0] || '';
    if (p.notProfiles.includes(s.toLowerCase())) return null;  // a link to one post
  }
  s = s.replace(/^@/, '');
  return /^[A-Za-z0-9._-]{1,60}$/.test(s) ? s : null;
}

const FACEBOOK_HOST = /(^|\.)(facebook\.com|fb\.com|fb\.me)$/i;
export function facebookUrl(v) {
  v = str(v);
  if (!v) return null;
  if (looksLikeLink(v, /facebook\.com|fb\.com|fb\.me/i)) {
    const u = toUrl(v);
    return u && onHost(u, FACEBOOK_HOST) && (u.pathname !== '/' || u.search) ? u : null;
  }
  v = v.replace(/^@/, '');
  return /^[A-Za-z0-9.-]{1,80}$/.test(v) ? toUrl('facebook.com/' + v) : null;
}

// the text shown in the guide for a link: readable Hebrew in the address, not %D7%90
export const shortUrl = u => {
  let t = u.host + u.pathname;
  try { t = decodeURI(t); } catch (e) { /* keep it as it is */ }
  t = t.replace(/^www\./, '').replace(/\/$/, '');
  return t.length > 42 ? t.slice(0, 41) + '…' : t;
};

export function contactLinks(contact) {
  const c = contact || {}, out = [];
  const ph = str(c.phone);
  if (telHref(ph)) {
    out.push({ label: 'טלפון', text: ph, href: telHref(ph) });
    if (c.whatsapp && waHref(ph)) out.push({ label: 'וואטסאפ', text: ph, href: waHref(ph) });
  }
  const site = toUrl(c.site); if (site) out.push({ label: 'אתר וקביעת תור', text: shortUrl(site), href: site.href });
  const ig = handleOf(c.instagram, 'instagram.com'); if (ig) out.push({ label: 'אינסטגרם', text: '@' + ig, href: 'https://instagram.com/' + ig });
  const fb = facebookUrl(c.facebook);
  // an address like facebook.com/profile.php?id=... says nothing to a reader
  if (fb) out.push({ label: 'פייסבוק', text: /\/profile\.php$/.test(fb.pathname) ? 'לפרופיל בפייסבוק' : shortUrl(fb), href: fb.href });
  const tt = handleOf(c.tiktok, 'tiktok.com'); if (tt) out.push({ label: 'טיקטוק', text: '@' + tt, href: 'https://www.tiktok.com/@' + tt });
  const em = str(c.email); if (EMAIL_RE.test(em)) out.push({ label: 'מייל', text: em, href: 'mailto:' + em });
  return out;
}

export function contactOk(k, v) {
  v = str(v); if (!v) return true;
  switch (k) {
    case 'phone': return !!telHref(v);
    case 'site': return !!toUrl(v);
    case 'instagram': return !!handleOf(v, 'instagram.com');
    case 'tiktok': return !!handleOf(v, 'tiktok.com');
    case 'facebook': return !!facebookUrl(v);
    case 'email': return EMAIL_RE.test(v);
  }
  return true;
}
