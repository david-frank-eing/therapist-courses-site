// Pure helpers of the edge function seo-meta (kept apart so they can be tested in node).
// They write the owner's texts (table site_seo, edited in Admin -> "גוגל ותצוגת קישור") into the page's <title> and
// meta tags before the page leaves the server, so Google and link previews (WhatsApp, Facebook) see them.

// which row of site_seo a path uses
export const pageKey = (pathname) => (pathname === "/welcome" ? "welcome" : pathname === "/assistant" ? "assistant" : "default");

// text inside an HTML attribute or element: nothing the owner types can break out of it
export const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const clean = (v) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();

// An empty field leaves the page as it is. A tag that is not found is left alone (nothing is added or broken).
export function applySeo(html, row) {
  if (!row || typeof html !== "string") return html;
  let out = html;
  const title = clean(row.title);
  const description = clean(row.description);
  const ogTitle = clean(row.og_title);
  const ogDescription = clean(row.og_description);
  if (title) out = out.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)}</title>`);
  if (description) out = out.replace(/<meta name="description" content="[^"]*"\s*\/?>/, () => `<meta name="description" content="${esc(description)}" />`);
  if (ogTitle) out = out.replace(/<meta property="og:title" content="[^"]*"\s*\/?>/, () => `<meta property="og:title" content="${esc(ogTitle)}" />`);
  if (ogDescription) out = out.replace(/<meta property="og:description" content="[^"]*"\s*\/?>/, () => `<meta property="og:description" content="${esc(ogDescription)}" />`);
  return out;
}

// ---- "מדד הקליניקה שלי" pilot (21/12/2026) ------------------------------------------------------------------------
// The pilot's pages (/pilot/...) get their own link preview, fixed here and not from site_seo, so a shared link shows
// the questionnaire and nothing about the workshop. The image is the site's logo, not the workshop picture.
export const PILOT_SEO = {
  "/clinic-index": {
    title: "מדד הקליניקה שלי | הכול בידיים",
    description: "שאלון הערכה עצמית למטפלים עצמאיים: מה כבר עובד בקליניקה שלך, מה אפשר לחזק, ודוח אישי במייל.",
    og_title: "מדד הקליניקה שלי",
    og_description: "שאלון הערכה עצמית למטפלים עצמאיים, כ־10 עד 12 דקות, ודוח אישי במייל. מבית הכול בידיים.",
  },
  "/clinic-index/feedback": {
    title: "שאלון משוב | מדד הקליניקה שלי",
    description: "שאלון משוב קצר על מדד הקליניקה שלי: 10 שאלות, כ־3 דקות.",
    og_title: "שאלון משוב: מדד הקליניקה שלי",
    og_description: "שאלון משוב קצר על השאלון והדוח: 10 שאלות, כ־3 דקות. מבית הכול בידיים.",
  },
};
export const pilotPage = (pathname) => {
  const p = String(pathname || "").replace(/\/+$/, "");
  if (PILOT_SEO[p]) return p;
  if (p === "/pilot/feedback") return "/clinic-index/feedback";          // the old addresses (redirected since 27/12/2026)
  return p.startsWith("/pilot/") || p.startsWith("/clinic-index/") ? "/clinic-index" : null;
};

// "/workshop-2" (21/12/2026, David asked): its preview matches its own offer, 59 ₪ until Thursday 24.12.2026 at 23:59
// Israel time, with the workshop picture where the price reads 59. After that the page shows 92 ₪, so the preview says
// 92 ₪ and shows the logo (the picture says "early bird"). The date 29.12 is the workshop's own.
export const WS2_DEADLINE = Date.parse("2026-12-24T23:59:59+02:00");
export const WS2_SEO = {
  early: { og_description: "סדנה פרונטלית למטפלים עצמאיים · 29.12.26 · 59 ₪ בהרשמה מוקדמת עד יום חמישי 24.12. מבית הכול בידיים." },
  late: { og_description: "סדנה פרונטלית למטפלים עצמאיים · 29.12.26 · 92 ₪. מבית הכול בידיים." },
};

// "/workshop" (21/12/2026, David asked): the same idea for the original page: 64 ₪ until Monday 21.12.2026 at 23:59
// Israel time (the page's DEADLINE), with the picture where the price reads 64; then 92 ₪ with the logo.
export const WS_DEADLINE = Date.parse("2026-12-21T23:59:59+02:00");
export const WS_SEO = {
  early: { og_description: "סדנה פרונטלית למטפלים עצמאיים · 29.12.26 · 64 ₪ בהרשמה מוקדמת עד יום שני 21.12. מבית הכול בידיים." },
  late: WS2_SEO.late,
};

// The fixed preview of a page, or null where site_seo decides: texts, and the picture with its size.
export function fixedSeo(pathname, origin, now = Date.now()) {
  const base = String(origin || "").replace(/\/+$/, "");
  const logo = { url: base + "/logo.png", w: 323, h: 276, card: "summary" };
  const p = String(pathname || "").replace(/\/+$/, "");
  if (p === "/workshop") {
    return now <= WS_DEADLINE
      ? { texts: WS_SEO.early, image: { url: base + "/og-image-workshop.png", w: 1200, h: 630, card: "summary_large_image" } }
      : { texts: WS_SEO.late, image: logo };
  }
  if (p === "/workshop-2") {
    return now <= WS2_DEADLINE
      ? { texts: WS2_SEO.early, image: { url: base + "/og-image-workshop-2.png", w: 1200, h: 630, card: "summary_large_image" } }
      : { texts: WS2_SEO.late, image: logo };
  }
  if (p === "/board" || p === "/board/mine") return { texts: BOARD_SEO, image: logo };
  const page = pilotPage(p);
  return page ? { texts: PILOT_SEO[page], image: logo } : null;
}

// ---- the bulletin board (21/12/2026) ---------------------------------------------------------------------------------
// "/board" has its own preview (not the workshop's). A listing's page "/board/<id>" shows the listing itself: its title,
// price and city, the start of its text, and its picture (or the logo). The edge function reads the listing with the
// public key, so only a listing that is on the board now is ever found.
export const BOARD_SEO = {
  title: "לוח מודעות למטפלים | הכול בידיים",
  description: "השכרת חדרי טיפול, דרושים, סדנאות וציוד למטפלים. הפרסום בחינם, וכל מודעה עוברת בדיקה לפני שהיא עולה.",
  og_title: "לוח מודעות למטפלים | הכול בידיים",
  og_description: "השכרת חדרי טיפול, דרושים, סדנאות וציוד למטפלים. הפרסום בחינם.",
};

const LISTING_PATH = /^\/board\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
export const boardListingId = (pathname) => {
  const m = LISTING_PATH.exec(String(pathname || ""));
  return m ? m[1].toLowerCase() : null;
};

// the preview texts of one listing
export function listingSeo(listing) {
  const title = clean(listing && listing.title);
  if (!title) return null;
  const facts = [clean(listing.price), clean(listing.city)].filter(Boolean).join(" · ");
  const text = clean(listing.description);
  const short = text.length > 150 ? text.slice(0, 147).replace(/\s+\S*$/, "") + "..." : text;
  const desc = [facts, short].filter(Boolean).join(" · ");
  return {
    title: `${title} | לוח המודעות של הכול בידיים`,
    description: desc,
    og_title: title,
    og_description: [facts, "לוח המודעות של הכול בידיים"].filter(Boolean).join(" · "),
  };
}

// the listing's picture in the public bucket, or the logo
export function listingImage(listing, origin, supabaseUrl) {
  const base = String(origin || "").replace(/\/+$/, "");
  const path = String((listing && listing.image_path) || "");
  const sb = String(supabaseUrl || "").replace(/\/+$/, "");
  if (path && sb && /^[A-Za-z0-9/_.-]+$/.test(path) && !path.includes("..")) {
    return { url: `${sb}/storage/v1/object/public/listing-images/${path}`, w: null, h: null, card: "summary_large_image" };
  }
  return { url: base + "/logo.png", w: 323, h: 276, card: "summary" };
}

export function applyListingSeo(html, listing, origin, supabaseUrl) {
  const texts = listingSeo(listing);
  if (!texts || typeof html !== "string") return html;
  return applyImage(applySeo(html, texts), listingImage(listing, origin, supabaseUrl));
}

// the picture tags; a picture of unknown size drops the width and height tags
function applyImage(html, image) {
  const img = esc(image.url);
  let out = html.replace(/<meta property="og:image" content="[^"]*"\s*\/?>/, () => `<meta property="og:image" content="${img}" />`);
  if (image.w && image.h) {
    out = out.replace(/<meta property="og:image:width" content="[^"]*"\s*\/?>/, () => `<meta property="og:image:width" content="${image.w}" />`);
    out = out.replace(/<meta property="og:image:height" content="[^"]*"\s*\/?>/, () => `<meta property="og:image:height" content="${image.h}" />`);
  } else {
    out = out.replace(/<meta property="og:image:(width|height)" content="[^"]*"\s*\/?>\s*/g, "");
  }
  out = out.replace(/<meta name="twitter:card" content="[^"]*"\s*\/?>/, () => `<meta name="twitter:card" content="${image.card}" />`);
  out = out.replace(/<meta name="twitter:image" content="[^"]*"\s*\/?>/, () => `<meta name="twitter:image" content="${img}" />`);
  return out;
}

export function applyFixedSeo(html, pathname, origin, now = Date.now()) {
  const seo = fixedSeo(pathname, origin, now);
  if (!seo || typeof html !== "string") return html;
  let out = applySeo(html, seo.texts);
  const img = esc(seo.image.url);
  out = out.replace(/<meta property="og:image" content="[^"]*"\s*\/?>/, () => `<meta property="og:image" content="${img}" />`);
  out = out.replace(/<meta property="og:image:width" content="[^"]*"\s*\/?>/, () => `<meta property="og:image:width" content="${seo.image.w}" />`);
  out = out.replace(/<meta property="og:image:height" content="[^"]*"\s*\/?>/, () => `<meta property="og:image:height" content="${seo.image.h}" />`);
  out = out.replace(/<meta name="twitter:card" content="[^"]*"\s*\/?>/, () => `<meta name="twitter:card" content="${seo.image.card}" />`);
  out = out.replace(/<meta name="twitter:image" content="[^"]*"\s*\/?>/, () => `<meta name="twitter:image" content="${img}" />`);
  return out;
}
export const applyPilotSeo = (html, pathname, origin) => (pilotPage(pathname) ? applyFixedSeo(html, pathname, origin) : html);
