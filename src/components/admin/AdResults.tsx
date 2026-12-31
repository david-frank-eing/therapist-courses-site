import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/components/ConfirmDialog";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Copy, Loader2, RotateCcw, Save, Star, Trash2 } from "lucide-react";

// "מה עבד" (K66, K67): which page and which ad brought details. Visits come from page_views, leads from `leads`,
// both added up by the database function admin_ad_stats (admins only, no personal data leaves it). The ad name is
// the ?src= tag of the link, so the link builder below makes the links.

interface StatRow { ad_page: string; ad_tag: string; visit_count: number; lead_count: number }
interface Result { key: string; page: string; tag?: string; visits: number; leads: number }

const PAGE_LABEL: Record<string, string> = {
  join: "לצאת מהצל (/join)",
  start: "ישר ולעניין (/start)",
  ws: "דף הסדנה (/workshop)",
  welcome: "דף הנחיתה (/welcome)",
};
// under this many visits a percentage is mostly luck, so it is not crowned
const ENOUGH_VISITS = 100;
const PERIODS: { days: number | null; label: string }[] = [
  { days: 7, label: "7 ימים" },
  { days: 30, label: "30 ימים" },
  { days: null, label: "הכול" },
];

// null when there is nothing honest to show: no visits, or more leads than counted visits (leads from before counting)
const rate = (r: Result) => (r.visits > 0 && r.leads <= r.visits ? r.leads / r.visits : null);

