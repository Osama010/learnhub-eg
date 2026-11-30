/* اختبار الحضور: منطق الدومين + الـ presenter + الريبوزيتوري على Firestore وهمي.
   تشغيل: node tests/check-attendance.js */
const assert = require("assert"), path = require("path");
const root = path.resolve(__dirname, "..");
(async () => {
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };

  const D = await import(root + "/src/domain/attendance.js");
  // ---- التواريخ
  ok(D.dayKey(new Date(2026, 10, 29, 23, 30)) === "2026-11-29", "dayKey محلي مش UTC");
  ok(D.monthKey("2026-11-29") === "2026-11" && D.monthLabel("2026-11") === "نوفمبر 2026", "monthKey/monthLabel");
  ok(D.shiftMonth("2026-01", -1) === "2025-12" && D.shiftMonth("2026-12", 1) === "2027-01", "shiftMonth عبر السنة");
  ok(D.dayLabel("2026-11-29") === "الأحد 29 نوفمبر", "dayLabel");
  // ---- معرّفات الجلسات
  ok(D.sessionIdOf("2026-11-29", "الصف الثالث الإعدادي", "مجموعة السبت") === "2026-11-29__الصف-الثالث-الإعدادي__مجموعة-السبت", "sessionIdOf");
  ok(!D.sessionIdOf("2026-11-29", "a/b", "").includes("/"), "attSlug بيشيل الشرطة المائلة");
  ok(D.sessionIdOf("2026-11-29", "", "") === "2026-11-29__-__عام", "جلسة من غير صف/مجموعة ليها معرّف ثابت");
  // ---- بناء الجلسة
  const students = [{ id: "s1", name: "يوسف" }, { id: "s2", name: "مريم" }, { id: "s3", name: "عمر" }];
  const sess = D.buildSession({ teacherId: "t1", date: "2026-11-29", grade: "g9", group: "مجموعة السبت", students, statuses: { s3: "a" }, by: "أ/ أحمد" });
  ok(sess.month === "2026-11" && sess.counts.present === 2 && sess.counts.absent === 1 && sess.counts.total === 3, "buildSession عدادات");
  ok(sess.studentIds.join() === "s1,s2,s3" && sess.entries[2].status === "a" && sess.entries[0].status === "p", "buildSession مدخلات + افتراضي حاضر");
  ok(D.recount([{ status: "a" }, { status: "p" }, { status: "p" }]).present === 2, "recount");
  // ---- فروق التصحيح
  const prev = [{ sid: "s1", status: "p" }, { sid: "s2", status: "p" }];
  const next = [{ sid: "s1", status: "a", name: "يوسف" }, { sid: "s2", status: "p", name: "مريم" }];
  const diffs = D.diffEntries(prev, next);
  ok(diffs.length === 1 && diffs[0].sid === "s1" && diffs[0].fromStatus === "p" && diffs[0].toStatus === "a", "diffEntries");
  ok(D.diffEntries(null, next).length === 0, "diffEntries من غير سجل قديم = مفيش تصحيحات");
  // ---- صفوف وملخص
  const s1 = { id: "a", date: "2026-11-01", month: "2026-11", grade: "g9", entries: [{ sid: "s1", name: "يوسف", status: "p" }, { sid: "s2", name: "مريم", status: "a" }] };
  const s2 = { id: "b", date: "2026-11-08", month: "2026-11", grade: "g9", entries: [{ sid: "s1", name: "يوسف", status: "p" }, { sid: "s2", name: "مريم", status: "p" }] };
  const s3 = { id: "c", date: "2026-12-01", month: "2026-12", grade: "g9", entries: [{ sid: "s1", name: "يوسف", status: "a" }] };
  ok(D.sessionsOfMonth([s2, s1, s3], "2026-11").map((x) => x.id).join() === "a,b", "sessionsOfMonth مرتب");
  ok(D.dateColumns([s2, s1]).join() === "2026-11-01,2026-11-08", "dateColumns");
  ok(D.statusIn(s1, "s2") === "a" && D.statusIn(s1, "zz") === "", "statusIn");
  const rows = D.studentRows([s1, s2]);
  const youssef = rows.find((r) => r.sid === "s1"), maryam = rows.find((r) => r.sid === "s2");
  ok(youssef.pct === 100 && maryam.pct === 50 && maryam.absent === 1, "studentRows نسب");
  ok(D.groupAverage([s1, s2]) === 75, "groupAverage بالإجمالي");
  ok(D.groupAverage([]) === 0, "groupAverage من غير بيانات");
  const rate = D.rateOf([s1, s2, s3], "s1");
  ok(rate.total === 3 && rate.present === 2 && rate.pct === 67 && rate.streak === 0, "rateOf شامل الشهور");
  ok(D.rateOf([s1, s2], "s1").streak === 2, "rateOf streak");
  ok(D.rateOf([s1, s2], "s2").lastStatus === "p" && D.rateOf([s1], "s2").lastStatus === "a", "rateOf آخر حالة");
  const risk = D.atRiskRows([{ sid: "s2", name: "مريم", pct: 50, total: 2 }, { sid: "s1", name: "يوسف", pct: 100, total: 2 }, { sid: "s3", name: "عمر", pct: 0, total: 1 }]);
  ok(risk.length === 1 && risk[0].sid === "s2", "atRiskRows (حصتين على الأقل)");

  // ---- الـ presenter
  const P = await import(root + "/src/features/teacher/attendance.presenter.js");
  ok(P.gradeOptions([{ grade: "الصف الثاني الإعدادي" }, { grade: "الصف الأول الإعدادي" }], []).join("|") === "الصف الأول الإعدادي|الصف الثاني الإعدادي", "gradeOptions بترتيب المنصة");
  ok(P.groupOptions([{ grade: "g1", group: "ب" }, { grade: "g1", group: "أ" }, { grade: "g2", group: "ج" }], "g1").join() === "أ,ب", "groupOptions للصف بس");
  ok(P.sessionOf([s1, s2], "2026-11-08", "g9", "") && P.sessionOf([s1], "2026-11-08", "g9", "") === null, "sessionOf");
  const csv = P.attCsv({ grade: "g9", group: "", month: "2026-11", sessions: [s1, s2], rows, teacherName: "أ/ أحمد" });
  ok(csv.startsWith("\ufeff") && csv.includes("الطالب") && csv.includes("يوسف") && csv.includes("100%"), "attCsv");
  ok(P.attCsv({ grade: "g9", group: "", month: "2026-11", sessions: [s1], rows: [{ sid: "x", name: "=cmd()", present: 1, absent: 0, total: 1, pct: 100 }], teacherName: "" }).includes("\"'=cmd()\""), "attCsv بيحمي معادلات Excel");
  const wa = P.attWaText({ name: "عمر", absent: 3, total: 5, pct: 40 }, { grade: "g9", group: "مجموعة السبت", teacherName: "أ/ أحمد" });
  ok(wa.includes("عمر") && wa.includes("3 من 5") && wa.includes("40%") && wa.includes("أ/ أحمد"), "attWaText");

  // ---- الريبوزيتوري على Firestore وهمي (مجموعات فرعية)
  const fake = require("./lib/fake-firestore.js").install();
  globalThis.document = { getElementById: () => null, addEventListener() {}, querySelector: () => null, documentElement: { dataset: {} } };
  globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.firebase = fake.firebase;
  (await import(root + "/src/infrastructure/firebase/client.js")).openFirebaseClient({});
  const A = await import(root + "/src/infrastructure/firebase/attendance.js");
  const data = D.buildSession({ teacherId: "t1", date: "2026-11-29", grade: "g9", group: "مجموعة السبت", students, statuses: { s3: "a" }, by: "أ/ أحمد" });
  await A.saveAttendanceSession("t1", "2026-11-29__g9__مجموعة-السبت", data, [{ sid: "s3", studentName: "عمر", fromStatus: "p", toStatus: "a", date: "2026-11-29", grade: "g9", group: "مجموعة السبت", by: "أ/ أحمد", byUid: "t1" }]);
  ok(fake.col("attendance/t1/sessions").size === 1, "الحفظ بيكتب مستند الجلسة");
  ok(fake.col("attendance/t1/log").size === 1, "الحفظ بيكتب سجل التصحيح في نفس الدفعة");
  ok(fake.col("attendance/t1/sessions").get("2026-11-29__g9__مجموعة-السبت").savedAt.seconds > 0, "savedAt بيتحط تلقائي");
  const mon = await A.listAttendanceMonth("t1", "2026-11");
  ok(mon.length === 1 && mon[0].entries.length === 3, "listAttendanceMonth");
  ok((await A.listAttendanceMonth("t1", "2026-10")).length === 0, "listAttendanceMonth شهر تاني");
  ok((await A.listAttendanceMonth("t2", "2026-11")).length === 0, "كل مدرس بيشوف شهره بس");
  const mine = await A.listAttendanceOfStudent("s1", ["t1", "t2"]);
  ok(mine.length === 1 && mine[0].studentIds.includes("s1"), "listAttendanceOfStudent (مدرس مالوش بيانات مش بيكسر)");
  const logs = await A.listAttendanceLog("t1");
  ok(logs.length === 1 && logs[0].fromStatus === "p" && logs[0].toStatus === "a" && logs[0].byUid === "t1", "listAttendanceLog");
  let threw = false;
  try { await A.saveAttendanceSession("t1", "bad", { ...data, date: undefined }, []); } catch (e) { threw = true; }
  ok(threw, "بيانات غلط = الحفظ بيرمي (مفيش كتابة نصّية)");

  console.log(`check-attendance: ${n} passed`);
  process.exit(0);
})().catch((e) => { console.error("check-attendance FAILED:", e.stack || e.message); process.exit(1); });
