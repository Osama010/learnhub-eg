/* بوابة ولي الأمر (#/ahal): منطق صافي (مفيش DOM ولا Firebase ولا حالة عامة).
   الدخول برقم ولي الأمر + كود بوابة 10 أرقام بيولّده المدرس. مفتاح مستند parentIndex = هاش(رقم:كود 10 أرقام)،
   فمن غير الكود الصحيح المستند غير قابل للتخمين حتى بقراءة Firestore مباشرة — الكود حماية حقيقية.
   كل ولي أمر يشوف أولاده (نفس رقم ولي الأمر + نفس الكود) مهما كان عدد مدرسيهم. */

export const PIN_RE = /^\d{10}$/;
export const PORTAL_LOCK_TRIES = 5;
export const PORTAL_LOCK_MS = 5 * 60 * 1000;

/** كود بوابة 10 أرقام (ممكن يبدأ بصفر). طويل عمدًا: مفتاح الفهرس = هاش(رقم:كود) ومفيش حد محاولات سيرفري
   في Firestore، فمساحة 10^10 بتخلي التخمين الموجّه غير عملي. rand اختياري للاختبار. */
export function newParentPin(rand) {
  const r = rand || ((n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; });
  const bytes = r(6); let n = 0; // 6 بايت < 2^53 — مفيش فقد دقة
  for (let i = 0; i < 6; i++) n = n * 256 + bytes[i];
  return String(n % 10000000000).padStart(10, "0");
}

/** المادة الخام لمفتاح الفهرس — الـ SHA-256 بيتحسب في الطبقة اللي فوق (crypto.subtle / اختبار). */
export const portalKeyMaterial = (phone, pin) => String(phone || "") + ":" + String(pin || "");

/** لينك البوابة العام. */
const root = (b) => String(b || "").split("#")[0];
export const portalLink = (base) => root(base) + "#/ahal";

/** نص واتساب المدرس لولي الأمر: لينك البوابة + كود الدخول. */
export function parentPortalText(name, link, pin) {
  return "تقدّم " + (name || "ابني") + " على منصة المستر (للقراءة بس):\n"
    + "🔗 بوابة ولي الأمر: " + link + "\n"
    + "🔑 كود الدخول: " + String(pin || "") + "\n"
    + "ادخل برقم تليفونك + الكود وهتلاقي التقرير الكامل: الحضور والدرجات والدروس والواجبات.";
}

/* ---------- حد المحاولات الغلط (محلي على الجهاز) ---------- */
/** حالة القفل: { locked, waitMin, tries }. rec = { tries, until } من التخزين المحلي. */
export function portalLock(rec, now) {
  const r = rec && typeof rec === "object" ? rec : {};
  const until = Number(r.until) || 0;
  if (until > now) return { locked: true, waitMin: Math.ceil((until - now) / 60000), tries: Number(r.tries) || 0 };
  return { locked: false, waitMin: 0, tries: Number(r.tries) || 0 };
}
/** محاولة غلط: بيرجّع السجل الجديد — 5 غلطات ورا بعض = قفل 5 دقايق ويصفّر العداد. */
export function portalLockFail(rec, now) {
  const tries = (Number(rec && rec.tries) || 0) + 1;
  if (tries >= PORTAL_LOCK_TRIES) return { tries: 0, until: now + PORTAL_LOCK_MS };
  return { tries, until: 0 };
}
export const portalLockClear = { tries: 0, until: 0 };

/* ---------- صفوف التقرير الشامل (كلها بحدود حجم عشان المستند يفضل صغير) ---------- */
const clampN = (n, max) => Math.max(0, Math.min(max, Math.round(Number(n) || 0)));
const day = (ms) => { const d = new Date(ms); return d.getDate() + "/" + (d.getMonth() + 1); };
const sec = (a) => (a && a.createdAt && a.createdAt.seconds) || 0;
const cut = (s, n) => String(s == null ? "" : s).slice(0, n);

