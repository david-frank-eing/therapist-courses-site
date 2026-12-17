// Meta Pixel (pixel id given by David on 17/12/2026). Loaded ONLY on the landing pages (/workshop, /join, /start and the thank-you
// page), never on the rest of the site. The code is the standard Meta stub, written here instead of pasted into index.html so that it
// stays under the site's Content-Security-Policy (script-src allows https://connect.facebook.net, see public/_headers).
// Every call is wrapped: a blocked or failed pixel must never affect the visitor.

export const PIXEL_ID = "1510036824562628";

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...args: unknown[]) => void; queue: unknown[][]; loaded: boolean; version: string; push: unknown };

export const loadPixel = () => {
  try {
    const w = window as unknown as { fbq?: Fbq; _fbq?: Fbq };
    if (w.fbq) return;
    const fbq = ((...args: unknown[]) => { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue.push(args); }) as Fbq;
    fbq.queue = []; fbq.loaded = true; fbq.version = "2.0"; fbq.push = fbq;
    w.fbq = fbq; if (!w._fbq) w._fbq = fbq;
    const s = document.createElement("script");
    s.async = true; s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
    fbq("init", PIXEL_ID);
  } catch { /* blocked: nothing to do */ }
};

export const trackPixel = (event: "PageView" | "InitiateCheckout" | "Purchase", params?: Record<string, unknown>) => {
  try {
    loadPixel();
    (window as unknown as { fbq?: (...a: unknown[]) => void }).fbq?.("track", event, params);
  } catch { /* nothing to count */ }
};
