import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ListingFormDialog } from "@/components/board/ListingFormDialog";
import { LISTING_CATEGORY_LABELS } from "@/lib/constants";
import { Loader2, Pencil, Trash2, Eye, EyeOff, Search, Check, X } from "lucide-react";
import { fetchAll } from "@/lib/fetchAll";
import { useConfirm } from "@/components/ConfirmDialog";
import {
  BUCKET,
  PUBLIC_COLS,
  STATE_CLASS,
  STATE_LABEL,
  fmtDate,
  imageUrl,
  listingState,
  type ListingState,
  type PublicListing,
} from "@/lib/board";

// Admin -> "מודעות" (21/12/2026): the board's listings by state. A new listing, or a changed one, waits here for
// approval; approving puts it on the board for 60 days, rejecting sends the owner the reason. Both send the owner an
// email (/api/board/decision).

const PAGE = 30;
type View = "pending" | "live" | "other" | "all";
const VIEWS: { id: View; label: string }[] = [
  { id: "pending", label: "ממתינות לאישור" },
  { id: "live", label: "בלוח" },
  { id: "other", label: "נדחו, ירדו או מוסתרות" },
  { id: "all", label: "הכול" },
];
const inView = (v: View, s: ListingState) =>
  v === "all" ? true : v === "pending" ? s === "pending" : v === "live" ? s === "live" : s !== "pending" && s !== "live";

