// Registration for the gift guide (stage 5): a form and a code sent by email. Someone already signed in to the site
// (also through the assistant) never sees it. Phone and field of work go to the account's own details.
import { supabase } from '../integrations/supabase/client';
import { EMAIL_RE } from './contact.js';

// the exact wording the person agrees to; the same as next to the assistant. A change needs a new version in ai-opt-in.js
export const CONSENT_TEXT = 'אני מאשר/ת לקבל מ״הכל בידיים״ עדכונים, מידע ותוכן שיווקי במייל ובוואטסאפ. אפשר להסיר את עצמי בכל רגע. השימוש בכלים החינמיים באתר מיועד לנרשמים לעדכונים.';
export const AI_NOTE = 'התשובות שתכתבו נשלחות לשירות AI כדי לכתוב את המדריך. אל תכתבו פרטים מזהים של מטופלים.';

const PENDING = 'hakol-gift-guide-code';       // lets the code screen survive going to the mail app and back (phones)
const RESEND_AFTER = 60 * 1000;
const read = () => { try { return JSON.parse(sessionStorage.getItem(PENDING)) || null; } catch (e) { return null; } };
const write = v => { try { v ? sessionStorage.setItem(PENDING, JSON.stringify(v)) : sessionStorage.removeItem(PENDING); } catch (e) {} };

export async function optIn() {
  const { data } = await supabase.auth.getSession();
  const jwt = data && data.session && data.session.access_token;
  const res = await fetch('/.netlify/functions/ai-opt-in', { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(jwt ? { Authorization: 'Bearer ' + jwt } : {}) },
    body: JSON.stringify({ consent: true, source: 'guide' }) });
  if (!res.ok) throw new Error('opt-in ' + res.status);
}

function consentRow(h, id, checked, onchange) {
  return h('div', { class: 'consent' },
    h('label', { class: 'check', for: id }, h('input', { type: 'checkbox', id, checked, onchange: e => onchange(e.target.checked) }), h('span', null, CONSENT_TEXT)),
    // a new tab, so what was typed stays
    h('a', { href: '/privacy', target: '_blank', rel: 'noopener noreferrer' }, 'מדיניות הפרטיות'));
}

// for someone signed in who has not agreed yet (the server answered no_consent)
export function consentCard(h, onDone) {
  const msg = h('p', { class: 'err', role: 'alert' });
  return h('div', { class: 'gatebox', 'data-testid': 'gate-consent' },
    h('p', null, h('b', null, 'כדי להשתמש במחולל צריך לאשר קבלת עדכונים')),
    consentRow(h, 'consent-late', false, async on => {
      if (!on) return;
      msg.textContent = '';
      try { await optIn(); onDone(); } catch (e) {
        msg.textContent = 'לא הצלחנו לשמור את האישור. נסו שוב';
        const box = document.getElementById('consent-late'); if (box) box.checked = false;
      }
    }),
    msg);
}

const form = { mode: 'register', name: '', email: '', phone: '', field: '', consent: false, busy: false, err: '', code: '' };

// Off until the site has its own mail server and the code is in the mail templates ({{ .Token }}): without them a new
// person never gets the code. While off, signing up and in is with a password, on the site's own sign-in page.
export const EMAIL_CODE = false;

function passwordPanel(h) {
  return h('section', { class: 'panel gate', 'data-area': 'K59', 'data-testid': 'gate-password' },
    h('h2', { tabindex: '-1' }, 'נרשמים ומתחילים'),
    h('p', { class: 'lede' }, 'המחולל חינמי לנרשמים. נרשמים עם מייל וסיסמה וחוזרים לכאן. לפני ההצעה הראשונה תתבקשו לאשר קבלת עדכונים.'),
    h('p', { class: 'note' }, AI_NOTE, ' ', h('a', { href: '/privacy', target: '_blank', rel: 'noopener noreferrer' }, 'מדיניות הפרטיות')),
    h('a', { class: 'btn primary', href: '/auth?mode=signup&redirect=/guide' }, 'להרשמה'),
    h('div', { class: 'gatealt' }, h('a', { href: '/auth?redirect=/guide' }, 'כבר נרשמתם? כניסה')));
}

// redraw() is called after every change of the form's screen
export function gatePanel(h, redraw) {
  if (!EMAIL_CODE) return passwordPanel(h);
  const pending = read();
  return pending ? codePanel(h, redraw, pending) : formPanel(h, redraw);
}

async function sendCode(pending, extra) {
  const { error } = await supabase.auth.signInWithOtp({ email: pending.email,
    options: { shouldCreateUser: pending.mode === 'register', ...(extra ? { data: extra } : {}) } });
  if (!error) return '';
  // signing in with an address that has no account: say nothing about it, the code screen explains what to do
  if (pending.mode === 'login' && /signups not allowed/i.test(error.message)) return '';
  if (error.status === 429 || /rate limit|security purposes/i.test(error.message)) return 'נשלח קוד לפני זמן קצר. חכו דקה ונסו שוב.';
  return 'לא הצלחנו לשלוח את הקוד כרגע. נסו שוב בעוד רגע, או היכנסו עם סיסמה.';
}

function field(h, id, label, attrs) {
  return h('div', { class: 'field' }, h('label', { for: id }, label),
    h('input', { id, value: form[attrs.key], dir: attrs.dir || 'auto', type: attrs.type || 'text', autocomplete: attrs.auto || 'off',
      maxlength: attrs.max || '80', inputmode: attrs.mode || null, oninput: e => { form[attrs.key] = e.target.value; } }));
}

