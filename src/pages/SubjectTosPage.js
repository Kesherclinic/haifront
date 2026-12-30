import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { auth } from "../firebase";

const API = process.env.REACT_APP_API_URL || "http://localhost:8000";

// ── שלב 1: תנאי שימוש והסכמה מדעת — זרימת הנבדק האמיתית ──
// מופיע מיד אחרי ההתחברות (LoginPage), גם בכניסה ראשונה וגם בכניסה חוזרת
// ("בשני המקרים", כפי שהוגדר). זהו עמוד נפרד מ-ConsentPage הישן (שממשיך
// לשרת את זרימת הסגל ב-/staff ולא נוגעים בו) — אותו טקסט placeholder,
// עד שינוסח הטקסט המשפטי הסופי (שלב 4 בתוכנית העבודה).
//
// שלב 4 (המשך): לפני התיקון הזה, לחיצה על "אני מסכים/ה" הייתה רק UI — שום
// רשומה לא נשמרה בשום מקום. עכשיו הלחיצה שולחת POST ל-/subjects/me/consent,
// שיוצר רשומת הסכמה חדשה ב-Firestore (subject_id + מתי + לאיזה נוסח) — פעם
// אחת לכל לחיצה, כי המסך הזה מוצג בכל התחברות ולא רק בראשונה. זה קורה
// *לפני* הפנייה ל-/auth/me, כדי שההסכמה תתועד גם אם משהו נכשל בניווט שאחרי.
//
// אחרי האישור, פונים ל-GET /auth/me כדי לדעת לאן לנתב את הנבדק:
//   needs_reset           → מסך איפוס שם משתמש+סיסמא (זהו תמיד נבדק חדש)
//   needs_reset=False
//     + profile_completed=False → טופס פרטים אישיים (נבדק חדש, במקרה הקצה שהאיפוס כבר בוצע)
//     + profile_completed=True
//       + is_test_account=True  → מסך בחירת סשן (שלב 16 — חשבון-בדיקה קבוע בלבד)
//       + is_test_account=False → מסך אישור "סשן שני/שלישי" (נבדק חוזר אמיתי)
export default function SubjectTosPage() {
  const nav = useNavigate();
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const proceed = async () => {
    if (!agreed) return;
    setLoading(true);
    setError("");
    try {
      const user = auth.currentUser;
      if (!user) { nav("/login?mode=signin", { replace: true }); return; }
      const idToken = await user.getIdToken();
      const headers = { Authorization: `Bearer ${idToken}` };

      // תיעוד ההסכמה בפועל — ראו הערה בראש הקובץ. נכשל בשקט (לא חוסם את
      // המשך הזרימה) אם הרישום עצמו נכשל, כדי שבעיית תיעוד לא תעצור נבדק
      // מלהמשיך לבדיקה — אבל כן מנסים, בכל לחיצה.
      try {
        await fetch(`${API}/subjects/me/consent?policy_version=1.0`, {
          method: "POST",
          headers,
        });
      } catch (ce) {
        console.error("Failed to record consent:", ce);
      }

      const res = await fetch(`${API}/auth/me`, { headers });
      if (!res.ok) throw new Error("שגיאה בבדיקת מצב החשבון");
      const data = await res.json();

      if (data.needs_reset) {
        nav("/subject/reset");
      } else if (!data.profile_completed) {
        nav("/subject/details");
      } else if (data.is_test_account) {
        // שלב 16: חשבון-בדיקה קבוע — מסך בחירת סשן ייעודי במקום מסך האישור
        // הרגיל (SubjectConfirmPage), ראו SubjectChooseSessionPage.js.
        nav("/subject/choose-session");
      } else {
        nav("/subject/confirm");
      }
    } catch (e) {
      setError("משהו השתבש. נסה/י לרענן את העמוד ולהתחבר מחדש.");
      setLoading(false);
    }
  };

  return (
    <div className="page" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", padding: "1.5rem" }}>
      <div className="card fade-up" style={{ maxWidth: 620, width: "100%" }}>
        <h2 style={{ textAlign: "center", marginBottom: "1rem" }}>תנאי שימוש והסכמה מדעת</h2>

        <div style={{
          maxHeight: 420, overflowY: "auto", border: "1px solid var(--border)",
          borderRadius: 12, padding: "1.25rem", marginBottom: "1.5rem",
          lineHeight: 1.8, color: "var(--ink-soft)", fontSize: "0.92rem",
          background: "rgba(0,0,0,0.02)",
        }}>
          <p style={{ fontWeight: 700, color: "var(--ink)", marginBottom: "0.25rem" }}>
            טופס יידוע והסכמה לצילום, עיבוד דיגיטלי והעברת מידע רפואי
          </p>
          <p style={{ marginBottom: "0.25rem" }}>מרפאת קשר - אבחון וטיפול בהפרעות קשב וריכוז</p>
          <p style={{ marginBottom: "1.25rem", fontSize: "0.85rem", color: "var(--ink-muted)" }}>
            גרסה 1.0 - טיוטה לעיון ולאישור ההנהלה
          </p>

          <p style={{ fontWeight: 600, marginBottom: "0.35rem" }}>1. כללי</p>
          <p style={{ marginBottom: "1rem" }}>
            קשר-מרפאה רב תחומית לקשב וריכוז בע״מ, ח.פ. 513688010 (להלן: "הקליניקה"), היא בעלת
            השליטה במידע האישי והרפואי הנאסף ומעובד במסגרת ההליך. טופס זה נועד ליידע את המטופל או
            את הגורם המוסמך להסכים עבורו בדבר אופן איסוף המידע, עיבודו, מטרות השימוש בו, העברתו,
            שמירתו וזכויות המטופל.
          </p>

          <p style={{ fontWeight: 600, marginBottom: "0.35rem" }}>2. איסוף מידע ומטרות העיבוד</p>
          <p style={{ marginBottom: "1rem" }}>
            במסגרת תהליכי האבחון, ההערכה והטיפול, הקליניקה נעזרת בשיטות ובכלים מקצועיים וטכנולוגיים
            העשויים לכלול צילום והסרטת המטופל, לרבות פניו, הקלטת קול ודיבור, ראיונות, שאלונים,
            תשובות בכתב, תיעוד תגובות, הבעות פנים, ביצוע משימות ומאפיינים התנהגותיים, וכן איסוף
            ועיבוד מידע רפואי ואבחוני רלוונטי. המידע עשוי להיאסף במסגרת פעילות הצוות המקצועי או
            להתקבל מהמטופל, מנציגיו או מגורמים מורשים, לרבות באמצעות מערכות ייעודיות המשמשות את
            הקליניקה. איסוף המידע ועיבודו נועדו לצורך ביצוע תהליכי אבחון, הערכה, טיפול ומעקב, הפקת
            מדדים, ממצאים ותובנות מקצועיות ולתמיכה בעבודת הצוות המטפל.
          </p>

          <p style={{ fontWeight: 600, marginBottom: "0.35rem" }}>3. עיבוד דיגיטלי, בינה מלאכותית (AI) וספקים חיצוניים</p>
          <p style={{ marginBottom: "1rem" }}>
            לצורך ביצוע ההליך המקצועי, המידע עשוי להיות מועבר באמצעות מערכות ייעודיות ולעבור עיבוד
            וניתוח ממוחשב, לרבות באמצעות אלגוריתמים, מערכות בינה מלאכותית (AI) וספקי שירות ועיבוד
            מידע הפועלים מטעם הקליניקה. כלים אלה מיועדים לסייע ולתמוך בעבודת הצוות המקצועי. תוצריהם
            עשויים לכלול אי-דיוקים ואינם מהווים כשלעצמם אבחנה רפואית או תחליף לשיקול דעתו של הצוות
            המטפל. ספקים המעבדים מידע מטעם הקליניקה אינם מורשים לעשות שימוש עצמאי במידע או בתוצריו,
            לרבות לצורך אימון מודלים של בינה מלאכותית, מחקר עצמאי, פיתוח מוצרים או מסחור מידע.
          </p>

          <p style={{ fontWeight: 600, marginBottom: "0.35rem" }}>4. העברת מידע ועיבודו מחוץ לישראל</p>
          <p style={{ marginBottom: "1rem" }}>
            במסגרת ההליך, מידע אישי ורפואי עשוי להיות מועבר, מאוחסן ומעובד במדינות האזור הכלכלי
            האירופי (EEA), בהן חלות הוראות ה-GDPR. במסגרת מתן השירות, העיבוד עשוי לכלול גם גישה
            מורשית מרחוק ממדינות נוספות מחוץ לאזור זה, לצורך תמיכה, תחזוקה, תפעול ועיבוד המידע
            באמצעות ספקים הפועלים מטעם הקליניקה. העברת המידע, עיבודו והגישה אליו כפופים למטרות
            העיבוד המורשות, לחובות הסודיות הרפואית ולהוראות הדין החלות על הגנת הפרטיות, אבטחת המידע
            והעברתו מחוץ לישראל.
          </p>

          <p style={{ fontWeight: 600, marginBottom: "0.35rem" }}>5. תקופת עיבוד המידע ושמירתו</p>
          <p style={{ marginBottom: "1rem" }}>
            עיבוד המידע ושמירתו אצל ספקי העיבוד, לרבות חומרי הגלם, הסרטונים, ההקלטות, תוצרי העיבוד
            והגיבויים, יוגבלו לתקופה הנדרשת לצורך השלמת ההליך המקצועי ועד למסירת תוצאותיו למטופל,
            ובכל מקרה לא יעלו על שנה ממועד קבלת הנתונים. בתום תקופה זו יימחק המידע מסביבות ספקי
            העיבוד, בכפוף להוראות הדין. שמירת ממצאי האבחון, תוצרי העיבוד והמידע הנכלל ברשומה הרפואית
            של המטופל בקליניקה כפופה לחובות שמירת המידע החלות עליה לפי דין.
          </p>

          <p style={{ fontWeight: 600, marginBottom: "0.35rem" }}>6. מתן הסכמה ומשמעות אי-הסכמה</p>
          <p style={{ marginBottom: "1rem" }}>
            מתן ההסכמה להליך המתואר בטופס זה אינו מחויב על פי דין ותלוי ברצונו ובהסכמתו של המטופל
            או הגורם המוסמך להסכים עבורו. אי-מתן הסכמה עשוי להשפיע על האפשרות לבצע את ההליך האבחוני
            או הטיפולי בשיטה המתוארת. ניתן לפנות לקליניקה לבירור קיומן של חלופות מקצועיות, ככל
            שקיימות ומתאימות. ניתן לפנות לקליניקה בבקשה לחזרה מהסכמה. בקשה כאמור תיבחן בהתאם לנסיבות
            ולהוראות הדין, לרבות חובות שמירת המידע והשלכותיה על המשך ההליך המקצועי.
          </p>

          <p style={{ fontWeight: 600, marginBottom: "0.35rem" }}>7. זכויות המטופל ודרכי התקשרות</p>
          <p>
            למטופל עומדת זכות לעיין במידע האישי המוחזק על אודותיו, וכן לבקש תיקון או מחיקה של מידע
            בהתאם לתנאים הקבועים בסעיפים 13 ו-14 לחוק הגנת הפרטיות. זאת, לצד הזכויות המוקנות לו לפי
            חוק זכויות החולה ובהתאם להוראות הדין. לפניות, בירורים ומימוש זכויות, לרבות פניות
            המיועדות לממונה על הגנת הפרטיות (DPO), ניתן לפנות לקליניקה באמצעות: דוא״ל:
            info@kesherclinic.com, טלפון: *8543. מידע נוסף מופיע במדיניות פרטיות ותנאי שימוש של
            הקליניקה.
          </p>
        </div>

        <div
          style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: "1.5rem", cursor: "pointer" }}
          onClick={() => setAgreed((a) => !a)}
        >
          <div style={{
            width: 22, height: 22, borderRadius: 6, marginTop: 2,
            border: "2px solid " + (agreed ? "var(--accent)" : "var(--border)"),
            background: agreed ? "var(--accent)" : "transparent",
            display: "flex", alignItems: "center", justifyContent: "center",
            transition: "all 0.15s", flexShrink: 0,
          }}>
            {agreed && <span style={{ color: "#fff", fontSize: 14 }}>✓</span>}
          </div>
          <span style={{ color: "var(--ink-soft)", fontSize: "0.9rem", lineHeight: 1.7 }}>
            אני מאשר/ת כי קראתי והבנתי את המידע המפורט לעיל ואת מדיניות פרטיות ותנאי שימוש של
            הקליניקה, וכי ניתנה לי האפשרות לקבל הבהרות במידת הצורך. אני נותן/ת בזאת את הסכמתי מדעת
            ומרצוני החופשי לאיסוף המידע, לצילום, להקלטה, לעיבוד ולניתוח המידע האישי והרפואי, לרבות
            באמצעות מערכות בינה מלאכותית, ספקי עיבוד מידע חיצוניים והעברת מידע ועיבודו מחוץ לישראל,
            למטרות המפורטות בטופס זה. ככל שהסכמתי ניתנת עבור אדם אחר, אני מאשר/ת כי אני מוסמך/ת כדין
            לתת הסכמה זו עבורו.
          </span>
        </div>

        {error && (
          <div style={{
            padding: "10px 14px", borderRadius: 8,
            background: "var(--coral-soft)", color: "var(--coral)",
            fontSize: "0.9rem", marginBottom: "1rem"
          }}>
            {error}
          </div>
        )}

        <div className="divider" />
        <button className="btn btn-primary btn-lg btn-full" onClick={proceed} disabled={!agreed || loading}>
          {loading ? "בודק/ת..." : "אני מסכים/ה, המשך"}
        </button>
      </div>
    </div>
  );
}