const ResultsTable = ({ title, rows, withTag, notes }: { title: string; rows: Result[]; withTag?: boolean; notes?: Record<string, string> }) => {
  const sorted = [...rows].sort((a, b) =>
    Number(b.visits >= ENOUGH_VISITS) - Number(a.visits >= ENOUGH_VISITS) || (rate(b) ?? -1) - (rate(a) ?? -1) || b.visits - a.visits);
  const top = Math.max(0, ...sorted.map((r) => rate(r) ?? 0));
  const winner = sorted.find((r) => r.visits >= ENOUGH_VISITS && r.leads > 0)?.key;

  return (
    <Card className="p-4 mb-4">
      <h3 className="font-bold text-foreground mb-3">{title}</h3>
      {/* on a phone every row is a small block, from 640px it is a regular table */}
      <div>
        <table className="block sm:table w-full text-sm">
          <thead className="hidden sm:table-header-group">
            <tr className="text-muted-foreground border-b border-border">
              <th className="text-right font-medium py-2 pe-3">דף</th>
              {withTag && <th className="text-right font-medium py-2 pe-3">פרסום</th>}
              <th className="text-right font-medium py-2 pe-3">כניסות</th>
              <th className="text-right font-medium py-2 pe-3">פניות</th>
              <th className="text-right font-medium py-2 w-2/5">אחוז שהשאירו פרטים</th>
            </tr>
          </thead>
          <tbody className="block sm:table-row-group">
            {sorted.map((r) => {
              const p = rate(r);
              return (
                <tr key={r.key} className="flex flex-wrap items-baseline gap-x-3 py-2 sm:table-row sm:py-0 border-b border-border last:border-0">
                  <td className="font-medium sm:font-normal sm:py-2.5 sm:pe-3 sm:whitespace-nowrap">{PAGE_LABEL[r.page] ?? r.page}</td>
                  {withTag && <td className="sm:py-2.5 sm:pe-3">{r.tag ? <><bdi dir="ltr">{r.tag}</bdi>{notes?.[r.key] && <span className="block text-xs text-muted-foreground">{notes[r.key]}</span>}</> : <span className="text-muted-foreground">בלי שם</span>}</td>}
                  <td className="order-1 tabular-nums sm:py-2.5 sm:pe-3">{r.visits}<span className="sm:hidden"> כניסות</span></td>
                  <td className="order-1 tabular-nums sm:py-2.5 sm:pe-3">{r.leads}<span className="sm:hidden"> פניות</span></td>
                  <td className="order-2 w-full pt-1 sm:w-auto sm:py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-3 flex-1 min-w-[60px] rounded-full bg-secondary overflow-hidden">
                        <div className={`h-full rounded-full ${r.key === winner ? "bg-primary" : "bg-primary/50"}`} style={{ width: `${p && top ? (p / top) * 100 : 0}%` }} />
                      </div>
                      <b className="tabular-nums w-12 text-left">{p === null ? "-" : `${Math.round(p * 100)}%`}</b>
                      {r.key === winner
                        ? <Star size={16} className="text-primary fill-primary shrink-0" aria-label="מוביל" />
                        : <span className="w-4 shrink-0" />}
                    </div>
                    {r.visits < ENOUGH_VISITS && <div className="text-xs text-muted-foreground">עוד מוקדם לשפוט ({r.visits} מתוך {ENOUGH_VISITS} כניסות)</div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
};

// the address of each page that gets a ?src= tag ("ws" is counted under a short name, the page is /workshop)
const PAGE_PATH: Record<string, string> = { join: "join", start: "start", ws: "workshop", welcome: "welcome" };

interface SavedLink { id: string; page: string; tag: string; note: string; created_at: string }

// a Netlify preview address starts with the deploy id; links to share must point at the live site
const liveSite = () => window.location.origin.replace(/\/\/[0-9a-f]{24}--/, "//");
const linkFor = (page: string, tag: string) => `${liveSite()}/${PAGE_PATH[page] ?? page}${tag ? `?src=${tag}` : ""}`;

const copyText = async (text: string, toast: ReturnType<typeof useToast>["toast"]) => {
  try {
    await navigator.clipboard.writeText(text);
    toast({ title: "הקישור הועתק" });
  } catch {
    toast({ title: "ההעתקה לא הצליחה", description: "אפשר לסמן את הקישור ולהעתיק ידנית.", variant: "destructive" });
  }
};

// K67: make a link for a new publication, and keep a list of the links made, each with a few words on what it is
const LinkBuilder = ({ stats, saved, onSaved }: {
  stats: Result[]; saved: SavedLink[] | null | "missing"; onSaved: () => void;
}) => {
  const { toast } = useToast();
  const confirm = useConfirm();
  const [page, setPage] = useState("join");
  const [tag, setTag] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const link = linkFor(page, tag);
  const list = Array.isArray(saved) ? saved : [];
  const exists = list.some((l) => l.page === page && l.tag === tag);

  const save = async () => {
    if (!tag) return toast({ title: "צריך שם לפרסום", description: "למשל fb1. בלי שם אי אפשר לדעת מאיפה הגיעו.", variant: "destructive" });
    setSaving(true);
    const { error } = await (supabase as any).from("ad_links")
      .upsert({ page, tag, note: note.trim().slice(0, 120) }, { onConflict: "page,tag" });
    setSaving(false);
    if (error) return toast({ title: "הקישור לא נשמר", description: error.message, variant: "destructive" });
    toast({ title: exists ? "התיאור עודכן" : "הקישור נשמר ברשימה" });
    await copyText(link, toast);
    setTag("");
    setNote("");
    onSaved();
  };

  const remove = async (l: SavedLink) => {
    if (!(await confirm({ title: `להוריד את ${l.tag} מהרשימה?`, text: "רק מהרשימה. הכניסות והפניות שהגיעו דרכו נשארות בטבלאות למעלה, והקישור ממשיך לעבוד." }))) return;
    const { error } = await (supabase as any).from("ad_links").delete().eq("id", l.id);
    if (error) return toast({ title: "ההסרה לא הצליחה", description: error.message, variant: "destructive" });
    onSaved();
  };

  const countFor = (l: SavedLink) => stats.find((r) => r.page === l.page && r.tag === l.tag);

  return (
    <Card className="p-4 mb-4" data-area="K67">
      <h3 className="font-bold text-foreground mb-1">קישור לפרסום חדש</h3>
      <p className="text-sm text-muted-foreground mb-3">תנו לכל פרסום שם משלו, למשל fb1 או wa-group2. אותיות באנגלית, מספרים ומקף.</p>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {Object.entries(PAGE_LABEL).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setPage(id)}
            aria-pressed={page === id}
            className={`rounded-full px-4 py-1.5 text-sm border transition-smooth ${page === id ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border hover:bg-secondary"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mb-3">
        <Input
          className="max-w-[12rem]" dir="ltr" aria-label="שם הפרסום" placeholder="למשל: fb1" maxLength={20} value={tag}
          onChange={(e) => setTag(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
        />
        <Input
          className="flex-1 min-w-[12rem]" aria-label="מה זה הפרסום" placeholder="מה זה? למשל: פוסט הסדנה בפייסבוק" maxLength={120} value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <code dir="ltr" className="rounded-lg bg-secondary px-3 py-2 text-sm break-all select-all">{link}</code>
        {saved !== "missing" && (
          <Button type="button" onClick={save} disabled={saving} className="gap-1.5">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}{exists ? "עדכון והעתקה" : "שמירה ברשימה והעתקה"}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={() => copyText(link, toast)} className="gap-1.5"><Copy size={14} />העתקה בלבד</Button>
      </div>

      <div className="mt-6 border-t border-border pt-4">
        <h4 className="font-bold text-foreground mb-1">הקישורים שלי</h4>
        {saved === "missing" ? (
          <p className="text-sm text-muted-foreground">
            כדי לשמור קישורים צריך להריץ פעם אחת ב-Supabase את הקובץ <bdi dir="ltr">20261231000000_ad_links.sql</bdi>. עד אז אפשר להעתיק בלי לשמור.
          </p>
        ) : saved === null ? (
          <div className="py-4 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
        ) : list.length === 0 ? (
          <p className="text-sm text-muted-foreground">עוד אין קישורים שמורים. קישור שתשמרו כאן יישאר ברשימה, עם התיאור שכתבתם.</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground mb-2">המספרים לפי התקופה שבחרתם למעלה.</p>
            <ul className="divide-y divide-border">
              {list.map((l) => {
                const c = countFor(l);
                const url = linkFor(l.page, l.tag);
                return (
                  <li key={l.id} className="py-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <div className="flex-1 min-w-[12rem]">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <b dir="ltr" className="text-foreground">{l.tag}</b>
                        <span className="text-sm text-foreground">{l.note || <span className="text-muted-foreground">בלי תיאור</span>}</span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {PAGE_LABEL[l.page] ?? l.page} · נשמר {new Date(l.created_at).toLocaleDateString("he-IL")} · {c ? `${c.visits} כניסות, ${c.leads} פניות` : "אין עדיין כניסות"}
                      </div>
                    </div>
                    <Button type="button" size="sm" variant="outline" className="gap-1.5 min-h-[44px]" onClick={() => copyText(url, toast)} aria-label={`העתקת הקישור ${l.tag}`}>
                      <Copy size={14} />העתקה
                    </Button>
                    <Button type="button" size="sm" variant="ghost" className="min-h-[44px] text-muted-foreground" onClick={() => remove(l)} aria-label={`הסרת ${l.tag} מהרשימה`}>
                      <Trash2 size={16} />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Card>
  );
};

export const AdResults = () => {
  const [days, setDays] = useState<number | null>(30);
  const [rows, setRows] = useState<StatRow[] | null>(null);
  const [error, setError] = useState("");
  const { toast } = useToast();
  const confirm = useConfirm();
  // the moment a reset left behind. undefined = the reset SQL was not run yet, so the button is not offered
  const [from, setFrom] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    (supabase as any).rpc("admin_ad_stats_from").then(({ data, error }: any) => setFrom(error ? undefined : data ?? null));
  }, []);

  const [version, setVersion] = useState(0); // a saved reset reloads the numbers
  // the saved links (K67). "missing" = the table was not created yet, so the screen says which file to run
  const [saved, setSaved] = useState<SavedLink[] | null | "missing">(null);
  const loadSaved = () => {
    (supabase as any).from("ad_links").select("id, page, tag, note, created_at").order("created_at", { ascending: false })
      .then(({ data, error }: any) => setSaved(error ? (["42P01", "PGRST205"].includes(error.code) ? "missing" : []) : (data ?? [])));
  };
  useEffect(loadSaved, []);

  const reset = async (on: boolean) => {
    if (on && !(await confirm({ title: "להתחיל לספור מעכשיו?", text: "המסך יתחיל מאפס. שום דבר לא נמחק, והפניות נשארות ברשימה. אפשר לבטל את האיפוס." }))) return;
    const { data, error } = await (supabase as any).rpc("admin_ad_stats_reset", { p_on: on });
    if (error) return toast({ title: "האיפוס לא נשמר", description: error.message, variant: "destructive" });
    setFrom(data ?? null);
    setVersion((v) => v + 1);
  };

  useEffect(() => {
    let live = true;
    setRows(null);
    setError("");
    (supabase as any).rpc("admin_ad_stats", { p_days: days }).then(({ data, error }: any) => {
      if (!live) return;
      if (error) setError(error.message);
      setRows(data ?? []);
    });
    return () => { live = false; };
  }, [days, version]);

  const byAd: Result[] = (rows ?? []).map((r) => ({
    key: `${r.ad_page}|${r.ad_tag}`, page: r.ad_page, tag: r.ad_tag, visits: Number(r.visit_count), leads: Number(r.lead_count),
  }));
  const byPage: Result[] = Object.values(byAd.reduce<Record<string, Result>>((acc, r) => {
    const p = (acc[r.page] ??= { key: r.page, page: r.page, visits: 0, leads: 0 });
    p.visits += r.visits;
    p.leads += r.leads;
    return acc;
  }, {}));

  return (
    <div data-area="K66">
      <p className="text-muted-foreground mb-4">
        איזה דף ואיזה פרסום הביאו יותר פרטים. האחוז חשוב יותר ממספר הפניות. פניות שסימנתם "לא רלוונטי" (למשל בדיקות) לא נספרות, וגם לא פניות מחלון הסדנה.
      </p>
      <div className="flex flex-wrap gap-2 mb-4">
        {PERIODS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setDays(p.days)}
            aria-pressed={days === p.days}
            className={`rounded-full px-4 py-1.5 text-sm border transition-smooth ${days === p.days ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border hover:bg-secondary"}`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {from !== undefined && (
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => reset(true)}><RotateCcw size={14} />איפוס: לספור מעכשיו</Button>
          {from && (
            <>
              <span className="text-sm text-foreground">נספר רק מה שהגיע מאז <b>{new Date(from).toLocaleString("he-IL", { dateStyle: "medium", timeStyle: "short" })}</b></span>
              <button type="button" className="text-sm underline text-muted-foreground" onClick={() => reset(false)}>לבטל את האיפוס</button>
            </>
          )}
        </div>
      )}

      {rows === null ? (
        <div className="py-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
      ) : error ? (
        <Card className="p-6 mb-4 text-center text-muted-foreground">
          הנתונים לא נטענו. אם זו הפעם הראשונה, צריך להריץ ב-Supabase את הקובץ <bdi dir="ltr">20261201010000_ad_stats.sql</bdi>.
          <div className="text-xs mt-2" dir="ltr">{error}</div>
        </Card>
      ) : byAd.length === 0 ? (
        <Card className="p-8 mb-4 text-center text-muted-foreground">אין עדיין כניסות או פניות בתקופה הזאת.</Card>
      ) : (
        <>
          <ResultsTable title="לפי דף" rows={byPage} />
          <ResultsTable title="לפי פרסום" rows={byAd} withTag notes={Object.fromEntries((Array.isArray(saved) ? saved : []).filter((l) => l.note).map((l) => [`${l.page}|${l.tag}`, l.note]))} />
        </>
      )}

      <LinkBuilder stats={byAd} saved={saved} onSaved={loadSaved} />
    </div>
  );
};
