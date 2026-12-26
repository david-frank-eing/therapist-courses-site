// The personal report of "מדד הקליניקה שלי", drawn from the same model the server uses for the email
// (src/clinic-index/report.js), so what the participant sees and what they receive cannot differ.
import { INTRO, DISCLAIMER, buildReport } from "@/clinic-index/report.js";
import { FOLLOW } from "@/clinic-index/flow.js";
import { Instagram, Facebook, Mail } from "lucide-react";

type Model = ReturnType<typeof buildReport>;

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="mt-8 break-inside-avoid-page">
    <h2 className="text-xl md:text-2xl font-bold text-primary mb-3">{title}</h2>
    {children}
  </section>
);

const Bar = ({ value }: { value: number }) => (
  <div className="h-2 rounded-full bg-secondary overflow-hidden" aria-hidden="true">
    <div className="h-full rounded-full bg-brand-orange" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
  </div>
);

export const AssessmentReport = ({ m }: { m: Model }) => (
  <article className="text-foreground leading-relaxed" aria-label="הדוח האישי שלך">
    <div className="text-sm text-muted-foreground">הכול בידיים | דוח אישי</div>
    <h2 className="sr-only">תמונת המצב של הקליניקה שלך</h2>
    <p className="mt-2">{m.name ? `שלום ${m.name}, ` : ""}{INTRO}</p>

    {m.overall ? (
      <div className="mt-6 flex items-center gap-5 rounded-2xl bg-secondary/60 p-5">
        <div
          className="relative grid place-items-center h-24 w-24 shrink-0 rounded-full"
          style={{ background: `conic-gradient(hsl(var(--brand-orange)) ${m.overall.value}%, hsl(var(--secondary)) 0)` }}
          aria-hidden="true"
        >
          <div className="grid place-items-center h-[76px] w-[76px] rounded-full bg-card">
            <strong className="text-2xl text-primary">{m.overall.text}</strong>
          </div>
        </div>
        <div>
          <div className="text-sm text-muted-foreground">מדד ההתנהלות הכללי</div>
          <div className="text-xl font-bold text-primary">{m.overall.text} · {m.overall.tier}</div>
          <p className="text-sm text-muted-foreground mt-1">ממוצע שמונת התחומים שנמדדו; אינו אחוזון ביחס למטפלים אחרים.</p>
        </div>
      </div>
    ) : (
      <div className="mt-6 rounded-2xl bg-secondary/60 p-4">
        תמונה חלקית: {m.assessedCount} מתוך 8 תחומים נמדדו במלואם. לא מוצג ציון כולל משום שחלק מהשאלות לא היו רלוונטיות.
      </div>
    )}

    <div className="mt-4 border-r-4 border-brand-orange pr-4 py-1">
      <div className="font-bold text-primary">{m.scoreGuide.title}</div>
      {m.scoreGuide.tierLine && <p className="mt-1">{m.scoreGuide.tierLine}</p>}
      <p className="mt-1 text-sm text-muted-foreground">{m.scoreGuide.general}</p>
    </div>

    <Section title="החוזקות שלך">
      {m.strengths.length ? (
        <>
          <p>התחומים הבולטים לפי ההתנהלות המדווחת:</p>
          <ul className="mt-3 grid gap-2">
            {m.strengths.map((s) => (
              <li key={s.key} className="flex items-center justify-between rounded-xl bg-card border border-border px-4 py-3">
                <span className="font-semibold">{s.name}</span>
                <span className="text-primary font-bold">{s.text}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>התשובות משקפות הזדמנות לבניית הרגלים מקצועיים. אין משמעותן שאין לך חוזקות כמטפל או יכולת להתפתח.</p>
      )}
    </Section>

    <Section title="התוצאות לפי תחום">
      <div className="grid gap-4">
        {m.domains.map((s) => (
          <div key={s.key}>
            <div className="flex items-baseline justify-between gap-3">
              <strong>{s.name}</strong>
              <span className="text-sm text-muted-foreground">{s.score === null ? "לא נמדד במלואו" : `${s.text} · ${s.tier}`}</span>
            </div>
            {s.score !== null && <div className="mt-1.5"><Bar value={s.score} /></div>}
            <div className="text-sm text-muted-foreground mt-1">
              תחושת מסוגלות: {s.confidenceText}{s.gap ? " · פער אפשרי בין תחושה להתנהלות המדווחת" : ""}
            </div>
          </div>
        ))}
      </div>
    </Section>

    <Section title="נטיות ההתנהלות שלך">
      <div className="grid gap-3 sm:grid-cols-2">
        {m.tendencies.map((x) => (
          <div key={x.key} className={`rounded-xl border p-4 ${x.dominant ? "border-brand-orange bg-secondary/40" : "border-border bg-card"}`}>
            <div className="flex items-center justify-between gap-2">
              <strong>{x.name}</strong>
              {x.dominant && <span className="text-xs rounded-full bg-secondary text-secondary-foreground px-2 py-0.5">נטייה בולטת</span>}
            </div>
            <p className="text-sm text-muted-foreground mt-1">{x.count} מתוך 6 בחירות</p>
            <div className="mt-2"><Bar value={(x.count / 6) * 100} /></div>
            {x.dominant && <p className="mt-3 text-sm">{x.strength} {x.direction}</p>}
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground mt-3">
        {m.dominant.length ? "אלו נטיות אפשריות, לא תכונות אישיות מוחלטות." : "לא זוהתה נטייה מובילה ברורה; ייתכן שהדרך שלך משתנה לפי המצב."}
      </p>
    </Section>

    <Section title="מפת ההתפתחות האישית שלך">
      <p>כיווני התפתחות לאורך זמן, לא משימות מחייבות. בחרו את הכיוון שמתאים לכם ולשלב המקצועי שלכם.</p>
      {m.priorities.map((s) => (
        <div key={s.key} className="mt-4 rounded-2xl bg-card border border-border p-5 shadow-[var(--shadow-card)] break-inside-avoid">
          <h3 className="text-lg font-bold text-primary mb-2">{s.name}</h3>
          <p className="mb-2"><strong>מה זיהינו?</strong> {s.observation}</p>
          {s.gap && <p className="mb-2"><strong>פער אפשרי:</strong> {s.gap}</p>}
          <p className="mb-2"><strong>טיפ עסקי:</strong> {s.tip}</p>
          <p className="mb-2"><strong>דוגמה:</strong> {s.example}</p>
          <p className="mb-2"><strong>כיוון להתפתחות:</strong> {s.direction}</p>
          {s.firstStep && (
            <div className="mb-2 rounded-xl bg-secondary/70 px-4 py-3">
              <strong>צעד ראשון אפשרי:</strong> {s.firstStep}
            </div>
          )}
          <p><strong>שאלה למחשבה:</strong> {s.reflect}</p>
          {s.source && (
            <p className="text-xs text-muted-foreground mt-2">
              <a className="underline" href={s.url} target="_blank" rel="noopener noreferrer">{s.source}</a>
            </p>
          )}
        </div>
      ))}
      {!m.priorities.length && <p className="mt-3">לא זוהה תחום בעדיפות ברורה מתוך התחומים שנמדדו. אפשר לבחור תחום התפתחות לפי המטרות שלך.</p>}
    </Section>

    <Section title={m.closing.title}>
      {m.closing.paragraphs.map((p, i) => <p key={i} className="mb-3">{p}</p>)}
      <p className="font-bold whitespace-pre-line">{m.closing.signature}</p>
      <div className="mt-6 rounded-2xl border-2 border-secondary p-4 md:p-5">
        <p className="font-bold text-primary text-lg">{FOLLOW.title}</p>
        <p className="mt-1 text-[15px]">{FOLLOW.text}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {FOLLOW.links.map((l: { key: string; label: string; url: string }) => {
            const Icon = l.key === "instagram" ? Instagram : l.key === "facebook" ? Facebook : Mail;
            return (
              <a key={l.key} href={l.url} target={l.key === "email" ? undefined : "_blank"} rel="noopener noreferrer" dir={l.key === "email" ? "ltr" : undefined}
                className="inline-flex items-center gap-2 min-h-[44px] rounded-full bg-secondary px-4 py-2 font-semibold text-primary hover:bg-secondary/80">
                <Icon className="h-4 w-4" aria-hidden="true" />{l.label}
              </a>
            );
          })}
        </div>
      </div>
      <p className="text-xs text-muted-foreground mt-6">{DISCLAIMER}</p>
    </Section>
  </article>
);
