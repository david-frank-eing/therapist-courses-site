import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCw } from "lucide-react";
import { summarizeFeedback } from "@/clinic-index/feedback.js";

// Admin tab "מדד הקליניקה": everything the participants wrote in the feedback questionnaire (/pilot/feedback), by question
// (David asked on 21/12/2026 where to see the feedback answers). The data is the participants list
// (netlify/functions/pilot-assessment-participants.mjs, admin only), which already shows each person's answers.

interface Entry { name: string; feedbackAt: string | null; report: string | null; answers: Record<string, number | string> | null }
interface Text { name: string; at: string | null; text: string; quote: boolean }
interface Summary {
  total: number;
  questions: ({ id: string; kind: string; title: string; answered: number }
    & { min?: number; max?: number; mean?: number | null; dist?: { value: number; count: number }[] }
    & { options?: { label: string; count: number }[]; notes?: Text[] }
    & { texts?: Text[] })[];
}
const when = (s: string | null) => (s ? new Date(s).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" }) : "");

const Row = ({ label, count, of }: { label: string; count: number; of: number }) => (
  <div className="grid grid-cols-[minmax(0,9rem)_1fr_auto] sm:grid-cols-[minmax(0,13rem)_1fr_auto] items-center gap-3 text-sm">
    <span>{label}</span>
    <div className="h-2.5 rounded-full bg-muted overflow-hidden">
      <div className="h-full rounded-full bg-primary/70" style={{ width: `${of && count ? Math.max(2, (count / of) * 100) : 0}%` }} />
    </div>
    <span className="text-muted-foreground tabular-nums">{count}</span>
  </div>
);

const Quotes = ({ items }: { items: Text[] }) => (
  <ul className="grid gap-2">
    {items.map((t, i) => (
      <li key={i} className="rounded-lg bg-muted p-3 text-sm">
        <p className="whitespace-pre-line">{t.text}</p>
        <p className="text-xs text-muted-foreground mt-1">
          {t.name}{t.at ? ` · ${when(t.at)}` : ""}{t.quote ? " · הסכים/ה שיצטטו בלי שם" : ""}
        </p>
      </li>
    ))}
  </ul>
);

export const PilotFeedbackAnswers = () => {
  const [sum, setSum] = useState<Summary | null>(null);
  const [reports, setReports] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true); setError("");
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch("/api/pilot/assessment/participants", { headers: { Authorization: "Bearer " + (data.session?.access_token ?? "") } });
      const b = await r.json().catch(() => ({}));
      if (!r.ok || !b.ok) throw new Error(b.error || "התשובות לא נטענו.");
      const list = b.participants as Entry[];
      setReports(list.filter((p) => p.report === "sent").length);
      setSum(summarizeFeedback(list.filter((p) => p.answers).map((p) => ({ name: p.name, at: p.feedbackAt, answers: p.answers }))) as Summary);
    } catch (e) { setError((e as Error).message || "התשובות לא נטענו."); }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  if (loading) return <div className="py-6 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (error) return <Card className="p-6"><p className="text-destructive">{error}</p><Button variant="outline" className="mt-3" onClick={load}>לנסות שוב</Button></Card>;
  if (!sum) return null;

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="max-w-3xl">
          <h2 className="font-bold text-xl">תשובות המשוב</h2>
          <p className="text-sm text-muted-foreground mt-1">
            כל מה שהמשתתפים כתבו בשאלון המשוב, מסודר לפי שאלה. מילאו משוב: <b className="text-foreground">{sum.total}</b> מתוך {reports} שקיבלו דוח.
            את התשובות של אדם מסוים רואים גם ברשימת המשתתפים, בלחיצה על "מולא" ליד השם.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} className="gap-1 shrink-0"><RefreshCw className="h-4 w-4" />רענון</Button>
      </div>

      {!sum.total ? (
        <p className="text-muted-foreground">
          עדיין אף אחד לא מילא את שאלון המשוב. הוא יוצא במייל באותו יום שבו נשלח הדוח, ותזכורת אחת יוצאת למחרת למי שלא מילא.
        </p>
      ) : (
        <div className="grid gap-6">
          {sum.questions.map((q, i) => (
            <section key={q.id} className="grid gap-2 border-t border-border pt-4 first:border-0 first:pt-0">
              <h3 className="font-semibold">{i + 1}. {q.title}</h3>
              <p className="text-xs text-muted-foreground">ענו: {q.answered}</p>
              {q.kind === "scale" && q.answered > 0 && (
                <>
                  <p className="text-sm">ממוצע: <b className="text-2xl text-primary tabular-nums">{q.mean}</b> מתוך {q.max}</p>
                  <div className="grid gap-1">
                    {[...q.dist!].reverse().map((d) => <Row key={d.value} label={String(d.value)} count={d.count} of={q.answered} />)}
                  </div>
                </>
              )}
              {q.kind === "choice" && q.answered > 0 && (
                <div className="grid gap-1.5">{q.options!.map((o) => <Row key={o.label} label={o.label} count={o.count} of={q.answered} />)}</div>
              )}
              {q.notes && q.notes.length > 0 && (<><p className="text-sm font-medium mt-1">מה כתבו שעשו או מתכננים:</p><Quotes items={q.notes} /></>)}
              {q.kind === "text" && q.texts!.length > 0 && <Quotes items={q.texts!} />}
              {q.answered === 0 && <p className="text-sm text-muted-foreground">אף אחד עוד לא ענה על השאלה הזאת.</p>}
            </section>
          ))}
        </div>
      )}
    </Card>
  );
};
