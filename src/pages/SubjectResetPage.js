import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth, usernameToPseudoEmail } from "../firebase";

const API = process.env.REACT_APP_API_URL || "http://localhost:8000";

// ── שלב 1: איפוס חד-פעמי לכניסה ראשונה ──
// מוצג רק לנבדק שעדיין משתמש בשם המשתמש/סיסמא ששלחנו לו מראש
// (needs_reset=True בשרת — ראו SubjectTosPage, שמנתב לכאן רק במקרה הזה).
// מבקש ממנו לבחור שם משתמש חדש משלו (לדוגמה שמו האמיתי באנגלית) וסיסמא
// חדשה, לפני שהוא ממשיך. זה *לא* משנה את השם שישמש לתיקייה בסטוראג' —
// זה נקבע רק דרך טופס הפרטים האישיים (SubjectDetailsPage), בעמוד הבא.
export default function SubjectResetPage() {
  const nav = useNavigate();
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    if (newUsername.trim().length < 3) {
      setError("שם המשתמש חייב להיות באורך 3 תווים לפחות"); return;
    }
    if (newPassword.length < 6) {
      setError("הסיסמא חייבת להיות באורך 6 תווים לפחות"); return;
    }
    if (newPassword !== confirmPassword) {
      setError("הסיסמאות שהוזנו לא תואמות"); return;
    }

    setLoading(true); setError("");
    try {
      const user = auth.currentUser;
      if (!user) { nav("/login?mode=signin", { replace: true }); return; }
      const idToken = await user.getIdToken();
      const res = await fetch(
        `${API}/auth/reset?new_username=${encodeURIComponent(newUsername.trim())}&new_password=${encodeURIComponent(newPassword)}`,
        { method: "POST", headers: { Authorization: `Bearer ${idToken}` } }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || "שגיאה בעדכון הפרטים");
      }
      // האיפוס שינה בשרת גם את הסיסמא וגם את ה-"אימייל" הפנימי של המשתמש —
      // Firebase מבטל אוטומטית את החיבור (הטוקן) הקודם בכל שינוי סיסמא, מטעמי
      // אבטחה (זה מה שגרם לשגיאת auth/user-token-expired שראינו קודם). לכן
      // לא מרעננים את הטוקן הישן — מתחברים מחדש, ממש עכשיו, עם שם המשתמש
      // והסיסמא החדשים שהנבדק בחר, מה שיוצר חיבור תקף מהתחלה.
      await signInWithEmailAndPassword(auth, usernameToPseudoEmail(newUsername), newPassword);
      // בעבר תמיד ניווטנו ל-/subject/details מכאן, בהנחה שמי שמגיע לעמוד הזה
      // הוא תמיד נבדק חדש-חדש. אבל עכשיו העמוד הזה יכול להופיע גם לנבדק
      // שכבר השלים פרופיל/סשנים בעבר, אם ה-admin אתחל לו מחדש את פרטי
      // הכניסה (needs_reset=True) כי הוא שכח את שם המשתמש/הסיסמא שבחר —
      // ראו reset_subject_credentials.py. לכן בודקים את המצב האמיתי מהשרת,
      // בדיוק כמו ב-SubjectTosPage אחרי אישור התנאים — כך שהוא יחזור בדיוק
      // למקום שבו הפסיק (כולל session_count וכל הסשנים שכבר נשמרו לו,
      // שהריסט הזה לא נוגע בהם בכלל).
      const freshToken = await auth.currentUser.getIdToken();
      const meRes = await fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${freshToken}` } });
      const me = await meRes.json().catch(() => ({}));
      if (!me.profile_completed) {
        nav("/subject/details");
      } else if (me.is_test_account) {
        nav("/subject/choose-session");
      } else {
        nav("/subject/confirm");
      }
    } catch (e) {
      setError(e.message || "שגיאה בעדכון הפרטים");
      setLoading(false);
    }
  };

  return (
    <div className="page" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", padding: "1.5rem" }}>
      <div className="container" style={{ maxWidth: 440 }}>
        <div className="card fade-up" style={{ padding: "2.5rem" }}>
          <h2 style={{ marginBottom: "0.5rem", textAlign: "center" }}>בחר/י שם משתמש וסיסמא</h2>
          <p style={{ marginBottom: "1.75rem", textAlign: "center", color: "var(--ink-muted)", fontSize: "0.92rem" }}>
            זו הכניסה הראשונה שלך. כדי שתוכל/י להתחבר בעצמך בפעם הבאה, נבחר
            עכשיו שם משתמש וסיסמא משלך (לדוגמה, השם שלך באנגלית).
          </p>

          <form onSubmit={submit}>
            <div className="field">
              <label>שם משתמש חדש</label>
              <input
                type="text" autoFocus
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="dana_cohen"
              />
            </div>
            <div className="field">
              <label>סיסמא חדשה</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div className="field">
              <label>אימות סיסמא</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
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

            {/* תזכורת לנבדק: אחרי השמירה, שם המשתמש/סיסמא ששלחנו לו מראש
                במייל כבר לא תקפים לכניסה — רק הפרטים החדשים שבחר כאן. */}
            <div style={{
              padding: "12px 14px", borderRadius: 8,
              background: "rgba(245, 166, 35, 0.12)", color: "#9a6400",
              fontSize: "0.88rem", lineHeight: 1.6, marginBottom: "1.25rem"
            }}>
              חשוב: יש לשמור את שם המשתמש והסיסמא החדשים שתבחר/י כאן במקום בטוח.
              מרגע השמירה, שם המשתמש והסיסמא שקיבלת במייל כבר לא יהיו תקפים —
              בכניסות הבאות תצטרך/י להשתמש רק בפרטים החדשים שבחרת עכשיו.
            </div>

            <div className="divider" />
            <button className="btn btn-primary btn-lg btn-full" type="submit" disabled={loading}>
              {loading ? "שומר/ת..." : "שמור והמשך →"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
