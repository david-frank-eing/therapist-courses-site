// The gift-guide generator (/guide). Ported from the approved prototype (docs/gift-guide-prototype.html, 28/11/2026).
// Stage 1: the template, Noa's example and printing to PDF. The AI is not connected yet.
// Nothing here is sent anywhere: the draft lives in this browser only, for 7 days.
import './guide.css';

/* ---------- constants ---------- */
const KEY = 'hakol-gift-guide-draft-v1';
const WEEK_MS = 7 * 24 * 3600 * 1000;
const LIMITS = { answer: 1200, sample: 2000, rewrite: 200, dirRuns: 2, writeCalls: 12 };
const FS_MIN = 0.9, FS_MAX = 1.25;
// באתר: אותם מודלים, דרך /api/guide/directions ו־/api/guide/section
const MODELS = {
  directions: { model: 'claude-haiku-5-5', modelTier: 'quick' },
  section: { model: 'claude-sonnet-5-5', modelTier: 'default' },
};
const MARK_SPLIT = /\s*\[לבדיקה\]/;
const MARK_ALL = /\s*\[לבדיקה\]/g;
const BOUNDARY = /^([\s\S]*[.!?:;][״"']?\s+)?([\s\S]*)$/;
const SAFETY_DEFAULT = 'המדריך לא מחליף בדיקה או טיפול. אם הכאב נמשך או מחמיר, פנו לבדיקה רפואית.';
const PAGE_W = 210 * 96 / 25.4, PAGE_H = 297 * 96 / 25.4;

const FEELS = {
  calm:   { label: 'רגוע',    brand: '#7A9E7E', bg: '#F4EFE6', ink: '#2F3E46' },
  pro:    { label: 'מקצועי',  brand: '#8FB8C9', bg: '#F5F7F8', ink: '#34495E' },
  warm:   { label: 'חם',      brand: '#C97C5D', bg: '#FBF5EE', ink: '#3D3A3A' },
  energy: { label: 'אנרגטי',  brand: '#E09F3E', bg: '#FFF8EC', ink: '#2B3A55' },
};

const QUESTIONS = [
  { id: 'q1',  text: 'מה התחום הטיפולי שלכם, ואיך נראה טיפול אצלכם?', req: true },
  { id: 'q2',  text: 'מי המטופלים שאתם הכי אוהבים לעזור להם? גיל, מצב, ומה הם עושים ביום־יום.', req: true },
  { id: 'q3',  text: 'מה בדרך כלל מביא אותם אליכם? מה הם אומרים בשיחה הראשונה?' },
  { id: 'q4',  text: 'איזו בעיה אחת הם סוחבים הכי הרבה זמן לפני שהם מגיעים?', req: true },
  { id: 'q5',  text: 'מה הם ניסו לבד לפני שהגיעו, ולמה זה לא עבד?' },
  { id: 'q6',  text: 'מה אתם ממליצים להם לעשות בבית? תנו 3–5 דוגמאות.', req: true },
  { id: 'q7',  text: 'אילו טעויות אתם רואים שוב ושוב?' },
  { id: 'q8',  text: 'ספרו סיפור אחד או שניים מהקליניקה, בלי פרטים מזהים.', hint: 'בלי שם, בלי מקום עבודה מדויק ובלי שום פרט שמאפשר לזהות את המטופל.' },
  { id: 'q9',  text: 'אילו משפטים אתם חוזרים עליהם מול מטופלים?' },
  { id: 'q10', text: 'מה מבדיל אתכם ממטפלים אחרים בתחום?' },
];
const CONTACT_FIELDS = [
  { k: 'phone', label: 'טלפון (חובה)', type: 'tel', ph: '050-0000000', auto: 'tel' },
  { k: 'site', label: 'אתר או קישור לקביעת תור', type: 'text', ph: 'www.example.co.il', mode: 'url' },
  { k: 'instagram', label: 'אינסטגרם', type: 'text', ph: '@שם_משתמש או קישור לפרופיל' },
  { k: 'facebook', label: 'פייסבוק', type: 'text', ph: 'קישור לעמוד העסקי' },
  { k: 'tiktok', label: 'טיקטוק', type: 'text', ph: '@שם_משתמש' },
  { k: 'email', label: 'מייל', type: 'email', ph: 'name@example.com', auto: 'email' },
];

const EXAMPLE_LOGO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#7A9E7E"/><path d="M6.5 17.5c0-6.5 4-10.5 11-11.5-.8 7.2-4.8 11.3-11 11.5z" fill="#F4EFE6"/><path d="M6.5 17.5c3.2-3.2 5.6-5.6 8-8" stroke="#7A9E7E" stroke-width="1.3" fill="none" stroke-linecap="round"/></svg>');

const EXAMPLE = {
  name: 'נועה', gender: 'f',
  answers: {
    q1: 'עיסוי רפואי ושחרור רקמות, 9 שנים, קליניקה ביתית ברחובות. טיפול של שעה: שיחה קצרה, עבודה ידנית, ובסוף תרגיל אחד לבית.',
    q2: 'נשים בנות 35–55 שעובדות מול מחשב רוב היום. מנהלות חשבונות, אנשי הייטק, מורות שבודקות מבחנים בערב.',
    q3: '״יש לי צוואר תפוס כבר שנים, חשבתי שזה נורמלי.״ הרבה מגיעות כשמתחילים כאבי ראש.',
    q4: 'כתפיים וצוואר שמתכווצים לאורך יום העבודה.',
    q5: 'כדורים נגד כאבים, כיסא חדש, סרטוני מתיחות ביוטיוב. עושות פעם אחת ומפסיקות.',
    q6: 'הפסקה קטנה כל שעה, למשוך את הסנטר פנימה, לקרב שכמות, להרים את המסך לגובה העיניים, ולנשום עמוק לבטן לפני שקמים מהכיסא.',
    q7: 'מותחות חזק כשכואב, מחכות שיהיה בלתי נסבל, מסתכלות בטלפון עם ראש מורכן, ועושות ספורט פעם בשבוע וחושבות שזה מספיק.',
    q8: 'מנהלת חשבונות שהגיעה אחרי שלוש שנים של כאבי ראש בסוף כל יום.',
    q9: '״הגוף שלך לא שבור, הוא עייף.״ ״תנועה קטנה כל שעה עדיפה על שעה של ספורט פעם בשבוע.״',
    q10: 'אני לא רק מטפלת, אלא מלמדת שגרה קטנה לבית, כדי שהטיפול יחזיק.',
  },
  contact: { phone: '050-0000000', whatsapp: true, site: 'www.example.com', instagram: '', facebook: '', tiktok: '', email: '' },
  samples: [
    'אתמול מטופלת שאלה אותי למה הכתפיים שלה ״תמיד למעלה״. עניתי לה: כי הן מחזיקות את כל היום שלך. הגוף שלך לא שבור, הוא פשוט עייף. ובואי נגיד את האמת, מתי בפעם האחרונה נתת לו הפסקה?',
    'טיפ קטן לשבוע: שימי טיימר לכל שעה. כשהוא מצלצל, תורידי כתפיים, תנשמי עמוק שלוש פעמים ותחזרי לעבוד. זה לוקח 20 שניות. נסי שבוע ותגידי לי מה הרגשת.',
    '',
  ],
  voice: { reader_address: 'female', tone: ['חם', 'רגוע', 'מעשי'] },
  directions: [
    { title: 'הצוואר של יום העבודה: 5 הרגלים קטנים לכתפיים פחות תפוסות', audience: 'נשים שעובדות מול מחשב רוב היום', problem: 'מתח שמצטבר בצוואר ובכתפיים לאורך יום העבודה',
      sections: ['למה הכתפיים ״עולות״ במהלך היום', 'ההפסקה של 20 שניות', 'הסנטר והשכמות', 'המסך בגובה העיניים', 'נשימה לפני שקמים'],
      opening: 'אם הכתפיים שלך מגיעות לאוזניים עד הצהריים, את לא לבד. הגוף שלך לא שבור, הוא פשוט עייף.', batch: 1 },
    { title: 'כאב ראש בסוף היום? אולי זה מתחיל בכתפיים', audience: 'מי שסובלת מכאבי ראש שמופיעים אחרי יום עבודה', problem: 'כאבי ראש שקשורים למתח בצוואר ובכתפיים [לבדיקה]',
      sections: ['מתי כאב ראש קשור לכתפיים [לבדיקה]', 'סימנים שכדאי לשים לב אליהם', 'שלושה דברים שאפשר לעשות כבר היום', 'מתי חייבים לפנות לרופא'],
      opening: 'מנהלת חשבונות אחת הגיעה אליי אחרי שלוש שנים של כאבי ראש בסוף כל יום. היא בכלל לא חשבה שזה קשור לכתפיים.', batch: 1 },
    { title: '10 דקות ביום לגב עליון רגוע', audience: 'מי שרוצה שגרה קבועה בבית', problem: 'מתיחות שעושים פעם אחת ומפסיקים',
      sections: ['למה שגרה קצרה עובדת טוב יותר מאימון ארוך', 'השגרה, צעד אחרי צעד', 'איך לא לשכוח', 'מה עושים כשכואב'],
      opening: 'תנועה קטנה כל יום עדיפה על שעה של ספורט פעם בשבוע. זה המשפט שאני חוזרת עליו הכי הרבה בקליניקה.', batch: 1 },
  ],
  frame: {
    type: 'frame', cover_title: 'הצוואר של יום העבודה', cover_subtitle: '5 הרגלים קטנים לכתפיים פחות תפוסות. כל אחד לוקח פחות מדקה.',
    byline: 'מטפלת בעיסוי רפואי כבר 9 שנים',
    intro: 'אני נועה, מטפלת בעיסוי רפואי כבר תשע שנים. רוב המטופלות שלי עובדות מול מחשב, ורובן אומרות לי בפגישה הראשונה את אותו משפט: ״יש לי צוואר תפוס כבר שנים, חשבתי שזה נורמלי.״\n\nאז הנה מה שאני אומרת להן: הגוף שלך לא שבור, הוא פשוט עייף. ועייפות אפשר לשחרר.\n\nבמדריך הזה ריכזתי חמישה הרגלים קטנים שאני מלמדת כל מטופלת. כל אחד מהם לוקח פחות מדקה, ואפשר להתחיל כבר היום, בלי ציוד ובלי לקום מהשולחן.',
    first_week: [ { days: 'ימים 1–2', action: 'טיימר לכל שעה' }, { days: 'ימים 3–4', action: 'מוסיפות את הסנטר והשכמות' }, { days: 'יום 5', action: 'מרימות את המסך' }, { days: 'ימים 6–7', action: 'מוסיפות נשימה לפני שקמים' } ],
    safety: 'המדריך לא מחליף בדיקה או טיפול. אם הכאב נמשך או מחמיר, מגיע עם נימול בידיים, או עם כאב ראש חזק ופתאומי, פני לבדיקה רפואית. [לבדיקה]',
    cta: 'אם הכתפיים שלך עדיין ״למעלה״ גם אחרי שבוע של הרגלים קטנים, אני מזמינה אותך לטיפול. בטיפול אני משחררת את מה שהצטבר, ומלמדת אותך שגרה שמתאימה בדיוק לך, כדי שהטיפול לא ייגמר כשאת יוצאת מהקליניקה.\n\nלקביעת תור, הכי פשוט לשלוח לי הודעה בוואטסאפ. כל הדרכים ליצור איתי קשר מחכות לך כאן למטה.',
  },
  sections: [
    { type: 'section', index: 1, title: 'למה הכתפיים ״עולות״ במהלך היום',
      body: 'כשאנחנו מרוכזות מול המסך, הכתפיים מתרוממות לאט לאט, בלי שנרגיש. [לבדיקה] עד הצהריים הן כבר קרובות לאוזניים, ובערב הצוואר מרגיש כמו בטון.\n\nהמתח הזה לא מגיע בבת אחת. הוא מצטבר מעוד מייל, עוד שיחה ועוד דוח. ולכן גם הפתרון לא צריך להיות גדול. הוא צריך להיות קבוע.',
      do: 'כמה פעמים ביום, עצרי ושאלי את עצמך: איפה הכתפיים שלי עכשיו? אם הן למעלה, הורידי אותן לאט ותני להן ליפול.', steps: [],
      mistake: 'לחכות שיכאב. עד שזה כואב, המתח כבר שם הרבה זמן.' },
    { type: 'section', index: 2, title: 'ההפסקה של 20 שניות',
      body: 'תנועה קטנה כל שעה עדיפה על שעה של ספורט פעם בשבוע. זה המשפט שאני חוזרת עליו הכי הרבה בקליניקה. הגוף צריך הפסקות לאורך היום, לא פיצוי בסופו. [לבדיקה]\n\nמטופלת אחת, מנהלת חשבונות, הגיעה אליי אחרי שלוש שנים של כאבי ראש בסוף כל יום. השינוי הראשון שעשינו יחד היה ההפסקה הזו.',
      do: 'שימי טיימר לכל שעה. כשהוא מצלצל, הורידי כתפיים, נשמי עמוק שלוש פעמים, וחזרי לעבוד. זה לוקח 20 שניות.', steps: [],
      mistake: 'לדלג על ההפסקה ״כי יש עכשיו לחץ״. דווקא אז הכתפיים עולות הכי מהר.' },
    { type: 'section', index: 3, title: 'הסנטר והשכמות',
      body: 'שתי תנועות קטנות שאפשר לעשות בלי לקום מהכיסא, ואף אחד במשרד לא ישים לב. הן מחזירות את הראש למקום מעל הכתפיים ופותחות את החזה. [לבדיקה]',
      do: '', steps: ['משכי את הסנטר פנימה, כאילו את עושה ״סנטר כפול״, והחזיקי שלוש שניות.', 'קרבי את השכמות זו לזו, כאילו את מחזיקה עיפרון ביניהן, והחזיקי שלוש שניות.', 'חזרי על כל תנועה חמש פעמים. [לבדיקה]'],
      mistake: 'למשוך חזק. התנועה צריכה להיות עדינה ובלי כאב. אם כואב, עצרי.' },
    { type: 'section', index: 4, title: 'המסך בגובה העיניים',
      body: 'כשהמסך נמוך, הראש נוטה קדימה כל היום, והצוואר עובד קשה כדי להחזיק אותו. [לבדיקה] אותו דבר קורה עם הטלפון: כל הודעה שאנחנו קוראות עם ראש מורכן מוסיפה עוד קצת עומס.',
      do: 'הרימי את המסך כך שהחלק העליון שלו יהיה בגובה העיניים. ספרים עבים עובדים מצוין. ובטלפון, הרימי אותו אלייך במקום להוריד את הראש אליו. [לבדיקה]', steps: [],
      mistake: 'לקנות כיסא חדש ויקר, ולהשאיר את המסך נמוך.' },
    { type: 'section', index: 5, title: 'נשימה לפני שקמים',
      body: 'כשאנחנו לחוצות, רובנו נושמות קצר ומהחזה, והכתפיים עולות עם כל נשימה. נשימה רגועה לבטן עוזרת לכתפיים לרדת, ומזכירה לגוף שאפשר לשחרר. [לבדיקה]',
      do: 'לפני כל קימה מהכיסא, שימי יד על הבטן. נשמי עמוק כך שהבטן תתרומם, ונשפי לאט. שלוש פעמים.', steps: [],
      mistake: 'לנשום רק לחזה, עם כתפיים שעולות בכל שאיפה.' },
  ],
};

/* ---------- prompts (מבוססים על סעיף 4 באפיון) ---------- */
const DIR_RULES = `אתה עורך תוכן שעוזר למטפלים עצמאיים ליצור מדריך מתנה: מסמך קצר ומעשי שאנשים מקבלים בחינם, כדי להכיר את המטפל.

תקבל את התשובות של המטפל לשאלון, ו־2–3 דוגמאות כתיבה.

כללים:
- השתמש רק במה שכתוב בתשובות. אל תמציא מחקרים, נתונים, ציטוטים או הבטחות לתוצאה.
- מדוגמאות הכתיבה למד רק את הטון והסגנון. אל תעתיק מהן משפטים או תוכן.
- עברית פשוטה וחמה, משפטים קצרים, בלי מונחים מקצועיים שאדם רגיל לא מכיר.
- כל משפט או כותרת שנוגעים לבריאות, לכאב או לבטיחות, סיים ב־[לבדיקה].

המשימה: הצע 3 כיוונים שונים זה מזה למדריך. לכל כיוון: כותרת, למי הוא מיועד, בעיה אחת שהוא פותר, 4–6 ראשי פרקים, ופסקת פתיחה לדוגמה.

קבע גם את הקול של המדריך: באיזו לשון פונים לקורא (female, male או plural, לפי הקהל שהמטפל תיאר), ושלוש מילים שמתארות את הטון.

החזר JSON בלבד, לפי המבנה הזה, בלי טקסט נוסף:
{"voice":{"reader_address":"female | male | plural","tone":["חם","רגוע","מעשי"]},"directions":[{"title":"כותרת המדריך","audience":"למי הוא מיועד","problem":"הבעיה האחת שהוא פותר","sections":["כותרת חלק 1","כותרת חלק 2"],"opening":"פסקת פתיחה לדוגמה"}]}`;

const WRITE_RULES = `אתה כותב מדריך מתנה בשם המטפל, בקול שלו. המדריך נכתב חלק אחרי חלק, וכל קריאה כותבת חלק אחד בלבד.

תקבל: פרטי המטפל, התשובות שלו לשאלון, דוגמאות כתיבה, הכיוון שנבחר עם כל ראשי הפרקים, הקול שנקבע, ואיזה חלק לכתוב עכשיו.

כללים:
- השתמש רק במה שכתוב בתשובות. אל תמציא מחקרים, נתונים, ציטוטים או הבטחות לתוצאה.
- מדוגמאות הכתיבה למד רק את הטון. אל תעתיק מהן משפטים.
- פנה לקורא בלשון שנקבעה בקול, בדיוק כמו בשאר החלקים.
- כשהמטפל מדבר על עצמו בגוף ראשון, כתוב בלשון שלו, לפי פרטי המטפל.
- כתוב רק את החלק שהתבקשת. ראשי הפרקים מראים לך מה מכוסה בחלקים אחרים, אז אל תחזור עליו.
- כל משפט שנוגע לבריאות, לכאב או לבטיחות, סיים ב־[לבדיקה].
- עברית פשוטה וחמה, משפטים קצרים. בין פסקאות שים שורה ריקה.
- החזר JSON בלבד, לפי המבנה של החלק שהתבקש, בלי טקסט נוסף.`;

const ADDR = { female: 'נקבה (את)', male: 'זכר (אתה)', plural: 'רבים (אתם)' };

function context() {
  const qa = QUESTIONS.map((q, i) => `${i + 1}. ${q.text}\n${(S.answers[q.id] || '').trim() || '(לא נענה)'}`).join('\n\n');
  const ss = S.samples.map(s => s.trim().slice(0, LIMITS.sample)).filter(Boolean).map((s, i) => `--- דוגמה ${i + 1} ---\n${s}`).join('\n\n') || '(לא צורפו)';
  return `פרטי המטפל:\nשם: ${S.name.trim()}\nכותב על עצמו בלשון: ${S.gender === 'm' ? 'זכר' : 'נקבה'}\n\nפרטי קשר (מופיעים במדריך אוטומטית: הטלפון בתחתית כל עמוד, וכל הקישורים בעמוד האחרון):\n${contactSummary()}\n\nהתשובות לשאלון:\n${qa}\n\nדוגמאות כתיבה (רק לטון ולסגנון):\n${ss}`;
}
function directionsPrompt() {
  let p = DIR_RULES + '\n\n' + context();
  if (S.directions.length) {
    p += '\n\nאלה הכיוונים שכבר הוצעו. הצע 3 כיוונים חדשים ושונים מהם:\n' + S.directions.map(d => '- ' + d.title).join('\n');
  }
  return p;
}
function directionBlock() {
  const d = S.directions[S.chosen];
  const v = S.voice || { reader_address: 'plural', tone: [] };
  return `הכיוון שנבחר:\nכותרת: ${d.title}\nלמי: ${d.audience}\nהבעיה: ${d.problem}\nראשי הפרקים:\n${d.sections.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\nהקול: פנייה לקורא בלשון ${ADDR[v.reader_address] || ADDR.plural}. הטון: ${(v.tone || []).join(', ') || 'חם ומעשי'}.`;
}
function rewriteBlock(prev, req) {
  if (!prev) return '';
  return `\n\nזו כתיבה מחדש. זה הטקסט הנוכחי של החלק:\n${JSON.stringify(prev)}\n${req ? 'בקשת השינוי של המטפל: ' + req : 'אין בקשה מיוחדת. כתוב גרסה שונה מהקיימת.'}\nכתוב את החלק מחדש, באותו מבנה ובאותו קול.`;
}
function sectionPrompt(i, prev, req) {
  const d = S.directions[S.chosen];
  return `${WRITE_RULES}\n\n${context()}\n\n${directionBlock()}\n\nהמשימה עכשיו: כתוב את חלק ${i + 1} מתוך ${d.sections.length}: ״${d.sections[i]}״.\nחלק רגיל: 180–280 מילים. מבנה: הסבר קצר, למה זה חשוב, מה עושים בפועל, וטעות נפוצה אחת. השתמש ב־steps רק כשמה שעושים הוא רצף של צעדים, ואז אפשר להשאיר את do ריק.${rewriteBlock(prev, req)}\n\nמבנה הפלט:\n{"type":"section","index":${i + 1},"title":"כותרת החלק","body":"הסבר קצר ולמה זה חשוב","do":"מה עושים בפועל","steps":["צעד 1","צעד 2"],"mistake":"טעות נפוצה"}`;
}
function framePrompt(prev, req) {
  return `${WRITE_RULES}\n\n${context()}\n\n${directionBlock()}\n\nהמשימה עכשיו: כתוב את המסגרת של המדריך: כותרת וכותרת משנה לכריכה, שורה קצרה על המטפל לכריכה, פתיחה קצרה בגוף ראשון בשם המטפל (60–120 מילים), תוכנית לשבוע הראשון (3–5 שורות, לפי ראשי הפרקים), שורת בטיחות, וסיום שמזמין ליצור קשר (40–90 מילים). הטלפון והקישורים לרשתות מופיעים במדריך אוטומטית מתחת לסיום, אז אל תכתוב מספרים או כתובות. כתוב הזמנה ברורה, ואיך הכי כדאי לפנות לפי פרטי הקשר.${rewriteBlock(prev, req)}\n\nמבנה הפלט:\n{"type":"frame","cover_title":"עד 6 מילים","cover_subtitle":"משפט אחד","byline":"עד 8 מילים, למשל: מטפלת בעיסוי רפואי כבר 9 שנים","intro":"נעים להכיר...","first_week":[{"days":"ימים 1–2","action":"מה עושים"}],"safety":"שורת בטיחות","cta":"הזמנה ליצור קשר"}`;
}

/* ---------- state ---------- */
function blankState() {
  return { v: 1, savedAt: 0, example: false, name: '', gender: 'f', answers: {}, samples: ['', '', ''],
    contact: { phone: '', whatsapp: true, site: '', instagram: '', facebook: '', tiktok: '', email: '' }, fontScale: 1,
    brand: { feel: 'calm', ...FEELS.calm, logo: null, logoColors: [] },
    voice: null, directions: [], dirRuns: 0, chosen: null, writtenFor: null,
    frame: null, sections: [], writeCalls: 0, step: 1, done: false };
}
function exampleState(withGuide) {
  const s = blankState();
  s.example = true; s.name = EXAMPLE.name; s.gender = EXAMPLE.gender;
  s.answers = { ...EXAMPLE.answers }; s.samples = [...EXAMPLE.samples]; s.contact = { ...EXAMPLE.contact };
  s.brand = { feel: 'calm', ...FEELS.calm, logo: EXAMPLE_LOGO, logoColors: ['#7A9E7E', '#F4EFE6'] };
  if (withGuide) {
    const c = JSON.parse(JSON.stringify(EXAMPLE));
    s.voice = c.voice; s.directions = c.directions; s.chosen = 0;
    s.writtenFor = sig(c.directions[0]);
    s.frame = { status: 'done', data: c.frame, err: '' };
    s.sections = c.sections.map(d => ({ status: 'done', data: d, err: '' }));
    s.step = 4;
  }
  return s;
}
function sig(d) { return d ? d.title + '|' + d.sections.join('|') : ''; }

let storageOK = true, saveT = 0;
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || d.v !== 1 || Date.now() - (d.savedAt || 0) > WEEK_MS) { localStorage.removeItem(KEY); return null; }
    for (const p of [d.frame, ...(d.sections || [])]) {
      if (p && (p.status === 'writing' || p.status === 'idle')) { p.status = p.data ? 'done' : 'idle'; }
    }
    const s = Object.assign(blankState(), d);
    s.contact = Object.assign(blankState().contact, d.contact || {});
    if (!d.contact && d.answers && d.answers.q11) {
      const m = String(d.answers.q11).match(/0\d{1,2}[-\s]?\d{3}[-\s]?\d{4}/);
      if (m) s.contact.phone = m[0];
    }
    s.samples = [0, 1, 2].map(i => (Array.isArray(d.samples) && d.samples[i]) || '');
    return s;
  } catch (e) { return null; }
}
function save() { clearPrint(); clearTimeout(saveT); saveT = setTimeout(saveNow, 350); }
function saveNow() {
  if (S.done) return;
  try {
    S.savedAt = Date.now();
    localStorage.setItem(KEY, JSON.stringify(S, (k, v) => (k === 'live' ? undefined : v)));
    storageOK = true;
  } catch (e) { storageOK = false; }
}
function clearPrint() {
  ui.printed = false;
  const r = document.getElementById('print-root'); if (r) r.replaceChildren();
  const row = document.getElementById('saved-row'); if (row) row.hidden = true;
}
function clearDraft() { clearTimeout(saveT); try { localStorage.removeItem(KEY); } catch (e) {} }

