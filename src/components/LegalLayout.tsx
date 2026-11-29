import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

// Shared frame of the three legal pages (privacy, terms, accessibility). A small header like /welcome (no site menu:
// the menu leads to pages that are closed to guests while the site is in maintenance mode), a readable text column,
// and links to the other legal pages at the bottom.

export const LEGAL_EMAIL = "hakolbayadaim@gmail.com";
export const LEGAL_UPDATED = "29 בנובמבר 2026";

export const LegalSection = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-3">
    <h2 className="text-xl font-bold text-foreground">{title}</h2>
    {children}
  </section>
);

export const LegalList = ({ items }: { items: ReactNode[] }) => (
  <ul className="list-disc pr-6 space-y-2 text-foreground">
    {items.map((it, i) => <li key={i}>{it}</li>)}
  </ul>
);

export const LegalLayout = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="min-h-screen bg-background">
    <header className="border-t-4 border-brand-orange bg-card border-b border-border">
      <div className="container flex items-center justify-between h-16">
        <Link to="/welcome"><img src="/logo.png" alt="הכול בידיים - מרכז מידע למטפלים במגע" className="h-12 w-auto" /></Link>
        <Button asChild variant="ghost" size="sm"><Link to="/assistant">לעוזר העסקי</Link></Button>
      </div>
    </header>
    <main className="container max-w-3xl py-10 md:py-14 space-y-8 text-right leading-relaxed">
      <div className="space-y-2">
        <h1 className="text-3xl md:text-4xl font-extrabold text-foreground">{title}</h1>
        <p className="text-sm text-muted-foreground">עודכן לאחרונה: {LEGAL_UPDATED}</p>
        {/* remove when the lawyer approved the three documents */}
        <p className="rounded-md border border-brand-orange bg-card p-3 text-sm font-semibold text-foreground">טיוטה, בבדיקה. המסמך עדיין לא עבר בדיקה משפטית והוא עשוי להשתנות.</p>
      </div>
      {children}
      <nav aria-label="מסמכים משפטיים" className="border-t border-border pt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <Link className="text-brand-orange underline" to="/privacy">מדיניות פרטיות</Link>
        <Link className="text-brand-orange underline" to="/terms">תנאי שימוש</Link>
        <Link className="text-brand-orange underline" to="/accessibility">הצהרת נגישות</Link>
      </nav>
    </main>
  </div>
);
