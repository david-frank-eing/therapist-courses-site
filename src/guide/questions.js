// The questionnaire of the gift guide. One list for the page and for the server functions, so the questions the
// person sees and the questions the model gets cannot drift apart.

export const LIMITS = { answer: 1200, sample: 2000, rewrite: 200, dirRuns: 2, writeCalls: 12 };

export const QUESTIONS = [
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
