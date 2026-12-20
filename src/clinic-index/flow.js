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
// David has not chosen yet among the three drafts; option 1 is in use until he does.
export const ENDING_TITLE_OPTIONS = [
  (name) => name ? `${name}, הנה התמונה של הקליניקה שלך` : 'הנה התמונה של הקליניקה שלך',
  (name) => name ? `${name}, הקדשת זמן לקליניקה שלך, וזה כבר צעד` : 'הקדשת זמן לקליניקה שלך, וזה כבר צעד',
  (name) => name ? `תודה שעצרת להסתכל פנימה, ${name}. הדוח שלך מוכן` : 'תודה שעצרת להסתכל פנימה. הדוח שלך מוכן',
];
export const ENDING_TITLE = ENDING_TITLE_OPTIONS[0];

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
