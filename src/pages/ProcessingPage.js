import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { auth } from "../firebase";

const API = process.env.REACT_APP_API_URL || "http://localhost:8000";

// שלב 7 (תוכנית העבודה — אבטחה ופרטיות): קישור מערכת ההרשמה לסשן הבא.
// *** עדכן את הקישור הזה כשיתקבל — כרגע זה placeholder בלבד, הכפתור למטה
// לא יוביל לשום מקום אמיתי עד שתחליף אותו. ***
const NEXT_SESSION_REGISTRATION_LINK = "https://REPLACE-ME-registration-link.example.com";
// שלב 2.4/2.5 (תוכנית העבודה — אבטחה ופרטיות): GET /sessions/{id} דורש כעת
// טוקן אמיתי (נבדק או admin) ובודק בעלות על הסשן הספציפי הזה — ראו main.py,
// verify_subject_or_admin_token. קודם העמוד הזה לא שלח שום הדר אימות כלל,
// כלומר כל הקריאה הזו הייתה נכשלת (401) בלי שמישהו שם לב — מצב ניתוח
// ביומטרי מושבת כרגע ולכן זה לא היה בולט (הסטטוס פשוט נשאר "מעבד..." לנצח
// בכל מקרה, גם לפני התיקון). עדיין מתקנים כדי שהעמוד יעבוד נכון כשהניתוח
// יופעל בחזרה בעתיד.

const STAGES = {
  processing:           "מעבד וידאו...",
  facial_analysis:      "מנתח הבעות פנים (DeepFace)...",
  audio_analysis:       "מנתח רגש קולי (SpeechBrain)...",
  affinity_calculation: "מחשב מדד נטיית הלב...",
  complete:             "הניתוח הושלם ✓",
};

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
            setDoneStage((me.session_count || 0) >= 3 ? "thankyou" : "register");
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

  const stageLabel = STAGES[status.stage] || STAGES[status.status] || "מעבד...";
  const progress   = status.progress || 0;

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

              <h2 style={{ marginBottom: "0.5rem" }}>
                {status.status === "complete" ? "הניתוח הושלם" : `מנתח${dots}`}
              </h2>
              <p style={{ marginBottom: "2rem", minHeight: 24 }}>
                {status.status === "complete"
                  ? "מעביר לדוח התוצאות..."
                  : stageLabel}
              </p>

              {/* Progress bar */}
              <div style={{ marginBottom: "0.5rem" }}>
                <div className="progress-bar" style={{ height: 6 }}>
                  <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
                </div>
              </div>
              <p style={{ fontSize: "0.82rem", color: "var(--ink-muted)" }}>{progress}%</p>

              {/* Stage steps */}
              <div style={{ marginTop: "2rem", textAlign: "right" }}>
                {Object.entries(STAGES).slice(0, -1).map(([key, label], i) => {
                  const stageOrder = ["processing","facial_analysis","audio_analysis","affinity_calculation"];
                  const currentIdx = stageOrder.indexOf(status.stage);
                  const isDone = i < currentIdx || status.status === "complete";
                  const isActive = key === status.stage;
                  return (
                    <div key={key} style={{
                      display: "flex", alignItems: "center", gap: 10,
                      padding: "8px 0",
                      borderBottom: i < 3 ? "1px solid var(--border)" : "none",
                      color: isDone ? "var(--teal)" : isActive ? "var(--ink)" : "var(--ink-muted)"
                    }}>
                      <span style={{ fontSize: "0.85rem", minWidth: 16, textAlign: "center" }}>
                        {isDone ? "✓" : isActive ? "→" : "○"}
                      </span>
                      <span style={{ fontSize: "0.9rem" }}>{label.replace("...", "")}</span>
                    </div>
                  );
                })}
              </div>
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
