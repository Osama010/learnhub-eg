/* اختبارات بوابة ولي الأمر (domain/parent-portal.js — دوال صافية) */
const path = require("path"), assert = require("assert");
(async () => {
const m = await import(path.resolve(__dirname, "../src/domain/parent-portal.js"));
let n = 0; const ok = (c, msg) => { assert(c, msg); n++; };
const { PIN_RE, PORTAL_LOCK_TRIES, newParentPin, portalKeyMaterial, portalLink, parentPortalText,
  portalLock, portalLockFail, portalLockClear, portalGrades, portalAttendanceRows, portalLessonRows,
  portalHomeworkRows, portalWeak, portalPoints, portalTeachers, portalEntry, portalEntryView,
  portalTabsOf, portalFilter, portalShareText } = m;

// الكود: 6 أرقام دايمًا
for (let i = 0; i < 50; i++) ok(PIN_RE.test(newParentPin()), "newParentPin: 10 أرقام");
ok(!PIN_RE.test("123456789") && !PIN_RE.test("12345678901") && !PIN_RE.test("abcdefghij"), "PIN_RE يرفض غير 10 أرقام");
ok(newParentPin(() => new Uint8Array([0, 0, 0, 0, 0, 7])) === "0000000007", "الكود ممكن يبدأ بأصفار");
ok(portalKeyMaterial("01012345678", "123456") === "01012345678:123456", "keyMaterial = رقم:كود");
ok(portalLink("https://x.github.io/learnhub/#/s/home") === "https://x.github.io/learnhub/#/ahal", "portalLink يحوّل لرابط البوابة");

// رسالة واتساب فيها اللينك والكود
const msg = parentPortalText("أحمد", "https://x/#/ahal", "123456");
ok(msg.includes("أحمد") && msg.includes("123456") && msg.includes("https://x/#/ahal"), "الرسالة فيها الاسم + الكود + اللينك");

// القفل المحلي: 5 محاولات غلط → 5 دقايق، وبعدها يفتح لوحده
let lock = { tries: 0, until: 0 };
const now = 1000000;
for (let i = 0; i < PORTAL_LOCK_TRIES - 1; i++) lock = portalLockFail(lock, now);
ok(portalLock(lock, now).locked === false && portalLock(lock, now).tries === 4, "4 محاولات: لسه مفتوح");
lock = portalLockFail(lock, now);
ok(portalLock(lock, now).locked === true && portalLock(lock, now).waitMin >= 4 && portalLock(lock, now).waitMin <= 5, "5 محاولات: مقفل 5 دقايق");
ok(portalLock(lock, now + 5 * 60000 + 1).locked === false, "بعد الـ 5 دقايق: مفتوح تلقائياً");
ok(portalLock(portalLockClear, now).locked === false, "النجاح بيصفّر");

// الدرجات: بس المحاولات المكتملة، الأحدث الأول، قصّ 50، والعنوان من مستند الكويز/الامتحان
const T = (s) => ({ seconds: s });
const attempts = [];
for (let i = 0; i < 60; i++) attempts.push({ quizId: "q" + (i % 3), score: i, total: 60, teacherId: "t1", createdAt: T(i) });
attempts.push({ quizId: "q0", score: 5, total: 0, teacherId: "t1", createdAt: T(999) }); // total صفر يتجاهل
const gr = portalGrades({ attempts, quizzes: [{ id: "q1", title: "كويز الجمع" }], exams: [] });
ok(gr.length === 50 && gr[0].score === 59, "الدرجات: الأحدث الأول وقصّ 50");
ok(gr.find((g) => g.title === "كويز الجمع"), "العنوان من مستند الكويز");
ok(gr[0].pct === Math.round(59 / 60 * 100), "النسبة محسوبة");

// الحضور: بس الجلسات اللي الطالب اتسجل فيها، الأحدث الأول، حاضر/غائب
const sess = [
  { date: "2026-01-01", teacherId: "t1", group: "أ", entries: [{ sid: "s1", status: "p" }] },
  { date: "2026-01-03", teacherId: "t2", entries: [{ sid: "s1", status: "a" }, { sid: "s2", status: "p" }] },
  { date: "2026-01-02", teacherId: "t1", entries: [{ sid: "s2", status: "p" }] }, // الطالب مش فيها — تتجاهل
];
const att = portalAttendanceRows({ sessions: sess, sid: "s1" });
ok(att.length === 2 && att[0].date === "2026-01-03" && att[0].status === "a" && att[1].status === "p", "الحضور: جلسات الطالب بس، مرتبة");

// الدروس: المتشاف الأول
const ls = portalLessonRows({ lessons: [{ id: "l1", title: "د1", teacherId: "t1" }, { id: "l2", title: "د2", teacherId: "t1" }], watchedIds: new Set(["l2"]) });
ok(ls[0].title === "د2" && ls[0].watched === true && ls[1].watched === false, "الدروس: المتشاف الأول");

// الواجبات: العنوان من hw + الحالة + الدرجة
const hw = portalHomeworkRows({ list: [
  { hw: { id: "h1", title: "واجب 1", maxGrade: 10, teacherId: "t1" }, sub: { status: "graded", grade: 8 }, state: "graded" },
  { hw: { id: "h2", title: "واجب 2", maxGrade: 10, teacherId: "t2" }, sub: null, state: "late" },
] });
ok(hw[0].grade === 8 && hw[0].maxGrade === 10 && hw[1].state === "late" && hw[1].grade === null, "الواجبات: حالة ودرجة");
ok(portalHomeworkRows({ list: [{ hw: { title: "x" }, sub: null, state: "مخترع" }] })[0].state === "todo", "حالة مش معروفة → todo");

// الضعف: بس مستوى weak وبحد 6
const wk = portalWeak([{ label: "a", pct: 30, level: "weak" }, { label: "b", pct: 90, level: "good" }]);
ok(wk.length === 1 && wk[0].label === "a", "الضعف: بس الضعيف");

// النقاط: بس الأوسمة المكتسبة
const pts = portalPoints({ pts: 120, levelName: "مجتهد", levelPct: 40, badges: [{ icon: "🏅", name: "أول خطوة", got: true }, { icon: "🔒", name: "مقفول", got: false }] });
ok(pts.badges.length === 1 && pts.badges[0].name === "أول خطوة" && pts.pts === 120, "النقاط: بس المكتسب");

// اللقطة وموديل العرض: الأنواع تتحقق، والحاجات الغلط تتعالج بهدوء
const entry = portalEntry({ uid: "s1", name: "أحمد محمد علي", grade: "3 إعدادي", now: 123, stats: { watched: 10, lessons: 20, attempts: 5, avg: 80, streak: 7, best: 9, activeToday: true },
  points: pts, teachers: portalTeachers([{ id: "t1", name: "محمود", subject: "رياضة" }]), attendance: att, grades: gr.slice(0, 2), lessonsList: ls, homework: hw, weak: wk });
ok(entry.name === "أحمد محمد" && entry.studentId === "s1" && entry.updatedAt === 123, "اللقطة: اسم أول كلمتين + معرفات");
const V = portalEntryView(entry);
ok(V.stats.avg === 80 && V.points.pts === 120 && V.attendance[0].status === "a" && V.homework[0].grade === 8, "موديل العرض يحافظ على البيانات");
ok(portalEntryView(null) === null && portalEntryView("خراب") === null, "موديل العرض يرفض الخراب");
const evil = portalEntryView({ studentId: "s1", name: "x", stats: { avg: "خبيث" }, points: { badges: [{ icon: "🏅" }] }, attendance: [{ date: 5 }], grades: [{ pct: 9999 }], homework: [{ state: "مخترع" }] });
ok(evil.stats.avg === 0 && evil.points.badges[0].name === "" && evil.attendance[0].date === "5" && evil.grades[0].pct === 100 && evil.homework[0].state === "todo", "تنضيف القيم المخترقة");

// التابات: الكل + مدرس بس لو ظاهر في صفوف
const entryV = portalEntryView(entry);
const tabs = portalTabsOf(entryV);
ok(tabs[0].id === "all" && tabs.length === 2 && /محمود/.test(tabs[1].label), "التابات: الكل + المدرس الظاهر");
ok(portalFilter([{ teacherId: "t1" }, { teacherId: "t2" }], "t2").length === 1 && portalFilter([{ teacherId: "t1" }], "all").length === 1, "portalFilter");

// نص المشاركة
const sh = portalShareText(V);
ok(sh.includes("أحمد") && sh.includes("10/20") && sh.includes("80%") && sh.includes("7 يوم"), "نص المشاركة متركّب");

console.log("parent-portal:" + n + " passed");
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