let S = load() || exampleState(false);
const ui = { editing: new Set(), rewriting: new Set(), dirBusy: false, dirErr: '', dirLive: '', dirCtl: null,
  writing: false, stopReq: false, ctls: new Set(), confirmWrite: false, confirmDelete: false, dlMsg: '', printed: false };

/* ---------- the AI (connected in stages 3 and 4) ---------- */
// 'off' until the two server functions exist: /api/guide/directions and /api/guide/section
let aiState = 'off';
// Noa's example never calls the AI (decided 28/11/2026): it would use up one of the person's two guides
const aiUsable = () => !S.example && (aiState === 'ready' || aiState === 'pending');
const aiWhyNot = () => (S.example
  ? 'בדוגמה של נועה אין כתיבה אוטומטית. אפשר לראות את המדריך המוכן, או ללחוץ ״להתחיל מדריך משלי״.'
  : 'הכתיבה האוטומטית עוד לא מחוברת בדף הזה.');
const BLOCKING = new Set(['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed']);

// the one door to Claude. Stages 3 and 4 replace the body with a request to the site's server
async function callModel(step, prompt, onText, signal) {
  throw { code: 'unavailable' };
}
function parseLoose(t) {
  try { return JSON.parse(t); } catch (e) {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} }
  throw { code: 'invalid_json' };
}
function errCopy(e) {
  switch (e && e.code) {
    case 'unavailable': return aiWhyNot();
    case 'rate_limited': return e.reason === 'usage_limit'
      ? 'הגעתם למגבלת השימוש בחשבון Claude שלכם. נסו שוב מאוחר יותר.'
      : 'יותר מדי בקשות בבת אחת. חכו דקה ונסו שוב.';
    case 'session_expired': return 'צריך להתחבר שוב ל־Claude, ואז לנסות שוב.';
    case 'refused': return 'Claude לא כתב את החלק הזה. נסחו את הבקשה אחרת ונסו שוב.';
    case 'invalid_json': return 'התשובה הגיעה במבנה לא תקין. נסו שוב.';
    case 'empty_completion': return 'לא התקבלה תשובה. נסו שוב.';
    case 'prompt_too_large': return 'הטקסט ארוך מדי. קצרו את התשובות ונסו שוב.';
    default: return 'החיבור ל־Claude נקטע. נסו שוב.';
  }
}

