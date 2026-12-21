import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { ListingCategory } from "@/integrations/supabase/types";
import { useAuth } from "@/contexts/AuthContext";
import { BoardLayout } from "@/components/board/BoardLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListingFormDialog } from "@/components/board/ListingFormDialog";
import { LISTING_CATEGORY_OPTIONS, LISTING_CATEGORY_LABELS } from "@/lib/constants";
import { Loader2, MapPin, Tag, ImageIcon, Search } from "lucide-react";
import { fetchAll } from "@/lib/fetchAll";
import { PUBLIC_COLS, imageUrl, authLink, type PublicListing } from "@/lib/board";

// "/board": the public bulletin board (open to everyone since 21/12/2026, see App.tsx). Only approved listings that
// have not ended are shown; the database keeps the rest from visitors anyway.

const PAGE = 24;

const Board = () => {
  const { user, isLoading: authLoading } = useAuth();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [category, setCategory] = useState<ListingCategory | "all">("all");
  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);

  const fetchListings = async () => {
    setIsLoading(true);
    const now = new Date().toISOString();
    // past 1000 listings a single request is cut off, so read in pages
    const { data, error } = await fetchAll<PublicListing>((from, to) =>
      supabase.from("listings").select(PUBLIC_COLS).eq("is_active", true).eq("status", "approved").gt("expires_at", now)
        .order("created_at", { ascending: false }).order("id").range(from, to) as any
    );
    if (!error) setListings(data);
    setIsLoading(false);
  };

  useEffect(() => {
    fetchListings();
  }, []);

  // "/board?new=1" (the header's "פרסם מודעה", and the way back from signing up) opens the form
  useEffect(() => {
    if (params.get("new") !== "1" || authLoading) return;
    if (!user) {
      navigate(authLink("/board?new=1", true), { replace: true });
      return;
    }
    setFormOpen(true);
    const next = new URLSearchParams(params);
    next.delete("new");
    setParams(next, { replace: true });
  }, [params, user, authLoading, setParams, navigate]);

  const q = query.trim().toLowerCase();
  const filtered = listings.filter(
    (l) =>
      (category === "all" || l.category === category) &&
      (!q || [l.title, l.description, l.city].some((v) => (v ?? "").toLowerCase().includes(q)))
  );

  // drawn 24 at a time (each card has a picture); a category or a search narrows it first
  const [shownCount, setShownCount] = useState(PAGE);
  useEffect(() => setShownCount(PAGE), [category, query]);
  const shown = filtered.slice(0, shownCount);

  return (
    <BoardLayout>
      <main className="container flex-1 py-8 md:py-12">
        <section
          aria-label="על הכול בידיים"
          className="bg-card rounded-2xl shadow-card px-5 py-4 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-foreground leading-relaxed">
            <b className="text-primary">הכול בידיים</b> · קהילה וכלים למטפלים שבונים קליניקה: שיווק, סדר בעסק ומפגשים
            מקצועיים. הלוח הוא חלק ממנה.
          </p>
          <Button variant="outline" asChild className="shrink-0">
            <Link to="/join">לפרטים</Link>
          </Button>
        </section>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div className="max-w-2xl">
            <h1 className="text-3xl md:text-4xl font-bold text-foreground mb-2">לוח מודעות</h1>
            <p className="text-muted-foreground text-lg">
              השכרת חדרים, דרושים, סדנאות וציוד, לקהילת המטפלים. הפרסום בחינם, וכל מודעה עוברת בדיקה קצרה לפני שהיא עולה.
            </p>
          </div>
          <div className="relative w-full md:w-72">
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="חיפוש, למשל: חדר בתל אביב"
              aria-label="חיפוש מודעות"
              className="pr-9 bg-card"
            />
          </div>
        </div>

        {/* Category filter */}
        <div className="flex flex-wrap gap-2 mb-8">
          <button
            onClick={() => setCategory("all")}
            className={`px-4 py-2 rounded-full text-sm transition-smooth ${
              category === "all"
                ? "bg-primary text-primary-foreground"
                : "bg-accent text-muted-foreground hover:text-foreground"
            }`}
          >
            הכל
          </button>
          {LISTING_CATEGORY_OPTIONS.map((o) => (
            <button
              key={o.value}
              onClick={() => setCategory(o.value)}
              className={`px-4 py-2 rounded-full text-sm transition-smooth ${
                category === o.value
                  ? "bg-primary text-primary-foreground"
                  : "bg-accent text-muted-foreground hover:text-foreground"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 space-y-4">
            <p className="text-muted-foreground text-lg">
              {listings.length === 0
                ? "עדיין אין מודעות. אפשר להיות הראשונים לפרסם!"
                : q
                  ? "לא מצאנו מודעות שמתאימות לחיפוש"
                  : "אין מודעות בקטגוריה זו"}
            </p>
            {listings.length === 0 && (
              <Button variant="cta" onClick={() => (user ? setFormOpen(true) : navigate(authLink("/board?new=1", true)))}>
                פרסם מודעה
              </Button>
            )}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {shown.map((listing) => {
              const img = imageUrl(listing.image_path);
              return (
                <Link key={listing.id} to={`/board/${listing.id}`}>
                  <Card className="overflow-hidden h-full hover:shadow-md transition-smooth flex flex-col">
                    <div className="aspect-video bg-muted flex items-center justify-center overflow-hidden">
                      {img ? (
                        <img
                          src={img}
                          alt={listing.title}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <ImageIcon className="text-muted-foreground" size={32} />
                      )}
                    </div>
                    <div className="p-4 flex flex-col gap-2 flex-1">
                      <Badge variant="secondary" className="w-fit">
                        {LISTING_CATEGORY_LABELS[listing.category]}
                      </Badge>
                      <h3 className="font-semibold text-foreground line-clamp-1">
                        {listing.title}
                      </h3>
                      <p className="text-sm text-muted-foreground line-clamp-2 flex-1">
                        {listing.description}
                      </p>
                      <div className="flex items-center gap-3 text-sm text-muted-foreground pt-1">
                        {listing.price && (
                          <span className="flex items-center gap-1">
                            <Tag size={14} />
                            {listing.price}
                          </span>
                        )}
                        {listing.city && (
                          <span className="flex items-center gap-1">
                            <MapPin size={14} />
                            {listing.city}
                          </span>
                        )}
                      </div>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
        {!isLoading && filtered.length > shown.length && (
          <div className="flex flex-col items-center gap-1 pt-6">
            <Button variant="outline" onClick={() => setShownCount((n) => n + PAGE)}>להציג עוד מודעות</Button>
            <span className="text-xs text-muted-foreground">מוצגות {shown.length} מתוך {filtered.length}</span>
          </div>
        )}
      </main>

      <ListingFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        listing={null}
        onSaved={() => navigate("/board/mine")}
      />
    </BoardLayout>
  );
};

export default Board;
