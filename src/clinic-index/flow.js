// "מדד הקליניקה שלי": how the 52 questions are walked through on the pilot page, and the texts that are NEW in the
// integration (not in the original). The question order itself is the original's: the stages only group consecutive
// questions and never move one. The tests check that the stages cover every question once, in order.
//
// ⚠️ PENDING DAVID'S APPROVAL (20/12/2026): every text in this file. They are drafts. Change them here, in one place.

// Seven named stages, each a run of consecutive questions (by id, in the original order)
export const STAGES = [
  { key: 'about', name: 'קצת עליך', ids: ['field', 'tenure', 'stage', 'occupation', 'satisfaction', 'challenges'] },
  { key: 'today', name: 'איך הפעילות נראית היום', ids: ['age', 'family', 'employment', 'location', 'volume', 'target'] },
  { key: 'reach', name: 'קידום, כלים ולמידה', ids: ['channels', 'ads', 'adReasons', 'tech', 'tools', 'learning', 'returning', 'referrals', 'training', 'needs'] },
  { key: 'base', name: 'בהירות, בידול וקהל יעד', ids: ['q7', 'q8', 'q9', 'q10', 'q11', 'q12', 'q13', 'q14', 'q15'] },
  { key: 'clients', name: 'שיווק ופניות', ids: ['q16', 'q17', 'q18', 'q19', 'q20', 'q21'] },
  { key: 'self', name: 'שימור, ניהול וביטחון', ids: ['q22', 'q23', 'q24', 'q25', 'q26', 'q27', 'q28', 'q29', 'q30'] },
  { key: 'style', name: 'הדרך הטבעית שלך לפעול', ids: ['q31', 'q32', 'q33', 'q34', 'q35', 'q36'] },
];

// shown on a short screen between stages: after stage i, before stage i+1
export const BETWEEN_STAGES = [
  'תודה. עכשיו כמה שאלות קצרות על איך הפעילות שלך נראית היום.',
  'יופי, כבר שני שלבים מאחוריך. השלב הבא עוסק בדרכים שבהן את או אתה מקדמים את הפעילות.',
  'סיימת את שאלות ההיכרות. מכאן מתחילות השאלות שבונות את הדוח האישי שלך.',
  'כל הכבוד, יותר מחצי מהדרך כבר מאחוריך.',
  'עוד שני שלבים קצרים, והדוח שלך מוכן.',
  'שלב אחרון: שש שאלות על מה שהכי טבעי לך לעשות. אין כאן תשובה נכונה.',
];

export const TIME_ESTIMATE = 'כ־10 עד 12 דקות';

// The title of the screen at the end (replaces "השלמת את ההערכה").
// David chose option 3 (20/12/2026).
export const ENDING_TITLE_OPTIONS = [
  (name) => name ? `${name}, הנה התמונה של הקליניקה שלך` : 'הנה התמונה של הקליניקה שלך',
  (name) => name ? `${name}, הקדשת זמן לקליניקה שלך, וזה כבר צעד` : 'הקדשת זמן לקליניקה שלך, וזה כבר צעד',
  (name) => name ? `תודה שעצרת להסתכל פנימה, ${name}. הדוח שלך מוכן` : 'תודה שעצרת להסתכל פנימה. הדוח שלך מוכן',
];
export const ENDING_TITLE = ENDING_TITLE_OPTIONS[2];

// "צעד ראשון אפשרי": one small, non-binding step, shown only under the domains chosen as development directions.
// By domain key. It changes nothing in the scoring.
export const FIRST_STEP = {
  clarity: 'לכתוב משפט אחד על מה שתרצה שיקרה בקליניקה עד סוף הרבעון, ואיך תדע שזה קרה.',
  difference: 'לשאול שלושה מטופלים מה הכי חשוב להם בטיפול אצלך, ולחפש מה חוזר.',
  audience: 'לבחור קבוצה אחת שאתה אוהב לעבוד איתה, ולרשום שלושה קשיים שהיא מביאה.',
  marketing: 'לבחור ערוץ אחד ושעה קבועה בשבוע לפעולה שיווקית אחת.',
  sales: 'לנסח שלוש שאלות קבועות לשיחה הראשונה עם מתעניין.',
  retention: 'לחשוב על מטופל אחד שסיים לאחרונה, ולשקול בדיקה קצרה ומכבדת מה שלומו, כשזה מתאים.',
  management: 'לשריין ביומן שעה אחת בשבוע לפיתוח הקליניקה.',
  confidence: 'לנסח הסבר של שתי דקות על מה שאתה עושה ולמי, ולהגיד אותו בקול.',
};

