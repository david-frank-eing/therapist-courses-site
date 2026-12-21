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
  "/pilot/assessment": {
    title: "מדד הקליניקה שלי | הכול בידיים",
    description: "שאלון הערכה עצמית למטפלים עצמאיים: מה כבר עובד בקליניקה שלך, מה אפשר לחזק, ודוח אישי במייל. פיילוט פרטי.",
    og_title: "מדד הקליניקה שלי",
    og_description: "שאלון הערכה עצמית למטפלים עצמאיים, כ־10 עד 12 דקות, ודוח אישי במייל. פיילוט פרטי מבית הכול בידיים.",
  },
  "/pilot/feedback": {
    title: "שאלון משוב | מדד הקליניקה שלי",
    description: "שאלון משוב קצר על מדד הקליניקה שלי, כ־3 דקות.",
    og_title: "שאלון משוב: מדד הקליניקה שלי",
    og_description: "שאלון משוב קצר על השאלון והדוח, כ־3 דקות. פיילוט פרטי מבית הכול בידיים.",
  },
};
export const pilotPage = (pathname) => {
  const p = String(pathname || "").replace(/\/+$/, "");
  return PILOT_SEO[p] ? p : p.startsWith("/pilot/") ? "/pilot/assessment" : null;
};

// The texts above, plus the logo as the preview image (with its own size) in place of the workshop picture.
export function applyPilotSeo(html, pathname, origin) {
  const page = pilotPage(pathname);
  if (!page || typeof html !== "string") return html;
  let out = applySeo(html, PILOT_SEO[page]);
  const img = esc(String(origin || "").replace(/\/+$/, "") + "/logo.png");
  out = out.replace(/<meta property="og:image" content="[^"]*"\s*\/?>/, () => `<meta property="og:image" content="${img}" />`);
  out = out.replace(/<meta property="og:image:width" content="[^"]*"\s*\/?>/, () => `<meta property="og:image:width" content="323" />`);
  out = out.replace(/<meta property="og:image:height" content="[^"]*"\s*\/?>/, () => `<meta property="og:image:height" content="276" />`);
  out = out.replace(/<meta name="twitter:card" content="[^"]*"\s*\/?>/, () => `<meta name="twitter:card" content="summary" />`);
  out = out.replace(/<meta name="twitter:image" content="[^"]*"\s*\/?>/, () => `<meta name="twitter:image" content="${img}" />`);
  return out;
}
