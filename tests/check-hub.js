/* اختبار رئيسية الطالب (كمّل + خطة النهارده + موادي) ورئيسية المدرس (فصول + متابعة). دوال صافية. */
const path = require("path");
const root = path.resolve(__dirname, "..");
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } };
(async () => {
  const sp = await import(path.join(root, "src/features/student/hub.presenter.js"));
  const tp = await import(path.join(root, "src/features/teacher/hub.presenter.js"));
  const lessons = [
    { id: "m1", subject: "رياضيات", title: "جمع", teacherId: "t1" }, { id: "m2", subject: "رياضيات", title: "طرح", teacherId: "t1" },
    { id: "s1", subject: "علوم", title: "خلية", teacherId: "t2" },
  ];
  const watched = new Set(["m1"]);
  const c1 = sp.pickContinue({ lessons, lastSeenId: "s1", isWatched: (i) => watched.has(i), lessonOpen: () => true });
  ok(c1.lesson.id === "s1" && c1.resumed && c1.subj === "علوم", "كمّل: آخر درس فتحه + اسم مادته");
  const c2 = sp.pickContinue({ lessons, lastSeenId: "", isWatched: (i) => watched.has(i), lessonOpen: () => true });
  ok(c2.lesson.id === "m2" && !c2.resumed, "ابدأ: أول درس لسه ما اتشافش");
  ok(sp.pickContinue({ lessons: [], lastSeenId: "", isWatched: () => false, lessonOpen: () => true }) === null, "مفيش دروس = مفيش كارت");
  const quizzes = [{ id: "q1", lessonId: "s1", title: "كويز خلية" }];
  const tg = sp.tagTasks([{ kind: "lesson", id: "m2", title: "طرح" }, { kind: "quiz", id: "q1", title: "كويز خلية" }], lessons, quizzes);
  ok(tg.tasks[0].subj === "رياضيات" && tg.tasks[1].subj === "علوم" && tg.subjects.length === 2, "المهام بتاخد مادتها (الكويز من درسه)");
  const groups = { "رياضيات · أ": { subj: "رياضيات", tname: "أ", items: [lessons[0], lessons[1]] } };
  const sc = sp.subjectCards({ groups, gkeys: ["رياضيات · أ"], isWatched: (i) => watched.has(i), lessonOpen: () => true, quizzes, attemptFor: () => null });
  ok(sc[0].total === 2 && sc[0].watched === 1 && sc[0].pct === 50 && sc[0].next.id === "m2", "كارت المادة: التقدم والدرس الجاي");
  // D3: أسبوع + قادم + متوسطات
  const nowD = new Date("2026-11-29T12:00:00"); // الأحد
  const evs = sp.upcomingEvents({ lessons: [{ title: "ل", subject: "علوم", publishAt: { seconds: new Date("2026-12-01T10:00:00").getTime() / 1000 } }], exams: [{ title: "ا", subject: "رياضيات", id: "e" }], examTs: () => new Date("2026-11-30T10:00:00").getTime() / 1000 });
  ok(evs.length === 2 && evs[0].kind === "امتحان" && evs[1].kind === "درس", "أحداث القادم مرتبة بالوقت");
  const wk = sp.weekModel({ now: nowD, events: evs });
  ok(wk.length === 7 && wk[0].name === "سبت" && wk[1].today && wk[1].name === "أحد" && wk[6].name === "جمعة", "الأسبوع من السبت والنهارده متعلّم");
  ok(wk[2].evs.length === 1 && wk[2].evs[0].subj === "رياضيات" && wk[3].evs.length === 1, "الأحداث على أيامها");
  ok(sp.whenOf(nowD.getTime(), nowD).text === "النهارده" && sp.whenOf(nowD.getTime() + 86400000, nowD).text === "بكرة" && sp.whenOf(nowD.getTime() + 5 * 86400000, nowD).urgent === false && sp.whenOf(nowD.getTime() + 2 * 86400000, nowD).urgent === true, "وصف قرب الموعد");
  const ga = sp.gradeAverages({ quizzes: [{ id: "q1", subject: "رياضيات" }, { id: "q2", lessonId: "s1" }], attempts: [{ quizId: "q1", score: 4, total: 5 }, { quizId: "q1", score: 3, total: 5 }, { quizId: "q2", score: 5, total: 5 }, { quizId: "q2", examId: "x", score: 0, total: 5 }], lessons });
  ok(ga.per["رياضيات"] === 70 && ga.per["علوم"] === 100 && ga.overall === 80, "متوسط الدرجات لكل مادة وعام (من غير الامتحانات)");
  ok(sp.gradeAverages({ quizzes: [], attempts: [], lessons: [] }).overall === null, "من غير محاولات = null");
  // المدرس
  const students = [
    { id: "a", name: "أ", status: "approved", grade: "الصف الأول", activityDays: { "2026-11-29": 1 } },
    { id: "b", name: "ب", status: "approved", grade: "الصف الأول" },
    { id: "c", name: "ج", status: "approved", grade: "الصف الثاني", activityDays: { "2026-11-01": 1 } },
    { id: "d", name: "د", status: "pending", grade: "الصف الثاني" },
  ];
  const now = new Date("2026-11-29T12:00:00").getTime();
  const sessions = [{ date: "2026-11-29", grade: "الصف الأول", counts: { present: 1, absent: 1 } }];
  const m = tp.buildHubModel({ students, attempts: [], sessions, today: "2026-11-29", now, days: 7 });
  ok(m.approvedCount === 3 && m.pending === 1, "عدّادات المقبول والمعلّق");
  ok(m.late.length === 2 && m.late.some((r) => r.id === "b") && m.late.some((r) => r.id === "c"), "المتأخرين: اللي ما دخلش واللي غايب من أيام");
  const c = m.classes.find((x) => x.grade === "الصف الأول");
  ok(c.done && c.present === 1 && c.absent === 1 && c.count === 2 && c.late === 1, "فصل متسجّل حضوره");
  ok(!m.classes.find((x) => x.grade === "الصف الثاني").done && m.doneCount === 1, "فصل لسه ما اتسجّلش");
  ok(tp.lateOfGrade(m.late, students.filter((s) => s.status === "approved"), "الصف الثاني").length === 1 && tp.lateOfGrade(m.late, [], "").length === 2, "فلتر الفصل");
  console.log(fails ? "FAILED" : "hub: all pass");
  process.exit(fails ? 1 : 0);
})();
