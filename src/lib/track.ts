// Counts a visit to a public page (no cookies, no personal data). Once per browser session per page and ?src= tag, and it never
// throws: a failed count must not affect the visitor. The numbers appear in Admin -> "העוזר" -> "סטטיסטיקה" and Admin -> "מה עבד".

export type TrackedPage = "welcome" | "assistant" | "join" | "start" | "ws";

export const trackPage = (page: TrackedPage) => {
  try {
    const src = new URLSearchParams(window.location.search).get("src") ?? "";
    const key = `viewed-${page}-${src}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    void fetch("/.netlify/functions/page-view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page, src }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* no storage or no network: nothing to count */
  }
};
