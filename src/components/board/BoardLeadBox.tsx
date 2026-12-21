import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CONSENT_TEXT, CONSENT_VERSION } from "@/components/landing/LandingForm";
import { Loader2 } from "lucide-react";

// "רוצה לשמוע על הכול בידיים?" at the bottom of every listing (21/12/2026, David asked). The same function, table and
// consent as the /join form: lead-submit saves it in leads with source "board", and the admin gets the usual Telegram
// message. It shows in Admin -> "פניות" as coming from the board.

export const BoardLeadBox = () => {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot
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
      const res = await fetch("/.netlify/functions/lead-submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, email, note: "", consent, consent_version: CONSENT_VERSION, website, source: "board" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error && /[א-ת]/.test(err.message) ? err.message : "השליחה לא הצליחה, בדקו את החיבור ונסו שוב");
    } finally {
      setSending(false);
    }
  };

  return (
    <Card className="p-5 md:p-6 border-t-4 border-t-brand-orange" aria-label="הרשמה לרשימת התפוצה">
      {done ? (
        <div role="status">
          <h2 className="text-xl font-bold text-foreground mb-1">תודה, קיבלנו</h2>
          <p className="text-muted-foreground">נשלח לך מידע על הכול בידיים בהמשך.</p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-foreground mb-1">רוצה לשמוע על הכול בידיים?</h2>
            <p className="text-muted-foreground">קהילה וכלים למטפלים שבונים קליניקה. השאירו פרטים ונשלח לכם מידע.</p>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label htmlFor="b_name">שם מלא</Label>
              <Input id="b_name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="b_phone">טלפון</Label>
              <Input id="b_phone" type="tel" inputMode="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} autoComplete="tel" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="b_email">מייל</Label>
              <Input id="b_email" type="email" inputMode="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} autoComplete="email" />
            </div>
          </div>
          {/* honeypot: hidden from people and from screen readers */}
          <div aria-hidden="true" className="sr-only">
            <label htmlFor="b_website">אל תמלאו את השדה הזה</label>
            <input id="b_website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
          <label className="flex items-start gap-3 text-sm text-foreground leading-relaxed">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 shrink-0 accent-primary"
              checked={consent}
              onChange={(e) => {
                setConsent(e.target.checked);
                setError("");
              }}
            />
            <span>{CONSENT_TEXT}</span>
          </label>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="cta" disabled={sending}>
              {sending && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
              שלחו לי פרטים
            </Button>
            <span className="text-xs text-muted-foreground">
              הפרטים נשמרים לפי <a href="/privacy" target="_blank" rel="noopener" className="underline">מדיניות הפרטיות</a>.
            </span>
          </div>
        </form>
      )}
    </Card>
  );
};