/* ---------- validation ---------- */
const str = v => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
function validDirections(d) {
  if (!d || !Array.isArray(d.directions)) return null;
  const dirs = d.directions.filter(x => x && x.title && Array.isArray(x.sections)).map(x => ({
    title: str(x.title), audience: str(x.audience), problem: str(x.problem),
    sections: x.sections.map(str).filter(Boolean).slice(0, 6), opening: str(x.opening),
  })).filter(x => x.sections.length >= 3).slice(0, 3);
  if (!dirs.length) return null;
  const ra = d.voice && ['female', 'male', 'plural'].includes(d.voice.reader_address) ? d.voice.reader_address : 'plural';
  const tone = d.voice && Array.isArray(d.voice.tone) ? d.voice.tone.map(str).filter(Boolean).slice(0, 3) : [];
  return { voice: { reader_address: ra, tone }, directions: dirs };
}
function validSection(d, i) {
  if (!d || !str(d.title) || !str(d.body)) return null;
  return { type: 'section', index: i + 1, title: str(d.title), body: str(d.body), do: str(d.do),
    steps: Array.isArray(d.steps) ? d.steps.map(str).filter(Boolean).slice(0, 8) : [], mistake: str(d.mistake) };
}
function validFrame(d) {
  if (!d || !str(d.cover_title) || !str(d.intro)) return null;
  return { type: 'frame', cover_title: str(d.cover_title), cover_subtitle: str(d.cover_subtitle), byline: str(d.byline),
    intro: str(d.intro),
    first_week: Array.isArray(d.first_week) ? d.first_week.filter(Boolean).map(w => ({ days: str(w.days), action: str(w.action) })).filter(w => w.action).slice(0, 7) : [],
    safety: str(d.safety) || SAFETY_DEFAULT, cta: str(d.cta), contact_line: str(d.contact_line) };
}

/* ---------- helpers ---------- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'value') el.value = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) { if (c == null || c === false || c === '') continue; el.append(c instanceof Node ? c : String(c)); }
  return el;
}
const $ = s => document.querySelector(s);
const clean = t => str(String(t || '').replace(MARK_ALL, ''));
const countMarks = t => (String(t || '').match(MARK_ALL) || []).length;
function strings(o, out = []) {
  if (typeof o === 'string') out.push(o);
  else if (Array.isArray(o)) o.forEach(x => strings(x, out));
  else if (o && typeof o === 'object') Object.values(o).forEach(x => strings(x, out));
  return out;
}
const parts = () => [S.frame, ...S.sections].filter(Boolean);
const flagsIn = data => strings(data).reduce((n, s) => n + countMarks(s), 0);
const flagCount = () => parts().reduce((n, p) => n + (p.data ? flagsIn(p.data) : 0), 0);
const allDone = () => !!S.frame && S.sections.length > 0 && parts().every(p => p.status === 'done' && p.data);
const partById = id => (id === 'frame' ? S.frame : S.sections[+id.slice(1)]);
function getAt(o, p) { return p.reduce((a, k) => (a == null ? a : a[k]), o); }
function setAt(o, p, v) { const parent = p.slice(0, -1).reduce((a, k) => a[k], o); parent[p[p.length - 1]] = v; }
function removeNth(text, n) { let c = -1; return text.replace(MARK_ALL, m => (++c === n ? '' : m)); }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function partialField(text, key) {
  const m = new RegExp('"' + key + '"\\s*:\\s*"').exec(text);
  if (!m) return '';
  let i = m.index + m[0].length, out = '';
  while (i < text.length) {
    const c = text[i];
    if (c === '\\') {
      const n = text[i + 1];
      if (n === undefined) break;
      if (n === 'n') out += '\n';
      else if (n === 'u') { const hx = text.slice(i + 2, i + 6); if (hx.length < 4) break; out += String.fromCharCode(parseInt(hx, 16)); i += 4; }
      else if (n !== 't' && n !== 'r') out += n;
      i += 2; continue;
    }
    if (c === '"') break;
    out += c; i++;
  }
  return out;
}

/* ---------- contact ---------- */
const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
function telHref(p) { const d = String(p || '').replace(/[^\d+]/g, ''); return d.replace(/\D/g, '').length >= 7 ? 'tel:' + d : null; }
function waHref(p) { let d = String(p || '').replace(/\D/g, ''); if (d.length < 7) return null; if (d.startsWith('0')) d = '972' + d.slice(1); return 'https://wa.me/' + d; }
function toUrl(s) {
  s = str(s); if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try { const u = new URL(s); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u : null; } catch (e) { return null; }
}
function handleOf(s, host) {
  s = str(s); if (!s) return null;
  if (s.includes('/') || s.toLowerCase().includes(host)) { const u = toUrl(s); if (!u) return null; s = u.pathname.split('/').filter(Boolean)[0] || ''; }
  s = s.replace(/^@/, '');
  return /^[A-Za-z0-9._-]{1,60}$/.test(s) ? s : null;
}
const shortUrl = u => { const t = (u.host + u.pathname).replace(/^www\./, '').replace(/\/$/, ''); return t.length > 42 ? t.slice(0, 41) + '…' : t; };
function facebookUrl(v) {
  v = str(v); if (!v) return null;
  if (v.includes('/') || /facebook\.com|fb\.com|fb\.me/i.test(v)) return toUrl(v);
  return /^[A-Za-z0-9.-]{1,80}$/.test(v) ? toUrl('facebook.com/' + v) : null;
}
function contactLinks() {
  const c = S.contact || {}, out = [];
  const ph = str(c.phone);
  if (telHref(ph)) {
    out.push({ label: 'טלפון', text: ph, href: telHref(ph) });
    if (c.whatsapp && waHref(ph)) out.push({ label: 'וואטסאפ', text: ph, href: waHref(ph) });
  }
  const site = toUrl(c.site); if (site) out.push({ label: 'אתר וקביעת תור', text: shortUrl(site), href: site.href });
  const ig = handleOf(c.instagram, 'instagram.com'); if (ig) out.push({ label: 'אינסטגרם', text: '@' + ig, href: 'https://instagram.com/' + ig });
  const fb = facebookUrl(c.facebook); if (fb) out.push({ label: 'פייסבוק', text: shortUrl(fb), href: fb.href });
  const tt = handleOf(c.tiktok, 'tiktok.com'); if (tt) out.push({ label: 'טיקטוק', text: '@' + tt, href: 'https://www.tiktok.com/@' + tt });
  const em = str(c.email); if (EMAIL_RE.test(em)) out.push({ label: 'מייל', text: em, href: 'mailto:' + em });
  return out;
}
function contactSummary() {
  const l = contactLinks();
  return l.length ? l.map(x => `${x.label}: ${x.text}`).join('\n') : '(לא הוזנו)';
}
function contactOk(k, v) {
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

/* ---------- color ---------- */
const isHex = v => /^#[0-9a-f]{6}$/i.test(v || '');
const okHex = (v, d) => (isHex(v) ? v.toUpperCase() : d);
function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function hex(r, g, b) { return '#' + [r, g, b].map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('').toUpperCase(); }
function mix(a, b, t) { const A = rgb(a), B = rgb(b); return hex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t); }
function lum(c) { return rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); }
function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function paletteVars() {
  const b = S.brand;
  const brand = okHex(b.brand, '#7A9E7E'), bg = okHex(b.bg, '#F4EFE6'), ink = okHex(b.ink, '#2F3E46');
  const onBrand = contrast(brand, '#FFFFFF') >= contrast(brand, ink) ? '#FFFFFF' : ink;
  const fs = Math.min(FS_MAX, Math.max(FS_MIN, Number(S.fontScale) || 1));
  return `--brand:${brand};--bg:${bg};--ink:${ink};--tint:${mix(brand, '#FFFFFF', 0.78)};--on-brand:${onBrand};--muted:${mix(ink, bg, 0.35)};--line:${mix(ink, bg, 0.82)};--fs:${fs}`;
}
function extractColors(src) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, 64, 64);
  const px = ctx.getImageData(0, 0, 64, 64).data;
  const buckets = new Map(), darks = new Map(); let total = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 160) continue;
    const r = px[i], g = px[i + 1], b = px[i + 2]; total++;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    if (mn > 232) continue;                                   // כמעט לבן
    const into = mx < 46 ? darks : buckets;                   // כמעט שחור: רק לצבע הטקסט
    const e = into.get(key) || { n: 0, r: 0, g: 0, b: 0, sat: 0 };
    e.n++; e.r += r; e.g += g; e.b += b; e.sat += mx ? (mx - mn) / mx : 0;
    into.set(key, e);
  }
  const avg = e => hex(e.r / e.n, e.g / e.n, e.b / e.n);
  const ranked = [...buckets.values()].map(e => ({ c: avg(e), score: e.n * (0.35 + e.sat / e.n) }))
    .sort((a, b) => b.score - a.score);
  const top = [];
  for (const x of ranked) {
    const [r, g, b] = rgb(x.c);
    if (top.every(t => { const [R, G, B] = rgb(t); return Math.hypot(r - R, g - G, b - B) > 48; })) top.push(x.c);
    if (top.length >= 5) break;
  }
  let dark = null;
  const dk = [...darks.values()].sort((a, b) => b.n - a.n)[0];
  if (dk && dk.n > total * 0.02) dark = avg(dk);
  else { const d2 = top.find(t => lum(t) < 0.06); if (d2) dark = d2; }
  return { top: top.filter(t => t !== dark || top.length === 1), dark };
}

