import React, { useState, useRef, useEffect, useCallback } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { auth } from "../firebase";

const API = process.env.REACT_APP_API_URL || "http://localhost:8000";
// שלב 2.4/2.5 (תוכנית העבודה — אבטחה ופרטיות): /analyze/{session_id} כבר לא
// מקבל את ה-API Key המשותף — הוא דורש טוקן אמיתי (נבדק או admin) ובודק שה-uid
// שבטוקן הוא באמת ה-subject_id של הסשן הזה (ראו main.py,
// verify_subject_or_admin_token + _require_owner_or_admin). מי שמריץ את
// הבדיקה הזו (נבדק אמיתי שהתחבר, או admin שבודק ב-/staff) כבר מחובר ב-
// Firebase Authentication ברגע הזה, אז פשוט לוקחים את הטוקן שלו.

// ── 8 life domains ──
const DOMAINS = [
  { id: "art",       label: "אומנות" },
  { id: "sport",     label: "ספורט" },
  { id: "nature",    label: "טבע" },
  { id: "tech",      label: "טכנולוגיה" },
  { id: "care",      label: "טיפול" },
  { id: "culture",   label: "תרבות ופנאי" },
  { id: "knowledge", label: "ידע ולמידה" },
  { id: "spirituality", label: "רוחניות" },
];

// שלב 17 (תוכנית העבודה — אבטחה ופרטיות): 8 ניסוחים שונים לשאלת ההמשך אחרי
// כל תחום — כולם שואלים בדיוק אותו דבר, רק מנוסחים אחרת. איזה ניסוח (0–7)
// מוצג לנבדק נתון בכל תחום, בכל אחד משלושת הסשנים שלו, נקבע עכשיו על ידי
// questionAssignment שמגיע מהשרת (GET /auth/me, ראו ה-useEffect למטה) —
// לא מוגרל יותר בפרונט בכל הרצה מחדש (כפי שהיה לפני השינוי הזה) — בדיוק
// כדי שאף ניסוח לא יחזור על עצמו לאותו תחום אצל אותו נבדק על פני 3
// הסשנים שלו, לפי בקשת ניקו (ראו questionTextFor למטה).
const QUESTION_VARIANTS = [
  "מה עבר לך בראש כשסיימת לצפות ולהאזין, ואיזה רגע היה משמעותי עבורך?",
  "אילו מחשבות עלו בך אחרי מה שראית ושמעת, ואיזו אחת מתוכן הכי בלטה לך?",
  "מה עבר לך בראש עם סיום הקטעים האחרונים ומה היה הדבר שהכי נגע בך?",
  "איזו מחשבה ליוותה אותך בסוף הקטעים, ואיזה פרט היה חזק יותר מהשאר?",
  "מה צף בך מהחוויה שראית ושמעת, ואיזה חלק ממנה הכי תפס אותך?",
  "מה נשאר איתך עם תום הצפייה וההאזנה, ומה היה הכי משמעותי עבורך?",
  "מה התעורר בך בעקבות הצפייה וההאזנה, ואיזה רגע מתוך זה הכי בולט בזיכרונך?",
  "מה חשבת לעצמך עם גמר הצפייה וההאזנה, ומה מהדברים הכי נחרט אצלך?",
];
const PRACTICE_QUESTION_TEXT = "זו שאלת תרגול — מה עבר לך בראש בזמן שצפית בתמונות והאזנת לקטע, ואיזה רגע הכי בלט לך? אין תשובה נכונה, זה רק כדי להתרגל לפורמט של הבדיקה.";

const RELAXATION_TEXT =
  "לפני שתתחיל את הבדיקה, אנחנו רוצים לאפשר לך להיכנס למצב רגיעה. " +
  "על המסך יוקרן סרטון ותתנגן מוזיקת רקע. הדקות הקרובות הן הזמן שלך לנשום, " +
  "להרפות את הגוף ולאפשר לעצמך להרגיש בנוח ככל האפשר.";

const BASELINE_SEC       = 120; // 2 דקות — סרטון מים (בייסליין נקי, לא נוגעים בו)
const BASELINE_OUTRO_SEC = 15;  // מעבר רך בסוף הרגיעה — לא חלק מהבייסליין הנמדד
const BASELINE_GAP_SEC   = 5;   // מסך מעבר (+) בין סוף הסרטון לתמונה הראשונה של התרגול

const OUTRO_TEXT =
  "בעוד מספר רגעים נעבור לשלב התרגול של הבדיקה.\nבתרגול תיחשף לתמונות, קטע אודיו ובסופם תוצג שאלה.";

// שלבים בכל תחום / בתרגול, לפי הסדר
const STEP_ORDER = ["image1", "fade", "image2", "blank1", "audio", "blank2", "question", "blank3"];
const STEP_KIND  = {
  image1: "image", fade: "blank", image2: "image", blank1: "blank",
  audio: "audio", blank2: "blank", question: "question", blank3: "blank",
};

// תוויות בעברית לטבלת הזמנים (timeline) שנשלחת לשרת בסוף הבדיקה
const STEP_LABELS_HE = {
  image1: "תמונה 1", fade: "מעבר בין תמונות", image2: "תמונה 2", blank1: "מעבר לפני האודיו",
  audio: "קטע אודיו", blank2: "מעבר לפני השאלה", question: "שאלה", blank3: "מעבר לתחום הבא",
};

const REAL_DURATIONS     = { image1: 15, fade: 3, image2: 15, blank1: 10, audio: 41, blank2: 5, question: 35, blank3: 10 };
const PRACTICE_DURATIONS = { image1: 10, fade: 2, image2: 10, blank1: 10, audio: 21, blank2: 5,  question: 30, blank3: 5  };
// blank1 בתרגול הוארך מ-5 ל-10 שניות כדי לתת זמן נוח לקרוא את ההערה שמוצגת
// שם (ראו הרינדור של blank1 בתרגול למטה) — לא משפיע על blank1 בבדיקה האמיתית.

// פיצול 10 שניות ה-blank3 (מסך אחרי שהנבדק מסיים לענות על תחום, בשלב הבדיקה
// האמיתית בלבד — לא בתרגול) ל-3 תתי-שלבים: שחור / הודעת מעבר / שחור.
// הסכום חייב להישאר שווה ל-REAL_DURATIONS.blank3 (10), כי זה עדיין אותו step
// ואותו טיימר בדיוק — רק מה שמוצג על המסך משתנה באמצע.
const BLANK3_MSG_DURATIONS = [2, 6, 2];

// שלוש מסכי מעבר בין סוף התרגול לתחילת הבדיקה האמיתית:
// "נגמר שלב התרגול" (5s) → "הבדיקה תתחיל בעוד מספר רגעים" (10s) → מסך שחור (5s)
const PRACTICE_OUTRO_DURATIONS = [5, 10, 5];
const PRACTICE_OUTRO_SEC = PRACTICE_OUTRO_DURATIONS.reduce((a, b) => a + b, 0); // 20

const DOMAIN_SEC   = Object.values(REAL_DURATIONS).reduce((a, b) => a + b, 0);     // 178
const PRACTICE_SEC = Object.values(PRACTICE_DURATIONS).reduce((a, b) => a + b, 0); // 87
const TOTAL_SEC    = BASELINE_SEC + BASELINE_OUTRO_SEC + BASELINE_GAP_SEC + PRACTICE_SEC + PRACTICE_OUTRO_SEC + DOMAIN_SEC * DOMAINS.length;

