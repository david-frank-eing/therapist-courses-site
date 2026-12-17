import { useEffect } from "react";
import { LandingFooter, Logo } from "@/components/landing/LandingParts";
import { trackPixel } from "@/lib/metaPixel";
import "@/components/landing/workshop.css";

// "/workshop/thanks": where Grow sends people after a successful payment (set in Grow: "כתובת חזרה לאחר תשלום").
// It reports the Meta "Purchase" event once per browser session. The amount comes from ?v=64 or ?v=92 in the return address
// (anything else is ignored), so the two Grow pages can each point here with their own price.

const AMOUNTS = [64, 92];
const PLACE = "מרכז כנסים וסדנאות אל סירקולו, אורנים 1, גבעת שמואל";
const MAPS_URL = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(PLACE)}`;
// Google Calendar "add event" link: 29.12.2026, 17:00-21:30, Israel time
const CALENDAR_URL = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent("סדנה עסקית למטפלים: מטפל טוב זה כבר לא מספיק")}&dates=20261229T170000/20261229T213000&ctz=Asia/Jerusalem&location=${encodeURIComponent(PLACE)}`;

const WorkshopThanks = () => {
  useEffect(() => {
    const before = document.title;
    document.title = "תודה על ההרשמה לסדנה | הכול בידיים";
    const robots = document.createElement("meta");   // this page is not for search results
    robots.name = "robots"; robots.content = "noindex";
    document.head.appendChild(robots);
    try {
      if (!sessionStorage.getItem("ws-purchase")) {
        sessionStorage.setItem("ws-purchase", "1");
        const v = Number(new URLSearchParams(window.location.search).get("v"));
        trackPixel("Purchase", { ...(AMOUNTS.includes(v) ? { value: v } : {}), currency: "ILS", content_name: "workshop-2026-12-29" });
      }
    } catch { /* no storage: skip */ }
    return () => { document.title = before; robots.remove(); };
  }, []);

  return (
    <div className="lp ws">
      <header><Logo /></header>
      <main>
        <section className="ws-end" data-area="K72">
          <div className="ws-in ws-narrow">
            <h1>תודה, נרשמתם לסדנה!</h1>
            <p className="ws-endprice">ההרשמה התקבלה. הנה כל מה שצריך כדי להגיע:</p>
          </div>
        </section>

        <section className="ws-sec ws-cream">
          <div className="ws-in ws-narrow">
            <h2>איפה ומתי נפגשים</h2>
            <dl className="ws-details">
              <dt>מתי</dt><dd>יום שלישי 29.12, 17:00 עד 21:30</dd>
              <dt>איפה</dt><dd>מרכז כנסים וסדנאות אל סירקולו, אורנים 1, גבעת שמואל</dd>
              <dt>הגעה</dt><dd>יש חניה באזור, ותחבורה ציבורית מגיעה לאזור</dd>
              <dt>מה להביא</dt><dd>לא צריך להביא כלום</dd>
              <dt>חומרים</dt><dd>נשלחים אליכם מיד אחרי הסדנה</dd>
              <dt>שאלות</dt><dd><a href="mailto:hakolbayadaim@gmail.com" dir="ltr">hakolbayadaim@gmail.com</a></dd>
            </dl>
            <div className="ws-act">
              <a className="ws-cta" href={MAPS_URL} target="_blank" rel="noopener noreferrer">איך מגיעים (מפה)</a>
              <a className="ws-updates" href={CALENDAR_URL} target="_blank" rel="noopener noreferrer">להוסיף ליומן</a>
            </div>
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
};

export default WorkshopThanks;