/* ---------- guide template ---------- */
function guideModel() {
  const f = (S.frame && S.frame.data) || {};
  const dir = S.chosen != null ? S.directions[S.chosen] : null;
  return {
    name: S.name.trim() || 'השם שלכם', logo: S.brand.logo,
    title: clean(f.cover_title) || (dir ? clean(dir.title).split(':')[0] : 'כותרת המדריך תופיע כאן'),
    subtitle: clean(f.cover_subtitle) || (dir && !f.cover_title ? clean(dir.problem) : ''),
    byline: clean(f.byline), intro: clean(f.intro),
    week: (f.first_week || []).map(w => ({ days: clean(w.days), action: clean(w.action) })),
    safety: clean(f.safety) || SAFETY_DEFAULT, cta: clean(f.cta), contact: S.contact || {}, links: contactLinks(),
    sections: S.sections.filter(p => p.status === 'done' && p.data).map(p => ({
      title: clean(p.data.title), body: clean(p.data.body), do: clean(p.data.do),
      steps: (p.data.steps || []).map(clean).filter(Boolean), mistake: clean(p.data.mistake) })),
  };
}
const paras = t => String(t || '').split(/\n+/).map(x => x.trim()).filter(Boolean).map(x => h('p', null, x));
const logoEl = (m, cls) => (m.logo ? h('img', { class: cls, src: m.logo, alt: '' }) : h('div', { class: cls + ' wm' }, m.name));
function buildCover(m) {
  return h('div', { class: 'page cover' },
    h('div', { class: 'deco1' }), h('div', { class: 'deco2' }),
    h('div', { class: 'cv-logo' }, logoEl(m, 'cv')),
    h('div', { class: 'tag' }, 'מדריך מתנה'),
    h('h1', null, m.title), h('div', { class: 'rule' }),
    m.subtitle && h('p', { class: 'sub' }, m.subtitle),
    h('div', { class: 'band' }, h('div', { class: 'by' }, h('b', null, m.name), m.byline), h('div', { class: 'free' }, 'חינם · לשיתוף')));
}
function innerPage(m) {
  return h('div', { class: 'page inner' },
    h('div', { class: 'ph' }, logoEl(m, 'ph'), h('span', { class: 'gt' }, m.title)),
    h('div', { class: 'pbody' }),
    h('div', { class: 'pf' }, footerLine(m), h('span', { class: 'pn' })));
}
function footerLine(m) {
  const ph = str(m.contact.phone), tel = telHref(ph);
  if (!tel) return h('span', null, m.name);
  return h('span', null, m.contact.whatsapp ? 'לתיאום בטלפון או בוואטסאפ: ' : 'לתיאום: ', h('a', { class: 'tel', href: tel }, h('bdi', { dir: 'ltr' }, ph)));
}
function sectionBlock(s, n) {
  return h('div', { class: 'blk sec' },
    h('h2', null, h('span', { class: 'n' }, String(n)), h('span', null, s.title)),
    paras(s.body),
    (s.do || s.steps.length) ? h('div', { class: 'box do' }, h('div', { class: 'lbl' }, 'מה עושים'), paras(s.do), s.steps.length ? h('ol', null, s.steps.map(t => h('li', null, t))) : null) : null,
    s.mistake ? h('div', { class: 'box mis' }, h('div', { class: 'lbl' }, 'טעות נפוצה'), paras(s.mistake)) : null);
}
function closingBlocks(m) {
  const out = [];
  if (m.week.length) out.push({ el: h('div', { class: 'blk week' }, h('h3', null, 'השבוע הראשון שלך'),
    m.week.map(w => h('div', { class: 'row' }, h('span', { class: 'd' }, w.days || '·'), h('span', null, w.action)))), label: 'השבוע הראשון' });
  out.push({ el: h('div', { class: 'blk box safe' }, h('div', { class: 'lbl' }, 'חשוב לדעת'), paras(m.safety)), label: 'שורת הבטיחות' });
  if (m.cta || m.links.length) out.push({ el: h('div', { class: 'blk cta' }, h('h3', null, 'להמשך הדרך'), paras(m.cta),
    m.links.length ? h('div', { class: 'links' }, m.links.map(l => h('a', { href: l.href }, h('span', { class: 'k' }, l.label), h('span', { class: 'v' }, h('bdi', { dir: 'ltr' }, l.text))))) : null), label: 'הסיום' });
  return out;
}
let fontsP = null;
function fontsReady() {
  if (!fontsP) {
    const f = document.fonts;
    fontsP = !f ? Promise.resolve() : Promise.all(['400 16px Heebo', '700 16px Heebo', '700 20px Rubik', '800 20px Rubik']
      .map(x => f.load(x, 'אבגד abc 123').catch(() => null))).then(() => f.ready).catch(() => null);
  }
  return fontsP;
}
async function buildGuide() {
  await fontsReady();
  const m = guideModel();
  const root = h('div', { class: 'guide', style: paletteVars() });
  const measure = $('#measure');
  measure.replaceChildren(root);
  const warnings = [];
  const over = b => b.scrollHeight > b.clientHeight + 2;
  function pack(blocks, maxSec) {
    const out = [];
    let page, body, secs = 0, count = 0;
    const fresh = () => { page = innerPage(m); root.append(page); body = page.querySelector('.pbody'); secs = 0; count = 0; out.push(page); };
    fresh();
    for (const b of blocks) {
      if (b.sec && secs >= maxSec) fresh();
      body.append(b.el);
      if (over(body) && count > 0) { b.el.remove(); fresh(); body.append(b.el); }
      if (over(body)) { page.classList.add('over'); warnings.push(b.label); }
      count++; if (b.sec) secs++;
    }
    return out;
  }
  const content = [];
  if (m.intro) content.push({ el: h('div', { class: 'blk intro' }, h('h3', null, 'נעים להכיר'), paras(m.intro)), label: 'הפתיחה' });
  m.sections.forEach((s, i) => content.push({ el: sectionBlock(s, i + 1), sec: true, label: `חלק ${i + 1}: ${s.title}` }));
  const pages = [...pack(content, 2), ...pack(closingBlocks(m), 99)];
  root.prepend(buildCover(m));
  pages.forEach((p, i) => { p.querySelector('.pn').textContent = String(i + 2); });
  root.remove();
  return { root, warnings, title: m.title, name: m.name };
}

/* ---------- sheets (scaled A4) ---------- */
const ro = new ResizeObserver(entries => { for (const e of entries) fitSheet(e.target); });
function fitSheet(wrap) {
  const s = wrap.clientWidth / PAGE_W;
  if (!s) return;
  wrap.firstElementChild.style.transform = `scale(${s})`;
  wrap.style.height = PAGE_H * s + 'px';
}
function sheetWrap(page, vars) {
  const wrap = h('div', { class: 'sheet-wrap' }, h('div', { class: 'guide sheet', style: vars }, page));
  ro.observe(wrap);
  return wrap;
}
const coverSheet = () => sheetWrap(buildCover(guideModel()), paletteVars());
function updateCover() {
  document.querySelectorAll('[data-cover]').forEach(box => {
    const old = box.querySelector('.sheet-wrap');
    if (old) ro.unobserve(old);
    const w = coverSheet();
    old ? old.replaceWith(w) : box.append(w);
  });
}

