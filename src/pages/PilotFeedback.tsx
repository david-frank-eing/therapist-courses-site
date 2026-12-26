import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { FEEDBACK_Q, MAX_TEXT } from "@/clinic-index/feedback.js";
import { Check, Loader2 } from "lucide-react";

// "/pilot/feedback?t=<token>": the feedback questionnaire of the "מדד הקליניקה שלי" pilot (21/12/2026, the 10 questions
// David approved). Opened from the feedback email; the personal link says who is answering. Every question may be skipped.
// The answers go to the participant's record and show in the admin tab "מדד הקליניקה". Not in search (noindex).

const API = "/api/pilot/assessment";
type Value = number | string;
type FQ = { id: string; kind: "scale" | "choice" | "text"; title: string; hint?: string; min?: number; max?: number; options?: string[]; with?: { id: string; placeholder: string } };
const QS = FEEDBACK_Q as FQ[];

const PilotFeedback = () => {
  const token = useMemo(() => {
    const t = new URLSearchParams(window.location.search).get("t") || "";
    return /^[0-9a-f]{48}$/.test(t) ? t : "";
  }, []);
  const [state, setState] = useState<"loading" | "bad" | "form" | "done" | "error">(token ? "loading" : "bad");
  const [name, setName] = useState("");
  const [already, setAlready] = useState(false);
  const [answers, setAnswers] = useState<Record<string, Value>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const before = document.title;
    document.title = "שאלון משוב | מדד הקליניקה שלי";
    const robots = document.createElement("meta");
    robots.name = "robots"; robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
    return () => { document.title = before; robots.remove(); };
  }, []);

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "feedback_open", token }) });
        const b = await r.json().catch(() => ({}));
        if (r.ok && b.ok) { setName(b.name || ""); setAlready(!!b.done); setState("form"); }
        else if (b.code === "bad_link") setState("bad");
        else { setError(b.error || "משהו השתבש. נסו שוב בעוד רגע."); setState("error"); }
      } catch { setError("אין חיבור לאינטרנט כרגע. נסו שוב בעוד רגע."); setState("error"); }
    })();
  }, [token]);

  const set = (id: string, v: Value) => setAnswers((a) => ({ ...a, [id]: a[id] === v ? "" : v }));
  const setText = (id: string, v: string) => setAnswers((a) => ({ ...a, [id]: v.slice(0, MAX_TEXT) }));
  const any = Object.values(answers).some((v) => v !== "" && v !== undefined);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!any) { setError("אפשר לענות על שאלה אחת לפחות."); return; }
    setSending(true);
    try {
      const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "feedback", token, answers }) });
      const b = await r.json().catch(() => ({}));
      if (r.ok && b.ok) { setState("done"); window.scrollTo({ top: 0 }); }
      else if (b.code === "bad_link") setState("bad");
      else setError(b.error || "השליחה לא הצליחה. נסו שוב בעוד רגע.");
    } catch { setError("אין חיבור לאינטרנט כרגע. התשובות נשארות כאן, ואפשר לנסות שוב."); }
    setSending(false);
  };

  const pill = (on: boolean) =>
    `min-h-[44px] min-w-[44px] rounded-xl border-2 px-3.5 text-[15px] transition-colors ${on ? "border-brand-orange bg-secondary/70 font-semibold" : "border-border bg-background hover:border-brand-orange/60"}`;

  const question = (q: FQ, i: number) => {
    const v = answers[q.id];
    return (
      <fieldset key={q.id} className="grid gap-2 py-5 border-t border-border">
        <legend className="text-[17px] font-bold mb-2">{i + 1}. {q.title}</legend>
        {q.hint && <span className="text-sm text-muted-foreground">{q.hint}</span>}
        {q.kind === "scale" && (
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: q.max! - q.min! + 1 }, (_, k) => q.min! + k).map((n) => (
              <button key={n} type="button" aria-pressed={v === n} className={pill(v === n)} onClick={() => set(q.id, n)}>{n}</button>
            ))}
          </div>
        )}
        {q.kind === "choice" && (
          <div className="flex flex-wrap gap-2">
            {q.options!.map((o: string, k: number) => (
              <button key={o} type="button" aria-pressed={v === k} className={pill(v === k)} onClick={() => set(q.id, k)}>{o}</button>
            ))}
          </div>
        )}
        {q.kind === "text" && (
          <textarea aria-label={q.title} value={(v as string) || ""} onChange={(e) => setText(q.id, e.target.value)} maxLength={MAX_TEXT}
            className="min-h-[72px] rounded-xl border border-input bg-background px-3.5 py-2.5 text-base" />
        )}
        {q.with && (
          <textarea aria-label={q.with.placeholder} placeholder={q.with.placeholder} value={(answers[q.with.id] as string) || ""}
            onChange={(e) => setText(q.with!.id, e.target.value)} maxLength={MAX_TEXT}
            className="min-h-[64px] rounded-xl border border-input bg-background px-3.5 py-2.5 text-base" />
        )}
      </fieldset>
    );
  };

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <header className="container max-w-3xl flex items-center justify-between py-4">
        <img src="/logo.png" width={323} height={276} alt="הכול בידיים" className="h-14 w-auto" />
        <span className="text-xs font-semibold rounded-full bg-secondary text-secondary-foreground px-3 py-1">שאלון משוב · 10 שאלות, כ־3 דקות</span>
      </header>
      <main className="container max-w-3xl pb-16" aria-live="polite">
        {state === "loading" && <div className="py-16 flex justify-center" role="status" aria-label="טוען"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>}

        {state === "bad" && (
          <section className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-6 md:p-10 mt-2">
            <h1 className="text-2xl font-bold text-primary">הקישור לשאלון המשוב לא תקין</h1>
            <p className="mt-3">כדאי לפתוח אותו שוב מהמייל, בלי לשנות אותו. אם זה לא עוזר, אפשר לענות למייל, והתשובה תגיע לדוד.</p>
          </section>
        )}

        {state === "error" && (
          <section className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-6 md:p-10 mt-2">
            <p className="text-destructive font-semibold">{error}</p>
            <Button variant="outline" className="mt-4" onClick={() => window.location.reload()}>לנסות שוב</Button>
          </section>
        )}

        {state === "done" && (
          <section className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-6 md:p-10 mt-2 text-center">
            <div className="mx-auto grid place-items-center h-14 w-14 rounded-full bg-secondary text-primary"><Check className="h-7 w-7" aria-hidden="true" /></div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-primary mt-4">תודה{name ? `, ${name}` : ""}!</h1>
            <p className="mt-3 text-lg">המשוב שלך התקבל. הוא עוזר לי לדייק את השאלון והדוח לפני שהם נפתחים לכולם.</p>
            <p className="mt-4 font-bold">דוד פרנק · הכול בידיים</p>
          </section>
        )}

        {state === "form" && (
          <form onSubmit={submit} className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-6 md:p-9 mt-2" noValidate>
            <h1 className="text-3xl font-extrabold text-primary">{name ? `${name}, ` : ""}מה חשבת?</h1>
            <p className="mt-2 mb-3 text-base">{QS.length} שאלות קצרות, כ־3 דקות. אפשר לדלג על כל שאלה.</p>
            {already && <p className="rounded-xl bg-muted px-4 py-3 mb-3 text-[15px]">כבר מילאת את שאלון המשוב, תודה. אפשר לשלוח שוב, והתשובות החדשות יחליפו את הקודמות.</p>}
            {QS.map(question)}
            {error && <p className="text-destructive font-semibold mt-3" role="alert">{error}</p>}
            <Button type="submit" size="lg" className="h-12 text-base w-full mt-4" disabled={sending}>
              {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : "שליחת המשוב"}
            </Button>
            <p className="text-center text-sm text-muted-foreground mt-3">התשובות מגיעות לדוד בלבד. <a className="underline" href="/privacy#pilot-assessment" target="_blank" rel="noopener">מדיניות פרטיות</a></p>
          </form>
        )}
      </main>
    </div>
  );
};

export default PilotFeedback;
