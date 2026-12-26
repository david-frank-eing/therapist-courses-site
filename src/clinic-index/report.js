// "מדד הקליניקה שלי": the personal report, built once as data and then shown on the page (React) or written as the
// email (HTML and plain text) by the server. Both come from buildReport(), so the report on screen and the report in the
// email cannot differ. The texts are the original's (showReport/textReport in the source), with three additions that
// wait for David's approval and live in flow.js: strengths come first, a "צעד ראשון אפשרי" under each development
// direction, and a more personal closing.

import { styles } from './content.js';
import { calculate, observation, tailored, tier, pct, hasGap } from './scoring.js';
import { FIRST_STEP, CLOSING, ENDING_TITLE, SCORE_GUIDE, FEEDBACK_NOTE, FOLLOW, REMOVE_TEXT } from './flow.js';

export const BRAND = 'מדד הקליניקה שלי | הכול בידיים';
export const EMAIL_SUBJECT = 'מדד הקליניקה שלי — הדוח האישי שלך';
export const INTRO = 'הדוח מציג את ההתנהלות שדיווחת עליה כיום, את החוזקות ואת ההזדמנויות להתפתחות. אין כאן ציון לערך שלך כמטפל.';
export const DISCLAIMER = 'זהו כלי הערכה עצמית ראשוני, שאינו מדד שעבר תיקוף מדעי או אבחון פסיכולוגי. ציונים מחושבים לפי תשובות מדווחות. תחושת מסוגלות מחושבת בנפרד.';

