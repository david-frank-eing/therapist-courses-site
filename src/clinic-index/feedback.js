// "מדד הקליניקה שלי" pilot (21/12/2026): the feedback questionnaire and the three emails around the questionnaire.
// David approved the flow and the 10 questions on 21/12/2026 (the demo). Every text is here, in one place.
// Used by the page (/pilot/feedback) and by the server, which checks every answer against these definitions.

// kind: 'scale' (min..max), 'choice' (one option), 'text' (free text, up to MAX_TEXT characters)
// with: an optional free-text field under a choice
import { REMOVE_TEXT } from './flow.js';

export const MAX_TEXT = 1000;
export const FEEDBACK_Q = [
  { id: 'fit', kind: 'scale', min: 1, max: 5, title: 'באיזו מידה הדוח שיקף את המצב שלך היום?', hint: '1 = בכלל לא, 5 = במידה רבה מאוד' },
  { id: 'clear', kind: 'scale', min: 1, max: 5, title: 'כמה הדוח היה ברור ומובן?', hint: '1 = בכלל לא, 5 = ברור מאוד' },
  { id: 'useful', kind: 'choice', title: 'איזה חלק בדוח הכי עזר לך?', options: ['החוזקות', 'התוצאות לפי תחום', 'נטיות ההתנהלות', 'מפת ההתפתחות והצעד הראשון', 'אחר'] },
  { id: 'surprise', kind: 'text', title: 'האם משהו בדוח הפתיע אותך או לא התאים לך?' },
  { id: 'length', kind: 'choice', title: 'איך היה אורך השאלון?', options: ['קצר מדי', 'מתאים', 'ארוך מדי'] },
  { id: 'unclear', kind: 'text', title: 'היו שאלות לא ברורות או לא רלוונטיות? אילו?' },
  { id: 'action', kind: 'choice', title: 'עשית או מתכנן/ת לעשות משהו בעקבות הדוח?', options: ['כבר עשיתי', 'מתכנן/ת', 'עדיין לא'], with: { id: 'actionWhat', placeholder: 'מה?' } },
  { id: 'recommend', kind: 'scale', min: 0, max: 10, title: 'כמה סביר שתמליץ/י לעמית מטפל למלא את השאלון?', hint: '0 = בכלל לא סביר, 10 = סביר מאוד' },
  { id: 'improve', kind: 'text', title: 'מה היה הופך את הכלי לשימושי יותר, או כל דבר אחר שתרצה/י לומר?' },
  { id: 'quote', kind: 'choice', title: 'אפשר לצטט את דבריך בלי שם?', options: ['כן', 'לא'] },
];

// Every question may be skipped. Returns { ok, answers } with only known, valid values, or { ok: false }.
export function validateFeedback(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false };
  const out = {};
  const text = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, MAX_TEXT) : null);
  for (const q of FEEDBACK_Q) {
    const v = input[q.id];
    if (v !== undefined && v !== null && v !== '') {
      if (q.kind === 'scale') { if (!Number.isInteger(v) || v < q.min || v > q.max) return { ok: false }; out[q.id] = v; }
      else if (q.kind === 'choice') { if (!Number.isInteger(v) || v < 0 || v >= q.options.length) return { ok: false }; out[q.id] = v; }
      else { const t = text(v); if (t === null) return { ok: false }; if (t) out[q.id] = t; }
    }
    if (q.with) {
      const w = input[q.with.id];
      if (w !== undefined && w !== null && w !== '') { const t = text(w); if (t === null) return { ok: false }; if (t) out[q.with.id] = t; }
    }
  }
  if (!Object.keys(out).length) return { ok: false };
  return { ok: true, answers: out };
}

// the answers as readable lines, for the admin view
export function feedbackLines(answers) {
  const lines = [];
  for (const q of FEEDBACK_Q) {
    if (q.id in answers) {
      const v = answers[q.id];
      lines.push({ q: q.title, a: q.kind === 'choice' ? q.options[v] : String(v) + (q.kind === 'scale' ? ` (מתוך ${q.max})` : '') });
    }
    if (q.with && q.with.id in answers) lines.push({ q: q.with.placeholder, a: answers[q.with.id] });
  }
  return lines;
}

// the admin's summary of all the feedback answers (21/12/2026): for each question, in order,
//   scale: how many answered, the average and how many gave each value
//   choice: how many chose each option (and, under "action", what they wrote they did or plan)
//   text: every answer with the person's name and whether they agreed to be quoted without a name
// entries: [{ name, at, answers }] from the participants list, the admin's own view (names are shown there anyway).
export function summarizeFeedback(entries) {
  const filled = entries.filter((e) => e && e.answers && typeof e.answers === 'object');
  const quoteOk = (e) => e.answers.quote === 0;
  return {
    total: filled.length,
    questions: FEEDBACK_Q.map((q) => {
      const with_ = filled.filter((e) => q.id in e.answers);
      if (q.kind === 'scale') {
        const values = with_.map((e) => e.answers[q.id]).filter((v) => Number.isInteger(v));
        const dist = [];
        for (let v = q.min; v <= q.max; v++) dist.push({ value: v, count: values.filter((x) => x === v).length });
        return { id: q.id, kind: q.kind, title: q.title, min: q.min, max: q.max, answered: values.length,
          mean: values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length * 10) / 10 : null, dist };
      }
      if (q.kind === 'choice') {
        const out = { id: q.id, kind: q.kind, title: q.title, answered: with_.length,
          options: q.options.map((label, i) => ({ label, count: with_.filter((e) => e.answers[q.id] === i).length })) };
        if (q.with) out.notes = filled.filter((e) => e.answers[q.with.id]).map((e) => ({ name: e.name, at: e.at, text: e.answers[q.with.id], quote: quoteOk(e) }));
        return out;
      }
      return { id: q.id, kind: q.kind, title: q.title, answered: with_.length,
        texts: with_.map((e) => ({ name: e.name, at: e.at, text: String(e.answers[q.id]), quote: quoteOk(e) })) };
    }),
  };
}