export const ListingsManager = () => {
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editing, setEditing] = useState<PublicListing | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [view, setView] = useState<View>("pending");
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const { toast } = useToast();
  const confirm = useConfirm();
  const [query, setQuery] = useState("");
  const [shownCount, setShownCount] = useState(PAGE);
  useEffect(() => setShownCount(PAGE), [query, view]);

  const counts = useMemo(() => {
    const c: Record<View, number> = { pending: 0, live: 0, other: 0, all: listings.length };
    for (const l of listings) {
      const s = listingState(l);
      if (s === "pending") c.pending++;
      else if (s === "live") c.live++;
      else c.other++;
    }
    return c;
  }, [listings]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return listings.filter(
      (l) =>
        inView(view, listingState(l)) &&
        (!q || [l.title, l.description, l.city].some((v) => (v ?? "").toLowerCase().includes(q)))
    );
  }, [listings, query, view]);
  const shown = filtered.slice(0, shownCount);

  const fetchListings = async () => {
    setIsLoading(true);
    const { data, error } = await fetchAll<PublicListing>((from, to) =>
      supabase.from("listings").select(PUBLIC_COLS).order("created_at", { ascending: false }).order("id").range(from, to) as any
    );
    if (!error) setListings(data);
    setIsLoading(false);
  };

  useEffect(() => {
    fetchListings();
  }, []);

  // tells the owner by email; a failure here never undoes the decision
  const tellOwner = async (id: string) => {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return false;
      const r = await fetch("/api/board/decision", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id }),
      });
      return r.ok;
    } catch {
      return false;
    }
  };

  const decide = async (listing: PublicListing, approve: boolean) => {
    setBusy(listing.id);
    const update = approve
      ? { status: "approved" as const }
      : { status: "rejected" as const, reject_reason: reason.trim().slice(0, 300) || null };
    const { error } = await supabase.from("listings").update(update).eq("id", listing.id);
    if (error) {
      setBusy(null);
      toast({ title: "העדכון נכשל", description: error.message, variant: "destructive" });
      return;
    }
    const mailed = await tellOwner(listing.id);
    setBusy(null);
    setRejecting(null);
    setReason("");
    toast({
      title: approve ? `"${listing.title}" עלתה ללוח` : `"${listing.title}" נדחתה`,
      description: mailed ? "המפרסם קיבל על כך מייל." : "המייל למפרסם לא נשלח. כדאי לעדכן אותו בעצמך.",
      variant: mailed ? undefined : "destructive",
    });
    fetchListings();
  };

  const toggleActive = async (listing: PublicListing) => {
    const { error } = await supabase
      .from("listings")
      .update({ is_active: !listing.is_active })
      .eq("id", listing.id);
    if (error) {
      toast({ title: "עדכון נכשל", description: error.message, variant: "destructive" });
      return;
    }
    setListings((prev) =>
      prev.map((l) => (l.id === listing.id ? { ...l, is_active: !l.is_active } : l))
    );
  };

  const handleDelete = async (listing: PublicListing) => {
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
    fetchListings();
  };

  const openEdit = (listing: PublicListing) => {
    setEditing(listing);
    setEditOpen(true);
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        כל מודעה חדשה, וכל שינוי במודעה, מחכים כאן לאישור שלך. אישור מעלה אותה ללוח ל־60 יום. על כל מודעה חדשה מגיעה הודעה
        בטלגרם. <Link to="/board" className="underline">ללוח המודעות</Link>
      </p>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="סינון מודעות">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            onClick={() => setView(v.id)}
            className={`px-4 py-2 rounded-full text-sm transition-smooth ${
              view === v.id ? "bg-primary text-primary-foreground" : "bg-accent text-muted-foreground hover:text-foreground"
            }`}
          >
            {v.label} ({counts[v.id]})
          </button>
        ))}
      </div>
      <div className="relative">
        <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="חיפוש לפי כותרת, תיאור או עיר" className="pr-9" />
      </div>
      {filtered.length === 0 && (
        <Card className="p-8 text-center text-muted-foreground">
          {view === "pending" && !query ? "אין מודעות שמחכות לאישור." : "אין מודעות כאן."}
        </Card>
      )}
      {shown.map((listing) => {
        const s = listingState(listing);
        const img = imageUrl(listing.image_path);
        return (
          <Card key={listing.id} className="p-4 space-y-3">
            <div className="flex flex-col md:flex-row gap-4">
              <Link to={`/board/${listing.id}`} className="w-full md:w-36 aspect-[4/3] rounded-lg bg-muted overflow-hidden shrink-0">
                {img && <img src={img} alt="" className="w-full h-full object-cover" />}
              </Link>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/board/${listing.id}`} className="font-semibold text-foreground hover:text-primary">{listing.title}</Link>
                  <Badge variant="secondary">{LISTING_CATEGORY_LABELS[listing.category]}</Badge>
                  <Badge className={STATE_CLASS[s]}>{STATE_LABEL[s]}</Badge>
                </div>
                <p className={`text-sm text-muted-foreground whitespace-pre-wrap ${s === "pending" ? "" : "line-clamp-2"}`}>
                  {listing.description}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[listing.price, listing.city, `נשלחה ${fmtDate(listing.updated_at)}`].filter(Boolean).join(" · ")}
                  {s === "live" && ` · בלוח עד ${fmtDate(listing.expires_at)}`}
                  {listing.show_phone ? " · מציגה טלפון" : " · בלי טלפון גלוי"}
                  {s === "rejected" && listing.reject_reason && ` · סיבת הדחייה: ${listing.reject_reason}`}
                </p>
              </div>
              <div className="flex md:flex-col items-stretch gap-2 shrink-0 md:w-40">
                {s === "pending" && rejecting !== listing.id && (
                  <>
                    <Button
                      size="sm"
                      className="gap-1 bg-green-700 hover:bg-green-800 text-white"
                      disabled={busy === listing.id}
                      onClick={() => decide(listing, true)}
                    >
                      {busy === listing.id ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                      אישור ופרסום
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1 text-destructive" onClick={() => { setRejecting(listing.id); setReason(""); }}>
                      <X size={16} />
                      דחייה
                    </Button>
                  </>
                )}
                {(s === "live" || s === "hidden") && (
                  <Button variant="outline" size="sm" className="gap-1" onClick={() => toggleActive(listing)}>
                    {listing.is_active ? <EyeOff size={16} /> : <Eye size={16} />}
                    {listing.is_active ? "הסתר" : "הצג"}
                  </Button>
                )}
                <div className="flex gap-1 md:justify-end">
                  <Button variant="ghost" size="icon" aria-label="עריכה" onClick={() => openEdit(listing)}>
                    <Pencil size={16} />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label="מחיקה" className="text-destructive" onClick={() => handleDelete(listing)}>
                    <Trash2 size={16} />
                  </Button>
                </div>
              </div>
            </div>
            {rejecting === listing.id && (
              <div className="rounded-lg border border-border p-3 space-y-2">
                <label htmlFor={`reason-${listing.id}`} className="text-sm font-medium">סיבת הדחייה (תישלח למפרסם במייל)</label>
                <Input
                  id={`reason-${listing.id}`}
                  value={reason}
                  maxLength={300}
                  placeholder="למשל: חסר תאריך לסדנה"
                  onChange={(e) => setReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button size="sm" variant="destructive" disabled={busy === listing.id} onClick={() => decide(listing, false)}>
                    שליחת דחייה
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setRejecting(null)}>ביטול</Button>
                </div>
              </div>
            )}
          </Card>
        );
      })}
      {filtered.length > shown.length && (
        <div className="flex flex-col items-center gap-1 pt-2">
          <Button variant="outline" onClick={() => setShownCount((n) => n + PAGE)}>להציג עוד</Button>
          <span className="text-xs text-muted-foreground">מוצגות {shown.length} מתוך {filtered.length}</span>
        </div>
      )}

      <ListingFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        listing={editing}
        onSaved={fetchListings}
      />
    </div>
  );
};