// a first name as it may appear in the report and the email: letters, spaces, hyphen and apostrophe only, at most 30
// characters. Anything else is dropped (the report then says just "שלום"), so the email can never carry a link or free text.
export function cleanName(v) {
  const s = String(v == null ? '' : v).normalize('NFC').replace(/\s+/g, ' ').trim();
  return /^[\p{L}\p{M}'’ \-]{1,30}$/u.test(s) ? s : '';
}

export function buildReport(answers, name = '') {
  const r = calculate(answers);
  name = cleanName(name);
  return {
    name,
    result: r,
    overall: r.overall === null ? null : { value: r.overall, text: pct(r.overall), tier: tier(r.overall) },
    assessedCount: r.assessed.length,
    scoreGuide: { title: SCORE_GUIDE.title, general: SCORE_GUIDE.general, tierLine: r.overall === null ? null : SCORE_GUIDE.byTier[SCORE_GUIDE.tierIndex(r.overall)] },
    strengths: r.strengths.map(s => ({ key: s.key, name: s.name, score: s.score, text: pct(s.score) })),
    domains: r.scores.map(s => ({
      key: s.key, name: s.name, score: s.score,
      text: s.score === null ? null : pct(s.score), tier: s.score === null ? null : tier(s.score),
      confidence: s.confidence, confidenceText: pct(s.confidence), gap: hasGap(s),
    })),
    tendencies: Object.entries(r.counts).map(([k, n]) => ({
      key: k, name: styles[k].name, count: n, dominant: r.dominant.includes(k), strength: styles[k].strength, direction: styles[k].direction,
    })),
    dominant: r.dominant.map(k => ({ key: k, name: styles[k].name, strength: styles[k].strength, direction: styles[k].direction })),
    priorities: r.priorities.map(s => ({
      key: s.key, name: s.name, score: s.score,
      observation: observation(s),
      gap: hasGap(s) ? (s.confidence > s.score ? 'תחושת המסוגלות גבוהה מההתנהלות המדווחת. אפשר לבדוק מה מקשה על יישום.' : 'ההתנהלות המדווחת גבוהה מתחושת המסוגלות. אפשר לזהות מיומנויות שכבר באות לידי ביטוי.') : null,
      tip: s.tip, example: s.example, direction: tailored(s, answers, r), reflect: s.reflect,
      firstStep: FIRST_STEP[s.key] || null,
      source: s.source || null, url: s.url || null,
    })),
    closing: { title: CLOSING.title, paragraphs: CLOSING.paragraphs(name), signature: CLOSING.signature },
  };
}

// the same wording as the page, as plain text (the email's text part, and "copy" on the page)
export function textReport(m) {
  let t = BRAND + '\nדוח הערכה עצמית אישי\n' + (m.name ? 'שלום ' + m.name + ',\n' : 'שלום,\n') + '\n' + INTRO + '\n\n';
  t += (m.overall === null
    ? 'תמונה חלקית: ' + m.assessedCount + ' מתוך 8 תחומים נמדדו במלואם. לא מוצג ציון כללי כדי למנוע הטעיה.'
    : 'מדד ההתנהלות הכללי: ' + m.overall.text + ' (' + m.overall.tier + ')') + '\n';
  t += '\n' + m.scoreGuide.title + '\n' + (m.scoreGuide.tierLine ? m.scoreGuide.tierLine + '\n' : '') + m.scoreGuide.general + '\n';
  t += '\nהחוזקות שלך\n' + (m.strengths.length
    ? m.strengths.map(s => '• ' + s.name + ' — ' + s.text).join('\n')
    : 'התשובות משקפות הזדמנות לבניית הרגלים מקצועיים. אין משמעותן שאין לך חוזקות כמטפל או יכולת להתפתח.') + '\n';
  t += '\nהתוצאות לפי תחום\n';
  m.domains.forEach(s => {
    t += s.name + ': ' + (s.score === null ? 'אין מספיק תשובות רלוונטיות' : s.text + ' — ' + s.tier) + ' | תחושת מסוגלות: ' + s.confidenceText + '\n';
    if (s.gap) t += '  קיים פער אפשרי בין תחושת המסוגלות להתנהלות המדווחת. אין בכך הוכחה לחסם או ליכולת בפועל.\n';
  });
  t += '\nנטיות ההתנהלות שלך\n';
  m.tendencies.forEach(x => { t += x.name + ': ' + x.count + ' מתוך 6\n'; });
  if (m.dominant.length) m.dominant.forEach(x => { t += x.strength + ' ' + x.direction + '\n'; });
  else t += 'התשובות מפוזרות; אין דפוס מוביל ברור.\n';
  t += '\nמפת ההתפתחות האישית שלך\nכיווני התפתחות לאורך זמן, לא משימות מחייבות. בחרו את הכיוון שמתאים לכם ולשלב המקצועי שלכם.\n';
  m.priorities.forEach((s, i) => {
    t += '\n' + (i + 1) + '. ' + s.name + '\nמה זיהינו? ' + s.observation + '\n' + (s.gap ? 'פער אפשרי: ' + s.gap + '\n' : '')
      + 'טיפ עסקי: ' + s.tip + '\nדוגמה: ' + s.example + '\nכיוון להתפתחות: ' + s.direction + '\n'
      + (s.firstStep ? 'צעד ראשון אפשרי: ' + s.firstStep + '\n' : '')
      + 'שאלה למחשבה: ' + s.reflect + '\n' + (s.source ? 'מקור: ' + s.source + ' ' + s.url + '\n' : '');
  });
  if (!m.priorities.length) t += 'לא זוהה תחום בעדיפות ברורה מתוך התחומים שנמדדו. אפשר לבחור תחום התפתחות לפי המטרות שלך.\n';
  t += '\n' + m.closing.title + '\n' + m.closing.paragraphs.join('\n') + '\n' + m.closing.signature + '\n';
  t += '\nהציון מתאר התנהלות מדווחת בלבד. הזדמנויות להתפתחות אינן חולשות קבועות; מיומנויות ניתן ללמוד ולפתח. ' + DISCLAIMER + '\n';
  return t;
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The email body. Inline styles only (mail apps drop <style>), right-to-left, every value escaped.
// opts: feedback = the participant asked for the feedback questionnaire; removeUrl = their link to leave the list
export function emailHtml(m, opts = {}) {
  const { feedback = false, removeUrl = '' } = opts;
  const C = { brown: '#6B2600', orange: '#EE8216', text: '#2b1608', muted: '#6b5444', line: '#f0e4d8', cream: '#fdf8f3', soft: '#fdebd6' };
  const p = (s, extra = '') => `<p style="margin:0 0 10px;line-height:1.7;${extra}">${s}</p>`;
  const h2 = s => `<h2 style="margin:26px 0 10px;font-size:19px;color:${C.brown};">${esc(s)}</h2>`;
  const bar = v => `<div style="background:${C.line};border-radius:6px;height:8px;margin:4px 0 2px;"><div style="background:${C.orange};border-radius:6px;height:8px;width:${Math.max(0, Math.min(100, Math.round(v)))}%;"></div></div>`;
  let h = '';
  h += `<div style="font-size:13px;color:${C.muted};">${esc(BRAND)} · דוח אישי</div>`;
  h += `<h1 style="margin:6px 0 12px;font-size:24px;color:${C.brown};">${esc(ENDING_TITLE(m.name))}</h1>`;
  h += p(esc(INTRO));
  if (m.overall) {
    h += `<div style="background:${C.soft};border-radius:12px;padding:14px 16px;margin:14px 0;">`
      + `<div style="font-size:13px;color:${C.muted};">מדד ההתנהלות הכללי</div>`
      + `<div style="font-size:28px;font-weight:bold;color:${C.brown};">${esc(m.overall.text)} <span style="font-size:16px;font-weight:normal;">· ${esc(m.overall.tier)}</span></div>`
      + `<div style="font-size:13px;color:${C.muted};">ממוצע שמונת התחומים שנמדדו; אינו אחוזון ביחס למטפלים אחרים.</div></div>`;
  } else {
    h += `<div style="background:${C.soft};border-radius:12px;padding:12px 16px;margin:14px 0;">${esc('תמונה חלקית: ' + m.assessedCount + ' מתוך 8 תחומים נמדדו במלואם. לא מוצג ציון כולל משום שחלק מהשאלות לא היו רלוונטיות.')}</div>`;
  }
  h += `<div style="border-right:4px solid ${C.orange};padding:4px 12px 2px;margin:0 0 8px;">`
    + `<div style="font-weight:bold;color:${C.brown};margin-bottom:4px;">${esc(m.scoreGuide.title)}</div>`
    + (m.scoreGuide.tierLine ? p(esc(m.scoreGuide.tierLine)) : '') + p(esc(m.scoreGuide.general), `font-size:14px;color:${C.muted};`) + '</div>';
  h += h2('החוזקות שלך');
  h += m.strengths.length
    ? p('התחומים הבולטים לפי ההתנהלות המדווחת:') + '<ul style="margin:0 0 10px;padding-right:20px;">' + m.strengths.map(s => `<li style="margin-bottom:4px;">${esc(s.name)} — ${esc(s.text)}</li>`).join('') + '</ul>'
    : p('התשובות משקפות הזדמנות לבניית הרגלים מקצועיים. אין משמעותן שאין לך חוזקות כמטפל או יכולת להתפתח.');
  h += h2('התוצאות לפי תחום');
  h += m.domains.map(s => `<div style="padding:8px 0;border-bottom:1px solid ${C.line};">`
    + `<div><strong>${esc(s.name)}</strong> <span style="color:${C.muted};">· ${esc(s.score === null ? 'לא נמדד במלואו' : s.text + ' · ' + s.tier)}</span></div>`
    + (s.score === null ? '' : bar(s.score))
    + `<div style="font-size:13px;color:${C.muted};">תחושת מסוגלות: ${esc(s.confidenceText)}${s.gap ? ' · פער אפשרי בין תחושה להתנהלות המדווחת' : ''}</div></div>`).join('');
  h += h2('נטיות ההתנהלות שלך');
  h += m.tendencies.map(x => `<div style="padding:6px 0;"><strong>${esc(x.name)}</strong> <span style="color:${C.muted};">· ${x.count} מתוך 6 בחירות</span>${x.dominant ? ` <span style="background:${C.soft};color:${C.brown};border-radius:10px;padding:1px 8px;font-size:12px;">נטייה בולטת</span>` + p(esc(x.strength) + ' ' + esc(x.direction), 'margin-top:4px;') : ''}</div>`).join('');
  h += p(esc(m.dominant.length ? 'אלו נטיות אפשריות, לא תכונות אישיות מוחלטות.' : 'לא זוהתה נטייה מובילה ברורה; ייתכן שהדרך שלך משתנה לפי המצב.'), `font-size:13px;color:${C.muted};`);
  h += h2('מפת ההתפתחות האישית שלך');
  h += p('כיווני התפתחות לאורך זמן, לא משימות מחייבות. בחרו את הכיוון שמתאים לכם ולשלב המקצועי שלכם.');
  h += m.priorities.map(s => `<div style="background:${C.cream};border:1px solid ${C.line};border-radius:12px;padding:14px 16px;margin:12px 0;">`
    + `<h3 style="margin:0 0 8px;font-size:17px;color:${C.brown};">${esc(s.name)}</h3>`
    + p('<strong>מה זיהינו?</strong> ' + esc(s.observation))
    + (s.gap ? p('<strong>פער אפשרי:</strong> ' + esc(s.gap)) : '')
    + p('<strong>טיפ עסקי:</strong> ' + esc(s.tip))
    + p('<strong>דוגמה:</strong> ' + esc(s.example))
    + p('<strong>כיוון להתפתחות:</strong> ' + esc(s.direction))
    + (s.firstStep ? `<div style="background:${C.soft};border-radius:10px;padding:10px 12px;margin:0 0 10px;line-height:1.7;"><strong>צעד ראשון אפשרי:</strong> ${esc(s.firstStep)}</div>` : '')
    + p('<strong>שאלה למחשבה:</strong> ' + esc(s.reflect))
    + (s.source ? p(`<a href="${esc(s.url)}" style="color:${C.muted};">${esc(s.source)}</a>`, 'font-size:12px;') : '')
    + '</div>').join('');
  if (!m.priorities.length) h += p('לא זוהה תחום בעדיפות ברורה מתוך התחומים שנמדדו. אפשר לבחור תחום התפתחות לפי המטרות שלך.');
  h += h2(m.closing.title);
  h += m.closing.paragraphs.map(x => p(esc(x))).join('');
  h += p(esc(m.closing.signature).replace('\n', '<br>'), 'font-weight:bold;');
  if (feedback) h += `<div style="background:${C.soft};border-radius:12px;padding:12px 16px;margin:18px 0 0;line-height:1.7;">${esc(FEEDBACK_NOTE)}</div>`;
  h += `<div style="border:1px solid ${C.line};border-radius:12px;padding:14px 16px;margin:18px 0 0;">`
    + `<div style="font-weight:bold;color:${C.brown};font-size:16px;margin:0 0 4px;">${esc(FOLLOW.title)}</div>`
    + p(esc(FOLLOW.text), 'margin-bottom:8px;')
    + FOLLOW.links.map(l => `<a href="${esc(l.url)}" style="display:inline-block;margin:0 0 6px 8px;padding:8px 14px;border-radius:999px;background:${C.soft};color:${C.brown};font-weight:bold;text-decoration:none;"${l.key === 'email' ? ' dir="ltr"' : ''}>${esc(l.label)}</a>`).join('')
    + '</div>';
  h += p(esc(DISCLAIMER), `font-size:12px;color:${C.muted};margin-top:20px;`);
  if (removeUrl) h += p(`<a href="${esc(removeUrl)}" style="color:${C.muted};">${esc(REMOVE_TEXT)}</a>`, `font-size:12px;color:${C.muted};`);
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(EMAIL_SUBJECT)}</title></head>`
    + `<body style="margin:0;padding:0;background:${C.cream};"><div dir="rtl" style="max-width:640px;margin:0 auto;padding:24px 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${C.text};text-align:right;background:#ffffff;">${h}</div></body></html>`;
}
