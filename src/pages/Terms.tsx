import { LegalLayout, LegalList, LegalSection, LEGAL_EMAIL } from "@/components/LegalLayout";

// "/terms": terms of use. DRAFT (21/11/2026): must be read and completed by a lawyer before the public launch.
// Items in [square brackets] are for the lawyer or the owner.

const Terms = () => (
  <LegalLayout title="תנאי שימוש">
    <p className="text-foreground">
      ברוכים הבאים ל"הכול בידיים". השימוש באתר ובעוזר העסקי כפוף לתנאים האלה. בשימוש באתר, בהרשמה או בשיחה עם העוזר אתם מאשרים שקראתם אותם והסכמתם להם.
      מפעיל האתר: [שם המפעיל / שם העסק ומספר עוסק].
    </p>

    <LegalSection title="מה השירות">
      <p className="text-foreground">
        האתר מציע מידע וכלים לצד העסקי של קליניקה טיפולית: שיווק, פרסום, סדר ביומן וכסף. העוזר העסקי הוא כלי מבוסס בינה מלאכותית שמציע כיוון להשגת לקוחות. השירות כיום ניתן ללא תשלום, והוא עשוי להשתנות או להיפסק.
      </p>
    </LegalSection>

    <LegalSection title="זה לא ייעוץ מקצועי">
      <LegalList items={[
        "התכנים והתוכניות שהעוזר מייצר הם הצעות כלליות, ואינם ייעוץ משפטי, עסקי, מס, רפואי או טיפולי.",
        "בינה מלאכותית עלולה לטעות. אתם אחראים לבדוק כל הצעה לפני שאתם פועלים לפיה.",
        "אתם אחראים לכך שהפרסום וההתנהלות שלכם עומדים בדין, ובכלל זה כללי פרסום בתחום הטיפול והרפואה המשלימה, הגנת הצרכן וחוק התקשורת (דואר זבל).",
        "העוזר אינו עונה על שאלות קליניות, ואינו תחליף להדרכה מקצועית או לסופרוויזיה.",
      ]} />
    </LegalSection>

    <LegalSection title="מידע שאסור להזין">
      <p className="text-foreground">אין להזין בעוזר העסקי פרטים מזהים של מטופלים או מידע רפואי על אדם מסוים. האחריות על כך היא שלכם.</p>
    </LegalSection>

    <LegalSection title="חשבון ושימוש הוגן">
      <LegalList items={[
        "יש למסור פרטים נכונים ולשמור על הסיסמה. אתם אחראים לפעולות שנעשות בחשבון שלכם.",
        "אין להשתמש באתר באופן אוטומטי (סקריפטים), לעקוף מגבלות שימוש, לפגוע בפעילות האתר או לנסות לגשת למידע שאינו שלכם.",
        "אנחנו רשאים להגביל או לחסום שימוש שנראה כשימוש לרעה, ולהסיר חשבון שמפר את התנאים.",
      ]} />
    </LegalSection>

    <LegalSection title="זכויות יוצרים">
      <p className="text-foreground">
        האתר, העיצוב, הלוגו והתכנים שבו שייכים למפעיל האתר. התוכנית שהעוזר יצר עבורכם מיועדת לשימושכם החופשי בעסק שלכם.
      </p>
    </LegalSection>

    <LegalSection title="הגבלת אחריות">
      <p className="text-foreground">
        האתר והעוזר ניתנים "כפי שהם". עד למידה המותרת בדין, מפעיל האתר אינו אחראי לנזק שנגרם משימוש באתר או מהסתמכות על תוכן שהעוזר יצר, או מהפסקת שירות. [עורך הדין: לנסח ולהתאים.]
      </p>
    </LegalSection>

    <LegalSection title="פרטיות">
      <p className="text-foreground">השימוש במידע שלכם מוסבר ב<a className="text-brand-orange underline" href="/privacy">מדיניות הפרטיות</a>.</p>
    </LegalSection>

    <LegalSection title="דין חל ויצירת קשר">
      <p className="text-foreground">
        על התנאים חל הדין הישראלי, ולבתי המשפט ב[עיר: להשלים] סמכות שיפוט ייחודית. שאלות ופניות: <a className="text-brand-orange underline" href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>.
        אנחנו רשאים לעדכן את התנאים, ותאריך העדכון האחרון מופיע בראש המסמך.
      </p>
    </LegalSection>
  </LegalLayout>
);

export default Terms;
