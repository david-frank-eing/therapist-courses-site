// "מדד הקליניקה שלי": the scoring and the report logic of the original pilot (tests-finance/fixtures/clinic-index-source/app.js:
// visible, has, tier, pct, calculate, observation, tailored), moved into a pure module so the page and the server compute
// the same report from the same answers. The rules are the original's, unchanged; only the globals (answers, result)
// became parameters. The tests run the original functions side by side with these on thousands of answer sets.
// Do not change the scoring without David's explicit decision. Note kept from the original: a score of exactly 75 can
// appear both as a strength and as a development direction (a known boundary case, left as is).

import { D, Q, explanation } from './content.js';

export const visible = (a) => Q.filter(q => !q.when || q.when(a));
export const has = (q, a) => q.multi ? Array.isArray(a[q.id]) && a[q.id].length > 0 : Number.isInteger(a[q.id]);
export const tier = n => n <= 25 ? 'טרם מבוסס' : n <= 50 ? 'בתהליך בנייה' : n <= 75 ? 'מבוסס חלקית' : 'מבוסס היטב';
export const pct = n => Math.round(n) + '%';
export const GAP = 30;   // confidence vs reported practice, in percentage points
export const hasGap = s => s.score !== null && Math.abs(s.confidence - s.score) >= GAP;

export function calculate(a) {
  const scores = D.map((domain, d) => {
    const qs = Q.filter(q => q.section === 'core' && q.d === d);
    const vals = qs.filter(q => q.kind === 'action').map(q => ({ q, v: a[q.id] === q.na ? null : a[q.id] }));
    const valid = vals.filter(v => Number.isInteger(v.v) && v.v >= 0 && v.v <= 4);
    const score = valid.length === 2 ? valid.reduce((s, v) => s + v.v, 0) / 8 * 100 : null;
    const cq = qs.find(q => q.kind === 'confidence');
    return { ...domain, d, score, confidence: Number.isInteger(a[cq.id]) ? a[cq.id] * 25 : null, valid, available: valid.length };
  });
  const assessed = scores.filter(s => s.score !== null);
  const overall = assessed.length === 8 ? assessed.reduce((s, x) => s + x.score, 0) / 8 : null;
  const counts = { initiative: 0, relations: 0, research: 0, planning: 0 };
  Q.filter(q => q.section === 'style').forEach(q => { if (Number.isInteger(a[q.id])) counts[q.keys[a[q.id]]]++; });
  const ordered = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const dominant = ordered[0][1] >= 3 && ordered[0][1] - ordered[1][1] >= 2 ? [ordered[0][0]] : ordered[0][1] <= 2 ? [] : ordered.slice(0, 2).map(x => x[0]);
  const challengeMap = [7, 1, 0, 2, 3, 4, 5, 6];
  const challengeDomains = (a.challenges || []).map(i => challengeMap.indexOf(i)).filter(i => i !== -1);
  const priorities = [...assessed].sort((x, y) => x.score - y.score || Number(challengeDomains.includes(y.d)) - Number(challengeDomains.includes(x.d)) || x.d - y.d).filter(s => s.score <= 75).slice(0, 3);
  const strengths = [...assessed].sort((x, y) => y.score - x.score || x.d - y.d).filter(s => s.score >= 75).slice(0, 3);
  return { scores, overall, assessed, counts, dominant, priorities, strengths };
}

export function observation(s) {
  const low = s.valid.slice().sort((x, y) => x.v - y.v)[0];
  if (!low) return 'אין די מידע כדי לחשב ציון בתחום זה.';
  if (s.score > 75) return 'התשובות מעידות על הרגלים מבוססים יחסית; כדאי להמשיך לבחון מה עובד עבורכם.';
  if (low.q.id === 'q16' && low.v === 1) return 'מהתשובות עולה שהשיווק נעשה בעיקר כשהקליניקה מתרוקנת. זו הזדמנות לבנות שגרה שעובדת גם בתקופות עמוסות.';
  if (low.q.id === 'q23' && low.v <= 1) return 'יש אפשרות לטפח את הקשרים שכבר נבנו עם מטופלים קודמים, באופן שמתאים לצרכיהם ובהסכמה.';
  return explanation[low.q.id] || 'יש הזדמנות לחזק את ההרגלים בתחום באופן הדרגתי.';
}

