/* تنبيهات "قريب" في جرس الطالب: امتحان بيفتح/بيقفل ودرس هينزل خلال 3 أيام، والعداد بيتصفر بعد ما الطالب يفتح الجرس. */
const assert = require("assert"), path = require("path");
(async () => {
  const { soonNotifications } = await import(path.resolve(__dirname, "../src/domain/progress.js"));
  const now = Date.UTC(2026, 10, 30, 10, 0, 0), H = 3600000;
  const ts = (h) => ({ seconds: Math.round((now + h * H) / 1000) });
  const base = { nowMs: now, sinceMs: 0, visible: () => true, teacherName: () => "أ. سامي" };
  const exams = [{ id: "e1", title: "نص الترم", teacherId: "t", openAt: ts(5) }, { id: "e2", title: "بعيد", teacherId: "t", openAt: ts(200) },
    { id: "e3", title: "بيقفل", teacherId: "t", openAt: ts(-5), closeAt: ts(48) }, { id: "e4", title: "مقفول", teacherId: "t", closed: true, openAt: ts(2) }];
  const lessons = [{ id: "l1", title: "الكسور", teacherId: "t", publishAt: ts(30) }, { id: "l2", title: "فات", teacherId: "t", publishAt: ts(-3) }];
  const r = soonNotifications({ ...base, exams, lessons });
  assert.deepStrictEqual(r.map((x) => x.id), ["open:e1", "lesson:l1", "close:e3"], "الأقرب الأول، البعيد والمقفول والفايت مش بيظهروا");
  assert.deepStrictEqual(r.map((x) => x.isNew), [true, false, false], "العداد بس للي خلال 24 ساعة");
  assert.ok(r.every((x) => x.kind === "soon" && x.teacher === "أ. سامي"));
  const seen = soonNotifications({ ...base, sinceMs: now - H, exams, lessons });
  assert.strictEqual(seen[0].isNew, false, "اتشاف بعد ما دخل نافذة 24 ساعة");
  assert.deepStrictEqual(soonNotifications({ ...base, exams: [], lessons: [] }), []);
  console.log("check-soon-notifications OK");
})().catch((e) => { console.error(e); process.exit(1); });
