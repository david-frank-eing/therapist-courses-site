import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { waNumber, type PublicListing } from "@/lib/board";
import { Loader2, MessageCircle, Phone } from "lucide-react";

// How a visitor reaches the person who posted a listing (21/12/2026, David's choice):
// - when the owner chose to show the phone: WhatsApp and call buttons for anyone, and the number itself only after a
//   click (the page asks listing_phone() then, so the number is not in the page for bots to collect);
// - always: a short message form. The server (/api/board/message) sends it to the owner's email, which the site never
//   shows.

type PhoneInfo = { name: string; phone: string };

export const ContactCard = ({ listing }: { listing: PublicListing }) => {
  const [phone, setPhone] = useState<PhoneInfo | null>(null);
  const [phoneState, setPhoneState] = useState<"idle" | "loading" | "missing">("idle");
  const [revealed, setRevealed] = useState(false);

  const loadPhone = async (): Promise<PhoneInfo | null> => {
    if (phone) return phone;
    setPhoneState("loading");
    const { data } = await supabase.rpc("listing_phone", { p_id: listing.id });
    const row = Array.isArray(data) ? data[0] : null;
    if (!row || !row.contact_phone) {
      setPhoneState("missing");
      return null;
    }
    const p = { name: row.contact_name ?? "", phone: row.contact_phone };
    setPhone(p);
    setPhoneState("idle");
    return p;
  };

  const openWhatsApp = async () => {
    // the window is opened before the wait, or the browser treats it as a pop-up
    const w = window.open("", "_blank");
    const p = await loadPhone();
    if (!p) {
      w?.close();
      return;
    }
    const text = `היי, ראיתי את המודעה "${listing.title}" בלוח המודעות של הכול בידיים`;
    const url = `https://wa.me/${waNumber(p.phone)}?text=${encodeURIComponent(text)}`;
    if (w) w.location.href = url;
    else window.location.href = url;
  };

  const call = async () => {
    const p = await loadPhone();
    if (p) window.location.href = `tel:${p.phone.replace(/[^0-9+]/g, "")}`;
  };

  const reveal = async () => {
    const p = await loadPhone();
    if (p) setRevealed(true);
  };

  return (
    <Card className="p-5 space-y-4">
      <h2 className="font-semibold text-foreground text-lg">יצירת קשר עם המפרסם</h2>

      {listing.show_phone && phoneState !== "missing" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Button variant="cta" className="gap-1" onClick={openWhatsApp} disabled={phoneState === "loading"}>
              <MessageCircle size={16} />
              וואטסאפ
            </Button>
            <Button variant="outline" className="gap-1" onClick={call} disabled={phoneState === "loading"}>
              <Phone size={16} />
              חיוג
            </Button>
          </div>
          {revealed && phone ? (
            <p className="text-sm">
              {phone.name && <span className="font-medium">{phone.name} · </span>}
              <a href={`tel:${phone.phone.replace(/[^0-9+]/g, "")}`} dir="ltr" className="font-bold text-primary hover:underline">
                {phone.phone}
              </a>
            </p>
          ) : (
            <button
              type="button"
              onClick={reveal}
              className="text-sm text-primary underline hover:no-underline"
              disabled={phoneState === "loading"}
            >
              {phoneState === "loading" ? "רגע..." : "הצגת המספר"}
            </button>
          )}
        </div>
      )}

      <MessageForm listingId={listing.id} withDivider={listing.show_phone && phoneState !== "missing"} />
    </Card>
  );
};

const MessageForm = ({ listingId, withDivider }: { listingId: string; withDivider: boolean }) => {
  const [name, setName] = useState("");
  const [reply, setReply] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // honeypot: real people leave it empty
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError("");
    if (name.trim().length < 2) return setError("נא לכתוב שם");
    if (reply.trim().length < 5) return setError("נא לכתוב טלפון או מייל לחזרה");
    if (message.trim().length < 2) return setError("נא לכתוב הודעה");
    setSending(true);
    try {
      const res = await fetch("/api/board/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "message", id: listingId, name, reply, message, website }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "");
      setSent(true);
    } catch (err) {
      setError(err instanceof Error && /[א-ת]/.test(err.message) ? err.message : "השליחה לא הצליחה. נסו שוב בעוד רגע.");
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div role="status" className={withDivider ? "border-t border-border pt-4" : ""}>
        <p className="font-semibold text-foreground">ההודעה נשלחה</p>
        <p className="text-sm text-muted-foreground">המפרסם יחזור אליך לפרטים שהשארת.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className={`space-y-3 ${withDivider ? "border-t border-border pt-4" : ""}`}>
      <p className="font-semibold text-foreground">שליחת הודעה למפרסם</p>
      <div className="space-y-1">
        <Label htmlFor="m_name">השם שלך</Label>
        <Input id="m_name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="m_reply">טלפון או מייל לחזרה</Label>
        <Input id="m_reply" dir="ltr" value={reply} onChange={(e) => setReply(e.target.value)} maxLength={120} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="m_text">הודעה</Label>
        <Textarea id="m_text" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1500} />
      </div>
      {/* honeypot: hidden from people and from screen readers */}
      <div aria-hidden="true" className="sr-only">
        <label htmlFor="m_website">אל תמלאו את השדה הזה</label>
        <input id="m_website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <Button type="submit" className="w-full" disabled={sending}>
        {sending && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
        שליחה
      </Button>
      <p className="text-xs text-muted-foreground">
        ההודעה מגיעה למייל של המפרסם, יחד עם הפרטים שהשארת. המייל שלו לא מוצג באתר.
      </p>
    </form>
  );
};