/* ---------- render ---------- */
const STEPS = [[1, 'השאלון'], [2, 'סגנון ומיתוג'], [3, 'שלושה כיוונים'], [4, 'כתיבה ובדיקה'], [5, 'תצוגה והורדה']];
const REQUIRED = QUESTIONS.filter(q => q.req).map(q => q.id);
function missingAnswers() {
  const m = [];
  if (!S.name.trim()) m.push('השם שיופיע על המדריך');
  if (!telHref(S.contact.phone)) m.push('טלפון');
  REQUIRED.forEach(id => { if (!(S.answers[id] || '').trim()) m.push('שאלה ' + (QUESTIONS.findIndex(q => q.id === id) + 1)); });
  return m;
}
function reachable(n) {
  if (n <= 3) return true;
  if (n === 4) return S.chosen != null || S.sections.length > 0;
  return allDone();
}
function stepDone(n) {
  if (n === 1) return missingAnswers().length === 0;
  if (n === 2) return !!S.brand.logo || S.brand.feel !== 'calm' || S.samples.some(s => s.trim());
  if (n === 3) return S.chosen != null;
  if (n === 4) return allDone() && flagCount() === 0;
  return !!S.done;
}
function go(n) {
  S.step = n; save(); render();
  requestAnimationFrame(() => {
    const t = $('.panel h2'); if (t) t.focus({ preventScroll: true });
    const top = $('.shell').getBoundingClientRect().top + window.scrollY - 12;
    if (window.scrollY > top) window.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}

function extras(cls) {
  const ai = aiUsable() ? '' : aiWhyNot();
  return h('div', { class: 'extras ' + cls },
    h('p', { class: 'quota' }, `בקשות כיוונים: ${S.dirRuns} מתוך ${LIMITS.dirRuns} · קריאות כתיבה: ${S.writeCalls} מתוך ${LIMITS.writeCalls}`),
    h('p', null, S.done ? 'הטיוטה נמחקה מהדפדפן.' : storageOK ? 'הטיוטה נשמרת רק בדפדפן הזה, ל־7 ימים.' : 'הדפדפן חוסם שמירה. אל תסגרו את הדף לפני שתורידו את המדריך.'),
    ai && h('p', { class: 'ainote' }, ai),
    h('button', { type: 'button', class: 'linkbtn', onclick: () => {
      if (!ui.confirmDelete) { ui.confirmDelete = true; renderRail(); setTimeout(() => { ui.confirmDelete = false; renderRail(); }, 4000); return; }
      ui.confirmDelete = false; stopAll(); clearDraft(); S = exampleState(false); go(1);
    } }, ui.confirmDelete ? 'לחצו שוב כדי למחוק' : 'מחיקת הטיוטה'));
}
function renderRail() {
  const rail = $('#rail');
  document.querySelectorAll('#rail .sheet-wrap').forEach(w => ro.unobserve(w));
  rail.replaceChildren(
    h('nav', { 'aria-label': 'שלבים' }, h('ol', { class: 'steps' }, STEPS.map(([n, l]) => {
      const done = stepDone(n);
      return h('li', null, h('button', { type: 'button', class: done ? 'done' : null, 'aria-current': S.step === n ? 'step' : null,
        disabled: !reachable(n), onclick: () => go(n) }, h('span', { class: 'num', 'aria-hidden': 'true' }, done && S.step !== n ? '✓' : String(n)), h('span', null, l)));
    }))),
    h('div', { class: 'thumb wide-only', 'data-cover': '' }, h('div', { class: 'thumb-l' }, 'הכריכה')),
    extras('wide-only'));
  updateCover();
}
function render() {
  document.querySelectorAll('#main .sheet-wrap').forEach(w => ro.unobserve(w));
  const main = $('#main');
  const panelEl = [null, step1, step2, step3, step4, step5][S.step]();
  main.replaceChildren(...[banner(), panelEl, extras('narrow-only')].filter(Boolean));
  renderRail();
}
function banner() {
  if (!S.example || S.done) return null;
  const hasGuide = S.sections.length > 0;
  return h('div', { class: 'banner' },
    h('p', null, h('b', null, 'זו דוגמה בדיונית. '), 'נועה, מטפלת בעיסוי רפואי, כבר מילאה את השאלון. אפשר לעבור איתה על כל השלבים, או להתחיל מדריך משלכם.'),
    h('div', { class: 'row' },
      !hasGuide && h('button', { type: 'button', class: 'btn', onclick: () => { S = exampleState(true); save(); go(4); } }, 'לראות מדריך מוכן'),
      h('button', { type: 'button', class: 'btn primary', onclick: () => { stopAll(); clearDraft(); S = blankState(); go(1); } }, 'להתחיל מדריך משלי')));
}
function panel(title, lede) {
  return h('section', { class: 'panel', 'aria-labelledby': 'ph' }, h('h2', { id: 'ph', tabindex: '-1' }, title), lede && h('p', { class: 'lede' }, lede));
}
function navRow(back, next) {
  return h('div', { class: 'nav' },
    back ? h('button', { type: 'button', class: 'btn ghost', onclick: back[1] }, '→ ' + back[0]) : h('span'),
    next ? h('button', { type: 'button', class: 'btn primary', onclick: next[1], disabled: !!next[2] }, next[0] + ' ←') : null);
}
function counter(id, len, max) {
  return h('span', { class: 'count' + (max - len < 80 ? ' low' : ''), id, 'aria-live': 'polite' }, `${len}/${max}`);
}
function setCount(id, len, max) { const el = document.getElementById(id); if (el) { el.textContent = `${len}/${max}`; el.className = 'count' + (max - len < 80 ? ' low' : ''); } }
function segmented(name, label, opts, cur, onchange) {
  return h('div', { class: 'field' }, h('span', { class: 'flabel', id: name + '-l' }, label),
    h('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': name + '-l' }, opts.map(([v, l]) => {
      const id = name + '-' + v;
      return [h('input', { type: 'radio', name, id, value: v, checked: v === cur, onchange: () => onchange(v) }), h('label', { for: id }, l)];
    })));
}

/* step 1 */
function step1() {
  const p = panel('השאלון', 'ענו בהרחבה ועם דוגמאות. ככל שתכתבו יותר, כך המדריך יישמע יותר כמוכם.');
  p.append(h('p', { class: 'note' }, 'התשובות נשלחות ל־Claude רק כדי לכתוב את המדריך, ונשמרות רק בדפדפן הזה. אל תכתבו פרטים מזהים של מטופלים.'));
  p.append(h('div', { class: 'ident' },
    h('div', { class: 'field' }, h('label', { for: 'f-name' }, 'השם שיופיע על המדריך'),
      h('input', { id: 'f-name', type: 'text', maxlength: '40', value: S.name, autocomplete: 'name', oninput: e => { S.name = e.target.value; save(); updateCover(); } })),
    segmented('f-gender', 'כותבים על עצמכם בלשון', [['f', 'נקבה'], ['m', 'זכר']], S.gender, v => { S.gender = v; save(); })));
  p.append(contactFieldset());
  p.append(h('ol', { class: 'qs' }, QUESTIONS.map((q, i) => {
    const val = S.answers[q.id] || '';
    return h('li', { class: 'q' },
      h('label', { for: 'f-' + q.id }, h('span', { class: 'qn' }, String(i + 1)), h('span', null, q.text, q.req ? h('span', { class: 'req' }, ' (חובה)') : null)),
      h('textarea', { id: 'f-' + q.id, maxlength: String(LIMITS.answer), rows: '3', value: val, 'aria-describedby': 'c-' + q.id,
        oninput: e => { S.answers[q.id] = e.target.value; setCount('c-' + q.id, e.target.value.length, LIMITS.answer); save(); } }),
      h('div', { class: 'meta' }, q.hint ? h('span', null, q.hint) : null, counter('c-' + q.id, val.length, LIMITS.answer)));
  })));
  p.append(navRow(null, ['המשך: סגנון ומיתוג', () => go(2)]));
  return p;
}

function contactFieldset() {
  const c = S.contact;
  const bad = k => (k === 'phone' ? 'לא זיהינו כאן מספר טלפון.' : k === 'email' ? 'לא זיהינו כאן כתובת מייל.' : 'לא זיהינו כאן קישור או שם משתמש.');
  return h('fieldset', { class: 'contact' }, h('legend', null, 'פרטי קשר ורשתות חברתיות'),
    h('p', { class: 'muted' }, 'הטלפון יופיע בתחתית כל עמוד במדריך. כל מה שתמלאו כאן יופיע בעמוד האחרון כקישורים לחיצים, גם בקובץ ה־PDF. חוץ מהטלפון, ממלאים רק מה שיש לכם.'),
    h('div', { class: 'cgrid' }, CONTACT_FIELDS.map(f => h('div', { class: 'field' },
      h('label', { for: 'ct-' + f.k }, f.label),
      h('input', { id: 'ct-' + f.k, type: f.type, value: c[f.k] || '', placeholder: f.ph, dir: f.k === 'phone' ? 'ltr' : 'auto',
        inputmode: f.mode || null, autocomplete: f.auto || 'off', maxlength: '120', 'aria-describedby': 'ch-' + f.k,
        oninput: e => {
          S.contact[f.k] = e.target.value; save();
          const el = document.getElementById('ch-' + f.k); if (el) el.textContent = contactOk(f.k, e.target.value) ? '' : bad(f.k);
        } }),
      h('span', { class: 'err', id: 'ch-' + f.k, role: 'status' }, contactOk(f.k, c[f.k]) ? '' : bad(f.k))))),
    h('label', { class: 'check', for: 'ct-wa' },
      h('input', { type: 'checkbox', id: 'ct-wa', checked: !!c.whatsapp, onchange: e => { S.contact.whatsapp = e.target.checked; save(); } }),
      'אפשר לכתוב לי בוואטסאפ למספר הזה'));
}

/* step 2 */
function step2() {
  const p = panel('סגנון ומיתוג', 'דוגמאות כתיבה מלמדות את Claude איך אתם נשמעים. הלוגו והצבעים קובעים איך המדריך נראה.');
  p.append(h('div', { class: 'group' },
    h('h3', { class: 'sub' }, 'דוגמאות כתיבה'),
    h('p', { class: 'muted' }, '2–3 פוסטים או הודעות שכתבתם. אם אין לכם, אפשר פוסטים של מטפל אחר שהסגנון שלו מדבר אליכם. Claude לומד מהם רק את הטון, לא את התוכן.'),
    S.samples.map((s, i) => h('div', { class: 'field' }, h('label', { for: 'f-s' + i }, `דוגמה ${i + 1}${i === 2 ? ' (לא חובה)' : ''}`),
      h('textarea', { id: 'f-s' + i, rows: '4', maxlength: String(LIMITS.sample), value: s, 'aria-describedby': 'c-s' + i, oninput: e => {
        S.samples[i] = e.target.value; setCount('c-s' + i, e.target.value.length, LIMITS.sample); save();
      } }),
      h('div', { class: 'meta' }, counter('c-s' + i, s.length, LIMITS.sample))))));

  const b = S.brand;
  const logoBox = h('div', { class: 'group' }, h('h3', { class: 'sub' }, 'לוגו'));
  const file = h('input', { type: 'file', id: 'f-logo', accept: 'image/png,image/jpeg,image/svg+xml,image/webp', onchange: e => handleLogo(e.target.files[0]) });
  logoBox.append(h('label', { class: 'drop', for: 'f-logo' },
    b.logo ? h('img', { class: 'logo-prev', src: b.logo, alt: 'הלוגו שהועלה' }) : null,
    h('span', null, b.logo ? 'להחלפת הלוגו, בחרו קובץ אחר.' : 'בחרו קובץ לוגו: PNG, JPG, SVG או WebP. הצבעים מזוהים ממנו אוטומטית.'), file));
  logoBox.append(h('p', { class: 'err', id: 'logo-msg', role: 'status' }));
  if (b.logo) {
    logoBox.append(h('p', { class: 'muted' }, b.logoColors.length ? 'הצבעים שזוהו בלוגו. לחיצה על צבע הופכת אותו לצבע הראשי של המדריך:' : 'לא זוהו בלוגו צבעים בולטים. בחרו תחושה או צבעים למטה.'));
    if (b.logoColors.length) logoBox.append(h('div', { class: 'swatches' }, b.logoColors.map(c => h('button', { type: 'button', class: 'swb', style: `background:${okHex(c, '#888888')}`,
      'aria-label': 'צבע ראשי ' + c, 'aria-pressed': String(okHex(b.brand, '') === okHex(c, '-')),
      onclick: () => { S.brand.brand = okHex(c, S.brand.brand); S.brand.feel = 'logo'; save(); render(); } }))));
    logoBox.append(h('button', { type: 'button', class: 'linkbtn', onclick: () => { S.brand.logo = null; S.brand.logoColors = []; save(); render(); } }, 'הסרת הלוגו'));
  }
  p.append(logoBox);

  p.append(h('div', { class: 'group' },
    h('h3', { class: 'sub', id: 'feel-l' }, b.logo ? 'או פלטה מוכנה לפי תחושה' : 'בלי לוגו? בחרו תחושה'),
    h('div', { class: 'feels', role: 'radiogroup', 'aria-labelledby': 'feel-l' }, Object.entries(FEELS).map(([k, f]) => h('div', { class: 'feel' },
      h('input', { type: 'radio', name: 'feel', id: 'feel-' + k, checked: b.feel === k, onchange: () => { Object.assign(S.brand, { feel: k, brand: f.brand, bg: f.bg, ink: f.ink }); save(); render(); } }),
      h('label', { for: 'feel-' + k }, h('span', { class: 'dots', 'aria-hidden': 'true' }, [f.brand, f.bg, f.ink].map(c => h('i', { style: `background:${c}` }))), h('span', null, f.label)))))));

  const colorIn = (key, label) => h('label', null,
    h('input', { type: 'color', id: 'c-' + key, value: okHex(b[key], '#888888').toLowerCase(), oninput: e => { S.brand[key] = e.target.value.toUpperCase(); S.brand.feel = 'custom'; save(); updateCover(); checkInk(); } }), label);
  p.append(h('div', { class: 'group' }, h('h3', { class: 'sub' }, 'כוונון ידני'),
    h('div', { class: 'colors' }, colorIn('brand', 'צבע ראשי'), colorIn('bg', 'רקע העמוד'), colorIn('ink', 'צבע הטקסט')),
    h('p', { class: 'err', id: 'ink-msg', role: 'status' })));
  p.append(h('div', { class: 'cover-mobile narrow-only', 'data-cover': '' }, h('div', { class: 'cap' }, 'הכריכה')));
  p.append(navRow(['השאלון', () => go(1)], ['המשך: שלושה כיוונים', () => go(3)]));
  setTimeout(checkInk, 0);
  return p;
}
function checkInk() {
  const el = $('#ink-msg'); if (!el) return;
  el.textContent = contrast(okHex(S.brand.ink, '#000000'), okHex(S.brand.bg, '#FFFFFF')) < 4.5 ? 'הטקסט עלול להיות קשה לקריאה על הרקע הזה. נסו צבע טקסט כהה יותר.' : '';
}
function readAsDataURL(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); }); }
function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
async function handleLogo(f) {
  const msg = t => { const el = $('#logo-msg'); if (el) el.textContent = t; };
  if (!f) return;
  if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(f.type)) return msg('הקובץ צריך להיות PNG, JPG, SVG או WebP.');
  if (f.size > 5e6) return msg('הקובץ גדול מדי. אפשר עד 5MB.');
  try {
    const img = await loadImg(await readAsDataURL(f));
    let w = img.naturalWidth || 300, hh = img.naturalHeight || 300;
    const k = Math.min(1, 600 / Math.max(w, hh)); w = Math.max(1, Math.round(w * k)); hh = Math.max(1, Math.round(hh * k));
    const c = document.createElement('canvas'); c.width = w; c.height = hh;
    c.getContext('2d').drawImage(img, 0, 0, w, hh);
    const { top, dark } = extractColors(c);
    S.brand.logo = c.toDataURL('image/png'); S.brand.logoColors = top;
    if (top.length) {
      S.brand.brand = top[0]; S.brand.bg = mix(top[0], '#FFFFFF', 0.93);
      S.brand.ink = dark && contrast(dark, S.brand.bg) >= 7 ? dark : mix(top[0], '#16201E', 0.82);
      S.brand.feel = 'logo';
    }
    save(); render();
  } catch (e) { msg('לא הצלחנו לקרוא את הקובץ. נסו קובץ אחר.'); }
}

