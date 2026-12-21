import { Fragment, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ConfirmDialog";
import { Copy, Loader2, RefreshCw, Trash2 } from "lucide-react";

// Admin tab "מדד הקליניקה": the participants who filled the pilot's entry form (21/12/2026). Name, email, when they
// signed up and agreed to be contacted for feedback, whether they finished, the emails, and their feedback answers.
// No questionnaire answers and no report.
// The server (netlify/functions/pilot-assessment-participants.mjs) checks that the caller is the admin.

interface Participant {
  id: string; name: string; email: string;
  registeredAt: string | null; consentAt: string | null; consentVersion: string | null;
  completedAt: string | null; report: "sent" | "failed" | "test_mode" | null;
  linkMail: string | null; feedbackMail: string | null; reminderMail: string | null;
  feedbackAt: string | null; feedback: { q: string; a: string }[];
}
const API = "/api/pilot/assessment/participants";
const when = (s: string | null) => (s ? new Date(s).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" }) : "—");
const REPORT: Record<string, string> = { sent: "נשלח במייל", failed: "השליחה נכשלה", test_mode: "מצב בדיקה", no_key: "אין מפתח Brevo", sending: "בשליחה" };
const feedbackState = (p: Participant) =>
  p.feedbackAt ? `מולא ${when(p.feedbackAt)}`
  : p.reminderMail === "sent" ? "נשלחה תזכורת"
  : p.feedbackMail === "sent" ? "נשלח, עוד לא מולא"
  : p.feedbackMail ? REPORT[p.feedbackMail] ?? "—"
  : p.report === "sent" ? "יישלח היום" : "—";

const auth = async () => {
  const { data } = await supabase.auth.getSession();
  return "Bearer " + (data.session?.access_token ?? "");
};

export const PilotParticipants = () => {
  const confirm = useConfirm();
  const [list, setList] = useState<Participant[] | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  const load = async () => {
    setLoading(true); setError("");
    try {
      const r = await fetch(API, { headers: { Authorization: await auth() } });
      const b = await r.json().catch(() => ({}));
      if (!r.ok || !b.ok) throw new Error(b.error || "הרשימה לא נטענה.");
      setList(b.participants);
    } catch (e) { setError((e as Error).message || "הרשימה לא נטענה."); }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const remove = async (p: Participant) => {
    if (!(await confirm({ title: `למחוק את ${p.name}?`, text: `${p.email} יימחק מרשימת המשתתפים. אי אפשר לבטל את זה.`, danger: true }))) return;
    const r = await fetch(API, { method: "DELETE", headers: { Authorization: await auth(), "Content-Type": "application/json" }, body: JSON.stringify({ id: p.id }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok || !b.ok) { setNote(b.error || "המחיקה לא הצליחה."); return; }
    setNote(`${p.name} נמחק/ה מהרשימה.`);
    load();
  };

  const copyEmails = async () => {
    if (!list?.length) return;
    try { await navigator.clipboard.writeText(list.map((p) => p.email).join(", ")); setNote("כתובות המייל הועתקו."); }
    catch { setNote("לא ניתן להעתיק אוטומטית."); }
  };

  if (loading) return <div className="py-6 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (error) return <Card className="p-6"><p className="text-destructive">{error}</p><Button variant="outline" className="mt-3" onClick={load}>לנסות שוב</Button></Card>;

  const done = list!.filter((p) => p.completedAt).length;
  return (
    <Card className="p-5 overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h3 className="font-bold text-lg">משתתפי הפיילוט</h3>
          <p className="text-sm text-muted-foreground">מי שמילא את טופס הכניסה והסכים לפנייה לגבי משוב. נרשמו: {list!.length} · השלימו: {done} · מילאו משוב: {list!.filter((p) => p.feedbackAt).length}. התשובות לשאלון והדוחות לא נשמרים.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={copyEmails} disabled={!list!.length} className="gap-1"><Copy className="h-4 w-4" />העתקת המיילים</Button>
          <Button variant="outline" size="sm" onClick={load} className="gap-1"><RefreshCw className="h-4 w-4" />רענון</Button>
        </div>
      </div>
      {note && <p className="text-sm mb-3" aria-live="polite">{note}</p>}
      {!list!.length ? (
        <p className="text-muted-foreground text-sm">עדיין אין משתתפים.</p>
      ) : (
        <table className="w-full text-sm text-right">
          <thead className="text-muted-foreground"><tr>
            <th className="py-2 pe-3 font-medium">שם</th><th className="py-2 pe-3 font-medium">מייל</th><th className="py-2 pe-3 font-medium">נרשם/ה</th>
            <th className="py-2 pe-3 font-medium">קישור לשאלון</th><th className="py-2 pe-3 font-medium">השלים/ה</th><th className="py-2 pe-3 font-medium">הדוח</th><th className="py-2 pe-3 font-medium">משוב</th><th className="py-2 font-medium"><span className="sr-only">מחיקה</span></th>
          </tr></thead>
          <tbody>
            {list!.map((p) => (
              <Fragment key={p.id}>
                <tr className="border-t border-border align-top">
                  <td className="py-2 pe-3 font-semibold">{p.name}</td>
                  <td className="py-2 pe-3 font-mono text-xs" dir="ltr">{p.email}</td>
                  <td className="py-2 pe-3">{when(p.registeredAt)}</td>
                  <td className="py-2 pe-3">{p.linkMail ? REPORT[p.linkMail] ?? "—" : "—"}</td>
                  <td className="py-2 pe-3">{p.completedAt ? when(p.completedAt) : "עדיין לא"}</td>
                  <td className="py-2 pe-3">{p.report ? REPORT[p.report] ?? "—" : "—"}</td>
                  <td className="py-2 pe-3">
                    {p.feedback.length
                      ? <Button variant="link" className="h-auto p-0" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>{feedbackState(p)}</Button>
                      : feedbackState(p)}
                  </td>
                  <td className="py-2"><Button variant="ghost" size="icon" aria-label={`מחיקת ${p.name}`} onClick={() => remove(p)}><Trash2 className="h-4 w-4" /></Button></td>
                </tr>
                {open === p.id && (
                  <tr><td colSpan={8} className="pb-4">
                    <dl className="rounded-lg bg-muted p-4 grid gap-2">
                      {p.feedback.map((l, i) => <div key={i}><dt className="font-semibold">{l.q}</dt><dd className="whitespace-pre-line">{l.a}</dd></div>)}
                    </dl>
                  </td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
};
