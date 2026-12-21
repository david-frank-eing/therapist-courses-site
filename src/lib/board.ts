import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

// The bulletin board, open to the public since 21/12/2026 (supabase/migrations/20261222000000_board_public_launch.sql).
// A listing waits for the admin's approval, then stays on the board for LISTING_DAYS days and can be renewed.
// The contact columns are never read directly: the phone comes from listing_phone() (only when the owner chose to show
// it), the full contact details from listing_contact() (owner and admin), and the email never reaches the page.

export type Listing = Database["public"]["Tables"]["listings"]["Row"];
export type PublicListing = Omit<Listing, "contact_name" | "contact_phone" | "contact_email" | "notified_at">;

export const BUCKET = "listing-images";
export const LISTING_DAYS = 60;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// every column a page may read (the database refuses the contact columns)
export const PUBLIC_COLS =
  "id,user_id,title,description,category,price,city,image_path,is_active,created_at,updated_at,status,reject_reason,approved_at,expires_at,show_phone";

export const imageUrl = (path: string | null): string | null =>
  path ? supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : null;

export type ListingState = "pending" | "live" | "rejected" | "expired" | "hidden";

export const listingState = (l: Pick<Listing, "status" | "is_active" | "expires_at">, now = Date.now()): ListingState => {
  if (l.status === "pending") return "pending";
  if (l.status === "rejected") return "rejected";
  if (!l.expires_at || Date.parse(l.expires_at) <= now) return "expired";
  return l.is_active ? "live" : "hidden";
};

export const STATE_LABEL: Record<ListingState, string> = {
  pending: "ממתינה לאישור",
  live: "פעילה",
  rejected: "לא אושרה",
  expired: "ירדה מהלוח",
  hidden: "מוסתרת",
};

export const STATE_CLASS: Record<ListingState, string> = {
  pending: "bg-secondary text-secondary-foreground hover:bg-secondary",
  live: "bg-green-100 text-green-900 hover:bg-green-100",
  rejected: "bg-red-100 text-red-900 hover:bg-red-100",
  expired: "bg-muted text-muted-foreground hover:bg-muted",
  hidden: "bg-muted text-muted-foreground hover:bg-muted",
};

// whole days left until expires_at (0 on the last day)
export const daysLeft = (expiresAt: string | null, now = Date.now()) =>
  expiresAt ? Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 864e5)) : 0;

// the owner may renew an approved listing that has ended or ends within 7 days (the same rule as renew_listing())
export const canRenew = (l: Pick<Listing, "status" | "expires_at">, now = Date.now()) =>
  l.status === "approved" && (!l.expires_at || Date.parse(l.expires_at) < now + 7 * 864e5);

export const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "long" }) : "";

// "050-1234567" -> "972501234567" for a wa.me link
export const waNumber = (phone: string) => phone.replace(/[^0-9]/g, "").replace(/^0/, "972");

// the address a sign-in or sign-up returns to after the board: /auth?mode=signup&redirect=/board?new=1
export const authLink = (redirect: string, signup = false) =>
  `/auth?${signup ? "mode=signup&" : ""}redirect=${encodeURIComponent(redirect)}`;

// The page tells the server about a new or changed listing waiting for approval: it sends a Telegram message to the admin.
// Never blocks the owner: a failure is only logged.
export const notifyPending = (id: string) =>
  fetch("/api/board/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  }).catch(() => undefined);

// the database's refusal of a 4th listing in a day, in Hebrew
export const listingErrorHe = (message: string) =>
  /listing_daily_limit/.test(message)
    ? "אפשר לפרסם עד 3 מודעות ביום. נסו שוב מחר."
    : /mime|type/i.test(message)
      ? "אפשר להעלות רק תמונה (JPG, PNG, WEBP או GIF)."
      : /size|large/i.test(message)
        ? "התמונה גדולה מדי. עד 5MB."
        : "השמירה לא הצליחה. נסו שוב בעוד רגע.";
