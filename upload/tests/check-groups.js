/* مجموعات المدرس: المواعيد، التحقق، الأعضاء، واستيراد المجموعات القديمة من الحضور. دوال صافية. */
const assert = require("assert"), path = require("path");
(async () => {
const G = await import(path.resolve(__dirname, "../src/domain/groups.js"));
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const G3 = "الصف الثالث الإعدادي", G1 = "الصف الأول الإعدادي";
ok(G.fmtTime("17:30") === "5:30 م" && G.fmtTime("09:05") === "9:05 ص" && G.fmtTime("00:10") === "12:10 ص" && G.fmtTime("12:00") === "12:00 م" && G.fmtTime("25:00") === "" && G.fmtTime("") === "", "fmtTime");
let c = G.cleanSlots([{ day: "6", from: "17:00", to: "18:30" }, { day: 2, from: "16:00" }, { day: 6, from: "17:00", to: "19:00" }]);
ok(!c.error && c.slots.length === 2 && c.slots[0].day === 2 && c.slots[1].day === 6 && c.slots[1].to === "18:30", "cleanSlots: ترتيب + شيل التكرار + day رقم");
ok(G.cleanSlots([{ day: 9, from: "10:00" }]).error && G.cleanSlots([{ day: 1, from: "" }]).error && G.cleanSlots([{ day: 1, from: "10:00", to: "09:00" }]).error && G.cleanSlots([{ day: 1, from: "10:00", to: "10:00" }]).error, "cleanSlots: غلط");
ok(G.cleanSlots(Array.from({ length: 8 }, (_, i) => ({ day: i % 7, from: "0" + i + ":00" }))).error, "أكتر من 7 مواعيد مرفوض");
ok(G.slotsText([{ day: 6, from: "17:00", to: "18:30" }, { day: 2, from: "16:00", to: "" }]) === "السبت 5:00 م - 6:30 م، الثلاثاء 4:00 م" && G.slotsText([]) === "من غير مواعيد", "slotsText");
const ex = [{ id: "a", grade: G3, name: "السبت" }];
ok(G.validateGroup({ name: " ", grade: G3, slots: [], groups: ex }).error && G.validateGroup({ name: "x", grade: "", slots: [], groups: ex }).error && G.validateGroup({ name: "ن".repeat(41), grade: G3, slots: [], groups: ex }).error, "validate: اسم/صف");
ok(G.validateGroup({ name: "السبت", grade: G3, slots: [], groups: ex }).error, "اسم مكرر في نفس الصف مرفوض");
ok(!G.validateGroup({ name: "السبت", grade: G1, slots: [], groups: ex }).error, "نفس الاسم في صف تاني مسموح");
ok(!G.validateGroup({ name: "السبت", grade: G3, slots: [], groups: ex, selfId: "a" }).error, "تعديل نفس المجموعة مش بيتعارض مع نفسه");
ok(G.validateGroup({ name: "م", grade: G3, slots: [{ day: 1, from: "bad" }], groups: [] }).error, "ميعاد غلط يوقف الحفظ");
const b = G.buildGroup({ uid: "t", name: "م", grade: G3, slots: [], studentIds: ["a", "a", "b"] });
ok(b.studentIds.join() === "a,b" && !Object.values(b).includes(undefined), "buildGroup");
const groups = [{ id: "g1", grade: G3, name: "السبت", studentIds: ["s1", "s2"] }, { id: "g2", grade: G3, name: "الأربعاء", studentIds: ["s2"] }, { id: "g3", grade: G1, name: "الأحد", studentIds: [] }];
ok(G.groupsOfGrade(groups, G3).map((g) => g.id).join() === "g2,g1" && G.groupsOfGrade(groups, "").length === 3, "groupsOfGrade (فيه أكتر من مجموعة للصف)");
ok(G.groupsOfStudent(groups, "s2").length === 2, "طالب في أكتر من مجموعة");
ok(G.groupByName(groups, G3, "السبت").id === "g1" && G.groupByName(groups, G1, "السبت") === null, "groupByName");
const stu = [{ id: "s1", name: "ب", grade: G3 }, { id: "s2", name: "أ", grade: G3, status: "pending" }, { id: "s3", name: "ج", grade: G3, status: "approved" }];
ok(G.groupMembers(groups[0], stu).map((s) => s.id).join() === "s1", "groupMembers: المقبولين بس");
ok(G.candidatesOf(G3, stu).map((s) => s.id).join() === "s1,s3", "candidatesOf: مرتبين ومقبولين");
const sessions = [
  { grade: G3, group: "الخميس", studentIds: ["s1", "s3"] }, { grade: G3, group: "الخميس", studentIds: ["s1", "gone"] },
  { grade: G3, group: "السبت", studentIds: ["s3"] }, { grade: G3, group: "", studentIds: ["s1"] }, { grade: G1, group: "الخميس", entries: [{ sid: "s2" }] }];
const gEmpty = groups.map((g) => ({ ...g, studentIds: [] }));
const plan = G.planMigration({ sessions, groups: gEmpty, students: stu });
ok(plan.length === 2, "migration: مجموعة لكل (صف+اسم) ومن غير اسم فاضي ومن غير الموجود");
const thu = plan.find((p) => p.grade === G3);
ok(thu.name === "الخميس" && thu.studentIds.sort().join() === "s1,s3", "migration: اتحاد الأعضاء وبدون طالب اتشال");
ok(plan.find((p) => p.grade === G1).studentIds.join() === "s2", "migration: بيقرا entries لو مفيش studentIds");
ok(G.planMigration({ sessions, groups: groups.concat([{ id: "x", grade: G3, name: "الخميس" }, { id: "y", grade: G1, name: "الخميس" }]), students: stu }).length === 0, "migration: ما بيكررش مجموعة موجودة");
// ---- طالب = مجموعة واحدة
const gm = [{ id: "g1", name: "السبت", grade: G3, studentIds: ["s1", "s2"] }, { id: "g2", name: "الأربعاء", grade: G3, studentIds: ["s3"] }];
let pm = G.planMembership({ groups: gm, groupId: "g2", newIds: ["s3", "s2", "s2"] });
ok(pm.studentIds.join() === "s3,s2" && pm.moves.length === 1 && pm.moves[0].sid === "s2" && pm.moves[0].fromName === "السبت", "planMembership: نقل طالب من مجموعة تانية");
ok(pm.patches.length === 1 && pm.patches[0].id === "g1" && pm.patches[0].studentIds.join() === "s1" && pm.removed.length === 0, "planMembership: بيشيله من المجموعة القديمة");
pm = G.planMembership({ groups: gm, groupId: "g1", newIds: ["s1"] });
ok(pm.removed.join() === "s2" && !pm.moves.length && !pm.patches.length, "planMembership: شيل عضو");
pm = G.planMembership({ groups: gm, groupId: "g1", newIds: ["s1", "s2", "s3"] });
ok(pm.moves.length === 1 && pm.patches[0].studentIds.length === 0, "planMembership: نقل آخر عضو بيسيب مجموعة فاضية");
ok(G.multiGroupStudents([{ name: "a", studentIds: ["x", "y"] }, { name: "b", studentIds: ["y"] }]).length === 1 && !G.multiGroupStudents(gm).length, "multiGroupStudents");
const ses = [
  { grade: G3, group: "السبت", date: "2026-11-01", studentIds: ["s1", "s3"] }, { grade: G3, group: "السبت", date: "2026-11-08", studentIds: ["s1", "s3"] },
  { grade: G3, group: "الثلاثاء", date: "2026-11-03", studentIds: ["s1", "s3", "s2"] }, { grade: G3, group: "الثلاثاء", date: "2026-11-10", studentIds: ["s3"] },
  { grade: G3, group: "الثلاثاء", date: "2026-11-17", studentIds: ["s3"] }];
const st3 = [{ id: "s1", name: "أ" }, { id: "s2", name: "ب" }, { id: "s3", name: "ج" }];
const d = G.planMigrationDetailed({ sessions: ses, groups: [], students: st3 });
const sat = d.plan.find((p) => p.name === "السبت"), tue = d.plan.find((p) => p.name === "الثلاثاء");
ok(sat.studentIds.join() === "s1" && tue.studentIds.sort().join() === "s2,s3", "migration: طالب في أكتر من مجموعة قديمة بيروح للأكتر حضورًا (s1 تعادل 2/1 لصالح السبت، s3 3 للثلاثاء)");
ok(d.conflicts.length === 2 && d.conflicts.find((c) => c.sid === "s1").chosen === "السبت" && d.conflicts.find((c) => c.sid === "s3").chosen === "الثلاثاء", "migration: بيسجّل التعارضات بالاختيار");
const all = d.plan.flatMap((p) => p.studentIds); ok(new Set(all).size === all.length, "migration: ما فيش طالب في مجموعتين");
const d2 = G.planMigrationDetailed({ sessions: ses, groups: [{ id: "z", grade: G3, name: "قديمة", studentIds: ["s3"] }], students: st3 });
ok(d2.skipped.join() === "s3" && !d2.plan.some((p) => p.studentIds.includes("s3")), "migration: طالب أصلًا في مجموعة ما بيتنقلش");
const tie = G.planMigrationDetailed({ sessions: [{ grade: G3, group: "أ", date: "2026-11-01", studentIds: ["s1"] }, { grade: G3, group: "ب", date: "2026-11-09", studentIds: ["s1"] }], groups: [], students: st3 });
ok(tie.plan.find((p) => p.name === "ب").studentIds.join() === "s1", "migration: تعادل = الأحدث");
const gA = { id: "a", grade: G3, name: "أ", slots: [{ day: 3, from: "18:00", to: "19:30" }] }, gB = { id: "b", grade: G3, name: "ب", slots: [{ day: 3, from: "18:00", to: "19:30" }, { day: 6, from: "19:00" }] }, gC = { id: "c", grade: G3, name: "ج", slots: [{ day: 5, from: "11:00" }] }, gD = { id: "d", grade: G1, name: "د", slots: [{ day: 3, from: "18:00" }] };
ok(G.groupOptionLabel(gB) === "ب — الأربعاء 6:00 م - 7:30 م، السبت 7:00 م", "groupOptionLabel: الاسم + المواعيد");
ok(G.clashingGroups([gA, gB, gC, gD], gB).map((x) => x.id).join() === "a" && G.clashingGroups([gA, gB, gC, gD], gC).length === 0 && G.clashingGroups([], null).length === 0, "clashingGroups: نفس الصف واليوم والميعاد بس");
ok(!G.validateGroup({ name: "ب", grade: G3, slots: gB.slots, groups: [gA] }).error, "validateGroup: مجموعتين في نفس اليوم والصف مسموح بأسماء مختلفة");
const pm2 = G.planMembership({ groups: [{ id: "a", studentIds: ["x"] }, { id: "b", studentIds: [] }], groupId: "b", newIds: ["n"] });
ok(pm2.studentIds.join() === "n" && pm2.patches.length === 0, "planMembership: طالب جديد مش في أي مجموعة");
const mg = [{ id: "a", grade: G3, name: "أ", studentIds: ["s1"] }, { id: "b", grade: G3, name: "ب", studentIds: ["s2"] }];
const m1 = G.planStudentMove({ groups: mg, studentId: "s1", targetId: "b" });
ok(m1.groupId === "b" && m1.studentIds.sort().join() === "s1,s2" && m1.patches.length === 1 && m1.patches[0].id === "a" && m1.patches[0].studentIds.length === 0 && m1.from.join() === "أ", "planStudentMove: نقل طالب قديم لمجموعة تانية بيشيله من القديمة");
const m2 = G.planStudentMove({ groups: mg, studentId: "s1", targetId: "" });
ok(m2.groupId === "a" && m2.removed.join() === "s1" && m2.studentIds.length === 0, "planStudentMove: من غير مجموعة بيشيله");
ok(G.planStudentMove({ groups: mg, studentId: "s1", targetId: "a" }) === null && G.planStudentMove({ groups: mg, studentId: "s9", targetId: "" }) === null, "planStudentMove: مفيش تغيير = null");
const m3 = G.planStudentMove({ groups: mg, studentId: "s9", targetId: "a" });
ok(m3.studentIds.sort().join() === "s1,s9" && m3.patches.length === 0 && m3.from.length === 0, "planStudentMove: طالب من غير مجموعة بيتضاف");
console.log("groups: " + n + " assertions pass");
})().catch((e) => { console.log("FAIL", e.message); process.exit(1); });