/* step 3 */
function step3() {
  const p = panel('שלושה כיוונים', 'Claude קורא את התשובות ומציע שלושה כיוונים שונים למדריך. בוחרים אחד, ואז הוא נכתב.');
  const missing = missingAnswers();
  if (missing.length) {
    p.append(h('div', { class: 'warn' }, h('p', null, 'כדי לקבל כיוונים, חסר: ' + missing.join(', ') + '.'), h('button', { type: 'button', class: 'btn small', onclick: () => go(1) }, 'חזרה לשאלון')));
  }
  const canAsk = !missing.length && aiUsable() && !ui.dirBusy && S.dirRuns < LIMITS.dirRuns;
  const ctrl = h('div', { class: 'status' });
  if (ui.dirBusy) {
    ctrl.append(h('span', { class: 'thinking', id: 'dir-live', role: 'status' }, dirLiveText()),
      h('button', { type: 'button', class: 'btn small', onclick: () => ui.dirCtl && ui.dirCtl.abort() }, 'עצירה'));
  } else if (!S.directions.length) {
    ctrl.append(h('button', { type: 'button', class: 'btn primary', disabled: !canAsk, onclick: runDirections }, 'הציעו לי כיוונים'));
  } else if (S.dirRuns < LIMITS.dirRuns) {
    ctrl.append(h('button', { type: 'button', class: 'btn', disabled: !canAsk, onclick: runDirections }, 'עוד שלושה כיוונים'), h('span', { class: 'hint' }, 'אפשר לבקש כיוונים חדשים פעם אחת.'));
  }
  if (!aiUsable()) ctrl.append(h('p', { class: 'err' }, aiWhyNot()));
  if (ui.dirErr) ctrl.append(h('p', { class: 'err', role: 'alert' }, ui.dirErr));
  if (ctrl.childNodes.length) p.append(ctrl);

  if (S.directions.length) {
    const v = S.voice || { reader_address: 'plural', tone: [] };
    p.append(h('div', { class: 'row' },
      segmented('f-addr', 'המדריך פונה לקוראים בלשון', [['female', 'נקבה'], ['male', 'זכר'], ['plural', 'רבים']], v.reader_address, val => { S.voice = { ...v, reader_address: val }; save(); }),
      v.tone && v.tone.length ? h('p', { class: 'muted' }, 'הטון: ' + v.tone.join(', ')) : null));
    p.append(h('div', { class: 'dirs' }, S.directions.map((d, i) => h('article', { class: 'dir' + (S.chosen === i ? ' sel' : '') },
      d.batch > 1 ? h('span', { class: 'badge' }, 'חדש') : null,
      h('h3', null, clean(d.title)),
      h('dl', null, h('dt', null, 'למי'), h('dd', null, clean(d.audience)), h('dt', null, 'הבעיה'), h('dd', null, clean(d.problem))),
      h('div', null, h('div', { class: 'hint' }, 'ראשי פרקים'), h('ol', null, d.sections.map(s => h('li', null, clean(s))))),
      d.opening ? h('blockquote', null, clean(d.opening)) : null,
      h('button', { type: 'button', class: 'btn' + (S.chosen === i ? ' primary' : ''), 'aria-pressed': String(S.chosen === i),
        onclick: () => { S.chosen = i; ui.confirmWrite = false; save(); render(); } }, S.chosen === i ? 'הכיוון שבחרתם' : 'בוחרים בכיוון הזה')))));
  }
  const dir = S.chosen != null ? S.directions[S.chosen] : null;
  const replacing = dir && S.sections.length && S.writtenFor !== sig(dir);
  const sameWritten = dir && S.sections.length && S.writtenFor === sig(dir);
  const next = sameWritten ? ['לכתיבה ולבדיקה', () => go(4)]
    : [ui.confirmWrite ? 'לחצו שוב: הטיוטה הקיימת תוחלף' : 'כתבו את המדריך', () => {
      if (replacing && !ui.confirmWrite) { ui.confirmWrite = true; render(); return; }
      ui.confirmWrite = false; startWriting();
    }, !dir || !aiUsable()];
  p.append(navRow(['סגנון ומיתוג', () => go(2)], next));
  return p;
}
function dirLiveText() {
  const titles = [...ui.dirLive.matchAll(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map(m => m[1]);
  return titles.length ? 'Claude כותב: ' + titles.map(t => clean(t.replace(/\\"/g, '"'))).join(' · ') : 'Claude חושב על כיוונים…';
}
async function runDirections() {
  if (ui.dirBusy || S.dirRuns >= LIMITS.dirRuns) return;
  ui.dirBusy = true; ui.dirErr = ''; ui.dirLive = ''; S.dirRuns++;
  const ctl = new AbortController(); ui.dirCtl = ctl;
  save(); if (S.step === 3) render();
  try {
    const data = await callModel('directions', directionsPrompt(), t => { ui.dirLive = t; const el = $('#dir-live'); if (el) el.textContent = dirLiveText(); }, ctl.signal);
    const v = validDirections(data);
    if (!v) throw { code: 'invalid_json' };
    S.voice = v.voice;
    S.directions = [...S.directions, ...v.directions.map(d => ({ ...d, batch: S.dirRuns }))];
  } catch (e) {
    S.dirRuns--;                                   // בניסיון: בקשה שנכשלה לא נספרת
    if (!(e && e.code === 'cancelled')) ui.dirErr = errCopy(e);
    if (e && BLOCKING.has(e.code)) aiState = 'blocked';
  } finally {
    ui.dirBusy = false; ui.dirCtl = null; save();
    if (S.step === 3) render(); else renderRail();
  }
}

/* step 4 */
function startWriting() {
  const dir = S.directions[S.chosen];
  stopAll();
  S.writtenFor = sig(dir);
  S.frame = { status: 'idle', data: null, err: '' };
  S.sections = dir.sections.map(() => ({ status: 'idle', data: null, err: '' }));
  ui.editing.clear(); ui.rewriting.clear();
  save(); go(4);
  runQueue();
}
async function runQueue() {
  if (ui.writing) return;
  const tasks = [];
  if (S.frame && S.frame.status !== 'done') tasks.push(() => writePart('frame'));
  S.sections.forEach((p, i) => { if (p.status !== 'done') tasks.push(() => writePart('s' + i)); });
  if (!tasks.length) return;
  ui.writing = true; ui.stopReq = false; updateSummary();
  let next = 0;
  // שתי קריאות במקביל. באתר אפשר להריץ את כולן יחד
  const worker = async () => { while (next < tasks.length && !ui.stopReq) { await tasks[next++](); } };
  await Promise.all([worker(), worker()]);
  ui.writing = false; updateSummary(); renderRail();
}
function stopAll() { ui.stopReq = true; ui.ctls.forEach(c => c.abort()); if (ui.dirCtl) ui.dirCtl.abort(); }
async function writePart(id, req) {
  const part = partById(id); if (!part) return;
  const prev = part.data ? JSON.parse(JSON.stringify(part.data)) : null;
  const fail = msg => { part.status = prev ? 'done' : 'error'; part.err = msg; save(); refreshPart(id); updateSummary(); };
  if (S.writeCalls >= LIMITS.writeCalls) return fail('הגעתם למכסה של 12 קריאות כתיבה למדריך הזה.');
  if (!aiUsable()) return fail(aiWhyNot());
  S.writeCalls++;
  part.status = 'writing'; part.err = ''; part.live = '';
  ui.rewriting.delete(id); ui.editing.delete(id);
  refreshPart(id); updateSummary(); renderRail();
  const ctl = new AbortController(); ui.ctls.add(ctl);
  try {
    const i = id === 'frame' ? -1 : +id.slice(1);
    const prompt = id === 'frame' ? framePrompt(prev, req) : sectionPrompt(i, prev, req);
    const data = await callModel('section', prompt, t => { part.live = t; updateLive(id); }, ctl.signal);
    const v = id === 'frame' ? validFrame(data) : validSection(data, i);
    if (!v) throw { code: 'invalid_json' };
    part.data = v; part.status = 'done'; part.err = '';
  } catch (e) {
    S.writeCalls--;                                // בניסיון: קריאה שנכשלה לא נספרת
    if (e && BLOCKING.has(e.code)) aiState = 'blocked';
    part.status = prev ? 'done' : (e && e.code === 'cancelled' ? 'idle' : 'error');
    part.err = e && e.code === 'cancelled' ? '' : errCopy(e);
  } finally {
    ui.ctls.delete(ctl); delete part.live; save();
    refreshPart(id); updateSummary(); renderRail();
  }
}
function updateLive(id) {
  const el = document.querySelector(`#card-${id} .live`); if (!el) return;
  const t = partById(id).live || '';
  const txt = id === 'frame'
    ? [partialField(t, 'cover_title'), partialField(t, 'intro')]
    : [partialField(t, 'title'), partialField(t, 'body'), partialField(t, 'do')];
  const s = txt.filter(Boolean).join('\n\n');
  if (s) { el.classList.remove('thinking'); el.textContent = clean(s); }
}
function step4() {
  const p = panel('כתיבה ובדיקה', 'כל חלק נכתב בנפרד, וזה לוקח דקה או שתיים. משפטים מסומנים נוגעים לגוף, לכאב או לבטיחות: קראו כל אחד, ואשרו או ערכו אותו. האחריות המקצועית על התוכן היא שלכם.');
  if (!S.frame) {
    p.append(h('div', { class: 'warn' }, h('p', null, 'עוד לא נכתב מדריך. בחרו כיוון ולחצו ״כתבו את המדריך״.'), h('button', { type: 'button', class: 'btn small', onclick: () => go(3) }, 'לשלושת הכיוונים')));
    return p;
  }
  p.append(h('div', { class: 'sumbar', id: 'sumbar' }));
  const list = h('div', { class: 'parts' }, partCard('frame'), S.sections.map((_, i) => partCard('s' + i)));
  p.append(list);
  p.append(navRow(['שלושה כיוונים', () => go(3)], ['לתצוגה ולהורדה', () => go(5), !allDone()]));
  setTimeout(updateSummary, 0);
  return p;
}
function updateSummary() {
  const bar = $('#sumbar'); if (!bar) return;
  const ps = parts(), done = ps.filter(x => x.status === 'done').length, flags = flagCount();
  const writingNow = ps.some(x => x.status === 'writing');
  const idle = ps.filter(x => x.status === 'idle' || x.status === 'error').length;
  bar.replaceChildren(...[
    h('div', { class: 'grow', role: 'status' },
      h('span', null, 'נכתבו ', h('b', null, `${done} מתוך ${ps.length}`), ' חלקים'),
      h('span', null, flags ? [h('b', null, String(flags)), ' משפטים מחכים לאישור'] : (done === ps.length ? 'כל המשפטים אושרו' : ''))),
    writingNow ? h('button', { type: 'button', class: 'btn small', onclick: stopAll }, 'עצירה')
      : idle && !ui.writing ? h('button', { type: 'button', class: 'btn small', disabled: !aiUsable(), onclick: runQueue }, 'להמשיך לכתוב') : null,
    h('button', { type: 'button', class: 'btn small primary', disabled: !allDone(), onclick: () => go(5) }, 'לתצוגה ולהורדה')].filter(Boolean));
  const nextBtn = document.querySelector('.panel .nav .btn.primary');
  if (nextBtn) nextBtn.disabled = !allDone();
}
function refreshPart(id) {
  const old = document.getElementById('card-' + id);
  if (old) old.replaceWith(partCard(id));
}
function flagNodes(line, onApprove, k0) {
  const nodes = [], segs = String(line).split(MARK_SPLIT);
  let k = k0;
  segs.forEach((seg, i) => {
    if (i === segs.length - 1) { if (seg) nodes.push(seg); return; }
    const m = BOUNDARY.exec(seg);
    if (m[1]) nodes.push(m[1]);
    let sentence = m[2]; const lead = sentence.match(/^\s*/)[0];
    if (lead) { nodes.push(lead); sentence = sentence.slice(lead.length); }
    const idx = k++;
    nodes.push(h('mark', { class: 'flag' }, sentence,
      h('button', { type: 'button', class: 'ok', 'aria-label': 'אישרתי: ' + sentence.slice(0, 50), onclick: e => onApprove(idx, e) }, 'אישרתי')));
  });
  return { nodes, count: k - k0 };
}
function flagParas(text, onApprove) {
  let k = 0;
  return String(text || '').split(/\n+/).filter(t => t.trim()).map(t => { const r = flagNodes(t, onApprove, k); k += r.count; return h('p', null, r.nodes); });
}
const flagLine = (text, onApprove) => flagNodes(String(text || ''), onApprove, 0).nodes;
function approve(id, path, idx, e) {
  const all = [...document.querySelectorAll('button.ok')], pos = all.indexOf(e.currentTarget);
  const part = partById(id);
  setAt(part.data, path, removeNth(getAt(part.data, path), idx));
  save(); refreshPart(id); updateSummary(); renderRail();
  const after = [...document.querySelectorAll('button.ok')];
  const target = after[Math.min(pos, after.length - 1)];
  if (target) target.focus({ preventScroll: true });
  else { const n = $('#sumbar .btn.primary'); if (n) n.focus({ preventScroll: true }); }
}
function approveAll(id) {
  const part = partById(id);
  part.data = JSON.parse(JSON.stringify(part.data), (k, v) => (typeof v === 'string' ? str(v.replace(MARK_ALL, '')) : v));
  save(); refreshPart(id); updateSummary(); renderRail();
  const cards = [...document.querySelectorAll('.part')];
  const at = cards.findIndex(c => c.id === 'card-' + id);
  const next = cards.slice(at + 1).map(c => c.querySelector('.allok .btn, button.ok')).find(Boolean) || $('#sumbar .btn.primary');
  if (next) next.focus({ preventScroll: true });
}
function partCard(id) {
  const part = partById(id), isFrame = id === 'frame', i = isFrame ? -1 : +id.slice(1);
  const dirTitle = isFrame ? 'כריכה, פתיחה וסיום' : clean(S.directions[S.chosen] && S.directions[S.chosen].sections[i]);
  const flags = part.data ? flagsIn(part.data) : 0;
  const chip = part.status === 'writing' ? h('span', { class: 'chip writing' }, 'נכתב עכשיו')
    : part.status === 'idle' ? h('span', { class: 'chip idle' }, 'ממתין')
    : part.status === 'error' ? h('span', { class: 'chip error' }, 'לא נכתב')
    : flags ? h('span', { class: 'chip flags' }, `${flags} לבדיקה`) : h('span', { class: 'chip done' }, 'מאושר');
  const editing = ui.editing.has(id), rewriting = ui.rewriting.has(id);
  const actions = part.status === 'done' && !editing ? h('div', { class: 'part-actions' },
    h('button', { type: 'button', class: 'btn small ghost', onclick: () => { ui.editing.add(id); ui.rewriting.delete(id); refreshPart(id); focusFirst('#card-' + id + ' .edit textarea, #card-' + id + ' .edit input'); } }, 'עריכה'),
    h('button', { type: 'button', class: 'btn small', disabled: !aiUsable() || S.writeCalls >= LIMITS.writeCalls,
      onclick: () => { ui.rewriting.add(id); ui.editing.delete(id); refreshPart(id); focusFirst('#rw-' + id); } }, 'כתבו מחדש')) : null;
  const card = h('article', { class: 'part', id: 'card-' + id, 'aria-label': isFrame ? 'המסגרת' : `חלק ${i + 1}` },
    h('div', { class: 'part-head' }, h('span', { class: 'part-k' }, isFrame ? 'המסגרת' : `חלק ${i + 1}`), h('span', { class: 'part-t' }, dirTitle), chip, actions));
  const body = h('div', { class: 'part-body' });
  if (part.status === 'writing') body.append(h('p', { class: 'live thinking' }, 'Claude חושב…'));
  else if (part.status === 'idle') body.append(h('p', { class: 'muted' }, ui.writing ? 'בתור לכתיבה.' : 'עוד לא נכתב.'));
  else if (part.status === 'error' && !part.data) body.append(h('p', { class: 'err', role: 'alert' }, part.err || 'הכתיבה נכשלה.'),
    h('div', null, h('button', { type: 'button', class: 'btn small', disabled: !aiUsable(), onclick: () => writePart(id) }, 'לנסות שוב')));
  else if (editing) body.append(isFrame ? frameEdit(id) : sectionEdit(id));
  else {
    body.append(isFrame ? frameView(id) : sectionView(id));
    if (flags) body.append(h('div', { class: 'allok' },
      h('button', { type: 'button', class: 'btn small primary', onclick: () => approveAll(id) }, flags === 1 ? 'אישור המשפט בחלק הזה' : `אישור כל ${flags} המשפטים בחלק הזה`),
      h('span', { class: 'hint' }, 'אחרי שקראתם את כל החלק.')));
    if (part.err) body.append(h('p', { class: 'err', role: 'alert' }, part.err));
    if (rewriting) body.append(rewriteBox(id));
  }
  card.append(body);
  if (part.status === 'writing' && part.live) setTimeout(() => updateLive(id), 0);
  return card;
}
function focusFirst(sel) { requestAnimationFrame(() => { const el = document.querySelector(sel); if (el) el.focus(); }); }
function sectionView(id) {
  const d = partById(id).data, ap = path => (idx, e) => approve(id, path, idx, e);
  return h('div', { class: 'pv' },
    h('h3', null, flagLine(d.title, ap(['title']))),
    flagParas(d.body, ap(['body'])),
    (d.do || (d.steps && d.steps.length)) ? [h('div', { class: 'pv-lbl' }, 'מה עושים'), flagParas(d.do, ap(['do'])),
      d.steps && d.steps.length ? h('ol', null, d.steps.map((s, k) => h('li', null, flagLine(s, ap(['steps', k]))))) : null] : null,
    d.mistake ? [h('div', { class: 'pv-lbl' }, 'טעות נפוצה'), flagParas(d.mistake, ap(['mistake']))] : null);
}
function frameView(id) {
  const d = partById(id).data, ap = path => (idx, e) => approve(id, path, idx, e);
  return h('div', { class: 'pv' },
    h('div', { class: 'pv-lbl' }, 'כריכה'),
    h('h3', null, flagLine(d.cover_title, ap(['cover_title']))),
    flagParas(d.cover_subtitle, ap(['cover_subtitle'])),
    d.byline ? h('p', { class: 'muted' }, flagLine(d.byline, ap(['byline']))) : null,
    h('div', { class: 'pv-lbl' }, 'נעים להכיר'), flagParas(d.intro, ap(['intro'])),
    d.first_week.length ? [h('div', { class: 'pv-lbl' }, 'השבוע הראשון'),
      h('div', { class: 'wk' }, d.first_week.map((w, k) => [h('b', null, flagLine(w.days, ap(['first_week', k, 'days']))), h('span', null, flagLine(w.action, ap(['first_week', k, 'action'])))]))] : null,
    h('div', { class: 'pv-lbl' }, 'חשוב לדעת'), flagParas(d.safety, ap(['safety'])),
    h('div', { class: 'pv-lbl' }, 'להמשך הדרך'), flagParas(d.cta, ap(['cta'])),
    h('div', { class: 'pv-lbl' }, 'פרטי הקשר בסוף המדריך'),
    contactLinks().length ? h('ul', null, contactLinks().map(l => h('li', null, l.label + ': ', h('bdi', null, l.text)))) : h('p', { class: 'err' }, 'עוד לא הוזנו פרטי קשר.'),
    h('button', { type: 'button', class: 'textbtn', onclick: () => { go(1); focusFirst('#ct-phone'); } }, 'עריכת פרטי הקשר'));
}
function editField(id, key, label, value, multi, hint) {
  const fid = `ed-${id}-${key}`;
  return h('div', { class: 'field' }, h('label', { for: fid }, label),
    multi ? h('textarea', { id: fid, rows: String(multi), value }) : h('input', { type: 'text', id: fid, value }),
    hint ? h('span', { class: 'hint' }, hint) : null);
}
function editForm(id, fields, onSave) {
  return h('form', { class: 'edit', onsubmit: e => {
      e.preventDefault();
      const get = k => document.getElementById(`ed-${id}-${k}`).value;
      onSave(get); ui.editing.delete(id); save(); refreshPart(id); updateSummary(); renderRail();
    } },
    h('p', { class: 'hint' }, 'משפטים עם [לבדיקה] עדיין מחכים לאישור. אחרי שבדקתם משפט, אפשר למחוק את הסימון.'),
    fields,
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn primary small' }, 'שמירה'),
      h('button', { type: 'button', class: 'btn ghost small', onclick: () => { ui.editing.delete(id); refreshPart(id); } }, 'ביטול')));
}
const lines = t => t.split('\n').map(x => x.trim()).filter(Boolean);
function sectionEdit(id) {
  const d = partById(id).data;
  return editForm(id, [
    editField(id, 'title', 'כותרת', d.title),
    editField(id, 'body', 'הסבר', d.body, 6),
    editField(id, 'do', 'מה עושים', d.do, 3),
    editField(id, 'steps', 'צעדים (לא חובה)', (d.steps || []).join('\n'), 3, 'צעד אחד בכל שורה.'),
    editField(id, 'mistake', 'טעות נפוצה', d.mistake, 2),
  ], get => Object.assign(d, { title: get('title').trim() || d.title, body: get('body').trim(), do: get('do').trim(), steps: lines(get('steps')), mistake: get('mistake').trim() }));
}
function frameEdit(id) {
  const d = partById(id).data;
  return editForm(id, [
    editField(id, 'cover_title', 'כותרת לכריכה', d.cover_title),
    editField(id, 'cover_subtitle', 'כותרת משנה', d.cover_subtitle),
    editField(id, 'byline', 'שורה עליכם בכריכה', d.byline),
    editField(id, 'intro', 'נעים להכיר', d.intro, 6),
    editField(id, 'week', 'השבוע הראשון', d.first_week.map(w => `${w.days} | ${w.action}`).join('\n'), 4, 'שורה לכל שלב, למשל: ימים 1–2 | טיימר לכל שעה'),
    editField(id, 'safety', 'שורת בטיחות', d.safety, 2),
    editField(id, 'cta', 'הזמנה ליצירת קשר', d.cta, 4),
  ], get => Object.assign(d, {
    cover_title: get('cover_title').trim() || d.cover_title, cover_subtitle: get('cover_subtitle').trim(), byline: get('byline').trim(),
    intro: get('intro').trim(), safety: get('safety').trim() || SAFETY_DEFAULT, cta: get('cta').trim(),
    first_week: lines(get('week')).map(l => { const [a, ...b] = l.split('|'); return b.length ? { days: a.trim(), action: b.join('|').trim() } : { days: '', action: a.trim() }; }),
  }));
}
function rewriteBox(id) {
  const left = LIMITS.writeCalls - S.writeCalls;
  return h('div', { class: 'rw' },
    h('label', { for: 'rw-' + id }, 'מה לשנות? (לא חובה)'),
    h('input', { type: 'text', id: 'rw-' + id, maxlength: String(LIMITS.rewrite), placeholder: 'למשל: קצר יותר, עם דוגמה מהקליניקה',
      onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); writePart(id, e.target.value.trim()); } } }),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn primary small', disabled: left <= 0 || !aiUsable(), onclick: () => writePart(id, (document.getElementById('rw-' + id).value || '').trim()) }, 'כתבו את החלק מחדש'),
      h('button', { type: 'button', class: 'btn ghost small', onclick: () => { ui.rewriting.delete(id); refreshPart(id); } }, 'ביטול'),
      h('span', { class: 'hint' }, `נשארו ${left} קריאות כתיבה. משפטים חדשים לבדיקה יצטרכו אישור מחדש.`)));
}

