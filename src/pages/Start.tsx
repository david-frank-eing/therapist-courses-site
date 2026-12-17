import { LandingForm } from "@/components/landing/LandingForm";
import { Illustration, LandingFooter, Logo, ToFormButton, useLandingPage } from "@/components/landing/LandingParts";

// "/start": the second of the two lead pages (mockup 2). On a phone the form comes after all the content.

const Start = () => {
  useLandingPage("start", "אתם יודעים לטפל, נעזור עם כל השאר | הכול בידיים");
  return (
    <div className="lp lp-start">
      <main>
      <div className="hero">
        <div className="side" data-area="K64">
          <Logo />
          <h1>אתם יודעים לטפל. <em>נעזור לכם עם כל השאר.</em></h1>
          <p className="lead">מידע בעברית למטפלים במגע: איך מביאים מטופלים, מה מפרסמים ואיך שומרים על סדר בעסק. בשפה פשוטה, צעד אחרי צעד.</p>
          <ToFormButton />
          <LandingForm page="start" title="רוצים לשמוע עוד?" button="תחזרו אליי" area="K65" />
        </div>
        <Illustration />
      </div>
      <div className="help">
        <div><h2>מטופלים</h2><p>בוחרים דרך אחת להתחיל ממנה, ויודעים מה לעשות כבר השבוע.</p></div>
        <div><h2>שיווק</h2><p>מנסחים פנייה ופרסום ברורים וכנים, בלי הבטחות מנופחות.</p></div>
        <div><h2>ניהול</h2><p>היומן, הכסף והקבלות במקום מסודר, כדי שהראש יהיה פנוי לטיפול.</p></div>
      </div>
      <div className="who">
        <h2>זה בשבילכם אם</h2>
        <ul className="chips">
          <li>סיימתם ללמוד ולא ברור איך מתחילים</li>
          <li>יש ביומן שעות פנויות</li>
          <li>פרסום מרגיש לכם לא נוח</li>
          <li>הניירת מתפזרת לכם</li>
        </ul>
        <p>עיסוי, רפלקסולוגיה, שיאצו או כל טיפול אחר שנעשה בידיים.</p>
      </div>
      </main>
      <LandingFooter />
    </div>
  );
};

export default Start;