// ── תוכן — placeholder בינתיים, יוחלף כשיהיה מקור אמיתי (backend / קבצים סופיים) ──
const practiceContent = (gender) => ({
  image1: "/practice/practice_1.png",
  image2: "/practice/practice_2.png",
  audio:  `/practice/practice_${gender}.mp3`,
});
// שלב 14 (תוכנית העבודה — אבטחה ופרטיות): לכל תחום יש כעת 6 תמונות גירוי,
// לא 2 — domain_1..domain_3 ("קבוצה א'", שלוש גרסאות-סגנון דומות) ו-
// domain_4..domain_6 ("קבוצה ב'", שלוש גרסאות נוספות). איזו תמונה ספציפית
// מכל קבוצה מוצגת בסשן הזה נקבעת על ידי imageAssignment (מגיע מהשרת,
// נשאר קבוע לנבדק לאורך שלושת הסשנים שלו — ראו ה-useEffect של /auth/me
// למטה), לפי sessionIndex (0/1/2) — כך שלאורך 3 הסשנים כל 6 התמונות
// מוצגות פעם אחת בלבד, בלי חזרות, ותמיד תמונה אחת מכל קבוצה באותו סשן.
// slotSwap קובע איזו מהשתיים מוצגת ראשונה ("תמונה 1" מול "תמונה 2") —
// מוגרל טרייה בכניסה לבדיקה, עצמאי לכל תחום (ראו domainSlotSwap למטה),
// ולא נשמר בשום מקום כי זה לא משפיע על זהות התמונות, רק על סדרן.
//
// שלב 15: לכל תחום יש כעת גם 3 "סוגים" אפשריים של קטע האודיו הנלווה —
// "original" (הסגנון הקיים, בלי סיומת בשם הקובץ, למשל art_female.mp3),
// "marketing" ו-"neutral" (עם סיומת _marketing / _neutral, למשל
// art_female_marketing.mp3 / art_female_neutral.mp3). בשונה מהתמונות,
// הסוג נקבע ברמת הסשן כולו ולא לכל תחום בנפרד: audioType הוא מחרוזת אחת
// (לא אובייקט פר-תחום) שמגיעה מ-audioTypeOrder[sessionIndex] (ראו
// ה-useEffect של /auth/me למטה) — כך שבתוך סשן נתון כל 8 התחומים מקבלים
// את אותו סוג קטע אודיו. audioFallback הוא תמיד קובץ ה-"original" (בלי
// סיומת) — רשת ביטחון למקרה שהקובץ הספציפי לסוג/מגדר הזה עוד לא קיים
// בפועל (למשל קבצי marketing/neutral למגדר שטרם הוכנו) — ראו ה-useEffect
// של "Play stimulus audio" למטה, שנופל בחזרה אליו בתגובה ל-onerror.
const domainContent = (domain, gender, sessionIndex, imageAssignment, slotSwap, audioType) => {
  const assign = imageAssignment?.[domain.id];
  const groupAImgNum = assign?.group_a_order?.[sessionIndex] ?? 1;
  const groupBImgNum = assign?.group_b_order?.[sessionIndex] ?? 4;
  const swap = !!slotSwap?.[domain.id];
  const firstImgNum  = swap ? groupBImgNum : groupAImgNum;
  const secondImgNum = swap ? groupAImgNum : groupBImgNum;
  const audioSuffix = (audioType && audioType !== "original") ? `_${audioType}` : "";
  const originalAudio = `/stimuli/${domain.id}_${gender}.mp3`;
  return {
    image1: `/stimuli/${domain.id}_${firstImgNum}.png`,
    image2: `/stimuli/${domain.id}_${secondImgNum}.png`,
    audio:  `/stimuli/${domain.id}_${gender}${audioSuffix}.mp3`,
    audioFallback: originalAudio,
  };
};

// שלב 17: בוחר את ניסוח השאלה (מתוך QUESTION_VARIANTS למעלה) שמוצג לתחום
// הזה בסשן הזה, לפי questionAssignment שמגיע מהשרת (ראו ה-useEffect של
// /auth/me למטה) — כדי שאף ניסוח לא יחזור על עצמו לאותו תחום אצל אותו
// נבדק על פני 3 הסשנים שלו. fallbackIdx (מבוסס domainIdx) משמש רק כשאין
// עדיין שיבוץ שמור (מצב סוקר, או נבדק ישן מלפני השינוי הזה) — כדי שגם אז
// תמיד יוצג ניסוח תקין כלשהו, בלי קריסה.
const questionTextFor = (domain, sessionIndex, questionAssignment, fallbackIdx) => {
  const idx = questionAssignment?.[domain.id]?.[sessionIndex] ?? (fallbackIdx % QUESTION_VARIANTS.length);
  return QUESTION_VARIANTS[idx];
};

// Gender-aware text helper
const t = (gender, male, female) => gender === "female" ? female : male;

// ── בדיקת מכשיר נייד — הבדיקה דורשת מחשב (מצלמה + שיתוף מסך), ולא נתמכת
// בטלפון/טאבלט. נבדקת גם כאן (בנוסף ל-WelcomePage.js) כהגנה למי שמגיע
// לעמוד הזה ישירות, עם קישור ישיר, בלי לעבור קודם דרך עמוד הבית. ──
const isMobileDevice = () => {
  const ua = navigator.userAgent || navigator.vendor || window.opera || "";
  if (/Mobi|Android|iPhone|iPod|Windows Phone|iPad/i.test(ua)) return true;
  // iPad מודרני (iPadOS 13 ומעלה) מזדהה כברירת מחדל כמחשב Mac רגיל ב-
  // User-Agent — מזהים אותו לפי שילוב פלטפורמת Mac + תמיכה במגע.
  if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return true;
  return false;
};

// ── הפחתת הסחות דעת (1): מסך מלא ──
// requestFullscreen (כמו getDisplayMedia) חייב להיקרא בתוך תנועת משתמש
// ממשית — נקרא בדיוק באותה לחיצה על "התחל" שמבקשת גם שיתוף מסך (ראו
// goToBaselineIntro למטה). זה *לא* חוסם את המשך הבדיקה אם הוא נכשל/לא
// נתמך (בניגוד לשיתוף מסך, שהוא חובה) — זה שיפור חווית-משתמש, לא דרישה
// טכנית של המחקר, אז נכשל בשקט ופשוט ממשיכים בלי מסך מלא.
const requestFullscreenSafe = async () => {
  try {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen;
    if (req) await req.call(el);
  } catch {}
};
const exitFullscreenSafe = () => {
  try {
    const isFs = document.fullscreenElement || document.webkitFullscreenElement;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (isFs && exit) exit.call(document);
  } catch {}
};

