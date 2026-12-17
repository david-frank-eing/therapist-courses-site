import type { ReactNode } from "react";
import { CalendarDays, Clock, MapPin, Tag } from "lucide-react";
import { Illustration, LandingFooter, Logo, useLandingPage } from "@/components/landing/LandingParts";
import { safeUrl, useWorkshop } from "@/lib/workshop";
import "@/components/landing/workshop.css";

// "/workshop": the page of the 29.12 workshop (text approved by David on 15/12/2026). Look: the same family as /join and /start.
// The registration (payment) link is the one David gave on 15/12/2026; a link typed in Admin -> "סדנה" ("קישור הרשמה") replaces it.
// People who cannot come on the day are sent to /join, which collects details (the tag ?src=ws shows where they came from).

const REGISTER_URL = "https://pay.grow.link/Mjk2NQ~5efc25e23c8159bad45ecaa72e636feb-NDQ2MjgzOQ";

const QUESTIONS = [
  "איך מביאים מתעניינים חדשים?",
  "איך הופכים אותם למטופלים?",
  "איך משווקים את עצמכם בלי להרגיש שאתם מוכרים?",
  "איך הופכים קליניקה שעובדת בגלים לעסק יציב?",
];

const GET: [string, string][] = [
  ["גיוס מתעניינים חדשים", "איך המתעניין מגיע אליכם, ומה גורם לו לבחור דווקא בכם."],
  ["שיווק ובידול", "איך להסביר מה אתם עושים, ובמה אתם שונים, בשפה שאנשים מבינים."],
  ["מתעניין הופך למטופל", "מה קורה בין \"שמעתי עליך\" לבין \"אני קובע תור\"."],
  ["שימור: מטופל שממשיך להגיע וגם ממליץ", "מטופל שנשאר איתנו בקשר, חוזר כשצריך שוב טיפול, וממליץ עלינו גם בלי שנבקש."],
  ["ביטחון עצמי עסקי", "איך מבקשים תשלום, מציבים מחיר ומדברים על עצמכם בלי מבוכה."],
  ["שיטת עבודה מסודרת ותהליכים אוטומטיים", "סדר פשוט לשבוע העבודה, וכלי בינה מלאכותית שמורידים מכם עבודה, בלי להפוך למומחי טכנולוגיה."],
];

// only the first line was confirmed by David; the rest is a proposal to confirm before the page goes live
const AGENDA: [string, string][] = [
  ["17:00", "פתיחה והכרות"],
  ["17:45", "גיוס ושיווק"],
  ["19:00", "הפסקה"],
  ["19:30", "שימור, מחיר וביטחון עצמי"],
  ["20:30", "בינה מלאכותית ושיטת עבודה"],
  ["21:15", "שאלות ותשובות וסיכום"],
];

const WHO = [
  "מי שבתחילת הדרך ורוצה להתחיל נכון",
  "מי שכבר שנים בתחום ורוצה לקחת את הקליניקה קדימה",
  "אם אתם מחפשים לא להישחק בתחום",
  "אם אתם רוצים להכניס תהליכים אוטומטיים לעסק",
  "אם אתם אוהבים לנצל הזדמנויות",
  "לכל תחום טיפולי, בלי קשר לשיטה",
];

const FAQ: [string, ReactNode][] = [
  ["אם אי אפשר להגיע ביום הזה, מה עושים?", <>אפשר <a href="/join?src=ws">להשאיר פרטים</a>, ונעדכן אתכם על המשך הפעילות של "הכול בידיים".</>],
  ["אני בתחילת הדרך, זה מתאים לי?", "כן! הסדנה בנויה גם למתחילים וגם למנוסים."],
  ["צריך להביא משהו?", "לא."],
  ["מתי מקבלים את החומרים?", "מיד אחרי הסדנה."],
];

const Register = ({ url, className = "" }: { url: string; className?: string }) => (
  <a className={`ws-cta ${className}`} href={url} target="_blank" rel="noopener noreferrer">אני רוצה להירשם</a>
);

