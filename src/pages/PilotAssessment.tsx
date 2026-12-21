import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ConfirmDialog";
import { AssessmentReport } from "@/components/pilot/AssessmentReport";
import { D, Q } from "@/clinic-index/content.js";
import { visible, has, choose, validateAnswers } from "@/clinic-index/scoring.js";
import { buildReport, textReport, cleanName } from "@/clinic-index/report.js";
import { STAGES, BETWEEN_STAGES, TIME_ESTIMATE, ENDING_TITLE, ENTRY, FEEDBACK_NOTE } from "@/clinic-index/flow.js";
import { Check, ChevronRight, Loader2, Printer, Copy, RotateCcw } from "lucide-react";

// "/pilot/assessment": "מדד הקליניקה שלי", a private self-assessment for therapists (pilot, 20/12/2026).
// Not in any menu, not in search (noindex here and an X-Robots-Tag header in netlify.toml). The link is sent to
// participants directly; with PILOT_ASSESSMENT_INVITES set it only works with ?k=<code>.
// One question per screen, seven named stages, progress saved in this browser. At the end the report is computed here
// and shown, and the server recomputes it from the answers and emails it (netlify/functions/pilot-assessment.mjs).
// 21/12/2026: the questionnaire opens only after the entry form (first name, email, consent to be contacted about
// feedback), which the server keeps in the participants list. Progress saved before that asks for the form first.

const SAVE_KEY = "clinic-index-pilot-v1";
const SAVE_DAYS = 14;
const API = "/api/pilot/assessment";
const AUTO_NEXT_MS = 280;

type Answers = Record<string, number | number[]>;
type Phase = "intro" | "invalid" | "question" | "between" | "done";
type SendState = { state: "idle" | "sending" | "sent" | "test" | "error"; message?: string; retry?: boolean };
type Saved = { v: 1; name: string; email: string; consent: boolean; feedbackConsent?: boolean; registered?: boolean; answers: Answers; pos: number; id: string; phase: Phase; invite: string; sent?: SendState["state"]; at: number };

const stageOf = (id: string) => STAGES.findIndex((s: { ids: string[] }) => s.ids.includes(id));
const newId = () => (crypto?.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16)));
const emailOk = (s: string) => /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(s.trim()) && s.trim().length <= 254;

function loadSaved(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (!s || s.v !== 1 || Date.now() - s.at > SAVE_DAYS * 864e5) { localStorage.removeItem(SAVE_KEY); return null; }
    return s;
  } catch { return null; }
}

type Question = (typeof Q)[number];
const SECTION_NOTE = (q: Question) =>
  q.section === "profile" ? "שאלות ההיכרות אינן משפיעות על הניקוד."
  : q.section === "core" ? D[q.d].def
  : "בחרו את הפעולה שהכי טבעי לכם לבצע תחילה — לא בהכרח את הפעולה שאתם חושבים שהיא הנכונה ביותר.";

