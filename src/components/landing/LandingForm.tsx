import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";

// The only thing the two lead pages (/join, /start) ask for. Same function and same table as the /welcome form
// (lead-submit -> leads). `source` says which page the details came from: "join" / "start", plus the ?src= tag.
// The /welcome form and the workshop window still ask the older "contact" consent; they send no version.

type Props = { page: "join" | "start"; title: string; button: string; area: string };

export const FORM_ID = "leave-details";

// The consent these two pages ask for (21/12/2026): updates, content and advertising by email, SMS and WhatsApp.
// The function saves the version and its wording (from its own list, CONSENT_TEXTS in lead-submit.js) with the lead.
// Changing the wording means a new version there and here, so older leads keep the text they really ticked.
export const CONSENT_VERSION = "marketing-v1";
export const CONSENT_TEXT = "אני מאשר/ת לקבל מהכול בידיים עדכונים, תוכן ודברי פרסומת במייל, ב-SMS ובוואטסאפ. אפשר להסיר את עצמי בכל עת.";

export const LandingForm = ({ page, title, button, area }: Props) => {
  const [params] = useSearchParams();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot: a hidden field that real people leave empty
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError("");
    if (name.trim().length < 2) return setError("נא לכתוב שם מלא");
    if (phone.replace(/\D/g, "").length < 9) return setError("נא לכתוב מספר טלפון תקין");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError("נא לכתוב כתובת מייל תקינה");
    if (!consent) return setError("כדי להמשיך צריך לסמן את תיבת האישור");
    setSending(true);
    try {
      const src = (params.get("src") ?? "").trim();
      const res = await fetch("/.netlify/functions/lead-submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, email, note: "", consent, consent_version: CONSENT_VERSION, website, source: src ? `${page}-${src}` : page }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "משהו השתבש, נסו שוב בעוד רגע");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error && /[א-ת]/.test(err.message) ? err.message : "השליחה לא הצליחה, בדקו את החיבור ונסו שוב");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="lp-box" id={FORM_ID} data-area={area}>
      {done ? (
        <div className="lp-done" role="status">
          <h2>קיבלנו את הפנייה</h2>
          <p>נחזור אליכם עם הפרטים בהמשך.</p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <h2>{title}</h2>
          <div className="lp-field">
            <label htmlFor="lp-name">שם מלא</label>
            <input id="lp-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} required />
          </div>
          <div className="lp-field">
            <label htmlFor="lp-phone">טלפון</label>
            <input id="lp-phone" type="tel" inputMode="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" maxLength={20} required />
          </div>
          <div className="lp-field">
            <label htmlFor="lp-email">מייל</label>
            <input id="lp-email" type="email" inputMode="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={120} required />
          </div>

          {/* honeypot: hidden from people and from screen readers */}
          <div aria-hidden="true" className="sr-only">
            <label htmlFor="lp-website">אל תמלאו את השדה הזה</label>
            <input id="lp-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>

          <label className="lp-consent">
            <input id="lp-consent" type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setError(""); }} />
            <span>{CONSENT_TEXT}</span>
          </label>

          {error && <p className="lp-error" role="alert">{error}</p>}

          <button type="submit" className="lp-send" disabled={sending}>{sending ? "שולח..." : button}</button>

          {/* a new tab, so that reading the policy does not erase what was already typed */}
          <p className="lp-small">
            הפרטים נשמרים ומעובדים לפי <a href="/privacy" target="_blank" rel="noopener">מדיניות הפרטיות</a>.
          </p>
        </form>
      )}
    </div>
  );
};