const Workshop = () => {
  useLandingPage("ws", "מטפל טוב זה כבר לא מספיק: סדנה עסקית למטפלים | הכול בידיים");
  const { texts } = useWorkshop();
  const url = safeUrl(texts.register_url) || REGISTER_URL;

  return (
    <div className="lp ws">
      <header><Logo /></header>
      <main>

      <section className="ws-hero" data-area="K68">
        <div className="ws-hero-in">
          <div className="ws-words">
            <span className="ws-badge">סדנה עסקית למטפלות ולמטפלים</span>
            <h1>מטפל טוב זה כבר לא מספיק</h1>
            <p className="ws-lead">איך מתעניין הופך למטופל שלכם, ואיך הוא נשאר.</p>
            <Register url={url} />
          </div>
          <Illustration />
        </div>
        <ul className="ws-facts">
          <li><CalendarDays size={22} /><span><b>יום שלישי, 29.12</b>סדנה פרונטלית</span></li>
          <li><Clock size={22} /><span><b>17:00 עד 21:30</b>4.5 שעות</span></li>
          <li><MapPin size={22} /><span><b>אל סירקולו, גבעת שמואל</b>אורנים 1, יש חניה באזור</span></li>
          <li className="ws-price"><Tag size={22} /><span><b>59 ₪ בהרשמה מוקדמת</b>עד יום ראשון בלילה, אחר כך 89 ₪</span></li>
        </ul>
      </section>

      <section className="ws-sec" data-area="K69">
        <div className="ws-in">
          <h2>מי באמת לימד אתכם?</h2>
          <p className="ws-big">השקענו שנים בלימודים, בהכשרות ובידע כדי להיות מטפלים טובים יותר. אבל מי באמת לימד אתכם:</p>
          <ul className="ws-q">
            {QUESTIONS.map((q) => <li key={q}>{q}</li>)}
          </ul>
          <p className="ws-big">השקענו כל כך הרבה בללמוד את התחום שלנו. <b>אז למה לא להשקיע את הזמן להבין, אחת ולתמיד, איך מביאים את המטופלים שמתאימים לנו?</b></p>
        </div>
      </section>

      <section className="ws-band">
        <div className="ws-in">
          <h2>עסק זו לא מילה גסה</h2>
          <p>כולנו נכנסנו לתחום כדי לעזור לאנשים. אבל קליניקה היא גם עסק, ואין בזה שום פסול.</p>
          <p>בסוף צריך להחליט: <b>האם אנחנו מנהלים את העסק, או שהוא מנהל אותנו.</b></p>
          <p>בסדנה נלמד איך אפשר לנהל את הדברים בלי שזה יצרוך מאיתנו מאמץ גדול, ושנהיה מרוצים מהדרך.</p>
        </div>
      </section>

      <section className="ws-sec ws-cream">
        <div className="ws-in">
          <h2>מה תקבלו בסדנה</h2>
          <ol className="ws-get">
            {GET.map(([t, d], i) => (
              <li key={t}><i>{i + 1}</i><div><b>{t}</b><p>{d}</p></div></li>
            ))}
          </ol>
          <p className="ws-note">בלי מחשבים ובלי לרשום כל מילה: כל החומרים נשלחים אליכם אחרי הסדנה, כדי שתוכלו להקשיב.</p>
        </div>
      </section>

      <section className="ws-sec">
        <div className="ws-in ws-narrow">
          <h2>איך נראים 4.5 השעות</h2>
          <ol className="ws-agenda">
            {AGENDA.map(([t, d]) => <li key={t}><time>{t}</time><span>{d}</span></li>)}
          </ol>
        </div>
      </section>

      <section className="ws-sec ws-cream">
        <div className="ws-in">
          <h2>למי זה מתאים</h2>
          <ul className="ws-chips">
            {WHO.map((w) => <li key={w}>{w}</li>)}
          </ul>
        </div>
      </section>

      <section className="ws-sec" data-area="K70">
        <div className="ws-in ws-narrow">
          <h2>מי אני</h2>
          <p>אני דוד פרנק, מטפל רפואי וספורטיבי כבר כ־25 שנה, מרצה ומדריך מטפלים.</p>
          <p>אני עובד עם חיילים פצועים ועם אנשים סיעודיים, ועבדתי בכמה וכמה מסגרות טיפוליות.</p>
          <p>הקמתי את "הכול בידיים" כדי לתת למטפלים את מה שלא מלמדים בלימודי הרפואה המשלימה: איך לבנות קליניקה ולהביא את האנשים המתאימים לנו, אלה שבוחרים להגיע אליה כל פעם מחדש.</p>
          <blockquote>אם יש לכם יכולת לעזור לאנשים, מגיע להם לפחות לדעת שאתם קיימים.</blockquote>
          <div className="ws-photos">
            <img src="/landing/ws-1.webp" width={1000} height={1250} loading="lazy" alt="טיפול בכתף ובצוואר, עם סרט קינזיולוגי על הכתף" />
            <img src="/landing/ws-2.webp" width={1400} height={1005} loading="lazy" alt="הדגמת טכניקת טיפול על מטופל בסדנה" />
          </div>
        </div>
      </section>

      <section className="ws-sec ws-cream">
        <div className="ws-in ws-narrow">
          <h2>פרטים מעשיים</h2>
          <dl className="ws-details">
            <dt>מתי</dt><dd>יום שלישי 29.12, 17:00 עד 21:30</dd>
            <dt>איפה</dt><dd>מרכז כנסים וסדנאות אל סירקולו, אורנים 1, גבעת שמואל</dd>
            <dt>הגעה</dt><dd>יש חניה באזור, ותחבורה ציבורית מגיעה לאזור</dd>
            <dt>מחיר</dt><dd>59 ₪ עד יום ראשון בלילה, אחר כך 89 ₪</dd>
            <dt>חומרים</dt><dd>נשלחים אליכם מיד אחרי הסדנה</dd>
            <dt>שאלות</dt><dd><a href="mailto:hakolbayadaim@gmail.com" dir="ltr">hakolbayadaim@gmail.com</a></dd>
          </dl>
        </div>
      </section>

      <section className="ws-sec">
        <div className="ws-in ws-narrow">
          <h2>שאלות נפוצות</h2>
          {FAQ.map(([q, a]) => (
            <details key={q}><summary>{q}</summary><p>{a}</p></details>
          ))}
        </div>
      </section>

      <section className="ws-end" id="register" data-area="K71">
        <div className="ws-in ws-narrow">
          <h2>מטפל טוב זה כבר לא מספיק. בואו לבנות עסק.</h2>
          <p className="ws-endprice">הרשמה מוקדמת ב־59 ₪ עד יום ראשון בלילה.</p>
          <Register url={url} className="ws-cta-big" />
          <p className="ws-both">הסדנה מתאימה למטפלות ולמטפלים כאחד.</p>
          <p className="ws-updates">לא יכולים ב־29.12? <a href="/join?src=ws">השאירו פרטים ונעדכן אתכם על המשך הפעילות</a></p>
        </div>
      </section>

      </main>

      <LandingFooter />

      {/* phone only: the price and the button stay in view while reading */}
      <aside className="ws-bar" aria-label="הרשמה מהירה">
        <span className="ws-bar-price"><b>59 ₪</b><small>עד יום ראשון בלילה</small></span>
        <Register url={url} className="ws-cta-sm" />
      </aside>
    </div>
  );
};

export default Workshop;
