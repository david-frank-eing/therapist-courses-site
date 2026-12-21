import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCw } from "lucide-react";

// Admin tab "מדד הקליניקה": the pilot's statistics (/pilot/assessment), written so a therapist reads them at a glance
// (David, 21/12/2026: the first version, a table of terms, was not understandable). Counts and averages only; the server
// (netlify/functions/pilot-assessment-stats.mjs) checks that the caller is the admin and hides small groups:
// below minTotal completions only the totals, a count of 1-2 comes back as null, shown as "1–2" and never as the number
// (David, 21/12/2026: a "פחות מ־3" in every row was confusing; those answers are now gathered in one line under each question).

type Cell = number | null;
interface Domain { key: string; name: string; measured: number; notMeasured: Cell; mean: number | null; confidenceMean: number | null; gaps: Cell; strength: Cell; direction: Cell }
interface Stats {
  completions: number; starts: number; detailed: boolean; minTotal: number; minCell?: number; minMean?: number;
  mail: { sent: number; failed: number; testMode: number };
  overall?: { measured: number; notMeasured: Cell; mean: number | null; tier?: string };
  domains?: Domain[];
  tendencies?: { none: Cell; one: Cell; two: Cell; byStyle: { key: string; name: string; count: Cell }[] };
  profile?: { id: string; title: string; multi: boolean; answered: Cell; options: { label: string; count: Cell }[] }[];
}

// the report's four levels (scoring.js tier): up to 25, 50, 75, above
const BANDS = [
  { to: 25, label: "טרם מבוסס", cls: "bg-rose-200" },
  { to: 50, label: "בתהליך בנייה", cls: "bg-amber-200" },
  { to: 75, label: "מבוסס חלקית", cls: "bg-sky-200" },
  { to: 100, label: "מבוסס היטב", cls: "bg-emerald-200" },
];
const band = (x: number) => BANDS.find((b) => x <= b.to) ?? BANDS[3];
const pct = (x: number) => `${Math.round(x)}`;
const people = (n: number) => (n === 1 ? "אדם אחד" : `${n} אנשים`);
const few = (n: Cell) => (n === null ? "1–2 אנשים" : people(n));

// a horizontal bar, 0-100
const Bar = ({ value, tone = "solid", label }: { value: number | null; tone?: "solid" | "light"; label: string }) => (
  <div className="flex items-center gap-2">
    <div className="h-3 flex-1 rounded-full bg-muted overflow-hidden" role="img" aria-label={value === null ? `${label}: אין עדיין מספיק נתונים` : `${label}: ${pct(value)} מתוך 100`}>
      {value !== null && <div className={`h-full rounded-full ${tone === "solid" ? "bg-primary" : "bg-primary/35"}`} style={{ width: `${Math.max(2, Math.min(100, value))}%` }} />}
    </div>
    <span className="w-10 text-sm tabular-nums text-left" dir="ltr">{value === null ? "—" : pct(value)}</span>
  </div>
);