/** كل الدرجات: كل محاولة (كويز/امتحان) بعنوانها ودرجتها وتاريخها ومدرسها، الأحدث الأول. */
export function portalGrades({ attempts, quizzes, exams, limit = 50 }) {
  const title = {}; (quizzes || []).forEach((q) => { title["q" + q.id] = q.title || "كويز"; }); (exams || []).forEach((e) => { title["e" + e.id] = e.title || "امتحان"; });
  return (attempts || []).filter((a) => a && a.total > 0).slice()
    .sort((a, b) => sec(b) - sec(a)).slice(0, limit)
    .map((a) => {
      const key = a.quizId ? "q" + a.quizId : a.examId ? "e" + a.examId : "";
      return { title: cut(title[key] || (a.examId ? "امتحان" : "كويز"), 40), kind: a.examId ? "امتحان" : "كويز",
        score: clampN(a.score, 100000), total: clampN(a.total, 100000), pct: clampN((a.score / a.total) * 100, 100),
        day: sec(a) ? day(sec(a) * 1000) : "", teacherId: cut(a.teacherId, 40) };
    });
}

/** سجل الحضور بالأيام: تاريخ + حاضر/غائب + المدرس والمجموعة، الأحدث الأول. */
export function portalAttendanceRows({ sessions, sid, limit = 40 }) {
  return (sessions || []).filter((s) => s && Array.isArray(s.entries) && s.entries.some((e) => e && (e.studentId === sid || e.sid === sid)))
    .slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, limit)
    .map((s) => {
      const e = s.entries.find((x) => x && (x.studentId === sid || x.sid === sid)) || {};
      return { date: cut(s.date, 10), status: e.status === "p" ? "p" : "a", group: cut(s.group, 40), teacherId: cut(s.teacherId, 40) };
    });
}

/** الدروس الظاهرة للطالب: اتشافت ولا لسه (اللي اتشاف مؤخرًا الأول). */
export function portalLessonRows({ lessons, watchedIds, limit = 40 }) {
  const ws = watchedIds || new Set();
  return (lessons || []).filter((l) => l && l.id)
    .map((l) => ({ title: cut(l.title || "درس", 50), watched: ws.has(l.id), teacherId: cut(l.teacherId, 40), ord: ws.has(l.id) ? 0 : 1 }))
    .sort((a, b) => a.ord - b.ord).slice(0, limit)
    .map((l) => ({ title: l.title, watched: l.watched, teacherId: l.teacherId }));
}

/** الواجبات: عنوان + حالة + درجة لو اتصحّحت. list من studentHomeworkList. */
export function portalHomeworkRows({ list, limit = 20 }) {
  return (list || []).slice(0, limit).map((x) => ({
    title: cut((x.hw && x.hw.title) || "واجب", 50),
    state: ["todo", "late", "submitted", "graded"].includes(x.state) ? x.state : "todo",
    grade: x.sub && x.sub.grade != null ? clampN(x.sub.grade, 1000) : null,
    maxGrade: clampN((x.hw && x.hw.maxGrade) || 0, 1000),
    teacherId: cut((x.hw && x.hw.teacherId) || "", 40),
  }));
}

/** نقاط الضعف (حد 6 بدل 3 في اللقطة المختصرة). */
export function portalWeak(weak, limit = 6) {
  return (weak || []).filter((w) => w && w.level === "weak").slice(0, limit)
    .map((w) => ({ label: cut(w.label, 40), pct: clampN(w.pct, 100), teacherId: cut(w.teacherId, 40) }));
}

/** النقاط والمستوى والأوسمة المكتسبة. */
export function portalPoints({ pts, levelName, levelPct, badges }) {
  return {
    pts: clampN(pts, 1000000), level: cut(levelName, 30), levelPct: clampN(levelPct, 100),
    badges: (badges || []).filter((b) => b && b.got).slice(0, 6).map((b) => ({ icon: cut(b.icon, 8), name: cut(b.name, 30) })),
  };
}

/** بيانات المدرسين في التقرير: id + اسم + مادة (للتابات والتوسيم). */
export function portalTeachers(teachers) {
  return (teachers || []).filter((t) => t && t.id).slice(0, 10)
    .map((t) => ({ id: cut(t.id, 40), name: cut(t.name || "مدرس", 40), subject: cut(t.subject || "", 40) }));
}

/** تجميع مستند الطفل اللي بيتكتب في parentIndex/{key}/children/{sid}. */
export function portalEntry(parts) {
  return {
    studentId: cut(parts.uid, 40),
    name: cut(String(parts.name || "").trim().split(/\s+/).slice(0, 2).join(" "), 30),
    grade: cut(parts.grade, 60),
    updatedAt: Number(parts.now) || 0,
    stats: parts.stats, // نفس ملخص parentSnapshot (متحقق منه هناك)
    points: parts.points,
    teachers: parts.teachers,
    attendance: parts.attendance,
    grades: parts.grades,
    lessonsList: parts.lessonsList,
    homework: parts.homework,
    weak: parts.weak,
  };
}