// ---- the emails ------------------------------------------------------------------------------------------------
export const BRAND = 'הכול בידיים · מדד הקליניקה שלי';
export const SIGNATURE = 'דוד פרנק · הכול בידיים';
export const LINK_EMAIL = {
  subject: 'הקישור האישי שלך למדד הקליניקה שלי',
  title: (name) => `היי ${name}, תודה שנרשמת`,
  paragraphs: ['הנה הקישור האישי שלך לשאלון. לוקח כ־10 עד 12 דקות, וההתקדמות נשמרת, כך שאפשר לעצור ולחזור.'],
  button: 'להתחלת השאלון',
  after: ['הקישור אישי, ולכן כדאי לא להעביר אותו הלאה.'],
  note: 'בסיום תקבל/י דוח אישי במייל, ובאותו יום גם שאלון משוב קצר: 10 שאלות, כ־3 דקות.',
  closing: 'בהצלחה,',
};
// the same email for those who did not ask for the feedback questionnaire
export const LINK_EMAIL_NO_FEEDBACK = { ...LINK_EMAIL, note: 'בסיום תקבל/י דוח אישי, כאן בדף וגם במייל.' };
export const FEEDBACK_EMAIL = {
  subject: '10 שאלות, 3 דקות: מה חשבת על מדד הקליניקה?',
  title: (name) => `היי ${name}, אשמח לשמוע מה חשבת`,
  paragraphs: [
    'היום קיבלת את הדוח האישי שלך. כמו שביקשת בהרשמה, הנה שאלון משוב קצר: 10 שאלות, כ־3 דקות.',
    'כל תשובה, גם קצרה, עוזרת לי לדייק את השאלון והדוח.',
  ],
  button: 'לשאלון המשוב',
  closing: 'תודה מראש,',
  footer: 'קיבלת את המייל הזה כי ביקשת בהרשמה לקבל שאלון משוב. זו הפנייה היחידה בנושא.',
};
export const REMINDER_EMAIL = {
  subject: 'תזכורת קטנה: 10 שאלות, 3 דקות על מדד הקליניקה',
  title: (name) => `היי ${name}, עוד לא מאוחר`,
  paragraphs: [
    'אתמול שלחתי לך שאלון משוב קצר על הדוח, ואולי לא היה זמן. הוא עדיין פתוח: 10 שאלות, כ־3 דקות.',
    'זו התזכורת היחידה. כל תשובה, גם קצרה, עוזרת לי לדייק את השאלון והדוח.',
  ],
  button: 'לשאלון המשוב',
  closing: 'תודה מראש,',
  footer: FEEDBACK_EMAIL.footer,
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// One short email: inline styles only, right-to-left, every value escaped. url is built by the server.
export function shortEmail(t, name, url, removeUrl = '') {
  const C = { brown: '#6B2600', text: '#2b1608', muted: '#6b5444', cream: '#fdf8f3', soft: '#fdebd6' };
  const p = (s, extra = '') => `<p style="margin:0 0 12px;line-height:1.7;${extra}">${esc(s)}</p>`;
  let h = `<div style="font-size:13px;color:${C.muted};">${esc(BRAND)}</div>`;
  h += `<h1 style="margin:6px 0 12px;font-size:23px;color:${C.brown};">${esc(t.title(name))}</h1>`;
  h += t.paragraphs.map((x) => p(x)).join('');
  h += `<p style="margin:16px 0;"><a href="${esc(url)}" style="display:inline-block;background:${C.brown};color:#ffffff;text-decoration:none;font-weight:bold;border-radius:10px;padding:13px 26px;font-size:16px;">${esc(t.button)}</a></p>`;
  h += (t.after || []).map((x) => p(x, `font-size:14px;color:${C.muted};`)).join('');
  if (t.note) h += `<div style="background:${C.soft};border-radius:12px;padding:12px 16px;margin:0 0 12px;line-height:1.7;">${esc(t.note)}</div>`;
  h += p(t.closing + '\n' + SIGNATURE, 'font-weight:bold;white-space:pre-line;');
  if (t.footer) h += p(t.footer, `font-size:12px;color:${C.muted};`);
  if (removeUrl) h += `<p style="margin:0 0 12px;font-size:12px;color:${C.muted};"><a href="${esc(removeUrl)}" style="color:${C.muted};">${esc(REMOVE_TEXT)}</a></p>`;
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t.subject)}</title></head>`
    + `<body style="margin:0;padding:0;background:${C.cream};"><div dir="rtl" style="max-width:600px;margin:0 auto;padding:24px 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${C.text};text-align:right;background:#ffffff;">${h}</div></body></html>`;
  const text = [t.title(name), '', ...t.paragraphs, '', t.button + ': ' + url, '', ...(t.after || []), ...(t.note ? [t.note] : []), '', t.closing, SIGNATURE, ...(t.footer ? ['', t.footer] : []), ...(removeUrl ? ['', REMOVE_TEXT + ': ' + removeUrl] : [])].join('\n');
  return { subject: t.subject, html, text };
}
