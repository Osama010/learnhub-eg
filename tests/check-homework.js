/* الواجبات: دوال صافية (التحقق، الحالات، قايمة الطلاب، العدّادات). */
const assert = require("assert"), path = require("path");
(async () => {
const H = await import(path.resolve(__dirname, "../src/domain/homework.js"));
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const G3 = "الصف الثالث الإعدادي", G1 = "الصف الأول الإعدادي";
ok(H.validateHomework({ title: " ", stage: "prep", maxGrade: 10 }), "عنوان فاضي");
ok(H.validateHomework({ title: "a", stage: "", maxGrade: 10 }), "من غير مرحلة");
ok(H.validateHomework({ title: "a", stage: "prep", maxGrade: 0 }) && H.validateHomework({ title: "a", stage: "prep", maxGrade: 2.5 }) && H.validateHomework({ title: "a", stage: "prep", maxGrade: 5000 }), "درجة كبرى غلط");
ok(H.validateHomework({ title: "a", stage: "prep", maxGrade: "10" }) === null, "صح");
const hw = H.buildHomework({ uid: "t1", profile: { name: "م", subject: "علوم" }, title: " و ", stage: "إعدادي", grade: "", dueAt: "2026-12-05", maxGrade: "10", createdAt: 1 });
ok(hw.title === "و" && hw.maxGrade === 10 && hw.teacherId === "t1" && !Object.values(hw).includes(undefined), "buildHomework");
ok(H.hwVisibleFor({ grade: G3 }, G3) && !H.hwVisibleFor({ grade: G3 }, G1), "صف محدد");
ok(H.hwVisibleFor({ stage: "إعدادي", grade: "" }, G3) && !H.hwVisibleFor({ stage: "ثانوي", grade: "" }, G3), "كل المرحلة");
ok(H.subId("h", "s") === "h_s", "subId");
ok(H.hwState({ dueAt: "2026-11-01" }, null, "2026-11-30") === "late" && H.hwState({ dueAt: "2026-12-01" }, null, "2026-11-30") === "todo" && H.hwState({}, null, "2026-11-30") === "todo", "حالات: متأخر/مطلوب");
ok(H.hwState({ dueAt: "2026-11-01" }, { status: "submitted" }, "2026-11-30") === "submitted" && H.hwState({}, { status: "graded" }, "x") === "graded", "حالات: مسلّم/متصحح");
const list = H.studentHomeworkList({ homework: [
  { id: "a", teacherId: "t1", grade: G3, title: "a", dueAt: "2026-12-10" }, { id: "b", teacherId: "t1", grade: G3, title: "b" },
  { id: "c", teacherId: "t1", grade: G1 }, { id: "d", teacherId: "t2", grade: G3 }, { id: "e", teacherId: "t1", grade: G3, dueAt: "2026-11-01" } ],
  subs: [{ hwId: "b", status: "graded", grade: 5 }], grade: G3, suspended: new Set(["t2"]), today: "2026-11-30" });
ok(list.map((x) => x.hw.id).join() === "e,a,b" && list[0].state === "late" && list[2].state === "graded", "قايمة الطالب: فلتر الصف والمدرس الموقوف + الترتيب");
ok(H.validateSubmission({ imageData: "", note: "" }) && H.validateSubmission({ imageData: "x", note: "ن".repeat(501) }) && H.validateSubmission({ imageData: "x", note: "" }) === null, "validateSubmission");
const sub = H.buildSubmission({ hw: { id: "h", title: "t", teacherId: "t1" }, studentId: "s", studentName: "أ", note: " م " });
ok(sub.status === "submitted" && sub.note === "م" && !("grade" in sub) && !Object.values(sub).includes(undefined), "buildSubmission");
ok(H.validateGrade({ grade: "", maxGrade: 10 }) && H.validateGrade({ grade: "-1", maxGrade: 10 }) && H.validateGrade({ grade: "11", maxGrade: 10 }) && H.validateGrade({ grade: "abc", maxGrade: 10 }), "درجة غلط");
ok(H.validateGrade({ grade: "0", maxGrade: 10 }) === null && H.validateGrade({ grade: "7.5", maxGrade: 10 }) === null && H.validateGrade({ grade: 10, maxGrade: 10 }) === null, "درجة صح (صفر ومنها كسر)");
const students = [{ id: "s1", name: "ب", grade: G3 }, { id: "s2", name: "أ", grade: G3 }, { id: "s3", name: "ج", grade: G3, status: "pending" }, { id: "s4", name: "د", grade: G1 }, { id: "s5", name: "هـ", grade: G3 }];
const subs = [{ hwId: "h", studentId: "s1", status: "graded", grade: 9, maxGrade: 10 }, { hwId: "h", studentId: "s2", status: "submitted" }, { hwId: "h", studentId: "gone", studentName: "نقل", status: "submitted" }, { hwId: "other", studentId: "s5", status: "submitted" }];
const hh = { id: "h", grade: G3 };
const roster = H.teacherRoster({ hw: hh, students, subs });
ok(roster.map((r) => r.id).join() === "s2,gone,s1,s5", "roster: محتاج تصحيح الأول ثم المتصحح ثم اللي ماسلّمش، من غير pending/صف تاني، وطالب منقول يفضل ظاهر");
const c = H.hwCounts(hh, students, subs);
ok(c.total === 4 && c.submitted === 3 && c.toGrade === 2 && c.graded === 1, "counts");
const L = [{ id: "1", stage: "إعدادي", grade: G3, groupNames: ["السبت", "الأربعاء"] }, { id: "2", stage: "إعدادي", grade: G1 }, { id: "3", stage: "إعدادي", grade: "", groupNames: ["السبت"] }, { id: "4", stage: "ثانوي", grade: "الصف الأول الثانوي" }];
const ids = (f) => H.filterHomework(L, f).map((x) => x.id).join();
ok(ids({}) === "1,2,3,4", "فلتر: من غير فلاتر");
ok(ids({ stage: "إعدادي" }) === "1,2,3", "فلتر المرحلة");
ok(ids({ grade: G3 }) === "1,3", "فلتر الصف: واجب كل المرحلة بيظهر مع الصف");
ok(ids({ group: "السبت" }) === "1,3" && ids({ group: "الأحد" }) === "", "فلتر المجموعة");
ok(ids({ stage: "إعدادي", grade: G3, group: "السبت" }) === "1,3", "فلاتر مجتمعة");
ok(H.homeworkGroups(L).join() === "الأربعاء،السبت".split("،").join() || H.homeworkGroups(L).length === 2, "قايمة المجموعات من غير تكرار");
ok(ids({ group: "الأربعاء" }) === "1", "فلتر بمجموعة من اتنين على نفس الواجب");
{ const b = H.buildHomework({ uid: "t", profile: {}, title: "a", stage: "إعدادي", groups: [{ id: "g1", name: "م" }, { id: "g2", name: "ن" }], maxGrade: 5, createdAt: 1 }); const b0 = H.buildHomework({ uid: "t", profile: {}, title: "a", stage: "إعدادي", maxGrade: 5, createdAt: 1 });
  ok(b.groupIds.join() === "g1,g2" && b.groupNames.join() === "م,ن" && b0.groupIds.length === 0, "buildHomework: مجموعات"); }
// واجب لمجموعات: الأعضاء بس يشوفوه، حتى لو في نفس الصف
{ const hg = { id: "x", teacherId: "t1", grade: G3, groupIds: ["g1"], title: "x" }, hn = { id: "y", teacherId: "t1", grade: G3, title: "y" };
  const mine = (ids) => H.studentHomeworkList({ homework: [hg, hn], subs: [], grade: G3, today: "2026-11-30", myGroupIds: new Set(ids) }).map((x) => x.hw.id).join();
  ok(mine(["g1"]) === "x,y" || mine(["g1"]) === "y,x", "عضو في المجموعة بيشوف الاتنين");
  ok(mine(["g2"]) === "y" && mine([]) === "y", "مش عضو: بيشوف الواجب العام بس");
  ok(H.studentHomeworkList({ homework: [hg], subs: [], grade: G3, today: "t" }).length === 0, "من غير myGroupIds: مقيّد");
  const stu = [{ id: "s1", name: "أ", grade: G3 }, { id: "s2", name: "ب", grade: G3 }, { id: "s3", name: "ج", grade: G1 }];
  const gl = [{ id: "g1", studentIds: ["s1", "s3"] }, { id: "g2", studentIds: ["s2"] }];
  ok(H.teacherRoster({ hw: hg, students: stu, subs: [], groups: gl }).map((r) => r.id).join() === "s1,s3", "roster: أعضاء المجموعة بس");
  ok(H.teacherRoster({ hw: { ...hg, groupIds: ["g1", "g2"] }, students: stu, subs: [], groups: gl }).length === 3, "roster: أكتر من مجموعة");
  ok(H.hwCounts(hg, stu, [{ hwId: "x", studentId: "s1", status: "submitted" }], gl).total === 2, "counts بالمجموعة"); }
{ const pdf = (o) => H.validatePdfFile({ name: "a.pdf", type: "application/pdf", size: 1000, head: "%PDF-", ...o });
  ok(pdf({}) === null && pdf({ size: 2097152 }) === null && pdf({ size: 2097153 }) && pdf({ size: 0 }) && pdf({ head: "<html" }) && pdf({ name: "a.txt", type: "text/plain" }), "validatePdfFile: حد 2 ميجا + الهيدر + النوع");
  ok(H.validateSubmission({ pdf: { kind: "pdf" }, note: "" }) === null && H.validateSubmission({}) && H.validateSubmission({ imageData: "x", note: "x".repeat(501) }), "validateSubmission صورة أو PDF");
  const hw = { id: "h", title: "t", teacherId: "t1" };
  const b1 = H.buildSubmission({ hw, studentId: "s", studentName: "أ", note: " ن ", file: { kind: "pdf", name: "a.pdf", size: 5, parts: 3 } });
  ok(b1.fileKind === "pdf" && b1.parts === 3 && b1.maxParts === 3 && b1.hadImage === false && b1.fileName === "a.pdf" && b1.note === "ن", "buildSubmission PDF");
  const b2 = H.buildSubmission({ hw, studentId: "s", file: { kind: "image" }, prev: { ...b1, id: "h_s" } });
  ok(b2.hadImage === true && b2.maxParts === 3 && b2.parts === undefined, "buildSubmission صورة بعد PDF: بيفتكر الأجزاء القديمة");
  ok(H.buildSubmission({ hw, studentId: "s", file: { kind: "pdf", name: "x", size: 1, parts: 1 }, prev: { hwId: "h" } }).hadImage === true, "تسليم قديم من غير fileKind = كان صورة");
  const now = Date.UTC(2026, 10, 30), day = 86400000, at = (d) => ({ seconds: (now - d * day) / 1000 });
  const subs = [{ id: "a", submittedAt: at(31) }, { id: "b", submittedAt: at(30) }, { id: "c", submittedAt: at(29.5) }, { id: "d", submittedAt: at(23) }, { id: "e", submittedAt: at(22.9) }, { id: "f", submittedAt: at(40), fileDeleted: true }, { id: "g" }];
  const pl = H.retentionPlan(subs, now);
  ok(pl.expired.map((x) => x.id).join() === "a,b" && pl.soon.map((x) => x.sub.id).join() === "c,d" && pl.soon[0].daysLeft === 1 && pl.soon[1].daysLeft === 7, "retentionPlan: 30 يوم يتمسح، 23+ ينبّه، المتمسوح والبلا تاريخ يتجاهلوا");
  const r1 = H.fileDocRefs({ id: "h_s", hadImage: false, fileKind: "pdf", maxParts: 3, parts: 2 }), r2 = H.fileDocRefs({ id: "h_s" });
  ok(r1.image === false && r1.chunks.join() === "h_s_0,h_s_1,h_s_2" && r2.image === true && r2.chunks.length === 0, "fileDocRefs"); }
console.log("homework: " + n + " assertions pass");
})().catch((e) => { console.log("FAIL", e.message); process.exit(1); });
