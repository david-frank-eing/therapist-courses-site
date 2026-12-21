import { useState, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { z } from "zod";
import { authErrorHe } from "@/lib/authErrors";

type Mode = "login" | "signup" | "forgot";

const emailSchema = z.string().email("כתובת אימייל לא תקינה");
const passwordSchema = z.string().min(6, "הסיסמה חייבת להכיל לפחות 6 תווים");

const titles: Record<Mode, { title: string; description: string }> = {
  login: { title: "התחברות", description: "התחברו לחשבון שלכם כדי לצפות בקורסים" },
  signup: { title: "הרשמה", description: "צרו חשבון חדש והתחילו ללמוד" },
  forgot: { title: "שחזור סיסמה", description: "הזינו את האימייל שלכם ונשלח קישור לאיפוס הסיסמה" },
};

const Auth = () => {
  const [searchParams] = useSearchParams();
  // /auth?mode=signup opens straight on the sign-up form (used by the /welcome page)
  const [mode, setMode] = useState<Mode>(searchParams.get("mode") === "signup" ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  const { user, signIn, signUp, resetPassword } = useAuth();
  const navigate = useNavigate();
  // only a path on this site: "?redirect=https://other.site" or "//other.site" falls back to /home
  const asked = searchParams.get("redirect") || "";
  const redirectTo = /^\/(?![\/\\])/.test(asked) ? asked : "/home";
  // coming from the bulletin board (21/12/2026): the page speaks about the board and leads back to it
  const fromBoard = redirectTo.startsWith("/board");
  const [confirmSentTo, setConfirmSentTo] = useState("");
  const { toast } = useToast();

  useEffect(() => {
    if (user) {
      // Use full page navigation so static files (e.g. /carlos-dashboard/) load correctly
      window.location.href = redirectTo;
    }
  }, [user, redirectTo]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrors({});
  };

  const validateForm = () => {
    const newErrors: { email?: string; password?: string } = {};

    const emailResult = emailSchema.safeParse(email);
    if (!emailResult.success) {
      newErrors.email = emailResult.error.errors[0].message;
    }

    if (mode !== "forgot") {
      const passwordResult = passwordSchema.safeParse(password);
      if (!passwordResult.success) {
        newErrors.password = passwordResult.error.errors[0].message;
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;

    setIsSubmitting(true);

    try {
      if (mode === "forgot") {
        const { error } = await resetPassword(email);
        if (error) {
          toast({ title: "לא הצלחנו", description: authErrorHe(error), variant: "destructive" });
        } else {
          toast({
            title: "הקישור נשלח",
            description: "אם קיים חשבון עם אימייל זה, נשלח אליו קישור לאיפוס הסיסמה. בדקו גם בתיקיית הספאם.",
          });
          switchMode("login");
        }
      } else if (mode === "login") {
        const { error } = await signIn(email, password);
        if (error) {
          if (error.message.includes("Invalid login credentials")) {
            toast({
              title: "שגיאת התחברות",
              description: "אימייל או סיסמה שגויים",
              variant: "destructive",
            });
          } else {
            toast({ title: "לא הצלחנו", description: authErrorHe(error), variant: "destructive" });
          }
        } else {
          toast({ title: "התחברת בהצלחה!", description: "ברוכים הבאים למרחב למטפלים" });
          window.location.href = redirectTo;
        }
      } else {
        const { error, needsConfirm } = await signUp(email, password, fullName, redirectTo);
        if (error) {
          if (error.message.includes("User already registered")) {
            toast({
              title: "משתמש קיים",
              description: "כתובת האימייל הזו כבר רשומה במערכת",
              variant: "destructive",
            });
          } else {
            toast({ title: "לא הצלחנו", description: authErrorHe(error), variant: "destructive" });
          }
        } else {
          if (needsConfirm) {
            // the account waits for the email to be confirmed; the link in it leads back to redirectTo
            setConfirmSentTo(email);
          } else {
            toast({ title: "נרשמת בהצלחה!", description: "ברוכים הבאים למרחב למטפלים" });
            window.location.href = redirectTo;
          }
        }
      }
    } catch (error) {
      toast({
        title: "שגיאה",
        description: "אירעה שגיאה בלתי צפויה",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitLabel =
    mode === "login" ? "התחברות" : mode === "signup" ? "הרשמה" : "שליחת קישור איפוס";
  const submitLoadingLabel =
    mode === "login" ? "מתחבר..." : mode === "signup" ? "נרשם..." : "שולח...";

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <a href={fromBoard ? "/board" : "/"} className="inline-flex items-center gap-2 mb-4">
            <img src="/logo.png" alt="הכול בידיים - מרכז מידע למטפלים במגע" className="h-24 w-auto" />
          </a>
          {fromBoard ? (
            <>
              <h1 className="text-2xl font-bold text-foreground">לוח מודעות למטפלים</h1>
              <p className="text-muted-foreground mt-2">ההרשמה והפרסום בחינם. אחרי ההרשמה חוזרים ישר ללוח.</p>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-foreground">מרחב למטפלים</h1>
              <p className="text-muted-foreground mt-2">הצד העסקי של הקליניקה</p>
            </>
          )}
        </div>

        {confirmSentTo ? (
          <Card className="shadow-card">
            <CardHeader className="text-center">
              <CardTitle>כמעט סיימנו</CardTitle>
              <CardDescription>
                שלחנו מייל אל <span dir="ltr">{confirmSentTo}</span>. לחיצה על הקישור שבו מאשרת את הכתובת
                {fromBoard ? " ומחזירה אותך ישר לטופס המודעה." : " ומכניסה אותך לחשבון."}
              </CardDescription>
            </CardHeader>
            <CardContent className="text-center text-sm text-muted-foreground space-y-3">
              <p>המייל לא הגיע תוך כמה דקות? כדאי לבדוק בתיקיית הספאם.</p>
              <button type="button" className="text-primary hover:underline" onClick={() => { setConfirmSentTo(""); switchMode("login"); }}>
                כבר אישרתי, להתחברות
              </button>
            </CardContent>
          </Card>
        ) : (

        <Card className="shadow-card">
          <CardHeader className="text-center">
            <CardTitle>{titles[mode].title}</CardTitle>
            <CardDescription>
              {fromBoard && mode === "signup"
                ? "צרו חשבון כדי לפרסם מודעה בלוח"
                : fromBoard && mode === "login"
                  ? "התחברו כדי לפרסם ולנהל את המודעות שלכם"
                  : titles[mode].description}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" && (
                <div className="space-y-2">
                  <Label htmlFor="fullName">שם מלא</Label>
                  <Input
                    id="fullName"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="ישראל ישראלי"
                    dir="rtl"
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="email">אימייל</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setErrors({ ...errors, email: undefined });
                  }}
                  placeholder="email@example.com"
                  dir="ltr"
                  className={errors.email ? "border-destructive" : ""}
                />
                {errors.email && <p className="text-sm text-destructive">{errors.email}</p>}
              </div>

              {mode !== "forgot" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">סיסמה</Label>
                    {mode === "login" && (
                      <button
                        type="button"
                        onClick={() => switchMode("forgot")}
                        className="text-primary hover:underline text-sm"
                      >
                        שכחת סיסמה?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setErrors({ ...errors, password: undefined });
                      }}
                      placeholder="••••••••"
                      dir="ltr"
                      className={errors.password ? "border-destructive" : ""}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "הסתר סיסמה" : "הצג סיסמה"}
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="text-sm text-destructive">{errors.password}</p>
                  )}
                </div>
              )}

              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="ml-2 h-4 w-4 animate-spin" />
                    {submitLoadingLabel}
                  </>
                ) : (
                  submitLabel
                )}
              </Button>
            </form>

            <div className="mt-6 text-center">
              {mode === "login" && (
                <button
                  type="button"
                  onClick={() => switchMode("signup")}
                  className="text-primary hover:underline text-sm"
                >
                  אין לכם חשבון? הירשמו עכשיו
                </button>
              )}
              {mode === "signup" && (
                <>
                  <p className="text-xs text-muted-foreground">
                    בהרשמה אתם מאשרים את <Link to="/terms" className="underline">תנאי השימוש</Link> ואת <Link to="/privacy" className="underline">מדיניות הפרטיות</Link>.
                  </p>
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="text-primary hover:underline text-sm"
                  >
                    כבר יש לכם חשבון? התחברו
                  </button>
                </>
              )}
              {mode === "forgot" && (
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="text-primary hover:underline text-sm"
                >
                  חזרה להתחברות
                </button>
              )}
            </div>
          </CardContent>
        </Card>
        )}
      </div>
    </div>
  );
};

export default Auth;
