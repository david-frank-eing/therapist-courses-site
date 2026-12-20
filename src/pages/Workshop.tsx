import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { CalendarDays, Clock, MapPin, Tag } from "lucide-react";
import { Illustration, LandingFooter, Logo, useLandingPage } from "@/components/landing/LandingParts";
import { safeUrl, useWorkshop } from "@/lib/workshop";
import { trackPixel } from "@/lib/metaPixel";
import "@/components/landing/workshop.css";

// "/workshop": the page of the 29.12 workshop (text approved by David on 15/12/2026). Look: the same family as /join and /start.
// The registration (payment) link is the one David gave on 15/12/2026; a link typed in Admin -> "סדנה" ("קישור הרשמה") replaces it.
// People who cannot come on the day are sent to /join, which collects details (the tag ?src=ws shows where they came from).

// two payment pages in Grow, one per price (links given by David on 17/12/2026)
const REGISTER_URL = "https://pay.grow.link/Mjk2NQ~5efc25e23c8159bad45ecaa72e636feb-NDQ2MjgzOQ";   // 64 ₪
const REGISTER_URL_FULL = "https://pay.grow.link/Mjk2NQ~d326013ae0335dcaa8a9e1ec8cf2bc4c-NDQ3MTY2NA";   // 92 ₪

// "/workshop-2": a copy of this page with its own early-bird offer (David, 20/12/2026): the Grow page below (59 ₪ there),
// valid until Thursday 24.12.2026 at 23:59 Israel time; after that the copy shows 92 ₪ and uses the same 92 ₪ link as /workshop.
export const REGISTER_URL_WS2 = "https://pay.grow.link/Mjk2NQ~e81d05ec034430dfda5655b1aa77b355-NDQ4NzA5Mg";   // 59 ₪

// The early-bird price ends on the night between Monday 21.12 and Tuesday 22.12.2026 (23:59 on Monday), Israel time (UTC+2 in winter). After that moment the page shows the
// regular price by itself and hides the countdown. After that moment the page also switches to the second payment link (92 ₪).
const DEADLINE = new Date("2026-12-21T23:59:59+02:00").getTime();
const P_FULL = "92 ₪";

// the early-bird offer of a page: its price, until when, and (optionally) its own payment link
export interface WorkshopOffer { earlyUrl?: string; earlyPrice: string; earlyValue: number; deadline: number; untilDay: string; saving: string }

const OFFER_WS: WorkshopOffer = { earlyPrice: "64 ₪", earlyValue: 64, deadline: DEADLINE, untilDay: "יום שני", saving: "כ־30%" };

export const OFFER_WS2: WorkshopOffer = {
  earlyUrl: REGISTER_URL_WS2,
  earlyPrice: "59 ₪",
  earlyValue: 59,
  deadline: new Date("2026-12-24T23:59:59+02:00").getTime(),
  untilDay: "יום חמישי",
  saving: "כ־35%",
};