/* ---------- موديل العرض في البوابة (تحقق من الأنواع — الوثيقة جاية من الشبكة) ---------- */
const arr = (x) => (Array.isArray(x) ? x : []);
export function portalEntryView(doc) {
  if (!doc || typeof doc !== "object") return null;
  const st = doc.stats || {}, pt = doc.points || {};
  return {
    studentId: cut(doc.studentId, 40), name: cut(doc.name, 30) || "الطالب", grade: cut(doc.grade, 60), updatedAt: Number(doc.updatedAt) || 0,
    stats: { watched: clampN(st.watched, 1e5), lessons: clampN(st.lessons, 1e5), attempts: clampN(st.attempts, 1e5), avg: st.avg == null ? null : clampN(st.avg, 100), streak: clampN(st.streak, 1000), best: clampN(st.best, 1000), activeToday: st.activeToday === true },
    points: { pts: clampN(pt.pts, 1e6), level: cut(pt.level, 30), levelPct: clampN(pt.levelPct, 100), badges: arr(pt.badges).slice(0, 6).map((b) => ({ icon: cut(b && b.icon, 8), name: cut(b && b.name, 30) })) },
    teachers: arr(doc.teachers).slice(0, 10).map((t) => ({ id: cut(t && t.id, 40), name: cut(t && t.name, 40) || "مدرس", subject: cut(t && t.subject, 40) })),
    attendance: arr(doc.attendance).slice(0, 40).map((a) => ({ date: cut(a && a.date, 10), status: (a && a.status) === "p" ? "p" : "a", group: cut(a && a.group, 40), teacherId: cut(a && a.teacherId, 40) })),
    grades: arr(doc.grades).slice(0, 50).map((g) => ({ title: cut(g && g.title, 40), kind: (g && g.kind) === "امتحان" ? "امتحان" : "كويز", score: clampN(g && g.score, 1e5), total: clampN(g && g.total, 1e5), pct: clampN(g && g.pct, 100), day: cut(g && g.day, 8), teacherId: cut(g && g.teacherId, 40) })),
    lessonsList: arr(doc.lessonsList).slice(0, 40).map((l) => ({ title: cut(l && l.title, 50), watched: !!(l && l.watched), teacherId: cut(l && l.teacherId, 40) })),
    homework: arr(doc.homework).slice(0, 20).map((h) => ({ title: cut(h && h.title, 50), state: ["todo", "late", "submitted", "graded"].includes(h && h.state) ? h.state : "todo", grade: h && h.grade != null ? clampN(h.grade, 1000) : null, maxGrade: clampN(h && h.maxGrade, 1000), teacherId: cut(h && h.teacherId, 40) })),
    weak: arr(doc.weak).slice(0, 6).map((w) => ({ label: cut(w && w.label, 40), pct: clampN(w && w.pct, 100), teacherId: cut(w && w.teacherId, 40) })),
  };
}

/** تابات المواد: «الكل» + تاب لكل مدرس ظاهر في بيانات التقرير. */
export function portalTabsOf(entry) {
  const used = new Set();
  ["attendance", "grades", "lessonsList", "homework"].forEach((k) => (entry[k] || []).forEach((r) => { if (r.teacherId) used.add(r.teacherId); }));
  const tabs = [{ id: "all", label: "📊 الكل" }];
  (entry.teachers || []).filter((t) => used.has(t.id)).forEach((t) => {
    tabs.push({ id: t.id, label: (t.subject ? t.subject + " — " : "") + "أ/ " + t.name });
  });
  return tabs;
}
/** فلترة صفوف قسم حسب التاب («all» = الكل). */
export const portalFilter = (rows, tab) => (tab === "all" ? (rows || []) : (rows || []).filter((r) => r.teacherId === tab));

/** ملخص نصي قصير للمشاركة (واتساب/مشاركة الجهاز). */
export function portalShareText(entry) {
  const s = entry.stats || {};
  return "تقرير " + entry.name + " على منصة المستر 📊\n"
    + "• الدروس: " + s.watched + "/" + s.lessons + " · متوسط الدرجات: " + (s.avg == null ? "-" : s.avg + "%") + " · سلسلة: " + s.streak + " يوم\n"
    + "التقرير الكامل من بوابة ولي الأمر برقم التليفون + كود الدخول.";
}
