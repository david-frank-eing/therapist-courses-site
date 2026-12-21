import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { LEGAL_EMAIL } from "@/components/LegalLayout";
import { authLink } from "@/lib/board";
import { Plus } from "lucide-react";

// The frame of the public bulletin board (21/12/2026): its own small header and footer, with no link to the parts of
// the site that are still closed (courses, the dashboard, the assistant...). The site's own Header stays as it is for
// everything else.

export const BoardHeader = () => {
  const { user, isAdmin, signOut } = useAuth();
  const newHref = user ? "/board?new=1" : authLink("/board?new=1", true);
  return (
    <header className="sticky top-0 z-50 bg-card/95 backdrop-blur-sm border-b border-border border-t-4 border-t-brand-orange">
      <div className="container flex flex-wrap items-center justify-between gap-3 py-2 min-h-16 md:min-h-20">
        <Link to="/board" className="flex items-center gap-3" aria-label="ללוח המודעות">
          <img src="/logo.png" alt="הכול בידיים" className="h-12 md:h-14 w-auto" />
          <span className="text-lg md:text-xl font-bold text-primary">לוח מודעות למטפלים</span>
        </Link>
        <nav aria-label="לוח המודעות" className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Link to="/admin" className="px-3 py-2 text-sm text-muted-foreground hover:text-primary rounded-lg hover:bg-accent">
              ניהול
            </Link>
          )}
          {user ? (
            <>
              <Link to="/board/mine" className="px-3 py-2 text-muted-foreground hover:text-primary rounded-lg hover:bg-accent">
                המודעות שלי
              </Link>
              <button
                type="button"
                onClick={() => signOut()}
                className="px-3 py-2 text-sm text-muted-foreground hover:text-primary rounded-lg hover:bg-accent"
              >
                יציאה
              </button>
            </>
          ) : (
            <Link
              to={authLink("/board")}
              className="px-4 py-2 rounded-xl border border-input bg-card text-foreground hover:bg-accent"
            >
              התחברות
            </Link>
          )}
          <Link
            to={newHref}
            className="inline-flex items-center gap-1 px-5 py-2 rounded-full bg-brand-orange text-foreground font-bold shadow-card hover:bg-brand-orange/90"
          >
            <Plus size={18} />
            פרסם מודעה
          </Link>
        </nav>
      </div>
    </header>
  );
};

export const BoardFooter = () => (
  <footer className="bg-primary text-primary-foreground mt-auto">
    <div className="container py-7 flex flex-wrap items-center justify-between gap-4 text-sm">
      <span>לוח המודעות של הכול בידיים</span>
      <nav aria-label="קישורים" className="flex flex-wrap gap-x-5 gap-y-2">
        <Link to="/privacy" className="text-primary-foreground/80 hover:text-brand-orange">מדיניות פרטיות</Link>
        <Link to="/terms" className="text-primary-foreground/80 hover:text-brand-orange">תנאי שימוש</Link>
        <Link to="/accessibility" className="text-primary-foreground/80 hover:text-brand-orange">הצהרת נגישות</Link>
        <a href={`mailto:${LEGAL_EMAIL}`} className="text-primary-foreground/80 hover:text-brand-orange">יצירת קשר</a>
      </nav>
    </div>
  </footer>
);

export const BoardLayout = ({ children }: { children: ReactNode }) => (
  <div className="min-h-screen bg-background flex flex-col">
    <BoardHeader />
    {children}
    <BoardFooter />
  </div>
);
