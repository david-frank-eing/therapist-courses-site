import { LegalLayout, LegalList, LegalSection, LEGAL_EMAIL } from "@/components/LegalLayout";

// "/accessibility": accessibility statement. DRAFT (21/11/2026). It deliberately does NOT claim full compliance:
// the site has not yet had a full audit against Israeli Standard 5568 (WCAG 2.0 AA). A lawyer / accessibility
// specialist must complete it (coordinator, audit date, known gaps) before the public launch.

const Accessibility = () => (
  <LegalLayout title="הצהרת נגישות">
    <p className="text-foreground">
      "הכול בידיים" רוצה שכל אדם יוכל להשתמש באתר, כולל אנשים עם מוגבלות. אנחנו פועלים לשפר את הנגישות של האתר באופן מתמשך.
    </p>

    <LegalSection title="מה כבר נעשה">
      <LegalList items={[
        "האתר בנוי מימין לשמאל ובעברית, ומותאם לטלפון נייד ולמחשב.",
        "כפתורים וקישורים בדפים הציבוריים מסומנים בטקסט או בתווית לקוראי מסך.",
        "בדקנו שהדפים הציבוריים אינם גולשים אופקית במסך קטן.",
      ]} />
    </LegalSection>

    <LegalSection title="מה עוד לא נבדק">
      <p className="text-foreground">
        האתר טרם עבר בדיקת נגישות מלאה מול התקן הישראלי ת"י 5568 (WCAG 2.0 ברמה AA). ייתכנו חלקים באתר שאינם נגישים במלואם, ובהם ניגודיות צבעים בחלק מהמסכים והתאמה מלאה לקוראי מסך. [להשלים אחרי בדיקה: תאריך הבדיקה והמגבלות הידועות.]
      </p>
    </LegalSection>

    <LegalSection title="נתקלתם בבעיה?">
      <p className="text-foreground">
        נשמח לשמוע ולתקן. פנו אלינו ל-<a className="text-brand-orange underline" href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a> וציינו באיזה דף ומה הקושי, ונחזור אליכם בהקדם.
        רכז/ת נגישות: [שם: להשלים].
      </p>
    </LegalSection>
  </LegalLayout>
);

export default Accessibility;
