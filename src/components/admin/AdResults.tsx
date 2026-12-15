import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/components/ConfirmDialog";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Copy, Loader2, RotateCcw, Star } from "lucide-react";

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

const ResultsTable = ({ title, rows, withTag }: { title: string; rows: Result[]; withTag?: boolean }) => {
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
                  {withTag && <td className="sm:py-2.5 sm:pe-3">{r.tag ? <bdi dir="ltr">{r.tag}</bdi> : <span className="text-muted-foreground">בלי שם</span>}</td>}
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

const LinkBuilder = () => {
  const { toast } = useToast();
  const [page, setPage] = useState("join");
  const [tag, setTag] = useState("");
  // a Netlify preview address starts with the deploy id; links to share must point at the live site
  const site = window.location.origin.replace(/\/\/[0-9a-f]{24}--/, "//");
  const link = `${site}/${page}${tag ? `?src=${tag}` : ""}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: "הקישור הועתק" });
    } catch {
      toast({ title: "ההעתקה לא הצליחה", description: "אפשר לסמן את הקישור ולהעתיק ידנית.", variant: "destructive" });
    }
  };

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
      <Input
        className="max-w-xs mb-3" dir="ltr" aria-label="שם הפרסום" placeholder="למשל: fb1" maxLength={20} value={tag}
        onChange={(e) => setTag(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
      />
      <div className="flex flex-wrap items-center gap-2">
        <code dir="ltr" className="rounded-lg bg-secondary px-3 py-2 text-sm break-all select-all">{link}</code>
        <Button type="button" onClick={copy} className="gap-1.5"><Copy size={14} />העתקה</Button>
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
          <ResultsTable title="לפי פרסום" rows={byAd} withTag />
        </>
      )}

      <LinkBuilder />
    </div>
  );
};
