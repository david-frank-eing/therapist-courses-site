import { useEffect } from "react";
import { LandingFooter, Logo } from "@/components/landing/LandingParts";
import { trackPixel } from "@/lib/metaPixel";
import "@/components/landing/workshop.css";

// "/workshop/thanks": where Grow sends people after a successful payment (set in Grow: "כתובת חזרה לאחר תשלום").
// It reports the Meta "Purchase" event once per browser session. The amount comes from ?v=64 or ?v=92 in the return address
// (anything else is ignored), so the two Grow pages can each point here with their own price.

const AMOUNTS = [64, 92];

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
            <p className="ws-endprice">נתראה ביום שלישי 29.12, בין 17:00 ל־21:30.</p>
            <p className="ws-both">מרכז כנסים וסדנאות אל סירקולו, אורנים 1, גבעת שמואל. החומרים נשלחים אליכם מיד אחרי הסדנה.</p>
            <p className="ws-updates">שאלות? <a href="mailto:hakolbayadaim@gmail.com" dir="ltr">hakolbayadaim@gmail.com</a></p>
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
};

export default WorkshopThanks;
