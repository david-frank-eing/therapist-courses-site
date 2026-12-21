import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/components/ConfirmDialog";
import { BoardLayout } from "@/components/board/BoardLayout";
import { ListingFormDialog } from "@/components/board/ListingFormDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  BUCKET,
  LISTING_DAYS,
  PUBLIC_COLS,
  STATE_CLASS,
  STATE_LABEL,
  authLink,
  canRenew,
  daysLeft,
  fmtDate,
  imageUrl,
  listingState,
  type PublicListing,
} from "@/lib/board";
import { ImageIcon, Loader2, Plus } from "lucide-react";

// "/board/mine": the signed-in person's own listings, in every state (waiting for approval, live, not approved,
// ended), with edit, renew and delete.

const MyListings = () => {
  const { user, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const confirm = useConfirm();
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editing, setEditing] = useState<PublicListing | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const fetchMine = async () => {
    if (!user) return;
    setIsLoading(true);
    const { data } = await supabase
      .from("listings")
      .select(PUBLIC_COLS)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    setListings((data as PublicListing[]) ?? []);
    setIsLoading(false);
  };

  useEffect(() => {
    if (user) fetchMine();
    else if (!authLoading) setIsLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, authLoading]);

  const renew = async (l: PublicListing) => {
    const { data, error } = await supabase.rpc("renew_listing", { p_id: l.id });
    if (error || !data) {
      toast({ title: "החידוש לא הצליח", description: "נסו שוב בעוד רגע.", variant: "destructive" });
      return;
    }
    toast({ title: "המודעה חודשה", description: `היא בלוח עד ${fmtDate(data)}.` });
    fetchMine();
  };

  const remove = async (l: PublicListing) => {
    if (!(await confirm({ title: `למחוק את המודעה "${l.title}"?`, danger: true }))) return;
    const { error } = await supabase.from("listings").delete().eq("id", l.id);
    if (error) {
      toast({ title: "מחיקה נכשלה", description: error.message, variant: "destructive" });
      return;
    }
    if (l.image_path) await supabase.storage.from(BUCKET).remove([l.image_path]);
    toast({ title: "המודעה נמחקה" });
    fetchMine();
  };

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const note = (l: PublicListing) => {
    const s = listingState(l);
    if (s === "pending") return "מחכה לאישור. נעדכן במייל כשהיא תעלה ללוח.";
    if (s === "rejected") return l.reject_reason ? `הסיבה: ${l.reject_reason}. אפשר לתקן ולשלוח שוב.` : "אפשר לתקן ולשלוח שוב.";
    if (s === "expired") return `עברו ${LISTING_DAYS} יום. אפשר לחדש בלחיצה.`;
    if (s === "hidden") return "הסתרת את המודעה, והיא לא מופיעה בלוח.";
    return `בלוח עד ${fmtDate(l.expires_at)} (עוד ${daysLeft(l.expires_at)} יום).`;
  };

  return (
    <BoardLayout>
      <main className="container flex-1 py-8 md:py-12 max-w-4xl">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-3xl font-bold text-foreground mb-1">המודעות שלי</h1>
            <p className="text-muted-foreground">כאן רואים מה מחכה לאישור, מה פעיל ומתי כל מודעה יורדת.</p>
          </div>
          {user && (
            <Button variant="cta" className="gap-1" onClick={openNew}>
              <Plus size={18} />
              מודעה חדשה
            </Button>
          )}
        </div>

        {authLoading || isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : !user ? (
          <Card className="p-8 text-center space-y-4">
            <p className="text-muted-foreground">כדי לראות את המודעות שלך צריך להתחבר.</p>
            <Button asChild>
              <Link to={authLink("/board/mine")}>התחברות</Link>
            </Button>
          </Card>
        ) : listings.length === 0 ? (
          <Card className="p-8 text-center space-y-4">
            <p className="text-muted-foreground">עדיין לא פרסמת מודעות.</p>
            <Button variant="cta" onClick={openNew}>פרסם מודעה</Button>
          </Card>
        ) : (
          <div className="space-y-3">
            {listings.map((l) => {
              const s = listingState(l);
              const img = imageUrl(l.image_path);
              return (
                <Card key={l.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                  <Link to={`/board/${l.id}`} className="w-24 h-16 rounded-lg bg-muted overflow-hidden shrink-0 flex items-center justify-center">
                    {img ? <img src={img} alt="" className="w-full h-full object-cover" /> : <ImageIcon size={20} className="text-muted-foreground" />}
                  </Link>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/board/${l.id}`} className="font-semibold text-foreground hover:text-primary">{l.title}</Link>
                      <Badge className={STATE_CLASS[s]}>{STATE_LABEL[s]}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">{note(l)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {canRenew(l) && (
                      <Button size="sm" onClick={() => renew(l)}>חידוש ל־{LISTING_DAYS} יום</Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditing(l);
                        setFormOpen(true);
                      }}
                    >
                      {s === "rejected" ? "תיקון ושליחה" : "עריכה"}
                    </Button>
                    <Button size="sm" variant="outline" className="text-destructive" onClick={() => remove(l)}>מחיקה</Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </main>

      <ListingFormDialog open={formOpen} onOpenChange={setFormOpen} listing={editing} onSaved={fetchMine} />
    </BoardLayout>
  );
};

export default MyListings;
