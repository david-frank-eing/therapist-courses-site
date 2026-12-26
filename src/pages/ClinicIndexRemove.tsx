import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Check, Loader2 } from "lucide-react";

// "/clinic-index/remove?t=<token>" (27/12/2026): leaving the list of "מדד הקליניקה שלי" at any moment. The link is at the
// bottom of every email. One click on the button deletes the sign-up (name, email, consents, feedback answers) and stops
// the emails that were still due. The aggregate counters stay: they hold no detail of any person.
const API = "/api/pilot/assessment";

type State = "loading" | "ask" | "removing" | "done" | "bad" | "error";

const ClinicIndexRemove = () => {
  const token = useMemo(() => {
    const t = new URLSearchParams(window.location.search).get("t") || "";
    return /^[0-9a-f]{48}$/.test(t) ? t : "";
  }, []);
  const [state, setState] = useState<State>(token ? "loading" : "bad");
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "remove_open", token }) });
        const b = await r.json().catch(() => ({}));
        if (r.ok && b.ok) { setName(b.name || ""); setState("ask"); return; }
        if (b.code === "bad_link") { setState("done"); return; }      // already removed, or never there
        setError(b.error || "משהו השתבש. נסו שוב בעוד רגע."); setState("error");
      } catch { setError("אין חיבור לאינטרנט כרגע. נסו שוב בעוד רגע."); setState("error"); }
    })();
  }, [token]);

  const remove = async () => {
    setState("removing");
    try {
      const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "remove", token }) });
      const b = await r.json().catch(() => ({}));
      if (r.ok && b.ok) {
        try { localStorage.removeItem("clinic-index-pilot-v1"); } catch { /* nothing saved */ }
        setState("done"); return;
      }
      setError(b.error || "משהו השתבש. נסו שוב בעוד רגע."); setState("error");
    } catch { setError("אין חיבור לאינטרנט כרגע. נסו שוב בעוד רגע."); setState("error"); }
  };

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <header className="container max-w-3xl py-4">
        <img src="/logo.png" width={323} height={276} alt="הכול בידיים" className="h-14 w-auto" />
      </header>
      <main className="container max-w-3xl pb-16" aria-live="polite">
        <section className="rounded-3xl bg-card shadow-[var(--shadow-card)] p-6 md:p-10 mt-2">
          {state === "loading" && <div className="py-10 flex justify-center" role="status" aria-label="טוען"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>}
          {(state === "ask" || state === "removing") && (
            <>
              <h1 className="text-2xl md:text-3xl font-bold text-primary">{name ? `${name}, ` : ""}להסיר אותך מהרשימה?</h1>
              <p className="mt-3 text-lg">ההרשמה שלך למדד הקליניקה שלי תימחק: השם, המייל, ההסכמות ותשובות שאלון המשוב, אם מילאת. לא יישלחו אלייך יותר מיילים בנושא, והקישור האישי לשאלון יפסיק לעבוד.</p>
              <p className="mt-2 text-muted-foreground">הנתונים הסטטיסטיים המצטברים נשארים, כי אין בהם שום פרט שמזהה אותך.</p>
              <Button size="lg" className="mt-6" onClick={remove} disabled={state === "removing"}>
                {state === "removing" ? <Loader2 className="h-5 w-5 animate-spin" /> : "כן, להסיר אותי"}
              </Button>
            </>
          )}
          {state === "done" && (
            <div className="text-center">
              <div className="mx-auto grid place-items-center h-14 w-14 rounded-full bg-secondary text-primary"><Check className="h-7 w-7" aria-hidden="true" /></div>
              <h1 className="text-2xl md:text-3xl font-bold text-primary mt-4">הוסרת מהרשימה</h1>
              <p className="mt-3 text-lg">הפרטים שלך נמחקו, ולא יישלחו אלייך יותר מיילים בנושא. תמיד אפשר להירשם שוב.</p>
            </div>
          )}
          {state === "bad" && (
            <>
              <h1 className="text-2xl font-bold text-primary">הקישור להסרה לא תקין</h1>
              <p className="mt-3">כדאי לפתוח אותו שוב מהמייל, בלי לשנות אותו. אפשר גם לבקש הסרה במייל ל־<a className="underline" dir="ltr" href="mailto:hakolbayadaim@gmail.com">hakolbayadaim@gmail.com</a>.</p>
            </>
          )}
          {state === "error" && (
            <>
              <p className="text-destructive font-semibold" role="alert">{error}</p>
              <Button variant="outline" className="mt-4" onClick={() => window.location.reload()}>לנסות שוב</Button>
            </>
          )}
        </section>
      </main>
      <footer className="container max-w-3xl pb-8 text-center text-xs text-muted-foreground">
        מדד הקליניקה שלי · דוד פרנק · הכול בידיים · <a className="underline" href="/privacy#pilot-assessment" target="_blank" rel="noopener">מדיניות פרטיות</a>
      </footer>
    </div>
  );
};

export default ClinicIndexRemove;
