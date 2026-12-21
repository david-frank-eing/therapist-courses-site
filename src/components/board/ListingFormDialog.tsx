import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { ListingCategory } from "@/integrations/supabase/types";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { LISTING_CATEGORY_OPTIONS } from "@/lib/constants";
import {
  BUCKET,
  LISTING_DAYS,
  MAX_IMAGE_BYTES,
  listingErrorHe,
  notifyPending,
  type PublicListing,
} from "@/lib/board";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Upload } from "lucide-react";

// The form of a listing, new or edited (by its owner or the admin). A new listing, and any change to the content of
// an existing one, waits for the admin's approval: the database decides that (listings_guard), the form only says so.
// The contact details are read through listing_contact() (the page cannot read those columns directly).

const IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/gif";

interface ListingFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listing: PublicListing | null;
  onSaved: () => void;
}

interface FormState {
  title: string;
  description: string;
  category: ListingCategory;
  price: string;
  city: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  show_phone: boolean;
  is_active: boolean;
}

const emptyForm: FormState = {
  title: "",
  description: "",
  category: "clinic_room",
  price: "",
  city: "",
  contact_name: "",
  contact_phone: "",
  contact_email: "",
  show_phone: true,
  is_active: true,
};

export const ListingFormDialog = ({
  open,
  onOpenChange,
  listing,
  onSaved,
}: ListingFormDialogProps) => {
  const { user, profile, isAdmin } = useAuth();
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [file, setFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [contactLoading, setContactLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    if (!listing) {
      setForm({
        ...emptyForm,
        contact_name: profile?.full_name ?? "",
        contact_email: user?.email ?? "",
      });
      return;
    }
    setForm({
      ...emptyForm,
      title: listing.title ?? "",
      description: listing.description ?? "",
      category: listing.category,
      price: listing.price ?? "",
      city: listing.city ?? "",
      show_phone: listing.show_phone,
      is_active: listing.is_active,
    });
    let cancelled = false;
    setContactLoading(true);
    supabase.rpc("listing_contact", { p_id: listing.id }).then(({ data }) => {
      if (cancelled) return;
      const c = Array.isArray(data) ? data[0] : null;
      if (c) {
        setForm((f) => ({
          ...f,
          contact_name: c.contact_name ?? "",
          contact_phone: c.contact_phone ?? "",
          contact_email: c.contact_email ?? "",
        }));
      }
      setContactLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open, listing, user, profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast({ title: "יש להתחבר כדי לפרסם", variant: "destructive" });
      return;
    }
    if (!form.title.trim() || !form.description.trim()) {
      toast({ title: "חסרים פרטים", description: "כותרת ותיאור הם שדות חובה", variant: "destructive" });
      return;
    }
    if (form.show_phone && form.contact_phone.replace(/\D/g, "").length < 9) {
      toast({ title: "חסר טלפון", description: "כדי להציג טלפון במודעה צריך לכתוב מספר תקין.", variant: "destructive" });
      return;
    }
    if (file && file.size > MAX_IMAGE_BYTES) {
      toast({ title: "התמונה גדולה מדי", description: "עד 5MB לתמונה.", variant: "destructive" });
      return;
    }
    if (file && !IMAGE_TYPES.split(",").includes(file.type)) {
      toast({ title: "סוג קובץ לא נתמך", description: "אפשר להעלות תמונה מסוג JPG, PNG, WEBP או GIF.", variant: "destructive" });
      return;
    }

    setIsSaving(true);

    let image_path = listing?.image_path ?? null;
    const oldPath = listing?.image_path ?? null;

    if (file) {
      const ext = file.name.includes(".") ? file.name.split(".").pop() : "";
      const path = `${user.id}/${crypto.randomUUID()}${ext ? "." + ext : ""}`;
      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { upsert: false, contentType: file.type });
      if (uploadError) {
        setIsSaving(false);
        toast({ title: "העלאת התמונה נכשלה", description: listingErrorHe(uploadError.message), variant: "destructive" });
        return;
      }
      image_path = path;
    }

    const content = {
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category,
      price: form.price.trim() || null,
      city: form.city.trim() || null,
      image_path,
      contact_name: form.contact_name.trim() || null,
      contact_phone: form.contact_phone.trim() || null,
      contact_email: form.contact_email.trim() || null,
      show_phone: form.show_phone,
      is_active: form.is_active,
    };

    let savedId: string | null = null;
    let error: { message: string } | null = null;
    if (listing) {
      ({ error } = await supabase.from("listings").update(content).eq("id", listing.id));
      savedId = listing.id;
    } else {
      const res = await supabase.from("listings").insert({ ...content, user_id: user.id, ...(isAdmin ? { status: "approved" as const } : {}) }).select("id").single();
      error = res.error;
      savedId = res.data?.id ?? null;
    }

    if (error) {
      setIsSaving(false);
      if (file && image_path && image_path !== oldPath) await supabase.storage.from(BUCKET).remove([image_path]);
      toast({ title: "השמירה לא הצליחה", description: listingErrorHe(error.message), variant: "destructive" });
      return;
    }

    if (file && oldPath && oldPath !== image_path) {
      await supabase.storage.from(BUCKET).remove([oldPath]);
    }

    // the admin's own edits do not wait for approval; everyone else's do, and the admin hears about it
    if (savedId && !isAdmin) notifyPending(savedId);

    setIsSaving(false);
    toast(
      isAdmin
        ? { title: listing ? "המודעה עודכנה" : "המודעה נשמרה" }
        : {
            title: "המודעה נשלחה לאישור",
            description: "נעבור עליה ונעלה אותה ללוח, בדרך כלל תוך יום. אפשר לראות אותה ב\"המודעות שלי\".",
          }
    );
    onOpenChange(false);
    onSaved();
  };

  const editingApproved = !!listing && listing.status === "approved" && !isAdmin;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle>{listing ? "עריכת מודעה" : "מודעה חדשה"}</DialogTitle>
          <DialogDescription>
            {editingApproved
              ? "שינוי בתוכן המודעה מחזיר אותה לאישור, ובינתיים היא לא תופיע בלוח."
              : `הפרסום בחינם. המודעה עולה ללוח אחרי בדיקה קצרה, ונשארת בו ${LISTING_DAYS} יום. אפשר לחדש אותה אחר כך.`}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="l_title">כותרת *</Label>
            <Input
              id="l_title"
              maxLength={100}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="l_description">תיאור *</Label>
            <Textarea
              id="l_description"
              rows={4}
              maxLength={2000}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>קטגוריה</Label>
              <Select
                value={form.category}
                onValueChange={(v) => setForm({ ...form, category: v as ListingCategory })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LISTING_CATEGORY_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="l_city">עיר / מיקום</Label>
              <Input
                id="l_city"
                maxLength={60}
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="l_price">מחיר</Label>
            <Input
              id="l_price"
              maxLength={60}
              placeholder='לדוגמה: "1,500 ₪ לחודש" או "לתיאום"'
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="l_image">תמונה (לא חובה, עד 5MB)</Label>
            <Input
              id="l_image"
              type="file"
              accept={IMAGE_TYPES}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            {listing?.image_path && !file && (
              <p className="text-sm text-muted-foreground flex items-center gap-1">
                <Upload size={14} /> קיימת תמונה (העלה חדשה כדי להחליף)
              </p>
            )}
          </div>

          <fieldset className="rounded-lg border border-border p-3 space-y-3" disabled={contactLoading}>
            <legend className="text-sm font-medium px-1">פרטי קשר</legend>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="l_cname">שם</Label>
                <Input
                  id="l_cname"
                  maxLength={80}
                  value={form.contact_name}
                  onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="l_cphone">טלפון / וואטסאפ</Label>
                <Input
                  id="l_cphone"
                  type="tel"
                  dir="ltr"
                  maxLength={20}
                  value={form.contact_phone}
                  onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                />
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Checkbox
                id="l_showphone"
                checked={form.show_phone}
                onCheckedChange={(v) => setForm({ ...form, show_phone: v === true })}
                className="mt-1"
              />
              <div>
                <Label htmlFor="l_showphone" className="font-medium">להציג את הטלפון לכולם</Label>
                <p className="text-sm text-muted-foreground">
                  כל מי שרואה את המודעה יוכל לשלוח לך וואטסאפ או להתקשר, גם בלי להירשם. בלי הסימון, אפשר לפנות אליך רק
                  דרך טופס הודעה.
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="l_cemail">אימייל</Label>
              <Input
                id="l_cemail"
                type="email"
                dir="ltr"
                maxLength={120}
                value={form.contact_email}
                onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
              />
              <p className="text-sm text-muted-foreground">
                המייל לא מוצג באתר. הודעות מטופס הפנייה במודעה יגיעו אליו. בלי מייל כאן, הן יגיעו למייל של החשבון.
              </p>
            </div>
          </fieldset>

          {listing && (
            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <Label htmlFor="l_active">מודעה פעילה</Label>
                <p className="text-sm text-muted-foreground">כבה כדי להסתיר מהלוח</p>
              </div>
              <Switch
                id="l_active"
                checked={form.is_active}
                onCheckedChange={(v) => setForm({ ...form, is_active: v })}
              />
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            בשליחת המודעה אתם מאשרים את{" "}
            <a href="/terms#board" target="_blank" rel="noopener" className="underline">כללי הפרסום בלוח</a>.
          </p>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              ביטול
            </Button>
            <Button type="submit" disabled={isSaving || contactLoading}>
              {isSaving && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
              {listing ? "שמירה" : isAdmin ? "פרסום" : "שליחה לאישור"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