// "מילה לסיום" at the end of the report, made more personal (David asked for it). The original text is kept below.
export const CLOSING = {
  title: 'מילה אישית לסיום',
  paragraphs: (name) => [
    (name ? `${name}, ` : '') + 'עצם זה שעצרת לבדוק איפה הקליניקה שלך עומדת היום הוא כבר צעד של מי שלוקח את הדרך המקצועית שלו ברצינות.',
    'להיות מטפל טוב ולנהל פעילות מקצועית מצליחה הן שתי מיומנויות שונות, ואת השנייה אפשר ללמוד ולפתח בקצב שלך. החוזקות שכבר יש לך הן נקודת הפתיחה, ואין צורך לשנות את מי שאת או אתה כדי שיבואו לידי ביטוי.',
    'מתוך הכיוונים בדוח, כדאי לבחור אחד בלבד שמרגיש לך נכון להתחיל בו. צעד קטן ועקבי שווה יותר מתוכנית גדולה שנדחית.',
  ],
  signature: 'בהצלחה,\nדוד פרנק · הכול בידיים',
};
// the original, for reference:
// מילה לסיום: "להיות מטפלים טובים ולנהל פעילות מקצועית מצליחה הן מיומנויות שונות שניתן ללמוד ולפתח. אינכם צריכים
// לשנות את מי שאתם כדי להביא את החוזקות שלכם לידי ביטוי." בהצלחה, דוד פרנק · הכול בידיים

// "איך לקרוא את הציון" (David asked 20/12/2026: someone with 50-55% must not feel they failed). Shown right under the
// overall score, on the page and in the email. The scoring and the tier names stay as in the original.
export const SCORE_GUIDE = {
  title: 'איך לקרוא את הציון',
  general: 'זה לא ציון במבחן, ואין בו "עובר" או "נכשל". הציון מראה כמה מההרגלים העסקיים כבר חלק מהשגרה שלך היום, לפי מה שדיווחת. 100% מתאר שגרה עסקית מלאה ומתוכננת בכל שמונת התחומים, וזה לא היעד של כל אחד. ההרגלים האלה נלמדים, ולכן הציון יכול להשתנות כבר בתוך כמה חודשים.',
  // by the original tier: up to 25, up to 50, up to 75, above 75
  byTier: [
    'זו נקודת התחלה, לא שיפוט. הצד העסקי הוא מיומנות נפרדת מהטיפול, ורבים מתחילים בדיוק כאן. כל הרגל קטן שתוסיף ייראה מהר.',
    'כבר יש לך בסיס של הרגלים שעובדים. זה השלב שבו צעדים קטנים ועקביים עושים את ההבדל הגדול ביותר.',
    'יותר ממחצית הדרך כבר מאחוריך: בחלק גדול מהתחומים יש לך הרגלים שעובדים. מה שנשאר הוא בעיקר דיוק ועקביות, לא התחלה מאפס.',
    'יש לך הרגלים מבוססים ברוב התחומים. מכאן ההתפתחות היא בעיקר בדיוק, בייעול ובשמירה על מה שכבר עובד.',
  ],
  tierIndex: (n) => (n <= 25 ? 0 : n <= 50 ? 1 : n <= 75 ? 2 : 3),
};

// ---- the entry form before the questionnaire (David asked 21/12/2026) ----------------------------------------------
// David approved these texts in the demo on 21/12/2026. The server keeps CONSENT_VERSION with each sign-up, so a later change
// of the consent wording is visible in the participants list. Change the version when the consent text changes.
export const CONSENT_VERSION = '2026-12-27';

export const ENTRY = {
  title: 'לפני שמתחילים',
  why: [
    'נרשמים כדי לקבל במייל קישור אישי לשאלון, ובסיום גם את הדוח האישי. אפשר להסיר את עצמך מהרשימה בכל רגע, בקישור שבתחתית כל מייל.',
    'רוצה לעזור לי לשפר את הכלי? אפשר לסמן למטה, ובאותו יום שבו הדוח יישלח אשלח אליך שאלון משוב קצר: 10 שאלות, כ־3 דקות. זה לא חובה.',
  ],
  feedbackConsent: 'כן, אשמח לקבל שאלון משוב קצר (10 שאלות, כ־3 דקות) ותזכורת אחת אם לא אספיק. לא חובה.',
  privacyConsent: 'קראתי והבנתי: השם, המייל, ההסכמות ומועד ההשלמה נשמרים ברשימת הנרשמים, ואם אמלא שאלון משוב גם התשובות אליו. הקישור לשאלון, הדוח ושאלון המשוב (אם ביקשתי) נשלחים לכתובת שמסרתי דרך ספק הדיוור Brevo. התשובות לשאלון עצמו והדוח לא נשמרים אצלכם. אפשר להסיר את עצמי בכל רגע.',
};

// shown with the report, on the page and at the end of the email
// only for those who asked for the feedback questionnaire when they signed up
export const FEEDBACK_NOTE = 'עוד היום יגיע אליך מייל עם שאלון משוב קצר: 10 שאלות, כ־3 דקות. המשוב שלך עוזר לי לדייק את הכלי, ואשמח מאוד לשמוע מה חשבת.';

// The links at the end of the report, on the page and in the email (David gave them on 27/12/2026). One place to change.
export const FOLLOW = {
  title: 'רוצים להמשיך ללמוד? עקבו אחריי',
  text: 'טיפים, כלים ותובנות לצד העסקי של הקליניקה.',
  links: [
    { key: 'instagram', label: 'אינסטגרם', url: 'https://www.instagram.com/hakol.bayadaim/' },
    { key: 'facebook', label: 'פייסבוק', url: 'https://www.facebook.com/hakolbayadaim' },
    { key: 'email', label: 'hakolbayadaim@gmail.com', url: 'mailto:hakolbayadaim@gmail.com' },
  ],
};
export const REMOVE_TEXT = 'להסרה מרשימת הנרשמים';