const PilotAssessment = () => {
  const confirm = useConfirm();
  const invite = useMemo(() => new URLSearchParams(window.location.search).get("k") || "", []);
  const saved = useMemo(loadSaved, []);
  // progress from before the entry form existed goes through the form first, then continues where it stopped
  const [resumeOffer, setResumeOffer] = useState<boolean>(!!saved && saved.phase !== "intro" && !!saved.registered);
  const [phase, setPhase] = useState<Phase>("intro");
  const [name, setName] = useState(saved?.name || "");
  const [email, setEmail] = useState(saved?.email || "");
  const [consent, setConsent] = useState(!!saved?.consent);
  const [feedbackConsent, setFeedbackConsent] = useState(!!saved?.feedbackConsent);
  const [registered, setRegistered] = useState(!!saved?.registered);
  // where to go after the entry form when there is progress from before it
  const [afterEntry, setAfterEntry] = useState<Phase | null>(saved && !saved.registered && saved.phase !== "intro" && Object.keys(saved.answers || {}).length ? saved.phase : null);
  const [answers, setAnswers] = useState<Answers>(saved?.answers || {});
  const [pos, setPos] = useState(saved?.pos || 0);
  const [id, setId] = useState(saved?.id || newId());
  const [send, setSend] = useState<SendState>({ state: saved?.sent === "sent" ? "sent" : saved?.sent === "test" ? "test" : "idle" });
  const [starting, setStarting] = useState(false);
  const [formError, setFormError] = useState("");
  const [copied, setCopied] = useState("");
  const timer = useRef<number | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const linkInvite = invite || saved?.invite || "";

  // the page is not for search engines, and has its own title
  useEffect(() => {
    const before = document.title;
    document.title = "מדד הקליניקה שלי | הכול בידיים";
    const robots = document.createElement("meta");
    robots.name = "robots"; robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
    return () => { document.title = before; robots.remove(); };
  }, []);

  const list = useMemo(() => visible(answers), [answers]);
  const q = list[Math.min(pos, list.length - 1)];

  // autosave: so a participant can stop and come back on this device
  useEffect(() => {
    if (resumeOffer) return;
    if (phase === "intro" && !Object.keys(answers).length) return;
    try {
      const s: Saved = { v: 1, name, email, consent, feedbackConsent, registered, answers, pos, id, phase: phase === "invalid" ? "intro" : phase, invite: linkInvite, sent: send.state, at: Date.now() };
      localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    } catch { /* storage full or blocked: the questionnaire still works */ }
  }, [name, email, consent, feedbackConsent, registered, answers, pos, id, phase, send.state, resumeOffer, linkInvite]);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const scrollUp = () => top.current?.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" });

  const model = useMemo(() => (phase === "done" ? buildReport(validateAnswers(answers).ok ? validateAnswers(answers).answers : answers, name) : null), [phase, answers, name]);

  // ---- sending the report ----
  const sendReport = useCallback(async () => {
    const v = validateAnswers(answers);
    if (!v.ok) { setSend({ state: "error", message: "חסרות תשובות. חזרו לשאלון והשלימו את כל השאלות.", retry: false }); return; }
    setSend({ state: "sending" });
    try {
      const r = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send", id, invite: linkInvite, name: cleanName(name), email: email.trim(), consent, answers: v.answers }),
      });
      const b = await r.json().catch(() => ({}));
      if (r.ok && b.ok) setSend({ state: b.emailed ? "sent" : "test" });
      else if (b.code === "not_registered") { setRegistered(false); setSend({ state: "error", message: b.error, retry: false }); }
      else setSend({ state: "error", message: b.error || "שליחת המייל לא הצליחה. הדוח נשאר כאן בדף.", retry: b.code === "email_failed" ? b.retry !== false : ["email_unavailable", "error", "in_progress"].includes(b.code) });
    } catch {
      setSend({ state: "error", message: "אין חיבור לאינטרנט כרגע. הדוח נשאר כאן בדף, ואפשר לנסות שוב.", retry: true });
    }
  }, [answers, id, linkInvite, name, email, consent]);

  useEffect(() => { if (phase === "done" && send.state === "idle") sendReport(); }, [phase, send.state, sendReport]);

  // ---- moving through the questions ----
  const finish = () => { setPhase("done"); scrollUp(); };
  const next = (a: Answers = answers) => {
    const l = visible(a);
    const cur = l[pos];
    if (!cur || !has(cur, a)) return;
    if (pos + 1 >= l.length) { finish(); return; }
    setPos(pos + 1);
    if (stageOf(l[pos + 1].id) !== stageOf(cur.id)) setPhase("between");
    scrollUp();
  };
  const back = () => {
    if (timer.current) window.clearTimeout(timer.current);
    if (pos === 0) { setPhase("intro"); return; }
    setPos(pos - 1);
    scrollUp();
  };
  const pick = (i: number) => {
    const a = { ...answers, [q.id]: choose(q, answers[q.id], i) };
    setAnswers(a);
    if (!q.multi) {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => next(a), AUTO_NEXT_MS);
    }
  };

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!cleanName(name)) { setFormError("צריך לכתוב שם פרטי, באותיות בלבד, עד 30 תווים."); return; }
    if (!emailOk(email)) { setFormError("כתובת המייל לא נראית תקינה."); return; }
    if (!feedbackConsent) { setFormError("כדי להשתתף בפיילוט צריך לאשר שדוד יפנה אליך במייל לגבי משוב."); return; }
    if (!consent) { setFormError("כדי להתחיל צריך לאשר את הודעת הפרטיות."); return; }
    setStarting(true);
    try {
      const r = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "register", invite: linkInvite, name: cleanName(name), email: email.trim(), consent, feedbackConsent }),
      });
      const b = await r.json().catch(() => ({}));
      if (b.code === "invite") { setPhase("invalid"); setStarting(false); return; }
      if (!r.ok || !b.ok) { setFormError(b.error || "משהו השתבש. נסו שוב בעוד רגע."); setStarting(false); return; }
    } catch {
      setFormError("אין חיבור לאינטרנט כרגע. נסו שוב בעוד רגע.");
      setStarting(false);
      return;
    }
    setStarting(false);
    setRegistered(true);
    // progress from before the form: continue where it stopped (a report that was not sent yet is sent now)
    if (afterEntry === "done") { if (send.state === "error") setSend({ state: "idle" }); setPhase("done"); }
    else setPhase(afterEntry === "between" ? "between" : "question");
    setAfterEntry(null);
    scrollUp();
  };

  const restart = async () => {
    if (!(await confirm({ title: "להתחיל מחדש?", text: "התשובות והדוח יימחקו מהדפדפן הזה.", danger: true }))) return;
    try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing saved */ }
    setAnswers({}); setPos(0); setId(newId()); setSend({ state: "idle" }); setName(""); setEmail(""); setConsent(false); setFeedbackConsent(false); setRegistered(false); setAfterEntry(null);
    setResumeOffer(false); setPhase("intro"); scrollUp();
  };

  const resume = () => {
    setResumeOffer(false);
    if (saved?.phase === "done") { setPhase("done"); return; }
    setPhase(saved?.phase === "between" ? "between" : "question");
  };

  const copy = async () => {
    if (!model) return;
    try { await navigator.clipboard.writeText(textReport(model)); setCopied("הדוח הועתק."); }
    catch { setCopied("לא ניתן להעתיק אוטומטית; אפשר לסמן ולהעתיק את הטקסט מהדוח."); }
  };

  // ---- screens ----
  const stageIdx = q ? stageOf(q.id) : 0;
  const stage = STAGES[stageIdx];
  const inStage = list.filter((x) => stageOf(x.id) === stageIdx);
  const posInStage = q ? inStage.findIndex((x) => x.id === q.id) : 0;
  const progress = Math.round((pos / list.length) * 100);

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <div ref={top} />
      <header className="container max-w-3xl flex items-center justify-between py-4 print:hidden">
        <img src="/logo.png" width={323} height={276} alt="הכול בידיים" className="h-14 w-auto" />
        <span className="text-xs font-semibold rounded-full bg-secondary text-secondary-foreground px-3 py-1">פיילוט פרטי</span>
      </header>

      <main className="container max-w-3xl pb-16" aria-live="polite">
        {resumeOffer && phase === "intro" && (
          <section className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-6 md:p-10 mt-2">
            <h1 className="text-2xl md:text-3xl font-bold text-primary">{saved?.name ? `${saved.name}, ` : ""}טוב לראות אותך שוב</h1>
            <p className="mt-3 text-lg">
              {saved?.phase === "done" ? "הדוח האישי שלך שמור כאן. אפשר לחזור אליו, או להתחיל מחדש." : "ההתקדמות שלך נשמרה. אפשר להמשיך בדיוק מאיפה שעצרת."}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button size="lg" onClick={resume}>{saved?.phase === "done" ? "לדוח שלי" : "להמשיך מאיפה שעצרתי"}</Button>
              <Button size="lg" variant="ghost" onClick={restart}>להתחיל מחדש</Button>
            </div>
          </section>
        )}

        {!resumeOffer && phase === "intro" && (
          <section className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-6 md:p-10 mt-2">
            <div className="text-sm font-semibold text-[#a35005]">הערכה עצמית למטפלים</div>
            <h1 className="text-3xl md:text-4xl font-extrabold text-primary mt-1">מדד הקליניקה שלי</h1>
            <p className="text-lg mt-4">גלו מה עובד עבורכם, מה תוכלו לחזק ואילו כיווני התפתחות יכולים להתאים לדרך המקצועית שלכם.</p>
            <p className="mt-3">השאלון משלב שאלות היכרות, הערכה של שמונה תחומים מקצועיים ודפוסי התנהלות. אין תשובה נכונה או שגויה. התייחסו למצב שלכם כיום.</p>

            <ul className="mt-5 grid gap-2 text-[15px]">
              <li className="flex gap-2"><Check className="h-5 w-5 shrink-0 text-brand-orange" />שבעה שלבים קצרים, שאלה אחת בכל מסך. לוקח {TIME_ESTIMATE}.</li>
              <li className="flex gap-2"><Check className="h-5 w-5 shrink-0 text-brand-orange" />ההתקדמות נשמרת בדפדפן הזה, כך שאפשר לעצור ולחזור.</li>
              <li className="flex gap-2"><Check className="h-5 w-5 shrink-0 text-brand-orange" />בסיום מקבלים דוח אישי כאן בדף, ועותק שלו במייל. כמה ימים אחר כך מגיע שאלון משוב קצר.</li>
            </ul>

            <form onSubmit={start} className="mt-7 grid gap-4" noValidate>
              <div className="rounded-2xl border-2 border-secondary p-4 md:p-5">
                <h2 className="text-lg font-bold text-primary">{ENTRY.title}</h2>
                {ENTRY.why.map((t: string) => <p key={t} className="mt-2 text-[15px]">{t}</p>)}
              </div>
              <label className="grid gap-1.5">
                <span className="font-semibold">שם פרטי</span>
                <input className="h-12 rounded-xl border border-input bg-background px-4 text-base" required value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoComplete="given-name" />
              </label>
              <label className="grid gap-1.5">
                <span className="font-semibold">כתובת מייל, לקבלת הדוח ושאלון המשוב</span>
                <input className="h-12 rounded-xl border border-input bg-background px-4 text-base text-left" dir="ltr" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="email" placeholder="name@example.com" />
              </label>
              <label className="flex gap-3 items-start rounded-xl bg-muted p-4 text-[15px] cursor-pointer">
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[hsl(var(--brand-orange))]" checked={feedbackConsent} onChange={(e) => setFeedbackConsent(e.target.checked)} />
                <span>{ENTRY.feedbackConsent}</span>
              </label>
              <label className="flex gap-3 items-start rounded-xl bg-muted p-4 text-[15px] cursor-pointer">
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[hsl(var(--brand-orange))]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>{ENTRY.privacyConsent}</span>
              </label>
              <details className="text-sm text-muted-foreground">
                <summary className="cursor-pointer font-semibold text-foreground">מה בדיוק קורה עם המידע</summary>
                <PrivacyDetails />
              </details>
              {formError && <p className="text-destructive font-semibold" role="alert">{formError}</p>}
              <Button type="submit" size="lg" className="h-12 text-base" disabled={starting}>
                {starting ? <Loader2 className="h-5 w-5 animate-spin" /> : afterEntry ? "שמירה והמשך מאיפה שעצרתי" : "שמירה ופתיחת השאלון"}
              </Button>
            </form>
          </section>
        )}

        {phase === "invalid" && (
          <section className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-6 md:p-10 mt-2">
            <h1 className="text-2xl font-bold text-primary">הקישור לשאלון אינו תקין</h1>
            <p className="mt-3">השאלון פתוח כרגע למשתתפי הפיילוט בלבד. אפשר לבקש קישור חדש מדוד, בכתובת <a className="underline" dir="ltr" href="mailto:hakolbayadaim@gmail.com">hakolbayadaim@gmail.com</a>.</p>
          </section>
        )}

        {phase === "question" && q && (
          <section className="mt-2">
            <div className="flex items-center justify-between text-sm text-muted-foreground mb-2">
              <span className="font-semibold text-foreground">שלב {stageIdx + 1} מתוך {STAGES.length}: {stage.name}</span>
              <span>שאלה {posInStage + 1} מתוך {inStage.length}</span>
            </div>
            <div className="h-2 rounded-full bg-secondary overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="התקדמות בשאלון">
              <div className="h-full bg-brand-orange transition-all duration-300" style={{ width: `${progress}%` }} />
            </div>
            <div className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-5 md:p-8 mt-4">
              <p className="text-sm text-muted-foreground rounded-xl bg-muted px-3 py-2">{SECTION_NOTE(q)}</p>
              <h1 className="text-xl md:text-2xl font-bold text-foreground mt-4 leading-snug">{q.title}</h1>
              <p className="text-sm text-muted-foreground mt-1">{q.multi ? "ניתן לבחור מספר תשובות." : "בחרו תשובה אחת."}</p>
              <div className="mt-4 grid gap-2.5" role={q.multi ? "group" : "radiogroup"} aria-label={q.title}>
                {q.options.map((opt: string, i: number) => {
                  const v = answers[q.id];
                  const on = q.multi ? Array.isArray(v) && v.includes(i) : v === i;
                  return (
                    <button
                      key={i}
                      type="button"
                      role={q.multi ? "checkbox" : "radio"}
                      aria-checked={on}
                      onClick={() => pick(i)}
                      className={`min-h-[52px] w-full rounded-xl border-2 px-4 py-3 text-right text-base transition-colors flex items-center gap-3 ${on ? "border-brand-orange bg-secondary/70 font-semibold" : "border-border bg-background hover:border-brand-orange/60"}`}
                    >
                      <span className={`grid place-items-center h-5 w-5 shrink-0 border-2 ${q.multi ? "rounded-md" : "rounded-full"} ${on ? "border-brand-orange bg-brand-orange text-white" : "border-input"}`} aria-hidden="true">
                        {on && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-6 flex items-center justify-between gap-3">
                <Button variant="ghost" onClick={back} className="gap-1"><ChevronRight className="h-4 w-4" />חזרה</Button>
                {(q.multi || has(q, answers)) && (
                  <Button size="lg" onClick={() => next()} disabled={!has(q, answers)}>
                    {pos === list.length - 1 ? "סיום והפקת הדוח" : "המשך"}
                  </Button>
                )}
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-3 text-center">ההתקדמות נשמרת אוטומטית בדפדפן הזה.</p>
          </section>
        )}

        {phase === "between" && q && (
          <section className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-6 md:p-10 mt-2 text-center">
            <div className="mx-auto grid place-items-center h-14 w-14 rounded-full bg-secondary text-primary"><Check className="h-7 w-7" /></div>
            <div className="text-sm text-muted-foreground mt-4">שלב {stageIdx} מתוך {STAGES.length} הושלם</div>
            <div className="flex justify-center gap-1.5 mt-3" aria-hidden="true">
              {STAGES.map((s, i) => <span key={s.key} className={`h-2 w-8 rounded-full ${i < stageIdx ? "bg-brand-orange" : "bg-secondary"}`} />)}
            </div>
            <p className="text-xl font-semibold mt-5">{BETWEEN_STAGES[stageIdx - 1]}</p>
            <div className="mt-7 flex justify-center gap-3">
              <Button variant="ghost" onClick={() => { setPhase("question"); setPos(pos - 1); scrollUp(); }}>חזרה</Button>
              <Button size="lg" onClick={() => { setPhase("question"); scrollUp(); }}>להמשיך לשלב: {stage.name}</Button>
            </div>
          </section>
        )}

        {phase === "done" && model && (
          <>
            <section className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-6 md:p-10 mt-2 print:shadow-none print:p-0">
              <div className="mx-auto grid place-items-center h-14 w-14 rounded-full bg-secondary text-primary print:hidden" aria-hidden="true"><Check className="h-7 w-7" /></div>
              <h1 className="text-2xl md:text-3xl font-extrabold text-primary text-center mt-4">{ENDING_TITLE(model.name)}</h1>
              <p className="text-center mt-3">הדוח האישי שלך מוכן. הוא מבוסס על התשובות שלך ועל כללי הניקוד הקבועים, וכולל את החוזקות שלך, כיווני התפתחות, דוגמאות וצעד ראשון אפשרי.</p>
              <p className="text-center mt-2 text-muted-foreground print:hidden">{FEEDBACK_NOTE}</p>
              <div className="mt-5 rounded-xl bg-muted p-4 text-[15px] print:hidden" role="status">
                {send.state === "sending" && <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />שולחים את הדוח לכתובת <b dir="ltr">{email}</b>…</span>}
                {send.state === "sent" && <span>הדוח התקבל לשליחה לכתובת <b dir="ltr">{email}</b>. אם הוא לא מגיע תוך כמה דקות, כדאי לבדוק גם בתיקיית הספאם או בקידומי מכירות.</span>}
                {send.state === "test" && <span>הפיילוט נמצא עדיין בשלב בדיקה, ולכן המייל נשלח רק לכתובות בדיקה. הדוח המלא כאן בדף, ואפשר להדפיס או לשמור אותו.</span>}
                {send.state === "error" && (
                  <span className="grid gap-3">
                    <span>{send.message}</span>
                    {send.retry && <Button variant="outline" onClick={sendReport} className="justify-self-start">לנסות לשלוח שוב</Button>}
                    {!registered && <Button variant="outline" onClick={() => { setAfterEntry("done"); setPhase("intro"); scrollUp(); }} className="justify-self-start">לטופס הכניסה</Button>}
                  </span>
                )}
                {send.state === "idle" && <span>מכינים את שליחת הדוח…</span>}
              </div>
            </section>

            <section className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-6 md:p-10 mt-5 print:shadow-none print:p-0">
              <AssessmentReport m={model} />
              <div className="mt-8 flex flex-wrap gap-3 print:hidden">
                <Button onClick={() => window.print()} className="gap-2"><Printer className="h-4 w-4" />הדפסה / שמירה כ־PDF</Button>
                <Button variant="outline" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />העתקת הדוח</Button>
                <Button variant="ghost" onClick={restart} className="gap-2"><RotateCcw className="h-4 w-4" />התחלה מחדש ומחיקת התשובות</Button>
              </div>
              {copied && <p className="text-sm mt-3 print:hidden" aria-live="polite">{copied}</p>}
            </section>
          </>
        )}
      </main>
      <footer className="container max-w-3xl pb-8 text-center text-xs text-muted-foreground print:hidden">
        מדד הקליניקה שלי · דוד פרנק · הכול בידיים · <a className="underline" href="/privacy#pilot-assessment" target="_blank" rel="noopener">מדיניות פרטיות</a>
      </footer>
    </div>
  );
};

export const PrivacyDetails = () => (
  <ul className="mt-3 grid gap-2 list-disc pr-5 leading-relaxed">
    <li><b>מה נמסר:</b> שם פרטי, כתובת מייל, ההסכמות שלך והתשובות לשאלון.</li>
    <li><b>רשימת המשתתפים:</b> השם, המייל, מועד ההרשמה, ההסכמה לפנייה לגבי משוב, והאם השלמת את השאלון ונשלח אליך הדוח, נשמרים ברשימת המשתתפים של הפיילוט. רק דוד, כמנהל האתר, רואה אותה. היא משמשת לפנייה אליך לגבי משוב בלבד, ונמחקת בסוף הפיילוט ולכל היותר אחרי 12 חודשים. אפשר לבקש מחיקה בכל עת.</li>
    <li><b>איך הדוח מופק:</b> בסיום, התשובות נשלחות לשרת האתר (Netlify), שמחשב מהן את הדוח ושולח אותו לכתובת שמסרת דרך ספק הדיוור Brevo. השם מופיע בדוח רק אם הוא כתוב באותיות.</li>
    <li><b>מה לא נשמר:</b> התשובות שלך והדוח עצמו. נשמרים רק נתונים סטטיסטיים מצטברים, כמו מספר המשלימים, ממוצע לכל תחום, וכמה אנשים בחרו כל תשובה בשאלות ההיכרות. כל מונה נשמר בנפרד, בלי קשר לרשימת המשתתפים, כך שאי אפשר לשחזר מהם את התשובות של אדם מסוים, ונתון של פחות משלושה אנשים לא מוצג.</li>
    <li><b>רישום תפעולי:</b> כדי למנוע שליחה כפולה נשמרים מזהה אקראי של הדוח, מצב השליחה וקוד מוצפן חד־כיווני של כתובת המייל, למשך 7 ימים. להגבלת שימוש לרעה נשמרים קודים חד־כיווניים של כתובת הרשת והמייל, עד יום.</li>
    <li><b>אצל ספקי השירות:</b> Brevo מקבלת את כתובת המייל ואת תוכן הדוח כדי לשלוח אותו, ופרטי המשלוח עשויים להישמר אצלה לפי המדיניות שלה. ספק האחסון עשוי לתעד כתובות רשת ביומנים שלו.</li>
    <li><b>בדפדפן שלך:</b> ההתקדמות, כולל המייל והתשובות, נשמרת בדפדפן במכשיר הזה כדי שאפשר יהיה לחזור, עד 14 יום או עד שלוחצים על "התחלה מחדש ומחיקת התשובות". במחשב משותף כדאי ללחוץ על הכפתור הזה בסוף.</li>
    <li><b>שימוש:</b> הפנייה היחידה היא לגבי משוב על הפיילוט. אין הרשמה לרשימת תפוצה ואין שימוש שיווקי בפרטים. תשובה למייל של הדוח מגיעה לדוד.</li>
    <li>זהו כלי הערכה עצמית עסקי, שאינו אבחון פסיכולוגי ואינו מדד שעבר תיקוף מדעי.</li>
  </ul>
);

export default PilotAssessment;