const useTimeLeft = (deadline: number) => {
  const [left, setLeft] = useState(() => deadline - Date.now());
  useEffect(() => {
    if (deadline - Date.now() <= 0) return;
    const t = setInterval(() => setLeft(deadline - Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  return left;
};

const PAINS = [
  "חודש אחד הקליניקה מלאה, ובחודש הבא הכול שוב לא ברור.",
  "מטופלים מרוצים מסיימים טיפול ולא חוזרים.",
  "אתם מפרסמים ברשתות, אבל הטלפון לא מצלצל מספיק.",
  "אתם רואים מטפלים עם פחות ניסיון מכם שמצליחים למלא את הקליניקה.",
  "במקום להתמקד בטיפול, אתם עסוקים בחיפוש אחר המטופל הבא.",
];

const QUESTIONS = [
  "איך לגרום למטופלים חדשים להגיע?",
  "איך הופכים אותם למטופלים?",
  "איך להתאהב בשיווק עצמי ולגרום למטופלים להבין את המסר?",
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

const Register = ({ url, className = "", label = "תכניס אותי לסדנה" }: { url: string; className?: string; label?: string }) => (
  <a className={`ws-cta ${className}`} href={url} target="_blank" rel="noopener noreferrer">{label}</a>
);

// the digits change every second, so they are hidden from screen readers; the deadline itself is written in plain text next to them
const Countdown = ({ left }: { left: number }) => {
  const s = Math.max(0, Math.floor(left / 1000));
  const cells: [number, string][] = [[Math.floor(s / 86400), "ימים"], [Math.floor((s % 86400) / 3600), "שעות"], [Math.floor((s % 3600) / 60), "דקות"], [s % 60, "שניות"]];
  return (
    <div className="ws-count" dir="ltr" aria-hidden="true">
      {cells.map(([n, l]) => <div key={l}><b>{String(n).padStart(2, "0")}</b><span>{l}</span></div>)}
    </div>
  );
};

// a registration button in the middle of the page, with the current price next to it
const Act = ({ url, early, o }: { url: string; early: boolean; o: WorkshopOffer }) => (
  <div className="ws-act">
    <Register url={url} />
    <small>{early ? `${o.earlyPrice} עד ${o.untilDay} (אחר כך ${P_FULL})` : `מחיר ההרשמה: ${P_FULL}`}</small>
  </div>
);

// offer: the early-bird price, deadline and link of this page (/workshop uses the original one, /workshop-2 passes OFFER_WS2)
const Workshop = ({ offer: o = OFFER_WS }: { offer?: WorkshopOffer } = {}) => {
  useLandingPage("ws", "סדנה עסקית למטפלים: איך להתפרנס מהמקצוע שאתם אוהבים | הכול בידיים");
  const { texts } = useWorkshop();
  const left = useTimeLeft(o.deadline);
  const early = left > 0;
  // a link typed in Admin replaces the early-bird link only; after the deadline the 92 ₪ page is used
  // any click on a registration button = the start of a purchase (the payment itself happens on Grow, see /workshop/thanks)
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("a.ws-cta")) trackPixel("InitiateCheckout", { value: early ? o.earlyValue : 92, currency: "ILS", content_name: "workshop-2026-12-29" });
  };
  const url = early ? (o.earlyUrl ?? (safeUrl(texts.register_url) || REGISTER_URL)) : REGISTER_URL_FULL;

  return (
    <div className="lp ws" onClick={onClick}>
      <header><Logo /></header>
      <main>

      <section className="ws-hero" data-area="K68">
        <div className="ws-hero-in">
          <div className="ws-words">
            <span className="ws-badge">סדנה עסקית למטפלות ולמטפלים</span>
            <h1>כמה זמן עוד יעבור עד שתצליחו להתפרנס מהמקצוע שאתם אוהבים?</h1>
            <p className="ws-lead">איך להביא מתעניינים חדשים, להפוך אותם למטופלים ולגרום להם לחזור לקליניקה.</p>
            <p className="ws-by">דוד פרנק | 25 שנות ניסיון בטיפול ובהכשרת מטפלים</p>
            {early ? (
              <div className="ws-pricebox">
                <p className="ws-pb-top">מחיר הרשמה מוקדמת לזמן מוגבל</p>
                <p className="ws-pb-price"><strong>{o.earlyPrice}</strong><em>בלבד</em><s aria-label={`מחיר רגיל ${P_FULL}`}>{P_FULL}</s></p>
                <p className="ws-pb-until">עד {o.untilDay} · חיסכון של {o.saving}</p>
                <div className="ws-pb-clock">
                  <p className="ws-pb-ends">המחיר עולה בעוד:</p>
                  <Countdown left={left} />
                </div>
              </div>
            ) : (
              <div className="ws-pricebox">
                <p className="ws-pb-top">מחיר ההרשמה לסדנה</p>
                <p className="ws-pb-price"><strong>{P_FULL}</strong></p>
              </div>
            )}
            <Register url={url} />
            <p className="ws-secure">הרשמה מיידית ותשלום מאובטח</p>
          </div>
          <div className="ws-side">
            <Illustration />
            {early && (
              <div className="ws-clock">
                <p>המחיר עולה בעוד:</p>
                <Countdown left={left} />
              </div>
            )}
          </div>
        </div>
        <ul className="ws-facts">
          <li><CalendarDays size={22} /><span><b>יום שלישי, 29.12</b>סדנה פרונטלית</span></li>
          <li><Clock size={22} /><span><b>17:00 עד 21:30</b>4.5 שעות</span></li>
          <li><MapPin size={22} /><span><b>אל סירקולו, גבעת שמואל</b>אורנים 1, יש חניה באזור</span></li>
          <li className="ws-price"><Tag size={22} />{early ? <span><b>{o.earlyPrice} בהרשמה מוקדמת</b>עד {o.untilDay}, אחר כך {P_FULL}</span> : <span><b>{P_FULL}</b>מחיר ההרשמה לסדנה</span>}</li>
        </ul>
      </section>

      <section className="ws-sec" data-area="K69">
        <div className="ws-in">
          <div className="ws-intro">
            <p>השקעתם שנים בלימודים, בהכשרות ובהתמקצעות.</p>
            <p>רכשתם ידע, צברתם ניסיון, עזרתם לאנשים ושיפרתם את איכות החיים שלהם.</p>
          </div>
          <p className="ws-pain-lead">אבל בצד העסקי אתם מאבדים שליטה, מרגישים שהעסק מתפרק קצת יותר בכל יום, והמציאות לא נראית כמו שדמיינתם אותה.</p>
          <ul className="ws-pains">
            {PAINS.map((x) => <li key={x}>{x}</li>)}
          </ul>
          <p className="ws-ask">אם תמשיכו להתנהל בדיוק כפי שהתנהלתם עד היום, מה יגרום לשנת 2027 להיראות אחרת?</p>
        </div>
      </section>

      <section className="ws-sec ws-cream" data-area="K73">
        <div className="ws-in">
          <h2 className="ws-source">לימדו אותנו להיות מטפלים, אבל לא לימדו אותנו איך לנהל את עצמנו ואיך להתפרנס מהמקצוע שאנחנו כל כך אוהבים.</h2>
          <div className="ws-source-txt">
            <p>לימדו אותנו לאבחן, לטפל ולעזור לאנשים. אבל לא בהכרח לימדו אותנו איך לבנות עסק, לשווק את עצמנו, להתמודד עם התנגדויות של מטופלים, לשמר מטופלים ולייצר יציבות עסקית.</p>
            <p>החדשות הטובות הן שאלו מיומנויות שאפשר ללמוד.</p>
            <p className="ws-hl">קליניקה מלאה במטופלים שמתאימים לנו, שאנחנו אוהבים לטפל בהם – זה לא חלום וזה לא עניין של מזל.</p>
          </div>
        </div>
      </section>

      <section className="ws-sec" data-area="K70">
        <div className="ws-in ws-me">
          <picture>
            <source media="(max-width: 700px)" srcSet="/landing/ws-3m.webp" width="800" height="560" />
            <img src="/landing/ws-3.webp" width={1400} height={560} loading="lazy" alt="דוד פרנק מרצה מול קבוצת מטפלים" />
          </picture>
          <div className="ws-me-txt">
            <h2>נעים להכיר, אני דוד פרנק.</h2>
            <p>כבר 25 שנה אני עוסק בעולם הטיפול. במהלך השנים טיפלתי, לימדתי והכשרתי מטפלים, וליוויתי סטודנטים בתחילת דרכם המקצועית.</p>
            <p>עבדתי עם ספורטאים, חיילים פצועים ואנשים במצבים רפואיים מורכבים, וניהלתי את הפעילות העסקית שלי כמטפל עצמאי.</p>
            <p>לאורך הדרך הבנתי שיש פער גדול בין מה שאנחנו לומדים בבתי הספר למטפלים לבין מה שאנחנו צריכים לדעת כדי לבנות קליניקה מצליחה.</p>
            <p>אני מאמין שלכל מטפל יש את הייחודיות שלו ושיש מקום לכולנו בשוק.</p>
            <p>מתוך ההיכרות שלי עם האתגרים העסקיים של מטפלים, הקמתי את "הכול בידיים" – מרכז ידע וצמיחה עסקית למטפלים.</p>
            <blockquote>אם יש לכם יכולת לעזור לאנשים, מגיע להם לפחות לדעת שאתם קיימים.</blockquote>
          </div>
        </div>
      </section>

      <section className="ws-sec ws-cream">
        <div className="ws-in">
          <h2>על מה נעבוד בסדנה</h2>
          <ul className="ws-q">
            {QUESTIONS.map((q) => <li key={q}>{q}</li>)}
          </ul>
          <p className="ws-big ws-close">השקענו כל כך הרבה בללמוד את התחום שלנו. <b>אז למה לא להשקיע את הזמן להבין, אחת ולתמיד, איך מביאים את המטופלים שמתאימים לנו?</b></p>
          <Act url={url} early={early} o={o} />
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
          <Act url={url} early={early} o={o} />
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

      <section className="ws-sec ws-cream">
        <div className="ws-in ws-narrow">
          <h2>פרטים מעשיים</h2>
          <dl className="ws-details">
            <dt>מתי</dt><dd>יום שלישי 29.12, 17:00 עד 21:30</dd>
            <dt>איפה</dt><dd>מרכז כנסים וסדנאות אל סירקולו, אורנים 1, גבעת שמואל</dd>
            <dt>הגעה</dt><dd>יש חניה באזור, ותחבורה ציבורית מגיעה לאזור</dd>
            <dt>מחיר</dt><dd>{early ? `${o.earlyPrice} עד ${o.untilDay}, אחר כך ${P_FULL}` : P_FULL}</dd>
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
          <h2>שנת 2027 יכולה להיראות אחרת. ההחלטה מתחילה ב־29.12.</h2>
          <p className="ws-endlead">יש לכם את הידע המקצועי. בואו נוסיף את הצד העסקי.</p>
          <p className="ws-endprice">{early ? `הרשמה מוקדמת ב־${o.earlyPrice} עד ${o.untilDay}.` : `ההרשמה לסדנה: ${P_FULL}.`}</p>
          <Register url={url} className="ws-cta-big" />
          <p className="ws-both">הסדנה מתאימה למטפלות ולמטפלים כאחד.</p>
          <p className="ws-updates">לא יכולים ב־29.12? <a href="/join?src=ws">השאירו פרטים ונעדכן אתכם על המשך הפעילות</a></p>
        </div>
      </section>

      </main>

      <LandingFooter />

      {/* phone only: the price and the button stay in view while reading */}
      <aside className="ws-bar" aria-label="הרשמה מהירה">
        <span className="ws-bar-price"><b>{early ? o.earlyPrice : P_FULL}</b><small>{early ? `עד ${o.untilDay}` : "הרשמה לסדנה"}</small></span>
        <Register url={url} className="ws-cta-sm" />
      </aside>
    </div>
  );
};

export default Workshop;
