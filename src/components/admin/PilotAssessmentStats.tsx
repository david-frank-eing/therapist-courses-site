import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCw } from "lucide-react";

// Admin tab "מדד הקליניקה": aggregate statistics of the pilot (/pilot/assessment). Counts and averages only; the server
// (netlify/functions/pilot-assessment-stats.mjs) checks that the caller is the admin and hides small groups.

type Cell = number | null;
interface Stats {
  completions: number; starts: number; detailed: boolean; minTotal: number;
  mail: { sent: number; failed: number; testMode: number };
  overall?: { measured: number; notMeasured: Cell; mean: number | null; tier?: string };
  domains?: { key: string; name: string; measured: number; notMeasured: Cell; mean: number | null; confidenceMean: number | null; gaps: Cell; strength: Cell; direction: Cell }[];
  tendencies?: { none: Cell; one: Cell; two: Cell; byStyle: { key: string; name: string; count: Cell }[] };
  profile?: { id: string; title: string; multi: boolean; answered: Cell; options: { label: string; count: Cell }[] }[];
}
const few = (n: number | null) => (n === null ? "פחות מ־3" : String(n));
const avg = (x: number | null) => (x === null ? "—" : `${Math.round(x)}%`);

export const PilotAssessmentStats = () => {
  const [s, setS] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true); setError("");
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch("/api/pilot/assessment/stats", { headers: { Authorization: "Bearer " + (data.session?.access_token ?? "") } });
      const b = await r.json().catch(() => ({}));
      if (!r.ok || !b.ok) throw new Error(b.error || "הנתונים לא נטענו.");
      setS(b);
    } catch (e) { setError((e as Error).message || "הנתונים לא נטענו."); }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  if (loading) return <div className="py-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (error) return <Card className="p-6"><p className="text-destructive">{error}</p><Button variant="outline" className="mt-3" onClick={load}>לנסות שוב</Button></Card>;

  return (
    <div className="grid gap-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm max-w-2xl">
          נתונים מצטברים מהפיילוט של מדד הקליניקה. אין כאן תשובות או דוחות של אנשים, והמונים לא מקושרים לרשימת המשתתפים. נתון של פחות משלושה אנשים מוצג כ"פחות מ־3", וממוצעים מוצגים מחמישה משלימים ומעלה.
          הקישור למשתתפים: <span dir="ltr" className="font-mono">/pilot/assessment</span>
        </p>
        <Button variant="outline" size="sm" onClick={load} className="gap-1 shrink-0"><RefreshCw className="h-4 w-4" />רענון</Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {[["התחילו", s.starts], ["השלימו", s.completions], ["דוחות שנשלחו במייל", s.mail.sent], ["שליחות שנכשלו", s.mail.failed]].map(([label, v]) => (
          <Card key={label as string} className="p-4"><div className="text-sm text-muted-foreground">{label}</div><div className="text-2xl font-bold text-primary">{v as number}</div></Card>
        ))}
      </div>
      {s.mail.testMode > 0 && <p className="text-sm text-muted-foreground">במצב בדיקה (בלי מייל): {s.mail.testMode}</p>}

      {!s.detailed ? (
        <Card className="p-6 text-muted-foreground">הפירוט יוצג אחרי {s.minTotal} השלמות לפחות, כדי שלא אפשר יהיה לזהות משתתף.</Card>
      ) : (
        <>
          <Card className="p-5">
            <h3 className="font-bold text-lg mb-1">מדד ההתנהלות הכללי</h3>
            <p className="text-muted-foreground text-sm">ממוצע: <b className="text-foreground">{avg(s.overall.mean)}</b>{s.overall.tier ? ` (${s.overall.tier})` : ""} · נמדד אצל {s.overall.measured} · ללא ציון כולל: {few(s.overall.notMeasured)}</p>
          </Card>

          <Card className="p-5 overflow-x-auto">
            <h3 className="font-bold text-lg mb-3">לפי תחום</h3>
            <table className="w-full text-sm text-right">
              <thead className="text-muted-foreground"><tr>
                <th className="py-2 pe-3 font-medium">תחום</th><th className="py-2 pe-3 font-medium">ממוצע התנהלות</th><th className="py-2 pe-3 font-medium">ממוצע מסוגלות</th>
                <th className="py-2 pe-3 font-medium">נמדד</th><th className="py-2 pe-3 font-medium">לא נמדד</th><th className="py-2 pe-3 font-medium">חוזקה</th><th className="py-2 pe-3 font-medium">כיוון התפתחות</th><th className="py-2 font-medium">פער</th>
              </tr></thead>
              <tbody>
                {s.domains.map((d) => (
                  <tr key={d.key} className="border-t border-border">
                    <td className="py-2 pe-3 font-semibold">{d.name}</td><td className="py-2 pe-3">{avg(d.mean)}</td><td className="py-2 pe-3">{avg(d.confidenceMean)}</td>
                    <td className="py-2 pe-3">{d.measured}</td><td className="py-2 pe-3">{few(d.notMeasured)}</td><td className="py-2 pe-3">{few(d.strength)}</td><td className="py-2 pe-3">{few(d.direction)}</td><td className="py-2">{few(d.gaps)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card className="p-5">
            <h3 className="font-bold text-lg mb-2">נטיות התנהלות</h3>
            <p className="text-sm text-muted-foreground mb-3">בלי נטייה ברורה: {few(s.tendencies.none)} · נטייה אחת: {few(s.tendencies.one)} · שתי נטיות: {few(s.tendencies.two)}</p>
            <div className="grid gap-2 sm:grid-cols-4">
              {s.tendencies.byStyle.map((x) => <div key={x.key} className="rounded-lg bg-muted p-3 text-sm"><b>{x.name}</b><div>{few(x.count)}</div></div>)}
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-bold text-lg mb-3">שאלות ההיכרות</h3>
            <div className="grid gap-5 md:grid-cols-2">
              {s.profile.map((p) => (
                <div key={p.id}>
                  <div className="font-semibold text-sm">{p.title}</div>
                  <div className="text-xs text-muted-foreground mb-1">ענו: {few(p.answered)}{p.multi ? " · אפשר היה לבחור כמה תשובות" : ""}</div>
                  <ul className="text-sm grid gap-0.5">
                    {p.options.map((o, i) => <li key={i} className="flex justify-between gap-3"><span>{o.label}</span><span className="text-muted-foreground">{few(o.count)}</span></li>)}
                  </ul>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  );
};