// the original read the globals `answers` and `result`; here they are passed in
export function tailored(s, answers, result) {
  let out = s.direction;
  if (answers.stage === 0) out += ' בשלב ההקמה כדאי להתמקד בתשתית בסיסית ובבדיקת ההתאמה לפני הרחבה.';
  else if (answers.stage === 4) out += ' כשיש פעילות יציבה, אפשר להתמקד בדיוק ובייעול במקום רק בהגדלת הכמות.';
  if (answers.tech <= 1 && (s.d === 3 || s.d === 6)) out += ' אפשר להתחיל בכלים פשוטים ומוכרים, ללא מערכת טכנולוגית מורכבת.';
  if (result.dominant.includes('research') && s.d === 3) out += ' שילוב של בדיקה עם התנסות קטנה במסר או בערוץ שיווקי יכול לחדד את הכיוון.';
  if (result.dominant.includes('relations') && s.d === 3) out += ' אפשר להתחיל גם בקשרים ושיתופי פעולה מקצועיים שמתאימים לך.';
  return out;
}

// The original page's answer rules, as a reusable step: what choosing option i does to the answer of question q.
// Multi-choice: an exclusive option clears the others and is cleared by them; options of an exclusive group replace each other.
export function choose(q, current, i) {
  if (!q.multi) return i;
  let prev = Array.isArray(current) ? [...current] : [];
  if (!prev.includes(i)) {
    if (q.exclusive === i) prev = [i];
    else {
      prev = prev.filter(x => x !== q.exclusive);
      if (q.exclusiveGroup?.includes(i)) prev = prev.filter(x => !q.exclusiveGroup.includes(x));
      prev.push(i);
    }
  } else prev = prev.filter(x => x !== i);
  return prev;
}

// Server-side (and client-side) check of a full set of answers. Returns { ok:true, answers } with only the questions
// that are shown for these answers (a hidden branch, e.g. adReasons after "ads" changed, is dropped and never used),
// or { ok:false, error } naming the first problem. Every shown question is required.
export function validateAnswers(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'answers' };
  const known = new Set(Q.map(q => q.id));
  for (const k of Object.keys(raw)) if (!known.has(k)) return { ok: false, error: 'unknown:' + k };
  const out = {};
  // "when" conditions only read earlier single-choice answers, so checking in order is enough
  for (const q of Q) {
    if (q.when && !q.when(out)) continue;
    const v = raw[q.id];
    if (q.multi) {
      if (!Array.isArray(v) || v.length === 0 || v.length > q.options.length) return { ok: false, error: 'missing:' + q.id };
      if (!v.every(i => Number.isInteger(i) && i >= 0 && i < q.options.length)) return { ok: false, error: 'range:' + q.id };
      if (new Set(v).size !== v.length) return { ok: false, error: 'duplicate:' + q.id };
      if (Number.isInteger(q.exclusive) && v.includes(q.exclusive) && v.length > 1) return { ok: false, error: 'exclusive:' + q.id };
      if (q.exclusiveGroup && v.filter(i => q.exclusiveGroup.includes(i)).length > 1) return { ok: false, error: 'exclusive:' + q.id };
      out[q.id] = [...v];
    } else {
      if (!Number.isInteger(v)) return { ok: false, error: 'missing:' + q.id };
      if (v < 0 || v >= q.options.length) return { ok: false, error: 'range:' + q.id };
      out[q.id] = v;
    }
  }
  return { ok: true, answers: out };
}