// Fisher-Yates shuffle — used to randomize domain order per subject
function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function TestPage() {
  const { sessionId }          = useParams();
  const [searchParams]         = useSearchParams();
  const gender                 = searchParams.get("gender") || "male";
  // שלב 16 (תוכנית העבודה — אבטחה ופרטיות): חשבון-בדיקה קבוע בלבד (ראו
  // SubjectChooseSessionPage.js) — מגיע דרך ה-URL (מועבר הלאה דרך
  // camera-permission/camera-setup, בדיוק כמו gender למעלה), לא מ-session_count
  // של השרת. כשהפרמטר הזה קיים, הוא דורס את מה שהיה מגיע מ-/auth/me (ראו
  // ה-useEffect של /auth/me למטה) — כך שניקו בוחר ידנית סשן 1/2/3, בלי קשר
  // לכמה סשנים אמיתיים נשמרו לו עד עכשיו. אצל נבדק אמיתי הפרמטר הזה פשוט לא
  // קיים בכלל, וההתנהגות הרגילה (לפי session_count) נשארת בדיוק כמו שהייתה.
  const testSessionIndexParam  = searchParams.get("testSessionIndex");
  const nav                    = useNavigate();

  // phase: intro | baselineIntro | baseline | practice | domain | done
  const [phase, setPhase]           = useState("intro");
  const [domainIdx, setDomainIdx]   = useState(0);
  const [stepIdx, setStepIdx]       = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0); // internal only — never rendered to the subject
  const [recording, setRecording]   = useState(false);
  const [camReady, setCamReady]     = useState(false);
  const [camError, setCamError]     = useState("");
  const [uploading, setUploading]   = useState(false);
  // שלב 9 (תוכנית העבודה — אבטחה ופרטיות): אחוז העלאה אמיתי (בתים שנשלחו
  // בפועל לשרת, לא ניחוש) — ראו finishTest, שעבר מ-fetch ל-XMLHttpRequest
  // כדי לקבל את אירוע ה-upload.onprogress הזה. בלי זה, מסך ההעלאה היה נראה
  // תקוע לאורך כל זמן ההעלאה (שהתארך מאז שנוספה הקלטת המסך, שלב 8).
  const [uploadProgress, setUploadProgress] = useState(0);
  const [practiceOutroIdx, setPracticeOutroIdx] = useState(0); // 0: "נגמר שלב התרגול" | 1: "הבדיקה תתחיל בעוד..." | 2: מסך שחור
  // שלב 8: הרשאת שיתוף מסך — חובה (לא ניתן להמשיך בלעדיה), מתבקשת בלחיצת
  // הנבדק על "התחל" (getDisplayMedia דורש תנועת משתמש ממשית, לא ניתן
  // לבקש אותה אוטומטית כמו הרשאת מצלמה/מיקרופון).
  const [screenError, setScreenError]       = useState("");
  const [requestingScreen, setRequestingScreen] = useState(false);
  // שגיאה חמורה שעוצרת את הבדיקה לאלתר (למשל: הנבדק הפסיק את שיתוף המסך
  // באמצע) — מוצגת בלי קשר לשלב/phase הנוכחי, כמו camError.
  const [fatalError, setFatalError] = useState("");
  // הפחתת הסחות דעת (1): true כשהנבדק יצא ממסך מלא (Esc, או כל דרך אחרת)
  // תוך כדי הבדיקה — לא עוצר כלום (ההקלטה ממשיכה כרגיל), רק מציג כפתור
  // קטן לחזרה למסך מלא (ראו ה-useEffect של fullscreenchange למטה).
  const [fullscreenLost, setFullscreenLost] = useState(false);

  // סדר תחומים אקראי לכל נבדק — נקבע פעם אחת בכניסה לבדיקה ונשאר קבוע לאורכה
  const [domains] = useState(() => shuffleArray(DOMAINS));
  // שלב 14: שיבוץ תמונות-הגירוי הקבוע של הנבדק הזה — מגיע מהשרת (GET
  // /auth/me), לא מחושב בפרונט, כדי שיישאר עקבי בין שלושת הסשנים שלו (ראו
  // ה-useEffect למטה). sessionIndex = session_count לפני הסשן הנוכחי
  // (0/1/2) — איזה סשן זה במספר עבור הנבדק הזה.
  const [sessionIndex, setSessionIndex]     = useState(() =>
    testSessionIndexParam !== null ? Number(testSessionIndexParam) : 0
  );
  const [imageAssignment, setImageAssignment] = useState(null);
  // שלב 15: סדר קבוע (לכל 3 הסשנים) של סוגי קטעי האודיו ("original"/
  // "marketing"/"neutral") — אחד מכל סוג על פני 3 הסשנים, בלי חזרות —
  // מגיע מהשרת כמו imageAssignment, נקרא לפי sessionIndex (ראו domainContent למעלה).
  const [audioTypeOrder, setAudioTypeOrder] = useState(null);
  // שלב 17: שיבוץ קבוע (לכל 3 הסשנים, פר-תחום) של איזה ניסוח שאלה (0–7,
  // אינדקס לתוך QUESTION_VARIANTS למעלה) מוצג — אותו עיקרון בדיוק, ראו
  // questionTextFor למטה.
  const [questionAssignment, setQuestionAssignment] = useState(null);
  const [assignmentReady, setAssignmentReady] = useState(false);
  // איזו מהתמונות בזוג (קבוצה א'/קבוצה ב') מוצגת ראשונה בכל תחום — מוגרל
  // טרייה פעם אחת בכניסה לבדיקה, עצמאי לכל תחום. לא נשמר בשרת (ראו הערה
  // ב-domainContent למעלה).
  const [domainSlotSwap] = useState(() =>
    DOMAINS.reduce((acc, d) => { acc[d.id] = Math.random() < 0.5; return acc; }, {})
  );

  // מצב מפתח — נקבע ב-App.js (שער הכניסה) רק למי שנכנס עם סיסמת המפתח, לא לנבדקים הרגילים
  const [isDevMode] = useState(() => sessionStorage.getItem("hai_dev_mode") === "true");
  // מצב סוקר/איש מקצוע — נקבע ב-App.js רק למי שנכנס עם סיסמת הסוקרים: מקבל גם דילוג
  // על שלבים וגם כפתור עצירה/המשך, ובלי הקלטה/שמירת וידאו בכלל (ראו finishTest ואת
  // ה-useEffect של אתחול המצלמה למטה).
  const [isReviewerMode] = useState(() => sessionStorage.getItem("hai_reviewer_mode") === "true");
  // חסימת מכשיר נייד — ראו isMobileDevice למעלה. נבדק פעם אחת, בעלייה של
  // העמוד, בדיוק כמו isDevMode/isReviewerMode.
  const [isMobileBlocked] = useState(() => isMobileDevice());
  // עצירה/המשך זמנית של הבדיקה — רלוונטי רק במצב סוקר (ראה togglePause למטה)
  const [paused, setPaused] = useState(false);

  const streamRef        = useRef(null); // camera MediaStream — independent of any <video> element
  // הפחתת הסחות דעת (2): "נעילת" המסך מפני שינה/חיסכון בחשמל (ראו ה-useEffect
  // של wakeLock למטה) — לא state, כי אין צורך לרנדר שום דבר לפיה.
  const wakeLockRef       = useRef(null);
  const baselineVideoRef  = useRef(null);
  const baselineMusicRef  = useRef(null);
  const recorderRef      = useRef(null);
  const chunksRef        = useRef([]);
  const timerRef         = useRef(null);
  const audioRef         = useRef(null);
  const timelineRef       = useRef([]);  // לוג מלא: מה הנבדק נחשף אליו, שנייה-שנייה
  const recordingStartRef = useRef(null); // Date.now() ברגע שההקלטה בפועל התחילה
  // שלב 8 (תוכנית העבודה — אבטחה ופרטיות): הקלטת מסך הנבדק, לצד הקלטת המצלמה —
  // לצורך אבחון תקלות בבדיקה (התאמה בין תקלה טכנית לתוצאות בפועל). זרם/רקורדר/
  // chunks נפרדים משל המצלמה, כי זה MediaStream+MediaRecorder עצמאי לחלוטין.
  const screenStreamRef         = useRef(null);
  const screenRecorderRef       = useRef(null);
  const screenChunksRef         = useRef([]);
  // true רק כשאנחנו עוצרים את שיתוף המסך בכוונה (סוף בדיקה) — מבדיל מעצירה
  // לא-מכוונת (הנבדק לוחץ "הפסק שיתוף" בסרגל הדפדפן באמצע), ראו handleScreenShareLost.
  const screenStopIntentionalRef = useRef(false);
  // תמיכה בעצירה/המשך (מצב סוקר בלבד): pausedRef הוא מקור האמת שבודקים אותו בתוך
  // setInterval (ref ולא state, כדי להימנע ממרוץ מצבים מול ה-re-render), ו-
  // pauseAccumRef/pauseStartedAtRef מצטברים כמה זמן אמת חלף בזמן ההשהיה, כדי שנוכל
  // "להקפיא" טיימרים המבוססים על Date.now() בלי לפגוע בדיוק שלהם כשממשיכים.
  const pausedRef         = useRef(false);
  const pauseAccumRef     = useRef(0);
  const pauseStartedAtRef = useRef(null);

  // כמה מילישניות עברו בסך הכול בהשהיה עד כה (כולל ההשהיה הנוכחית אם היא פעילה) —
  // כל טיימר מבוסס-Date.now() מחסיר מההפרש שלו את מה שנצטבר מהרגע שהוא התחיל, כך
  // שזמן שחלף בזמן עצירה לא "נספר" בתוך משך השלב.
  const getPausedMs = () => {
    let total = pauseAccumRef.current;
    if (pausedRef.current && pauseStartedAtRef.current != null) {
      total += Date.now() - pauseStartedAtRef.current;
    }
    return total;
  };

  const activeSequence = phase === "practice" || phase === "domain";
  const stepKey  = activeSequence ? STEP_ORDER[stepIdx] : null;
  const stepKind = stepKey ? STEP_KIND[stepKey] : null;
  const content  =
    phase === "practice" ? practiceContent(gender) :
    phase === "domain"   ? domainContent(domains[domainIdx], gender, sessionIndex, imageAssignment, domainSlotSwap, audioTypeOrder?.[sessionIndex]) :
    null;
  // HARD OVERRIDE — forces the real (non-practice) audio step to exactly
  // REAL_DURATIONS.audio, bypassing the rest of REAL_DURATIONS lookup for
  // this one case. Kept in sync with REAL_DURATIONS.audio above (41s) so the
  // audio clip (measured ~40.05s) always finishes before the step advances,
  // instead of being cut a moment early.
  const stepDuration = stepKey
    ? (stepKey === "audio" && phase === "domain"
        ? REAL_DURATIONS.audio
        : (phase === "practice" ? PRACTICE_DURATIONS[stepKey] : REAL_DURATIONS[stepKey]))
    : 0;

  // ── Camera init (permission + recorder are ready long before recording actually starts) ──
  useEffect(() => {
    // מצב סוקר: אין צורך במצלמה/מיקרופון בכלל — אין הקלטה, אז לא מבקשים הרשאות
    // ולא יוצרים MediaRecorder. camReady מסומן true ישירות כדי שכפתור "התחל" לא יישאר נעול.
    if (isReviewerMode) {
      setCamReady(true);
      return;
    }
    // חסימת מכשיר נייד — לא מבקשים הרשאת מצלמה/מיקרופון בכלל, כי בכל מקרה
    // לא יוצג כלום מעבר למסך החסימה (ראו isMobileBlocked והרינדור למטה).
    if (isMobileBlocked) {
      return;
    }
    // שלב 13 (תוכנית העבודה — אבטחה ופרטיות): גם רזולוציית/קצב הפריימים של
    // המצלמה הועלו לפי בקשת ניקו (איכות מקסימלית — ההורדה נשארת כ-webm,
    // והמרה ל-mp4 כשצריך נעשית ידנית אצלו, אז אין יותר צורך לאזן מול שום
    // דבר בצד השרת). ideal הוא רק רמז לדפדפן/למצלמה, לא הבטחה — בלי זה
    // הדפדפן נוטה לבחור ברירת מחדל נמוכה (480p–720p); אם המצלמה לא תומכת
    // ב-1080p/30fps, תתקבל הרזולוציה/הקצב הגבוהים ביותר שהיא כן תומכת בהם.
    navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
      audio: true,
    })
      .then(stream => {
        streamRef.current = stream;
        setCamReady(true);
        // שלב 10 (תוכנית העבודה — אבטחה ופרטיות): קצב סיביות קבוע במקום
        // ברירת המחדל של הדפדפן.
        // שלב 12: הועלה מ-1Mbps/64kbps ל-3Mbps/128kbps לפי בקשת ניקו.
        // שלב 13: הועלה שוב — הפעם לאיכות הגבוהה ביותר שסבירה ל-webm/VP9
        // בשידור חי מהמצלמה. מאחר שההורדה נשארת webm (המרה ל-mp4, אם צריך,
        // נעשית ידנית אצל ניקו), כבר אין צורך לאזן מול זמן המרה בשרת — רק
        // מול גודל הקובץ וזמן ההעלאה עצמם, שיגדלו בהתאם.
        const mr = new MediaRecorder(stream, {
          mimeType: "video/webm;codecs=vp9,opus",
          videoBitsPerSecond: 8_000_000,
          audioBitsPerSecond: 192_000,
        });
        mr.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
        recorderRef.current = mr;
      })
      .catch(() => setCamError(
        t(gender,
          "לא ניתן לגשת למצלמה. אנא אשר גישה בהגדרות הדפדפן.",
          "לא ניתן לגשת למצלמה. אנא אשרי גישה בהגדרות הדפדפן."
        )
      ));
    return () => streamRef.current?.getTracks().forEach(tr => tr.stop());
  }, [isReviewerMode, isMobileBlocked]);

  // ── שלב 14: טוען את שיבוץ תמונות הגירוי + session_count מהשרת, פעם אחת
  //    בכניסה לבדיקה (ראו domainContent/DOMAIN_IDS למעלה). מצב סוקר: אין
  //    חשבון נבדק אמיתי מאחורי זה, אז מדלגים על הקריאה ומסמנים ready מיד —
  //    domainContent נופל בחזרה לברירת מחדל (תמונה 1/4) כש-imageAssignment
  //    הוא null. ──
  useEffect(() => {
    if (isReviewerMode) { setAssignmentReady(true); return; }
    // חסימת מכשיר נייד — אין טעם לפנות לשרת, בכל מקרה לא יוצג כלום מעבר
    // למסך החסימה.
    if (isMobileBlocked) { return; }
    (async () => {
      try {
        const idToken = await auth.currentUser?.getIdToken();
        const res = await fetch(`${API}/auth/me`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (res.ok) {
          const me = await res.json();
          // שלב 16: אם זה חשבון-בדיקה עם סשן נבחר ידנית (testSessionIndexParam),
          // ה-sessionIndex כבר נקבע מה-URL מראש (ראו את ה-useState למעלה) —
          // לא דורסים אותו כאן עם session_count השרת.
          if (testSessionIndexParam === null) {
            setSessionIndex(me.session_count || 0);
          }
          setImageAssignment(me.image_assignment || null);
          setAudioTypeOrder(me.audio_type_order || null);
          setQuestionAssignment(me.question_assignment || null);
        }
      } catch {}
      setAssignmentReady(true);
    })();
  }, [isReviewerMode, isMobileBlocked]);

  // ── שלב 8: הנבדק הפסיק את שיתוף המסך בעצמו (כפתור "הפסק שיתוף" בסרגל
  //    הדפדפן), ולא דרך סיום תקין של הבדיקה — אין שום דרך למנוע את זה, רק
  //    לגלות אותה (track.onended) ולהגיב. ההקלטה הזו חלקית/לא שלמה, אז לא
  //    מעלים אותה ולא ממשיכים לתהליך הרגיל — עוצרים הכול ומראים שגיאה. ──
  const handleScreenShareLost = useCallback(() => {
    clearInterval(timerRef.current);
    try { if (recorderRef.current?.state === "recording") recorderRef.current.stop(); } catch {}
    try { if (screenRecorderRef.current?.state === "recording") screenRecorderRef.current.stop(); } catch {}
    streamRef.current?.getTracks().forEach(tr => tr.stop());
    screenStreamRef.current?.getTracks().forEach(tr => tr.stop());
    exitFullscreenSafe();
    setFatalError(t(gender,
      "שיתוף המסך הופסק באמצע הבדיקה, אז הבדיקה לא נשמרה. יש להתחיל אותה מההתחלה, ולא להפסיק את שיתוף המסך לאורך כל הבדיקה.",
      "שיתוף המסך הופסק באמצע הבדיקה, אז הבדיקה לא נשמרה. יש להתחיל אותה מההתחלה, ולא להפסיק את שיתוף המסך לאורך כל הבדיקה."
    ));
  }, [gender]);

  // ── שלב 8: מבקש הרשאת שיתוף מסך — נקרא מתוך לחיצת הנבדק על "התחל" (goToBaselineIntro),
  //    כי getDisplayMedia (בניגוד ל-getUserMedia של המצלמה) דורש תנועת משתמש ממשית
  //    ולא ניתן לבקש אותו אוטומטית בטעינת הדף. preferCurrentTab/displaySurface הם
  //    רמזים בלבד (נתמכים בחלקם בכרום, לא בכל דפדפן) — ברירת המחדל המוצעת היא
  //    שיתוף הטאב הנוכחי, אבל אין דרך לאכוף שהנבדק לא יבחר משהו אחר בעצמו. ──
  const requestScreenShare = useCallback(async () => {
    setScreenError("");
    setRequestingScreen(true);
    try {
      // שלב 12: הועלתה האיכות בפעם הראשונה — רזולוציה מלאה (1080p כרמז),
      // 10fps, 1.5Mbps.
      // שלב 13: הועלתה שוב לאיכות הגבוהה ביותר שסבירה להקלטת מסך, לפי בקשת
      // ניקו — 30fps במקום 10 (תנועה חלקה בטאב, לא רק צילומי מצב-עמוד), עדיין
      // 1080p כרמז (ideal בלבד — אם המסך בפועל קטן/גדול יותר, הדפדפן יתאים
      // את עצמו). המחיר: קובץ גדול משמעותית וזמן העלאה ארוך יותר בהתאם.
      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: "browser", frameRate: { ideal: 30, max: 30 }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
        preferCurrentTab: true,
      });
      screenStreamRef.current = screenStream;
      const mr = new MediaRecorder(screenStream, {
        mimeType: "video/webm;codecs=vp9",
        videoBitsPerSecond: 8_000_000,
      });
      mr.ondataavailable = e => { if (e.data.size > 0) screenChunksRef.current.push(e.data); };
      screenRecorderRef.current = mr;
      screenStream.getVideoTracks()[0].onended = () => {
        if (!screenStopIntentionalRef.current) handleScreenShareLost();
      };
      setRequestingScreen(false);
      return true;
    } catch {
      setRequestingScreen(false);
      setScreenError(t(gender,
        "שיתוף המסך נדרש כדי להתחיל את הבדיקה. בחלון שהדפדפן פותח, בחר לשתף את הטאב הזה ואשר, ואז נסה שוב.",
        "שיתוף המסך נדרש כדי להתחיל את הבדיקה. בחלון שהדפדפן פותח, בחרי לשתף את הטאב הזה ואשרי, ואז נסי שוב."
      ));
      return false;
    }
  }, [gender, handleScreenShareLost]);

  // ── Finish ──
  const finishTest = useCallback(async () => {
    setPhase("done");
    // הפחתת הסחות דעת (1): יוצאים ממסך מלא בסיום — אין יותר טעם להישאר שם,
    // וכך הנבדק לא "נתקע" בלי לדעת איך לצאת.
    exitFullscreenSafe();

    // מצב סוקר: אין וידאו שהוקלט ואין מה להעלות לשרת — מסיימים מקומית בלי לפנות
    // ל-/analyze ובלי לנווט לדף העיבוד (שמחכה לסשן אמיתי בפיירבייס עם וידאו).
    if (isReviewerMode) {
      streamRef.current?.getTracks().forEach(tr => tr.stop());
      return;
    }

    setUploading(true);

    // שלב 8: עוצרים את שיתוף המסך בכוונה כאן — מבדילים את זה מעצירה לא-מכוונת
    // (הנבדק לוחץ "הפסק שיתוף" בעצמו באמצע הבדיקה), ראו handleScreenShareLost.
    screenStopIntentionalRef.current = true;

    // עוצרים את שני ה-recorders (מצלמה + מסך) ומחכים ששניהם יסיימו לכתוב
    // את ה-chunks האחרונים שלהם (onstop) לפני שבונים את ה-FormData.
    const stopRecorder = (recorder) => new Promise(resolve => {
      if (!recorder || recorder.state === "inactive") { resolve(); return; }
      recorder.onstop = resolve;
      recorder.stop();
    });
    await Promise.all([
      stopRecorder(recorderRef.current),
      stopRecorder(screenRecorderRef.current),
    ]);

    streamRef.current?.getTracks().forEach(tr => tr.stop());
    screenStreamRef.current?.getTracks().forEach(tr => tr.stop());

    const blob = new Blob(chunksRef.current, { type: "video/webm" });
    const fd   = new FormData();
    fd.append("video", blob, "session.webm");
    // שלב 8: הקלטת המסך, אם נאספו ממנה chunks בפועל (חובה בתרחיש הרגיל —
    // אם אין chunks כלל, לא מוסיפים את השדה כדי שהשרת ידע לטפל בזה כאופציונלי).
    if (screenChunksRef.current.length) {
      const screenBlob = new Blob(screenChunksRef.current, { type: "video/webm" });
      fd.append("screen", screenBlob, "session_screen.webm");
    }
    fd.append("timeline", JSON.stringify(timelineRef.current));
    setUploadProgress(0);
    try {
      // שלב 2.4/2.5: טוקן אמיתי של מי שמחובר כרגע (הנבדק עצמו, או ה-admin
      // אם זו בדיקת סגל) במקום ה-API Key המשותף — ראו הערה בראש הקובץ.
      const idToken = await auth.currentUser?.getIdToken();
      // שלב 9: XMLHttpRequest במקום fetch — רק XHR חושף את אירוע upload.onprogress,
      // שמאפשר להציג אחוז העלאה אמיתי (בתים שנשלחו בפועל) במקום ספינר סתמי.
      await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${API}/analyze/${sessionId}`);
        xhr.setRequestHeader("Authorization", `Bearer ${idToken}`);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) setUploadProgress(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error());
        };
        xhr.onerror = () => reject(new Error());
        xhr.send(fd);
      });
      nav(`/processing/${sessionId}`);
    } catch {
      setUploading(false);
      alert(t(gender, "שגיאה בהעלאת הוידאו — נסה שוב", "שגיאה בהעלאת הוידאו — נסי שוב"));
    }
  }, [sessionId, nav, gender, isReviewerMode]);

  // ── Advance to next step / phase ──
  const advanceStep = useCallback(() => {
    clearInterval(timerRef.current);
    const isLastStep = stepIdx >= STEP_ORDER.length - 1;

    if (!isLastStep) {
      setStepIdx(i => i + 1);
      return;
    }

    if (phase === "practice") {
      setPhase("practiceOutro");
      setPracticeOutroIdx(0);
    } else if (phase === "domain") {
      if (domainIdx + 1 < domains.length) {
        setDomainIdx(i => i + 1);
        setStepIdx(0);
      } else {
        finishTest();
      }
    }
  }, [phase, stepIdx, domainIdx, domains, finishTest]);

  // ── Step 1: subject clicks "התחל" on the instructions page → move to the relaxation intro page ──
  // (recording has NOT started yet at this point)
  // שלב 8: זו גם הלחיצה שמבקשת הרשאת שיתוף מסך (getDisplayMedia) — כי היא
  // חייבת להתבקש בתוך תנועת משתמש ממשית, ולא ב-useEffect אוטומטי כמו המצלמה.
  // אם ההרשאה לא ניתנה, לא ממשיכים למסך הרגיעה — screenError יוצג באותו מסך.
  // הפחתת הסחות דעת (1): אותה לחיצה בדיוק גם מבקשת מסך מלא (requestFullscreen
  // דורש תנועת משתמש ממשית בדיוק כמו getDisplayMedia) — לפני שיתוף המסך,
  // כי אחרת חלון שיתוף-המסך של הדפדפן עצמו "יתנגש" עם המעבר למסך מלא.
  // בניגוד לשיתוף מסך, זה לא חוסם המשך אם נכשל/לא נתמך — ראו requestFullscreenSafe.
  const goToBaselineIntro = useCallback(async () => {
    if (isReviewerMode) { setPhase("baselineIntro"); return; }
    await requestFullscreenSafe();
    const ok = await requestScreenShare();
    if (ok) setPhase("baselineIntro");
  }, [isReviewerMode, requestScreenShare]);

  // ── Step 2: subject confirms on the relaxation intro page → recording starts, baseline video+music begin ──
  const confirmRelaxation = useCallback(() => {
    chunksRef.current = [];
    screenChunksRef.current = [];
    timelineRef.current = [];
    recordingStartRef.current = Date.now();
    // מצב סוקר: אין הקלטה בכלל, אז לא מתחילים recorder ולא מסמנים recording=true
    // (מה שגם משבית אוטומטית את לוג סרגל הזמנים ואת חיווי ה-REC על המסך).
    if (!isReviewerMode) {
      recorderRef.current?.start(1000);
      screenRecorderRef.current?.start(1000); // שלב 8: מקליטים את המסך באותו רגע בדיוק
      setRecording(true);
    }
    setPhase("baseline");
    setSecondsLeft(BASELINE_SEC);
  }, [isReviewerMode]);

  // ── DEV / סוקר: דילוג ידני על השלב/פאזה הנוכחית — פעיל במצב מפתח או במצב סוקר ──
  const skipCurrent = useCallback(() => {
    if (!isDevMode && !isReviewerMode) return;
    clearInterval(timerRef.current);
    if (phase === "baseline") {
      setPhase("baselineOutro");
      setSecondsLeft(BASELINE_OUTRO_SEC);
    } else if (phase === "baselineOutro") {
      setPhase("baselineGap");
      setSecondsLeft(BASELINE_GAP_SEC);
    } else if (phase === "baselineGap") {
      setPhase("practice");
      setStepIdx(0);
    } else if (phase === "practice" || phase === "domain") {
      advanceStep();
    } else if (phase === "practiceOutro") {
      if (practiceOutroIdx < PRACTICE_OUTRO_DURATIONS.length - 1) {
        setPracticeOutroIdx(i => i + 1);
      } else {
        setPhase("domain");
        setDomainIdx(0);
        setStepIdx(0);
      }
    }
  }, [phase, advanceStep, practiceOutroIdx, isDevMode, isReviewerMode]);

  // ── סוקר: עצירה/המשך של הבדיקה — פעיל רק במצב סוקר (ראה isReviewerMode) ──
  const togglePause = useCallback(() => {
    if (!isReviewerMode) return;
    setPaused(p => {
      const next = !p;
      if (next) {
        // עוצרים כרגע — מתחילים לספור כמה זמן אמת יעבור עד שההשהיה תבוטל
        pausedRef.current = true;
        pauseStartedAtRef.current = Date.now();
      } else {
        // ממשיכים — מוסיפים את משך ההשהיה הזו למצטבר הכולל ומתאפסים
        if (pauseStartedAtRef.current != null) {
          pauseAccumRef.current += Date.now() - pauseStartedAtRef.current;
        }
        pausedRef.current = false;
        pauseStartedAtRef.current = null;
      }
      return next;
    });
  }, [isReviewerMode]);

  // ── Baseline countdown (הבייסליין הנמדד — 240 שניות נקיות, לא נוגעים) ──
  useEffect(() => {
    if (phase !== "baseline") return;
    timerRef.current = setInterval(() => {
      if (pausedRef.current) return; // מצב סוקר בהשהיה — לא מתקדמים בטיימר
      setSecondsLeft(s => {
        if (s <= 1) {
          clearInterval(timerRef.current);
          setPhase("baselineOutro");
          setSecondsLeft(BASELINE_OUTRO_SEC);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [phase]);

  // ── Baseline outro countdown (מעבר רך, מחוץ לבייסליין הנמדד) ──
  useEffect(() => {
    if (phase !== "baselineOutro") return;
    timerRef.current = setInterval(() => {
      if (pausedRef.current) return; // מצב סוקר בהשהיה — לא מתקדמים בטיימר
      setSecondsLeft(s => {
        if (s <= 1) {
          clearInterval(timerRef.current);
          setPhase("baselineGap");
          setSecondsLeft(BASELINE_GAP_SEC);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [phase]);

  // ── Baseline gap (מסך מעבר קצר בין סוף הסרטון לתמונה הראשונה של התרגול) ──
  useEffect(() => {
    if (phase !== "baselineGap") return;
    timerRef.current = setInterval(() => {
      if (pausedRef.current) return; // מצב סוקר בהשהיה — לא מתקדמים בטיימר
      setSecondsLeft(s => {
        if (s <= 1) {
          clearInterval(timerRef.current);
          setPhase("practice");
          setStepIdx(0);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [phase]);

  // ── Practice outro countdown (שלושת מסכי המעבר בין סוף התרגול לתחילת הבדיקה) ──
  useEffect(() => {
    if (phase !== "practiceOutro") return;
    const start = Date.now();
    const pausedAtStart = getPausedMs(); // מצב סוקר: כמה זמן השהיה כבר נצבר לפני שהשלב הזה התחיל
    const duration = PRACTICE_OUTRO_DURATIONS[practiceOutroIdx];
    timerRef.current = setInterval(() => {
      const pausedDuringStep = getPausedMs() - pausedAtStart;
      const elapsed = (Date.now() - start - pausedDuringStep) / 1000;
      if (elapsed >= duration) {
        clearInterval(timerRef.current);
        if (practiceOutroIdx < PRACTICE_OUTRO_DURATIONS.length - 1) {
          setPracticeOutroIdx(i => i + 1);
        } else {
          setPhase("domain");
          setDomainIdx(0);
          setStepIdx(0);
        }
      }
    }, 200);
    return () => clearInterval(timerRef.current);
  }, [phase, practiceOutroIdx]);

  // ── Play baseline video (רץ ברצף גם דרך שלב המעבר, כדי לא ליצור קפיצה חזותית) ──
  useEffect(() => {
    if (phase !== "baseline" && phase !== "baselineOutro") return;
    const el = baselineVideoRef.current;
    if (el && phase === "baseline") { el.currentTime = 0; el.play().catch(() => {}); }
    return () => { if (phase === "baselineOutro" && el) el.pause(); };
  }, [phase]);

  // ── Play baseline background music — נוצרת פעם אחת בתחילת הרגיעה, ממשיכה ברצף,
  //     ונמוכה (לא נעצרת) בשלב המעבר כדי לתמוך במעבר הרך ──
  useEffect(() => {
    if (phase !== "baseline" && phase !== "baselineOutro") return;
    if (!baselineMusicRef.current) {
      const music = new Audio("/baseline/music.mp3");
      music.loop = true;
      music.volume = 0.6;
      music.play().catch(() => {});
      baselineMusicRef.current = music;
    }
    if (phase === "baselineOutro" && baselineMusicRef.current) {
      baselineMusicRef.current.volume = 0.08;
    }
    return () => {
      if (phase === "baselineOutro") {
        baselineMusicRef.current?.pause();
        baselineMusicRef.current = null;
      }
    };
  }, [phase]);

  // ── Practice / domain step countdown ──
  // Anchored to a real timestamp (Date.now()) instead of counting raw setInterval ticks.
  // setInterval ticks can lag under CPU load (video recording, audio decoding, animations),
  // and naively decrementing a counter per tick lets that lag accumulate into real delay.
  // Computing remaining time from actual elapsed wall-clock time keeps the step's real
  // duration accurate regardless of any individual tick's delay.
  useEffect(() => {
    if (!activeSequence) return;
    const start = Date.now();
    const pausedAtStart = getPausedMs(); // מצב סוקר: כמה זמן השהיה כבר נצבר לפני שהשלב הזה התחיל
    const duration = stepDuration;
    setSecondsLeft(duration);
    timerRef.current = setInterval(() => {
      const pausedDuringStep = getPausedMs() - pausedAtStart;
      const elapsed = (Date.now() - start - pausedDuringStep) / 1000;
      const remaining = Math.max(0, duration - elapsed);
      setSecondsLeft(Math.ceil(remaining));
      if (remaining <= 0) {
        clearInterval(timerRef.current);
        advanceStep();
      }
    }, 200);
    return () => clearInterval(timerRef.current);
  }, [phase, stepIdx, domainIdx]);

  // ── Timeline log: records exactly what the subject was exposed to, second by
  //    second, across the whole recording (baseline → practice → all 8 domains).
  //    Doesn't touch the recording or the step timers at all — it only reads the
  //    current phase/step/domain and timestamps it against Date.now(), so it stays
  //    accurate even if a step actually ran shorter/longer than planned (e.g. dev
  //    skip). Sent to the server alongside the video when the test finishes. ──
  useEffect(() => {
    if (!recording || recordingStartRef.current == null) return;
    const now = (Date.now() - recordingStartRef.current) / 1000;
    const arr = timelineRef.current;
    if (arr.length) arr[arr.length - 1].end_sec = +now.toFixed(2);

    let entry = null;
    if (phase === "baseline") {
      entry = { phase, label_he: "הרגעה — סרטון מים" };
    } else if (phase === "baselineOutro") {
      entry = { phase, label_he: "מעבר רך בסוף ההרגעה" };
    } else if (phase === "baselineGap") {
      entry = { phase, label_he: "מסך מעבר לתרגול" };
    } else if (phase === "practice" || phase === "domain") {
      const stepKey = STEP_ORDER[stepIdx];
      const dom = phase === "domain" ? domains[domainIdx] : null;
      entry = {
        phase,
        domain: dom ? dom.id : null,
        domain_label_he: dom ? dom.label : null,
        step: stepKey,
        step_label_he: STEP_LABELS_HE[stepKey] || stepKey,
      };
    } else if (phase === "practiceOutro") {
      entry = { phase, sub_phase: practiceOutroIdx, label_he: "מעבר מהתרגול לבדיקה" };
    }

    if (entry) arr.push({ start_sec: +now.toFixed(2), end_sec: null, ...entry });
  }, [phase, stepIdx, domainIdx, practiceOutroIdx, recording, domains]);

  // ── Play stimulus audio ──
  useEffect(() => {
    if (!activeSequence || stepKind !== "audio") return;
    const a = new Audio(content.audio);
    // שלב 15: אם קובץ האודיו הספציפי לסוג שהוגרל (marketing/neutral) לא
    // קיים בפועל עבור המגדר הזה (למשל קבצים שטרם הוכנו) — הדפדפן יורה
    // onerror (404/שגיאת טעינה), ואז נופלים בחזרה לקובץ ה-"original" כדי
    // שהבדיקה לא תישבר. לא עושים את זה אם audioFallback זהה ממילא ל-audio
    // (סוג "original"), כדי לא ליפול ללולאה.
    if (content.audioFallback && content.audioFallback !== content.audio) {
      a.onerror = () => {
        a.onerror = null;
        a.src = content.audioFallback;
        a.play().catch(() => {});
      };
    }
    a.play().catch(() => {});
    audioRef.current = a;
    return () => {
      // Fade the volume out instead of cutting playback instantly — an abrupt
      // pause() lands wherever the waveform happens to be and can sound like
      // a hard "click"/cutoff. The step right after audio is always a silent
      // blank screen, so a short fade-out here has nowhere to clash.
      const FADE_MS = 600;
      const startVolume = a.volume;
      const startTime = performance.now();
      const fadeStep = () => {
        const progress = Math.min(1, (performance.now() - startTime) / FADE_MS);
        a.volume = startVolume * (1 - progress);
        if (progress < 1) requestAnimationFrame(fadeStep);
        else a.pause();
      };
      requestAnimationFrame(fadeStep);
      audioRef.current = null;
    };
  }, [phase, stepIdx, domainIdx]);

  // ── סוקר: עצירה/המשך בפועל של מדיה שמתנגנת (וידאו/מוזיקת בייסליין, אודיו גירוי) ──
  // כדי שההשהיה תהיה אמיתית ולא רק "תקפיא" את הטיימר בזמן שהוידאו/אודיו ממשיכים
  // להתנגן ברקע. פעיל רק כשמשתמש במצב סוקר בפועל לוחץ על כפתור העצירה.
  useEffect(() => {
    if (!isReviewerMode) return;
    if (paused) {
      baselineVideoRef.current?.pause();
      baselineMusicRef.current?.pause();
      audioRef.current?.pause();
    } else {
      if (phase === "baseline") baselineVideoRef.current?.play().catch(() => {});
      if (phase === "baseline" || phase === "baselineOutro") baselineMusicRef.current?.play().catch(() => {});
      if (activeSequence && stepKind === "audio") audioRef.current?.play().catch(() => {});
    }
  }, [paused]);

  // ── הפחתת הסחות דעת (1), המשך: מעקב אחרי יציאה ממסך מלא תוך כדי הבדיקה ──
  // לא עוצר כלום בעצמו (ההקלטה ממשיכה כרגיל) — רק מעדכן fullscreenLost כדי
  // שנציג כפתור קטן לחזרה למסך מלא (ראו הרינדור של activeSequence למטה).
  useEffect(() => {
    const onChange = () => {
      const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
      setFullscreenLost(!isFs && (recording || activeSequence));
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, [recording, activeSequence]);

  // ── הפחתת הסחות דעת (2): מונעים מהמחשב להירדם/להפעיל שומר מסך תוך כדי
  // הקלטה בפועל (Screen Wake Lock API) — בלי זה, כמה דקות בלי נגיעה
  // במקלדת/עכבר (בדיוק מה שקורה פה — רוב הבדיקה היא צפייה/האזנה בלבד)
  // עלולות לגרום למחשב לכבות מסך/להיכנס לשינה באמצע ההקלטה. נתמך ברוב
  // הדפדפנים המודרניים (כולל Safari מגרסה חדשה למדי) — אם לא נתמך, נכשל
  // בשקט בלי להשפיע על שום דבר אחר. מתבקש מחדש אוטומטית (ראו visibilitychange)
  // כי הדפדפן משחרר אותו אוטומטית בכל פעם שהטאב יוצא מהפוקוס, גם אם
  // הנבדק חוזר אליו מיד אחר כך.
  useEffect(() => {
    if (!recording || !("wakeLock" in navigator)) return;
    let cancelled = false;
    const acquire = async () => {
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) { lock.release().catch(() => {}); return; }
        wakeLockRef.current = lock;
      } catch {}
    };
    acquire();
    const onVisibility = () => {
      if (document.visibilityState === "visible" && recording && !wakeLockRef.current) acquire();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [recording]);

  // חסימת מכשיר נייד — ראו isMobileDevice למעלה. נבדק ראשון, לפני camError/
  // fatalError, כי אם זה נייד אין בכלל טעם לבקש הרשאת מצלמה (כבר דילגנו על
  // זה למעלה) — אין כאן כפתור "נסה שוב", כי הבעיה היא המכשיר עצמו, לא תקלה זמנית.
  if (isMobileBlocked) return (
    <div className="page" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", padding: "1.5rem" }}>
      <div className="container" style={{ maxWidth: 480 }}>
        <div className="card fade-up" style={{ textAlign: "center", padding: "3rem 2.5rem" }}>
          <h2 style={{ marginBottom: "1rem" }}>הבדיקה דורשת שימוש במחשב</h2>
          <p style={{ color: "var(--ink-soft)", fontSize: "1.05rem", lineHeight: 1.7 }}>
            הבדיקה כוללת שיתוף מסך והקלטת מצלמה, ואינה נתמכת בטלפון או בטאבלט.
            אנא פתח/י את הקישור הזה ממחשב (לא ממכשיר נייד) כדי להמשיך.
          </p>
        </div>
      </div>
    </div>
  );

  if (camError) return (
    <div className="page">
      <div className="container">
        <div className="card" style={{ textAlign: "center", padding: "3rem" }}>
          <p style={{ color: "var(--coral)", fontSize: "1.1rem", marginBottom: "1rem" }}>{camError}</p>
          <button className="btn btn-secondary" onClick={() => window.location.reload()}>נסה שוב</button>
        </div>
      </div>
    </div>
  );

  // שלב 8: שגיאה חמורה (כרגע: אובדן שיתוף מסך באמצע הבדיקה) — מוצגת בלי קשר
  // לשלב הנוכחי, בדיוק כמו camError למעלה.
  if (fatalError) return (
    <div className="page">
      <div className="container">
        <div className="card" style={{ textAlign: "center", padding: "3rem" }}>
          <p style={{ color: "var(--coral)", fontSize: "1.1rem", marginBottom: "1rem" }}>{fatalError}</p>
          <button className="btn btn-secondary" onClick={() => window.location.reload()}>התחל מחדש</button>
        </div>
      </div>
    </div>
  );

  // ── Full-screen presentation mode: baseline / baselineOutro / practice / domain ──
  // No timers, no percentages, no phase/domain labels — the subject only ever sees the step itself.
  if (phase === "baseline" || phase === "baselineOutro" || phase === "baselineGap" || phase === "practiceOutro" || activeSequence) {
    return (
      <div style={{ position: "fixed", inset: 0, background: "#000", overflow: "hidden" }}>

        {(phase === "baseline" || phase === "baselineOutro") && (
          <video
            ref={baselineVideoRef}
            src="https://firebasestorage.googleapis.com/v0/b/hai-app-2ebc3.firebasestorage.app/o/water.mp4?alt=media&token=816d676e-ae93-4c60-8cf9-7c535650cb6d"
            muted
            loop
            playsInline
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        )}

        {phase === "baselineOutro" && (
          <div style={{
            position: "absolute", inset: 0,
            display: "flex", alignItems: "flex-start", justifyContent: "center",
            background: "rgba(0,0,0,0.25)", padding: "4rem 2rem"
          }}>
            <p style={{
              color: "#fff", fontSize: "2.1rem", textAlign: "center",
              maxWidth: 720, lineHeight: 1.7, textShadow: "0 1px 6px rgba(0,0,0,0.6)",
              whiteSpace: "pre-line"
            }}>
              {OUTRO_TEXT}
            </p>
          </div>
        )}

        {phase === "baselineGap" && (
          <div style={{ width: "100%", height: "100%", background: "#1a1a1a", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <span style={{ fontSize: "2.5rem", color: "rgba(255,255,255,0.5)" }}>+</span>
          </div>
        )}

        {activeSequence && stepKind === "image" && (
          <img
            src={stepKey === "image1" ? content.image1 : content.image2}
            alt=""
            style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
          />
        )}

        {activeSequence && stepKind === "blank" &&
          !(phase === "domain" && stepKey === "blank3") &&
          !(phase === "practice" && stepKey === "blank1") && (
          <div style={{ width: "100%", height: "100%", background: "#1a1a1a", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <span style={{ fontSize: "2.5rem", color: "rgba(255,255,255,0.5)" }}>+</span>
          </div>
        )}

        {/* blank1 בתרגול בלבד (לא בבדיקה האמיתית): במקום מסך "+" ריק, מוצגת כאן
            הערה שקטע האודיו שעומד להתנגן לא בהכרח מתאר/קשור לתמונות — ממש לפני
            שהנבדק שומע את זה בפעם הראשונה, כדי שלא ינסה לחפש קשר באמצע הבדיקה
            האמיתית. מופיע פעם אחת בלבד, לא חוזר שוב בבדיקה. */}
        {activeSequence && phase === "practice" && stepKey === "blank1" && (
          <div style={{ width: "100%", height: "100%", background: "#1a1a1a", display: "flex", alignItems: "center", justifyContent: "center", padding: "3rem" }}>
            <p style={{ fontSize: "1.3rem", textAlign: "center", lineHeight: 1.7, maxWidth: 600, color: "rgba(255,255,255,0.85)", whiteSpace: "pre-line" }}>
              {"מיד יופעל קטע אודיו.\nקטע זה לא בהכרח מתאר או קשור לתמונות שתראה באותו שלב.\nאין צורך לחפש קשר ביניהם."}
            </p>
          </div>
        )}

        {/* blank3 בשלב הבדיקה האמיתית (לא בתרגול): במקום 10 שניות מסך שחור אחיד,
            מתחלק ל-2 שניות שחור / 6 שניות הודעת מעבר / 2 שניות שחור — כדי שהנבדק
            יישאר קצת יותר דרוך בין תחום לתחום, בלי להוסיף שום דבר למדידה בפועל
            (עדיין אותם 10 שניות בסך הכל, אותו stepKey/timer). */}
        {activeSequence && phase === "domain" && stepKey === "blank3" && (() => {
          const elapsed = Math.max(0, stepDuration - secondsLeft); // ~0 → 10, מבוסס על אותו secondsLeft הקיים
          const inMessageWindow =
            elapsed >= BLANK3_MSG_DURATIONS[0] &&
            elapsed < (BLANK3_MSG_DURATIONS[0] + BLANK3_MSG_DURATIONS[1]);
          const isLastDomain = domainIdx + 1 >= domains.length;
          return (
            <div style={{ width: "100%", height: "100%", background: "#1a1a1a", display: "flex", alignItems: "center", justifyContent: "center", padding: "3rem" }}>
              {inMessageWindow && (
                <p style={{ fontSize: "1.7rem", textAlign: "center", lineHeight: 1.6, maxWidth: 720, color: "#fff" }}>
                  {isLastDomain ? "הבדיקה עומדת להסתיים" : "עוברים לחלק הבא"}
                </p>
              )}
            </div>
          );
        })()}

        {activeSequence && stepKind === "audio" && (
          <div style={{ width: "100%", height: "100%", background: "#1a1a1a", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "flex-end", height: 90 }}>
              {[1, 2, 3, 4, 5, 6, 7].map(i => (
                <div key={i} style={{
                  width: 10, borderRadius: 5, background: "#4f9d8a",
                  height: `${30 + Math.sin(i * 0.9) * 30}px`,
                  animation: `waveBar ${0.6 + i * 0.1}s ease-in-out infinite alternate`,
                  animationDelay: `${i * 0.08}s`
                }} />
              ))}
            </div>
          </div>
        )}

        {activeSequence && stepKind === "question" && (
          <div style={{
            width: "100%", height: "100%", background: "#1a1a1a",
            display: "flex", flexDirection: "column",
            alignItems: "center", justifyContent: "center", gap: 24, padding: "3rem"
          }}>
            <p style={{ fontSize: "1.7rem", textAlign: "center", lineHeight: 1.6, maxWidth: 720, color: "#fff" }}>
              {phase === "practice"
                ? PRACTICE_QUESTION_TEXT
                : questionTextFor(domains[domainIdx], sessionIndex, questionAssignment, domainIdx)}
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div className="rec-dot" />
              <span style={{ fontSize: "0.9rem", color: "rgba(255,255,255,0.7)" }}>
                {t(gender, "ענה בקול רם", "עני בקול רם")}
              </span>
            </div>

            {/* כפתור "סיום תשובה" — מופיע בכל מסך שאלה (גם בתרגול, סה"כ 9 מסכים: תרגול + 8
                תחומים). לחיצה עליו קוראת ל-advanceStep ישירות, כמו שהטיימר עושה כשהזמן נגמר,
                כדי שנבדק שסיים לענות מוקדם לא יצטרך להמתין לסוף הזמן המוקצב לשלב השאלה. */}
            <button
              onClick={advanceStep}
              style={{
                marginTop: 4,
                background: "rgba(79,157,138,0.92)", color: "#fff",
                border: "none", borderRadius: 10,
                padding: "12px 30px", fontSize: "1rem", fontWeight: 600,
                cursor: "pointer", fontFamily: "Heebo, sans-serif"
              }}
            >
              סיום תשובה
            </button>
          </div>
        )}

        {phase === "practiceOutro" && (
          <div style={{
            width: "100%", height: "100%",
            background: practiceOutroIdx === 2 ? "#000" : "#1a1a1a",
            display: "flex", alignItems: "center", justifyContent: "center", padding: "3rem"
          }}>
            {practiceOutroIdx !== 2 && (
              <p style={{ fontSize: "1.7rem", textAlign: "center", lineHeight: 1.6, maxWidth: 720, color: "#fff" }}>
                {practiceOutroIdx === 0 ? "נגמר שלב התרגול" : "הבדיקה תתחיל בעוד מספר רגעים"}
              </p>
            )}
          </div>
        )}

        {recording && (
          <div style={{
            position: "fixed", top: 16, right: 16, zIndex: 20,
            display: "flex", alignItems: "center", gap: 6,
            background: "rgba(0,0,0,0.55)", padding: "4px 10px", borderRadius: 20
          }}>
            <div className="rec-dot" />
            <span style={{ color: "#fff", fontSize: "0.75rem", fontWeight: 500 }}>REC</span>
          </div>
        )}

        {/* הפחתת הסחות דעת (1): הנבדק יצא ממסך מלא תוך כדי הבדיקה (Esc, או כל
            דרך אחרת) — לא עוצר את ההקלטה, רק מציע לחזור. */}
        {fullscreenLost && (
          <div style={{
            position: "fixed", top: 16, left: "50%", transform: "translateX(-50%)", zIndex: 20,
          }}>
            <button
              onClick={requestFullscreenSafe}
              style={{
                background: "rgba(0,0,0,0.7)", color: "#fff",
                border: "1px solid rgba(255,255,255,0.3)", borderRadius: 20,
                padding: "6px 16px", fontSize: "0.8rem", fontWeight: 500,
                cursor: "pointer", fontFamily: "Heebo, sans-serif"
              }}
            >
              חזרה למסך מלא
            </button>
          </div>
        )}

        {/* DEV / סוקר: דילוג על השלב/פאזה הנוכחית, בלי להמתין לטיימר האמיתי — מוצג במצב מפתח או סוקר */}
        {(isDevMode || isReviewerMode) && (
        <div style={{ position: "fixed", bottom: 16, left: 16, zIndex: 20, display: "flex", gap: 10 }}>
          <button
            onClick={skipCurrent}
            style={{
              background: "rgba(31,78,121,0.92)", color: "#fff",
              border: "1px dashed rgba(255,255,255,0.5)", borderRadius: 8,
              padding: "8px 14px", fontSize: "0.8rem", fontWeight: 600,
              cursor: "pointer", fontFamily: "Heebo, sans-serif"
            }}
          >
            ⏭ דלג לשלב הבא
          </button>

          {/* סוקר בלבד: עצירה/המשך של הבדיקה — עוצר את כל הטיימרים (וגם את הוידאו/אודיו
              שמתנגנים) כדי לאפשר לאיש המקצוע להתעכב על פרט מסוים; לחיצה נוספת ממשיכה. */}
          {isReviewerMode && (
          <button
            onClick={togglePause}
            style={{
              background: paused ? "rgba(63,185,80,0.92)" : "rgba(196,69,54,0.92)", color: "#fff",
              border: "1px dashed rgba(255,255,255,0.5)", borderRadius: 8,
              padding: "8px 14px", fontSize: "0.8rem", fontWeight: 600,
              cursor: "pointer", fontFamily: "Heebo, sans-serif"
            }}
          >
            {paused ? "▶ הפעל בדיקה" : "⏸ עצור בדיקה"}
          </button>
          )}
        </div>
        )}

        {/* סוקר בלבד: תג ברור במרכז המסך כשהבדיקה בהשהיה, כדי שלא יישאר ספק אם היא פעילה */}
        {isReviewerMode && paused && (
        <div style={{
          position: "fixed", top: 16, left: "50%", transform: "translateX(-50%)", zIndex: 20,
          background: "rgba(196,69,54,0.92)", color: "#fff",
          padding: "6px 16px", borderRadius: 20, fontSize: "0.85rem", fontWeight: 600,
          fontFamily: "Heebo, sans-serif"
        }}>
          ⏸ הבדיקה מושהתה
        </div>
        )}

        <style>{`
          @keyframes waveBar {
            from { transform: scaleY(0.4); }
            to   { transform: scaleY(1.2); }
          }
        `}</style>
      </div>
    );
  }

  // ── intro / baselineIntro / done ──
  return (
    <div className="page" style={{ padding: "1.5rem" }}>
      <div className="container">

        {phase === "intro" && (
          <div className="card fade-up">
            <h2 style={{ marginBottom: "1rem" }}>הוראות לבדיקה</h2>
            <ul style={{ paddingRight: "1.25rem", lineHeight: 2, color: "var(--ink-soft)", marginBottom: "1.5rem" }}>
              <li>{t(gender,
                  "שב בנוחות מול המצלמה, השתדל במשך כל הבדיקה להסתכל למסך ולא להביא את הידיים לאזור הפנים",
                  "שבי בנוחות מול המצלמה, השתדלי במשך כל הבדיקה להסתכל למסך ולא להביא את הידיים לאזור הפנים"
                )}</li>
              <li>הבדיקה כוללת שלב הרפיה קצר שמטרתו להביא את הגוף למצב ניטרלי, תרגול קצר שידגים לך את הבדיקה ואז מעבר לבדיקה עצמה</li>
              <li>{t(gender, "בבדיקה תיחשף לתמונות וקטעי אודיו ולאחר החשיפות תתבקש לענות על שאלה", "בבדיקה תיחשפי לתמונות וקטעי אודיו ולאחר החשיפות תתבקשי לענות על שאלה")}</li>
              <li>{t(gender, "הגב בטבעיות", "הגיבי בטבעיות")} — אין תשובות נכונות או שגויות</li>
              <li>{t(gender, "אל תנסה לנחש", "אל תנסי לנחש")} מה בודקים בכל שלב</li>
              <li>משך הבדיקה: כ-{Math.round(TOTAL_SEC / 60)} דקות</li>
              {!isReviewerMode && <li>הבדיקה מצולמת ומוקלטת, כולל הקלטת מסך המחשב — בלחיצה על "התחל" הדפדפן יבקש אישור לשיתוף מסך, יש לבחור בטאב הזה ולאשר</li>}
              {!isReviewerMode && (
                <li>
                  כדי לצמצם הסחות דעת: נא להשתיק את הטלפון הנייד ולהניח אותו הרחק מהישג יד למשך כל הבדיקה,
                  ומומלץ לסגור תוכנות אחרות שעלולות לקפוץ עם התראות (מייל, הודעות וכו׳). בלחיצה על "התחל" המסך
                  יעבור אוטומטית למצב מסך מלא.
                </li>
              )}
            </ul>
            <div className="divider" />
            <button
              className="btn btn-primary btn-lg btn-full"
              onClick={goToBaselineIntro}
              disabled={!camReady || requestingScreen || !assignmentReady}
            >
              {!camReady
                ? <><div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> מאתחל מצלמה...</>
                : !assignmentReady
                  ? <><div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> טוען נתוני בדיקה...</>
                  : requestingScreen
                    ? <><div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> ממתין לאישור שיתוף מסך...</>
                    : t(gender, "התחל →", "התחילי →")}
            </button>
            {screenError && (
              <p style={{ color: "var(--coral)", fontSize: "0.9rem", marginTop: "1rem", lineHeight: 1.6 }}>
                {screenError}
              </p>
            )}
          </div>
        )}

        {phase === "baselineIntro" && (
          <div className="card fade-up" style={{ textAlign: "center" }}>
            <h2 style={{ marginBottom: "1rem" }}>מצב רגיעה</h2>
            <p style={{ color: "var(--ink-soft)", lineHeight: 1.9, marginBottom: "1.75rem", fontSize: "1rem" }}>
              {RELAXATION_TEXT}
            </p>
            <div className="divider" />
            <button
              className="btn btn-primary btn-lg btn-full"
              onClick={confirmRelaxation}
            >
              {t(gender, "אני מוכן להתחיל", "אני מוכנה להתחיל")}
            </button>
          </div>
        )}

        {phase === "done" && (
          <div className="card" style={{ textAlign: "center", padding: "3rem 2rem" }}>
            {uploading ? (
              <>
                <div className="spinner" style={{ margin: "0 auto 1rem" }} />
                <h3 style={{ fontFamily: "'Heebo'", fontWeight: 500, marginBottom: "0.75rem" }}>מעלה וידאו לניתוח...</h3>
                <p style={{ marginBottom: "1.25rem", lineHeight: 1.7 }}>
                  הטעינה עשויה לקחת מספר דקות (כ-5–10 דקות), בהתאם למהירות האינטרנט — תודה על ההמתנה והסבלנות.
                  בבקשה לא לצאת מהמסך עד לסיום הטעינה — בסופה תתבקש/י להירשם לסשן הבא.
                </p>
                {/* שלב 9: אחוז העלאה אמיתי (ראו finishTest, uploadProgress) —
                    במקום ספינר בלבד שנראה תקוע לאורך כל זמן ההעלאה. */}
                <div style={{ marginBottom: "0.5rem" }}>
                  <div className="progress-bar" style={{ height: 6 }}>
                    <div className="progress-bar-fill" style={{ width: `${uploadProgress}%` }} />
                  </div>
                </div>
                <p style={{ fontSize: "0.82rem", color: "var(--ink-muted)" }}>{uploadProgress}%</p>
              </>
            ) : (
              <h3 style={{ fontFamily: "'Heebo'", fontWeight: 500 }}>הבדיקה הסתיימה ✓</h3>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