// counts out of a total, as bars: only the answers that 3 or more chose get a bar; the answers that one or two chose
// (a hidden count) and those nobody chose are each gathered in one line underneath, so "1–2" is not repeated row after row
const Counts = ({ items, of }: { items: { label: string; count: Cell }[]; of: number }) => {
  const shown = items.filter((x) => x.count !== null && x.count > 0).sort((a, b) => b.count! - a.count!);
  const few12 = items.filter((x) => x.count === null).map((x) => x.label);
  const none = items.filter((x) => x.count === 0).map((x) => x.label);
  return (
    <div className="grid gap-1.5">
      {shown.map((x) => (
        <div key={x.label} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] sm:grid-cols-[minmax(0,14rem)_1fr_auto] items-center gap-3 text-sm">
          <span>{x.label}</span>
          <div className="h-2.5 rounded-full bg-muted overflow-hidden">
            {of > 0 && <div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.max(2, Math.min(100, (x.count! / of) * 100))}%` }} />}
          </div>
          <span className="text-muted-foreground tabular-nums">{x.count}</span>
        </div>
      ))}
      {few12.length > 0 && <p className="text-xs text-muted-foreground mt-1"><span className="text-foreground">בחרו אחד או שניים:</span> {few12.join(" · ")}</p>}
      {none.length > 0 && <p className="text-xs text-muted-foreground"><span className="text-foreground">אף אחד לא בחר:</span> {none.join(" · ")}</p>}
    </div>
  );
};

const Section = ({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) => (
  <Card className="p-5">
    <h3 className="font-bold text-lg">{title}</h3>
    {intro ? <p className="text-sm text-muted-foreground mt-1 mb-4 max-w-3xl">{intro}</p> : <div className="mb-3" />}
    {children}
  </Card>
);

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
  if (!s) return null;

  const minMean = s.minMean ?? 5;
  // "starts" counts new sign-ups (the entry form), see pilot-assessment.mjs
  const funnel: [string, number, string][] = [
    ["נרשמו", s.starts, "מילאו את טופס הכניסה וקיבלו קישור"],
    ["סיימו את השאלון", s.completions, "ענו עד הסוף ושלחו"],
    ["קיבלו את הדוח במייל", s.mail.sent, "הדוח האישי יצא אליהם"],
  ];
  const top = Math.max(1, s.starts, s.completions, s.mail.sent);
  const ranked = (s.domains ?? []).filter((d) => d.mean !== null).sort((a, b) => b.mean! - a.mean!);
  const domains = [...ranked, ...(s.domains ?? []).filter((d) => d.mean === null)];
  const overallLabel = (m: number) => s.overall?.tier ?? band(m).label;

  return (
    <div className="grid gap-5">
      <div className="flex items-start justify-between gap-3">
        <div className="max-w-3xl">
          <h2 className="font-bold text-xl">תמונה כללית של מי שמילא את השאלון</h2>
          <p className="text-muted-foreground text-sm mt-1">
            כאן רואים את כל המשתתפים יחד, בלי שמות: כמה הגיעו עד הסוף, באילו תחומים הם חזקים ובאילו הם צריכים חיזוק.
            כדי לשמור על פרטיות, כשרק אחד או שניים בחרו משהו לא כתוב המספר המדויק אלא "1–2", כדי שלא יהיה אפשר לזהות מי זה.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} className="gap-1 shrink-0"><RefreshCw className="h-4 w-4" />רענון</Button>
      </div>

      <Section title="כמה הגיעו עד הסוף">
        <div className="grid gap-3">
          {funnel.map(([label, v, hint]) => (
            <div key={label} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] sm:grid-cols-[minmax(0,14rem)_1fr_auto] items-center gap-3">
              <div><div className="font-semibold text-sm">{label}</div><div className="text-xs text-muted-foreground">{hint}</div></div>
              <div className="h-4 rounded-full bg-muted overflow-hidden"><div className="h-full rounded-full bg-primary" style={{ width: `${v ? Math.max(2, (v / top) * 100) : 0}%` }} /></div>
              <div className="text-xl font-bold text-primary tabular-nums w-10 text-left" dir="ltr">{v}</div>
            </div>
          ))}
        </div>
        {s.mail.failed > 0 && <p className="text-sm text-destructive mt-3">{s.mail.failed === 1 ? "דוח אחד לא נשלח" : `${s.mail.failed} דוחות לא נשלחו`} בגלל תקלה במייל.</p>}
        {s.mail.testMode > 0 && <p className="text-sm text-muted-foreground mt-2">{s.mail.testMode === 1 ? "השלמה אחת הייתה" : `${s.mail.testMode} השלמות היו`} במצב בדיקה, בלי שליחת מייל.</p>}
      </Section>

      {!s.detailed ? (
        <Card className="p-5 grid gap-3">
          <h3 className="font-bold text-lg">הגרפים של התחומים עוד לא פתוחים</h3>
          <p className="text-sm text-muted-foreground max-w-3xl">
            הם ייפתחו כש־{s.minTotal} אנשים יסיימו את השאלון, כדי שלא יהיה אפשר לזהות אף משתתף מתוך הממוצעים.
          </p>
          <div className="flex items-center gap-3">
            <div className="h-3 flex-1 rounded-full bg-muted overflow-hidden"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (s.completions / s.minTotal) * 100)}%` }} /></div>
            <span className="text-sm whitespace-nowrap">סיימו {s.completions} מתוך {s.minTotal}</span>
          </div>
          <p className="text-sm">{s.minTotal - s.completions === 1 ? "עוד אדם אחד שיסיים, והגרפים ייפתחו." : `עוד ${s.minTotal - s.completions} אנשים שיסיימו, והגרפים ייפתחו.`}</p>
        </Card>
      ) : (
        <>
          <Section title="איך לקרוא את הציונים" intro="כל ציון כאן הוא בין 0 ל־100, כמו בדוח שהמשתתפים קיבלו. ככל שהציון גבוה יותר, המשתתפים מדווחים שהם כבר עושים יותר בתחום הזה בפועל. הצבעים הם ארבע הרמות שמופיעות בדוח:">
            <div className="flex rounded-lg overflow-hidden text-xs sm:text-sm text-center" dir="ltr">
              {BANDS.map((b, i) => (
                <div key={b.label} className={`${b.cls} flex-1 py-2 px-1 text-slate-800`}>
                  <div className="font-semibold" dir="rtl">{b.label}</div>
                  <div className="tabular-nums">{i === 0 ? 0 : BANDS[i - 1].to + 1}–{b.to}</div>
                </div>
              ))}
            </div>
          </Section>

          <Section title="הציון הכללי">
            {s.overall?.mean === null || s.overall?.mean === undefined ? (
              <p className="text-sm text-muted-foreground">עדיין אין מספיק משתתפים עם ציון כולל (צריך לפחות {minMean}).</p>
            ) : (
              <div className="grid gap-3">
                <div className="flex items-baseline gap-3 flex-wrap">
                  <span className="text-4xl font-bold text-primary tabular-nums">{pct(s.overall.mean)}</span>
                  <span className="text-muted-foreground">מתוך 100</span>
                  <span className={`${band(s.overall.mean).cls} rounded-full px-3 py-0.5 text-sm text-slate-800`}>{overallLabel(s.overall.mean)}</span>
                </div>
                <div className="relative h-3 flex rounded-full" dir="ltr" role="img" aria-label={`ממוצע ${pct(s.overall.mean)} מתוך 100`}>
                  {BANDS.map((b, i) => <div key={b.label} className={`${b.cls} flex-1 ${i === 0 ? "rounded-l-full" : ""} ${i === 3 ? "rounded-r-full" : ""}`} />)}
                  <div className="absolute top-[-4px] h-5 w-1 rounded bg-foreground" style={{ left: `calc(${s.overall.mean}% - 2px)` }} />
                </div>
                <p className="text-sm text-muted-foreground">
                  בממוצע, המשתתפים נמצאים ברמה "{overallLabel(s.overall.mean)}". החישוב מבוסס על {people(s.overall.measured)}
                  {s.overall.notMeasured ? `, ואצל ${few(s.overall.notMeasured)} לא היה מספיק מידע לציון כולל` : ""}.
                </p>
              </div>
            )}
          </Section>

          <Section
            title="לפי תחום"
            intro={<>
              לכל תחום שני פסים. <b className="text-foreground">עושים בפועל</b>: עד כמה המשתתפים מדווחים שהם כבר פועלים בתחום.{" "}
              <b className="text-foreground">מרגישים ביטחון</b>: עד כמה הם מרגישים שהם יודעים איך לעשות את זה. התחומים מסודרים מהחזק לחלש.
            </>}
          >
            <div className="flex gap-4 text-xs text-muted-foreground mb-4">
              <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-5 rounded-full bg-primary" />עושים בפועל</span>
              <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-5 rounded-full bg-primary/35" />מרגישים ביטחון</span>
            </div>
            {ranked.length >= 2 && (
              <p className="text-sm mb-4">
                התחום החזק ביותר: <b>{ranked[0].name}</b> ({pct(ranked[0].mean!)}). התחום שהכי צריך חיזוק: <b>{ranked[ranked.length - 1].name}</b> ({pct(ranked[ranked.length - 1].mean!)}).
              </p>
            )}
            <div className="grid gap-5">
              {domains.map((d) => {
                const notes = [
                  d.strength !== 0 && `הופיע כחוזקה בדוח של ${few(d.strength)}`,
                  d.direction !== 0 && `הוצע כצעד ראשון בדוח של ${few(d.direction)}`,
                  d.gaps !== 0 && `פער גדול בין הביטחון לעשייה אצל ${few(d.gaps)}`,
                ].filter(Boolean);
                return (
                  <div key={d.key} className="grid gap-1.5">
                    <div className="font-semibold">{d.name}</div>
                    <Bar value={d.mean} label={`${d.name}, עושים בפועל`} />
                    <Bar value={d.confidenceMean} tone="light" label={`${d.name}, מרגישים ביטחון`} />
                    {d.mean === null && <p className="text-xs text-muted-foreground">עדיין אין מספיק תשובות בתחום הזה (צריך לפחות {minMean}).</p>}
                    {notes.length > 0 && <p className="text-xs text-muted-foreground">{notes.join(" · ")}</p>}
                  </div>
                );
              })}
            </div>
            <details className="mt-5 text-sm text-muted-foreground">
              <summary className="cursor-pointer text-foreground">מה זה "חוזקה", "צעד ראשון" ו"פער"?</summary>
              <ul className="mt-2 grid gap-1 list-disc ps-5">
                <li><b className="text-foreground">חוזקה</b>: בכמה דוחות התחום הופיע ברשימת החוזקות (ציון 75 ומעלה).</li>
                <li><b className="text-foreground">צעד ראשון</b>: בכמה דוחות התחום הוצע כמקום להתחיל בו לחזק (מהתחומים הנמוכים של אותו אדם).</li>
                <li><b className="text-foreground">פער</b>: אצל כמה אנשים התחושה והעשייה רחוקות זו מזו ב־30 נקודות או יותר, למשל מרגישים בטוחים אבל עדיין לא עושים, או להפך.</li>
              </ul>
            </details>
          </Section>

          {s.tendencies && (
            <Section title="נטיות התנהלות" intro="בדוח כל משתתף מקבל עד שתי נטיות שמתארות איך הוא נוטה לפעול. כאן רואים כמה אנשים קיבלו כל נטייה.">
              <Counts items={s.tendencies.byStyle.map((x) => ({ label: x.name, count: x.count }))} of={s.completions} />
              <p className="text-sm text-muted-foreground mt-3">
                נטייה אחת בולטת: {few(s.tendencies.one)} · שתי נטיות: {few(s.tendencies.two)} · בלי נטייה בולטת: {few(s.tendencies.none)}
              </p>
            </Section>
          )}

          {s.profile && (
            <Section title="מי המשתתפים" intro="התשובות לשאלות ההיכרות שבתחילת השאלון. המספר ליד כל פס הוא כמה אנשים בחרו בתשובה הזאת.">
              <div className="grid gap-6 md:grid-cols-2">
                {s.profile.map((p) => (
                  <div key={p.id}>
                    <div className="font-semibold text-sm">{p.title}</div>
                    <div className="text-xs text-muted-foreground mb-2">ענו: {few(p.answered)}{p.multi ? " · אפשר היה לבחור כמה תשובות" : ""}</div>
                    <Counts items={p.options} of={p.answered ?? 0} />
                  </div>
                ))}
              </div>
            </Section>
          )}
        </>
      )}
    </div>
  );
};