function formPanel(h, redraw) {
  const reg = form.mode === 'register';
  const swap = () => { form.mode = reg ? 'login' : 'register'; form.err = ''; redraw(); };
  const submit = async e => {
    e.preventDefault();
    if (form.busy) return;
    const email = form.email.trim().toLowerCase(), name = form.name.trim();
    form.err = reg && name.length < 2 ? 'כתבו שם.' : !EMAIL_RE.test(email) ? 'כתובת המייל לא תקינה.'
      : reg && !form.consent ? 'כדי להשתמש בכלים החינמיים צריך לאשר קבלת עדכונים.' : '';
    if (form.err) return redraw();
    form.busy = true; redraw();
    const pending = { mode: form.mode, email, consent: reg && form.consent, at: Date.now() };
    form.err = await sendCode(pending, reg ? { full_name: name, phone: form.phone.trim(), therapy_field: form.field.trim() } : null);
    form.busy = false;
    if (!form.err) { form.code = ''; write(pending); }
    redraw();
  };
  return h('section', { class: 'panel gate', 'data-area': 'K59', 'data-testid': 'gate-register' },
    h('h2', { tabindex: '-1' }, reg ? 'נרשמים ומתחילים' : 'כניסה למחולל'),
    h('p', { class: 'lede' }, reg
      ? 'המחולל חינמי לנרשמים. אחרי השליחה יגיע למייל קוד, ומקלידים אותו כאן. זה לוקח דקה.'
      : 'כתבו את המייל שאיתו נרשמתם, ונשלח אליו קוד כניסה.'),
    h('form', { class: 'gateform', onsubmit: submit, novalidate: true },
      reg && field(h, 'g-name', 'שם', { key: 'name', auto: 'name' }),
      field(h, 'g-email', 'מייל', { key: 'email', type: 'email', dir: 'ltr', auto: 'email', max: '120' }),
      reg && field(h, 'g-phone', 'טלפון (לא חובה)', { key: 'phone', type: 'tel', dir: 'ltr', auto: 'tel', max: '30' }),
      reg && field(h, 'g-field', 'תחום טיפולי (לא חובה)', { key: 'field', max: '60' }),
      reg && consentRow(h, 'g-consent', form.consent, v => { form.consent = v; }),
      h('p', { class: 'note' }, AI_NOTE, !reg && [' ', h('a', { href: '/privacy', target: '_blank', rel: 'noopener noreferrer' }, 'מדיניות הפרטיות')]),
      form.err ? h('p', { class: 'err', role: 'alert' }, form.err) : null,
      h('button', { type: 'submit', class: 'btn primary', disabled: form.busy }, form.busy ? 'שולח…' : reg ? 'שלחו לי קוד' : 'שלחו לי קוד כניסה')),
    h('div', { class: 'gatealt' },
      h('button', { type: 'button', class: 'textbtn', onclick: swap }, reg ? 'כבר נרשמתם? כניסה עם קוד למייל' : 'עוד לא נרשמתם? להרשמה'),
      h('a', { href: '/auth?redirect=/guide' }, 'כניסה עם סיסמה')));
}

function codePanel(h, redraw, pending) {
  const back = () => { write(null); form.err = ''; form.busy = false; redraw(); };
  const verify = async e => {
    e.preventDefault();
    if (form.busy) return;
    const token = form.code.replace(/\D/g, '');
    if (token.length < 6) { form.err = 'כתבו את הקוד שקיבלתם במייל.'; return redraw(); }
    form.busy = true; form.err = ''; redraw();
    const { error } = await supabase.auth.verifyOtp({ email: pending.email, token, type: 'email' });
    form.busy = false;
    if (error) { form.err = 'הקוד לא נכון או שפג תוקפו. אפשר לבקש קוד חדש.'; return redraw(); }
    write(null);
    // recorded only after the address was proven. If it fails, the page asks again at the first request
    if (pending.consent) await optIn().catch(() => {});
  };
  const resend = async () => {
    const wait = Math.ceil((pending.at + RESEND_AFTER - Date.now()) / 1000);
    if (wait > 0) { form.err = `אפשר לבקש קוד חדש בעוד ${wait} שניות.`; return redraw(); }
    form.busy = true; redraw();
    form.err = await sendCode(pending);
    form.busy = false;
    if (!form.err) { write({ ...pending, at: Date.now() }); form.err = 'שלחנו קוד חדש.'; }
    redraw();
  };
  return h('section', { class: 'panel gate', 'data-area': 'K59', 'data-testid': 'gate-code' },
    h('h2', { tabindex: '-1' }, 'הקלידו את הקוד'),
    h('p', { class: 'lede' }, pending.mode === 'register' ? 'שלחנו קוד אל ' : 'אם יש חשבון לכתובת הזאת, שלחנו קוד אל ',
      h('bdi', { dir: 'ltr' }, pending.email), '. בדקו גם בתיקיית הספאם.'),
    h('form', { class: 'gateform', onsubmit: verify, novalidate: true },
      h('div', { class: 'field' }, h('label', { for: 'g-code' }, 'הקוד מהמייל'),
        h('input', { id: 'g-code', type: 'text', dir: 'ltr', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '12', value: form.code, oninput: e => { form.code = e.target.value; } })),
      form.err ? h('p', { class: 'err', role: 'alert' }, form.err) : null,
      h('button', { type: 'submit', class: 'btn primary', disabled: form.busy }, form.busy ? 'בודק…' : 'כניסה')),
    h('div', { class: 'gatealt' },
      h('button', { type: 'button', class: 'textbtn', onclick: resend, disabled: form.busy }, 'לשלוח קוד חדש'),
      h('button', { type: 'button', class: 'textbtn', onclick: back }, 'לתקן את הכתובת'),
      h('a', { href: '/auth?redirect=/guide' }, 'כניסה עם סיסמה')));
}
