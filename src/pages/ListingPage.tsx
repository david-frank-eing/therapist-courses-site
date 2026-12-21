import { useEffect, useState, type FormEvent } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { BoardLayout } from "@/components/board/BoardLayout";
import { ContactCard } from "@/components/board/ContactCard";
import { BoardLeadBox } from "@/components/board/BoardLeadBox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ListingFormDialog } from "@/components/board/ListingFormDialog";
import { LISTING_CATEGORY_LABELS } from "@/lib/constants";
import {
  BUCKET,
  PUBLIC_COLS,
  STATE_CLASS,
  STATE_LABEL,
  imageUrl,
  listingState,
  fmtDate,
  type PublicListing,
} from "@/lib/board";
import { Loader2, ArrowRight, MapPin, Tag, Share2, Copy, Pencil, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ConfirmDialog";

// "/board/:id": one listing. Open to everyone; the database shows a visitor only approved listings that have not ended,
// and shows the owner (and the admin) their own in any state, with a line saying where it stands.

const ListingPage = () => {
  const { id } = useParams<{ id: string }>();
  const { user, isAdmin } = useAuth();
  const { toast } = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();

  const [listing, setListing] = useState<PublicListing | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);

  const fetchListing = async () => {
    if (!id) return;
    setIsLoading(true);
    const { data } = await supabase.from("listings").select(PUBLIC_COLS).eq("id", id).maybeSingle();
    setListing((data as PublicListing) ?? null);
    setIsLoading(false);
  };

  useEffect(() => {
    fetchListing();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user]);

  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/board/${id}` : "";

  const shareWhatsApp = () => {
    const text = `${listing?.title ?? "מודעה"} - ${shareUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast({ title: "הקישור הועתק" });
    } catch {
      toast({ title: "לא ניתן להעתיק", description: shareUrl, variant: "destructive" });
    }
  };

  const handleDelete = async () => {
    if (!listing) return;
    if (!(await confirm({ title: `למחוק את המודעה "${listing.title}"?`, danger: true }))) return;
    const { error } = await supabase.from("listings").delete().eq("id", listing.id);
    if (error) {
      toast({ title: "מחיקה נכשלה", description: error.message, variant: "destructive" });
      return;
    }
    if (listing.image_path) {
      await supabase.storage.from(BUCKET).remove([listing.image_path]);
    }
    toast({ title: "המודעה נמחקה" });
    navigate(isAdmin ? "/board" : "/board/mine");
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!listing) {
    return (
      <BoardLayout>
        <main className="container flex-1 py-20 text-center">
          <h1 className="text-2xl font-bold text-foreground mb-2">המודעה לא נמצאה</h1>
          <p className="text-muted-foreground mb-6">ייתכן שהיא הוסרה, שהסתיים הזמן שלה בלוח, או שהיא עדיין מחכה לאישור.</p>
          <Button asChild>
            <Link to="/board">חזרה ללוח המודעות</Link>
          </Button>
        </main>
      </BoardLayout>
    );
  }

  const img = imageUrl(listing.image_path);
  const canManage = !!user && (user.id === listing.user_id || isAdmin);
  const state = listingState(listing);
  const isLive = state === "live";

  return (
    <BoardLayout>
      <main className="container flex-1 py-8 md:py-12">
        <Link
          to="/board"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary mb-6"
        >
          <ArrowRight size={16} />
          לכל המודעות
        </Link>

        {canManage && !isLive && (
          <div className="mb-6 rounded-xl border border-border bg-card p-4 text-sm" role="status">
            <Badge className={STATE_CLASS[state]}>{STATE_LABEL[state]}</Badge>{" "}
            {state === "pending" && "המודעה מחכה לאישור, ועד אז רק את/ה רואה אותה."}
            {state === "rejected" &&
              `המודעה לא אושרה${listing.reject_reason ? `: ${listing.reject_reason}` : "."} אפשר לתקן אותה, והיא תחזור לאישור.`}
            {state === "expired" && "עברו 60 יום והמודעה ירדה מהלוח. אפשר לחדש אותה מ\"המודעות שלי\"."}
            {state === "hidden" && "המודעה מוסתרת ולא מופיעה בלוח."}
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-8 items-start">
          <article className="flex-1 min-w-0 space-y-5 w-full">
            <Badge variant="secondary">{LISTING_CATEGORY_LABELS[listing.category]}</Badge>

            <div className="flex items-start justify-between gap-3">
              <h1 className="text-2xl md:text-3xl font-bold text-foreground">{listing.title}</h1>
              {canManage && (
                <div className="flex items-center gap-1 shrink-0">
                  <Button variant="ghost" size="icon" aria-label="עריכה" onClick={() => setEditOpen(true)}>
                    <Pencil size={16} />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label="מחיקה" className="text-destructive" onClick={handleDelete}>
                    <Trash2 size={16} />
                  </Button>
                </div>
              )}
            </div>

            {img && (
              <div className="rounded-xl overflow-hidden bg-muted">
                <img src={img} alt={listing.title} className="w-full max-h-[420px] object-contain" />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 text-muted-foreground">
              {listing.price && (
                <span className="flex items-center gap-1">
                  <Tag size={16} />
                  {listing.price}
                </span>
              )}
              {listing.city && (
                <span className="flex items-center gap-1">
                  <MapPin size={16} />
                  {listing.city}
                </span>
              )}
            </div>

            <p className="text-foreground whitespace-pre-wrap leading-relaxed">{listing.description}</p>

            {isLive && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground flex items-center gap-1">
                  <Share2 size={16} /> שתף:
                </span>
                <Button variant="outline" size="sm" className="gap-1" onClick={shareWhatsApp}>
                  וואטסאפ
                </Button>
                <Button variant="outline" size="sm" className="gap-1" onClick={copyLink}>
                  <Copy size={14} />
                  העתק קישור
                </Button>
              </div>
            )}

            <div className="text-sm text-muted-foreground">
              {listing.approved_at ? `פורסם ב־${fmtDate(listing.approved_at)}` : `נשלח ב־${fmtDate(listing.created_at)}`}
              {isLive && (
                <>
                  {" · "}
                  <ReportLink listingId={listing.id} />
                </>
              )}
            </div>

            {isLive && (
              <div className="pt-2">
                <BoardLeadBox />
              </div>
            )}
          </article>

          <aside className="w-full lg:w-[360px] shrink-0">
            {isLive ? (
              <ContactCard listing={listing} />
            ) : (
              <Card className="p-5 text-sm text-muted-foreground">פרטי הקשר יופיעו כאן כשהמודעה תהיה בלוח.</Card>
            )}
          </aside>
        </div>
      </main>

      <ListingFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        listing={listing}
        onSaved={fetchListing}
      />
    </BoardLayout>
  );
};

// "דיווח על מודעה לא מתאימה": a short reason, sent to the admin on Telegram by /api/board/message
const ReportLink = ({ listingId }: { listingId: string }) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    setState("sending");
    try {
      const res = await fetch("/api/board/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "report", id: listingId, message: reason }),
      });
      setState(res.ok ? "sent" : "error");
    } catch {
      setState("error");
    }
  };

  if (state === "sent") return <span role="status">תודה, הדיווח נשלח ונבדוק את המודעה.</span>;
  if (!open) {
    return (
      <button type="button" className="underline hover:text-primary" onClick={() => setOpen(true)}>
        דיווח על מודעה לא מתאימה
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-3 space-y-2 max-w-md">
      <label htmlFor="report_reason" className="block text-foreground">מה לא בסדר במודעה?</label>
      <Textarea id="report_reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      {state === "error" && <span className="block text-destructive">השליחה לא הצליחה. נסו שוב בעוד רגע.</span>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={state === "sending" || reason.trim().length < 3}>שליחת דיווח</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>ביטול</Button>
      </div>
    </form>
  );
};

export default ListingPage;
