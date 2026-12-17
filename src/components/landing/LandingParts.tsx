import { useEffect } from "react";
import { FORM_ID } from "./LandingForm";
import { trackPage } from "@/lib/track";
import { trackPixel } from "@/lib/metaPixel";
import "./landing.css";

// Shared pieces of the two lead pages. No site menu, no products and no popup: the page only collects details.

export const useLandingPage = (page: "join" | "start" | "ws", title: string) => {
  useEffect(() => {
    trackPage(page);
    trackPixel("PageView");   // Meta Pixel, landing pages only
    const before = document.title;
    document.title = title;
    return () => { document.title = before; };
  }, [page, title]);
};

export const Logo = () => (
  <img className="lp-logo" src="/logo.png" width={323} height={276} alt="הכול בידיים, מרכז מידע למטפלים במגע" />
);

export const Illustration = () => (
  <div className="lp-photo">
    <img src="/landing/hands.webp" width={573} height={504} alt="איור: שתי ידיים גדולות ומחבקות, וביניהן ארבעה אנשים עומדים באור" />
  </div>
);

// phone only (hidden by the stylesheet on wide screens, where the form is already in view)
export const ToFormButton = () => (
  <button
    type="button"
    className="lp-jump"
    onClick={() => {
      document.getElementById(FORM_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.getElementById("lp-name")?.focus({ preventScroll: true });
    }}
  >
    להשארת פרטים
  </button>
);

export const LandingFooter = () => (
  <footer className="lp-footer">
    <span>הכול בידיים · מרכז מידע למטפלים במגע</span>
    <a href="/privacy" target="_blank" rel="noopener">מדיניות פרטיות</a>
    <a href="/terms" target="_blank" rel="noopener">תנאי שימוש</a>
    <a href="/accessibility" target="_blank" rel="noopener">נגישות</a>
  </footer>
);
