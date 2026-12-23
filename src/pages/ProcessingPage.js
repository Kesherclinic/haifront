import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { auth } from "../firebase";

const API = process.env.REACT_APP_API_URL || "http://localhost:8000";

// שלב 7 (תוכנית העבודה — אבטחה ופרטיות): קישור מערכת ההרשמה לסשן הבא.
const NEXT_SESSION_REGISTRATION_LINK = "https://kesher.hawana.cloud/";
// שלב 2.4/2.5 (תוכנית העבודה — אבטחה ופרטיות): GET /sessions/{id} דורש כעת
// טוקן אמיתי (נבדק או admin) ובודק בעלות על הסשן הספציפי הזה — ראו main.py,
// verify_subject_or_admin_token. קודם העמוד הזה לא שלח שום הדר אימות כלל,
// כלומר כל הקריאה הזו הייתה נכשלת (401) בלי שמישהו שם לב — מצב ניתוח
// ביומטרי מושבת כרגע ולכן זה לא היה בולט (הסטטוס פשוט נשאר "מעבד..." לנצח
// בכל מקרה, גם לפני התיקון). עדיין מתקנים כדי שהעמוד יעבוד נכון כשהניתוח
// יופעל בחזרה בעתיד.

export default function ProcessingPage() {
  const { sessionId } = useParams();
  const nav = useNavigate();
  const [status, setStatus]   = useState({ status: "processing", progress: 0, stage: "processing" });
  const [dots, setDots]       = useState(".");
  // שלב 7: מצב הסיום בפועל (במקום לחכות ל-"complete" שלעולם לא מגיע כל עוד
  // הניתוח הביומטרי מושבת) — "register" = להציג כפתור הרשמה לסשן הבא,
  // "thankyou" = זה היה הסשן השלישי, להציג מסך תודה בלי כפתור המשך.
  const [doneStage, setDoneStage] = useState(null);

  // Animated dots
  useEffect(() => {
    const t = setInterval(() => setDots(d => d.length >= 3 ? "." : d + "."), 500);
    return () => clearInterval(t);
  }, []);

  // Poll for status
  useEffect(() => {
    const poll = setInterval(async () => {
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) return; // לא מחובר — נדלג על הטיק הזה, ננסה שוב בעוד 2 שניות
        const res = await fetch(`${API}/sessions/${sessionId}`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!res.ok) return; // 401/403/404 — לא זוכים לעדכון בטיק הזה
        const data = await res.json();
        setStatus(data);
        if (data.status === "complete") {
          clearInterval(poll);
          setTimeout(() => nav(`/results/${sessionId}`), 800);
        }
        // שלב 7: "recorded" = הסרטון נשמר בפועל ב-Firebase Storage (ראו
        // main.py, _finish_video_upload) — זה סוף התהליך כל עוד הניתוח
        // הביומטרי מושבת, אז מפסיקים לחכות ל-"complete" ובודקים דרך
        // GET /auth/me כמה סשנים כבר נשמרו לנבדק הזה, כדי להחליט איזה
        // מסך סיום להציג (הרשמה לסשן הבא, או תודה אם זה היה הסשן השלישי).
        if (data.status === "recorded") {
          clearInterval(poll);
          try {
            const meRes = await fetch(`${API}/auth/me`, {
              headers: { Authorization: `Bearer ${idToken}` },
            });
            const me = meRes.ok ? await meRes.json() : {};
            // שלב 16: חשבון-בדיקה קבוע (is_test_account) — לא מציגים לו את
            // מסך ההרשמה לסשן הבא (מיועד לנבדקים אמיתיים בלבד), אלא בחירה
            // בין "סשן נוסף" (חזרה למסך בחירת הסשן) לבין "סיום" (מסך תודה).
            if (me.is_test_account) {
              setDoneStage("testchoice");
            } else {
              setDoneStage((me.session_count || 0) >= 3 ? "thankyou" : "register");
            }
          } catch {
            // אם קריאת auth/me נכשלה משום מה — נופלים בחזרה למסך ה"הרשמה"
            // (ברירת מחדל בטוחה יותר מאשר להציג תודה סופית בטעות).
            setDoneStage("register");
          }
        }
        if (data.status === "error") {
          clearInterval(poll);
        }
      } catch {}
    }, 2000);
    return () => clearInterval(poll);
  }, [sessionId, nav]);

  const progress = status.progress || 0;

  return (
    <div className="page">
      <div className="container" style={{ maxWidth: 520 }}>
        <div className="card fade-up" style={{ textAlign: "center", padding: "3.5rem 2.5rem" }}>

          {status.status === "error" ? (
            <>
              <div style={{ fontSize: "2.5rem", marginBottom: "1rem" }}>⚠️</div>
              <h2 style={{ marginBottom: "0.75rem" }}>שגיאה בניתוח</h2>
              <p style={{ marginBottom: "1.5rem" }}>{status.error || "אירעה שגיאה בעיבוד הוידאו"}</p>
              <button className="btn btn-secondary" onClick={() => nav("/")}>חזור להתחלה</button>
            </>
          ) : doneStage === "register" ? (
            <>
              <div style={{ fontSize: "2.5rem", marginBottom: "1rem" }}>✅</div>
              <h2 style={{ marginBottom: "0.75rem" }}>הסשן נשמר בהצלחה</h2>
              <p style={{ marginBottom: "1.5rem" }}>תודה שהגעת! אפשר כבר להירשם לסשן הבא שלך.</p>
              <a
                href={NEXT_SESSION_REGISTRATION_LINK}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary btn-lg"
              >
                מעבר להרשמה לסשן הבא
              </a>
              {/* שלב 14: הנחיה אסרטיבית לגבי מתי לקבוע את הסשן הבא, לפי בקשת ניקו —
                  הודגשה (גופן גדול יותר, מודגש, בתוך תיבה צבעונית) כדי שלא תפספס. */}
              <div style={{
                marginTop: "1.5rem",
                padding: "16px 20px",
                borderRadius: 10,
                background: "rgba(245, 166, 35, 0.14)",
                color: "#9a6400",
                fontSize: "1.1rem",
                fontWeight: 700,
                lineHeight: 1.7,
              }}>
                את הבדיקה הבאה יש לקבוע בהפרש של עד שבוע מהיום, ובקירוב באותה השעה שבה התקיימה הבדיקה הנוכחית.
              </div>
            </>
          ) : doneStage === "testchoice" ? (
            <>
              <div style={{ fontSize: "2.5rem", marginBottom: "1rem" }}>✅</div>
              <h2 style={{ marginBottom: "0.75rem" }}>הסשן נשמר בהצלחה</h2>
              <p style={{ marginBottom: "2rem" }}>חשבון בדיקה — מה תרצה לעשות עכשיו?</p>
              <button
                className="btn btn-primary btn-lg btn-full"
                style={{ marginBottom: "1rem" }}
                onClick={() => nav("/subject/choose-session")}
              >
                סשן נוסף
              </button>
              <button
                className="btn btn-secondary btn-lg btn-full"
                onClick={() => setDoneStage("thankyou")}
              >
                סיום
              </button>
            </>
          ) : doneStage === "thankyou" ? (
            <>
              <div style={{ fontSize: "2.5rem", marginBottom: "1rem" }}>🙏</div>
              <h2 style={{ marginBottom: "0.75rem" }}>תודה רבה!</h2>
              <p>תודה רבה שלקחת חלק בפיילוט של המרפאה. אנחנו מודים לך מאוד על הזמן שהקדשת.</p>
            </>
          ) : (
            <>
              {/* Animated brain/analysis icon */}
              <div style={{ marginBottom: "2rem", position: "relative", display: "inline-block" }}>
                <div style={{
                  width: 80, height: 80, borderRadius: "50%",
                  background: "var(--accent-soft)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "2.2rem"
                }}>
                  🧠
                </div>
                {status.status !== "complete" && (
                  <div style={{
                    position: "absolute", inset: -4,
                    borderRadius: "50%",
                    border: "3px solid transparent",
                    borderTopColor: "var(--accent)",
                    animation: "spin 1.2s linear infinite"
                  }} />
                )}
              </div>

              {/* שלב 9 (תוכנית העבודה — אבטחה ופרטיות): הוסרה רשימת שלבי הניתוח
                  המטעה (DeepFace/SpeechBrain וכו' — לא רלוונטיים כל עוד הניתוח
                  הביומטרי מושבת), ובמקומה טקסט קבוע ומרגיע לפי בקשת ניקו.
                  האחוזים עצמם עדיין מוצגים — אבל כעת הם מתקדמים באמת (ראו
                  main.py, _finish_video_upload: progress מתעדכן בכמה נקודות
                  קבועות במהלך ההמרה/ההעלאה בפועל) במקום להישאר תקועים על 0%
                  כל הזמן כמו קודם. */}
              <h2 style={{ marginBottom: "0.75rem" }}>מעלה וידאו לניתוח{dots}</h2>
              <p style={{ marginBottom: "1.5rem", lineHeight: 1.7 }}>
                תודה על ההמתנה. בבקשה לא לצאת מהמסך עד לסיום הטעינה — בסופה תתבקש/י להירשם לסשן הבא.
              </p>

              <div style={{ marginBottom: "0.5rem" }}>
                <div className="progress-bar" style={{ height: 6 }}>
                  <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
                </div>
              </div>
              <p style={{ fontSize: "0.82rem", color: "var(--ink-muted)" }}>{progress}%</p>
            </>
          )}
        </div>

        <p style={{ fontSize: "0.82rem", color: "var(--ink-muted)", textAlign: "center", marginTop: "1rem" }}>
          סשן: <span className="mono">{sessionId?.slice(0, 8)}...</span>
        </p>
      </div>
    </div>
  );
}
