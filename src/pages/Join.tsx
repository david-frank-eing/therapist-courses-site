import { LandingForm } from "@/components/landing/LandingForm";
import { Illustration, LandingFooter, Logo, ToFormButton, useLandingPage } from "@/components/landing/LandingParts";

// "/join": the first of the two lead pages (mockup 1). On a phone the form comes after the text.

const HELP = [
  ["להביא מטופלים", "איפה מתחילים, למי פונים ומה אומרים."],
  ["לדבר על העבודה שלכם", "פרסום ושיווק שנשמעים כמו שאתם מדברים."],
  ["לעשות סדר", "יומן, תזכורות, הוצאות וקבלות."],
  ["לחסוך זמן", "כלי AI פשוטים לעבודה היומיומית בעסק."],
];

const Join = () => {
  useLandingPage("join", "הגיע הזמן לצאת מהצל | הכול בידיים");
  return (
    <div className="lp lp-join">
      <header><Logo /></header>
      <main>
        <Illustration />
        <div className="grid-wrap">
          <div className="words" data-area="K62">
            <h1>הגיע הזמן לצאת מהצל</h1>
            <ToFormButton />
            <p className="lead">ב"הכול בידיים" תלמדו להכיר לאנשים את הקליניקה שלכם, בדרך שלכם ובלי להרגיש שאתם מוכרים.</p>
            <h2 className="lp-sub">למי זה מיועד</h2>
            <p>למטפלים ולמטפלות במגע: עיסוי, רפלקסולוגיה, שיאצו וכל טיפול שנעשה בידיים. גם למי שסיימו עכשיו ללמוד, וגם למי שהקליניקה שלהם פועלת שנים ועדיין יש בה שעות פנויות.</p>
            <h2 className="lp-sub">במה נעזור</h2>
            <ul>
              {HELP.map(([t, d]) => <li key={t}><b>{t}</b>{d}</li>)}
            </ul>
          </div>
          <LandingForm page="join" title="השאירו פרטים ונחזור אליכם" button="שליחה" area="K63" />
        </div>
      </main>
      <LandingFooter />
    </div>
  );
};

export default Join;