/* step 5 */
function step5() {
  const p = panel('תצוגה והורדה', 'ככה המדריך ייראה בקובץ: עמודי A4 עם הלוגו והצבעים שלכם.');
  if (S.done) p.append(finishCard());
  const flags = flagCount();
  if (flags) p.append(h('div', { class: 'warn' }, h('p', null, `נשארו ${flags} משפטים לבדיקה. ההורדה תיפתח אחרי שתאשרו את כולם.`), h('button', { type: 'button', class: 'btn small', onclick: () => go(4) }, 'חזרה לבדיקה')));
  p.append(h('div', { class: 'dlrow' },
    h('button', { type: 'button', class: 'btn primary', id: 'dl-btn', disabled: flags > 0 || !allDone(), onclick: doPrint }, 'הורדת PDF'),
    h('p', null, 'נפתח חלון ההדפסה. בוחרים ״שמירה כ־PDF״ כיעד. באייפון: בתצוגה המקדימה להדפסה לוחצים על כפתור השיתוף ושומרים לקבצים.'),
    h('p', { class: 'err', id: 'dl-msg', role: 'status' }, ui.dlMsg)));
  // the browser cannot tell whether the file was saved or the window was closed, so the person says when to delete the draft
  p.append(h('div', { class: 'banner', id: 'saved-row', hidden: !ui.printed || S.done },
    h('p', null, 'שמרתם את הקובץ? אחרי האישור הטיוטה תימחק מהדפדפן.'),
    h('button', { type: 'button', class: 'btn primary', onclick: () => { S.done = true; clearDraft(); render(); } }, 'שמרתי, סיימתי')));
  p.append(fontControl(), h('div', { id: 'over-warn' }),
    h('div', { class: 'pages', id: 'pages' }, h('p', { class: 'muted' }, 'מכין את העמודים…')),
    navRow(['כתיבה ובדיקה', () => go(4)], null));
  setTimeout(fillPreview, 0);
  return p;
}
function fontControl() {
  const fs = S.fontScale || 1;
  return h('div', { class: 'fontctl', role: 'group', 'aria-labelledby': 'fs-l' },
    h('span', { class: 'flabel', id: 'fs-l' }, 'גודל הטקסט במדריך'),
    h('button', { type: 'button', class: 'btn small', id: 'fs-minus', disabled: fs <= FS_MIN + 0.001, onclick: () => setFs(fs - 0.05, 'fs-minus') }, 'הקטנה'),
    h('output', { class: 'fsval', 'aria-live': 'polite' }, Math.round(fs * 100) + '%'),
    h('button', { type: 'button', class: 'btn small', id: 'fs-plus', disabled: fs >= FS_MAX - 0.001, onclick: () => setFs(fs + 0.05, 'fs-plus') }, 'הגדלה'),
    Math.abs(fs - 1) > 0.001 ? h('button', { type: 'button', class: 'btn small ghost', id: 'fs-reset', onclick: () => setFs(1, 'fs-plus') }, 'חזרה ל־100%') : null,
    h('span', { class: 'hint', id: 'pcount' }));
}
function setFs(v, focusId) {
  S.fontScale = Math.round(Math.min(FS_MAX, Math.max(FS_MIN, v)) * 100) / 100;
  save();
  const ctl = $('.fontctl'); if (ctl) ctl.replaceWith(fontControl());
  const f = document.getElementById(focusId); if (f && !f.disabled) f.focus(); else { const o = $('.fontctl .btn:not(:disabled)'); if (o) o.focus(); }
  fillPreview(); updateCover();
}
async function autoFit() {
  let s = Math.min(S.fontScale || 1, FS_MAX);
  for (;;) {
    S.fontScale = Math.round(s * 100) / 100;
    const { warnings } = await buildGuide();
    if (!warnings.length || s <= FS_MIN + 0.001) break;
    s -= 0.05;
  }
  save();
  const ctl = $('.fontctl'); if (ctl) ctl.replaceWith(fontControl());
  fillPreview(); updateCover();
}
function fillPreview() {
  const pagesEl = $('#pages'), warnBox = $('#over-warn');
  if (!pagesEl) return;
  const token = Symbol(); fillPreview.token = token;
  buildGuide().then(({ root, warnings }) => {
    if (fillPreview.token !== token || !document.body.contains(pagesEl)) return;
    pagesEl.querySelectorAll('.sheet-wrap').forEach(w => ro.unobserve(w));
    const vars = paletteVars(), pgs = [...root.children];
    pagesEl.replaceChildren(...pgs.map((pg, i) => h('figure', { class: 'pagebox' + (pg.classList.contains('over') ? ' over' : ''), style: 'margin:0' },
      sheetWrap(pg, vars), h('figcaption', { class: 'cap' }, i === 0 ? 'כריכה' : `עמוד ${i + 1}`))));
    const pc = $('#pcount'); if (pc) pc.textContent = `המדריך: ${pgs.length} עמודים`;
    warnBox.replaceChildren(...(warnings.length ? [h('div', { class: 'warn' },
      h('p', null, 'ארוך מדי לעמוד אחד, וחלק ממנו ייחתך: ' + warnings.join(' · ') + '. אפשר להקטין מעט את הטקסט, לקצר בעריכה, או לבקש ״כתבו מחדש״ עם הבקשה ״קצר יותר״.'),
      (S.fontScale || 1) > FS_MIN + 0.001 ? h('button', { type: 'button', class: 'btn small', onclick: autoFit }, 'התאמה אוטומטית') : null)] : []));
  });
}
function finishCard() {
  return h('div', { class: 'finish', role: 'status' },
    h('h3', null, 'המדריך מוכן'),
    h('p', null, 'הטיוטה נמחקה מהדפדפן הזה, והמדריך נשאר פתוח כאן עד שתסגרו את הדף.'),
    h('ul', null,
      h('li', null, 'שלחו אותו למי שמתעניין ועדיין מתלבט אם לקבוע טיפול.'),
      h('li', null, 'הציעו אותו בפרופיל ובפוסטים. מי שרוצה לקבל אותו משאיר פרטים ומאשר לקבל עדכונים.'),
      h('li', null, 'מי שכבר רוצה לקבוע טיפול לא צריך לעבור דרך המדריך. בשבילו יש דרך קצרה וישירה ליצור קשר.')),
    h('p', null, 'רוצים לבנות יחד את הדרך שבה המדריך מביא מטופלים? בסדנה של הכול בידיים ב־29.12 נעבוד על זה.'),
    h('div', null, h('button', { type: 'button', class: 'btn', onclick: () => { S = blankState(); go(1); } }, 'מדריך חדש')));
}
// the name the browser offers for the PDF file is the page's title
async function doPrint() {
  if (flagCount() || !allDone()) return;
  const msg = $('#dl-msg'); ui.dlMsg = ''; if (msg) msg.textContent = '';
  try {
    const { root, title, name } = await buildGuide();
    const target = $('#print-root');
    target.replaceChildren(root);
    await Promise.all([...target.querySelectorAll('img')].map(i => (i.decode ? i.decode().catch(() => null) : null)));
    await fontsReady();
    const old = document.title;
    document.title = ('מדריך מתנה - ' + name + ' - ' + title).replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 90).trim();
    addEventListener('afterprint', () => { document.title = old; }, { once: true });
    window.print();
    ui.printed = true;
    const row = $('#saved-row'); if (row && !S.done) row.hidden = false;
  } catch (e) {
    ui.dlMsg = 'לא הצלחנו לפתוח את חלון ההדפסה. נסו בדפדפן Chrome או Safari.';
    if (msg) msg.textContent = ui.dlMsg;
  }
}

render();
