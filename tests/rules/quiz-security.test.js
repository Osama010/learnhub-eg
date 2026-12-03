const fs = require("fs");
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
const { serverTimestamp, Timestamp } = require("firebase/firestore");
let pass = 0, fail = 0;
const ok = (name, p) => p.then(() => { pass++; console.log("PASS", name); }, (e) => { fail++; console.log("FAIL", name, String(e.message || e).split("\n")[0]); });

(async () => {
  const env = await initializeTestEnvironment({ projectId: "demo-qs", firestore: { host: "127.0.0.1", port: 8180, rules: fs.readFileSync("firestore.rules", "utf8") } });
  const auth = (uid, email) => env.authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: "password" } }).firestore();
  const now = Date.now();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("teachers").doc("t1").set({ name: "م", active: true, subType: "free", subEnd: null });
    await db.collection("students").doc("s1").set({ name: "سارة", email: "s1@x.com", status: "approved", grade: "ج4", teacherIds: ["t1"], authLinked: true });
    // امتحانات: e1 مفتوح، e2 مقفول، e3 قفل من ساعة (جوة السماحية)، e4 قفل من 25 ساعة، e5 يفتح بكرة
    await db.collection("exams").doc("e1").set({ teacherId: "t1", openAt: Timestamp.fromMillis(now - 3600e3), closeAt: Timestamp.fromMillis(now + 3600e3) });
    await db.collection("exams").doc("e2").set({ teacherId: "t1", closed: true });
    await db.collection("exams").doc("e3").set({ teacherId: "t1", closeAt: Timestamp.fromMillis(now - 3600e3) });
    await db.collection("exams").doc("e4").set({ teacherId: "t1", closeAt: Timestamp.fromMillis(now - 25 * 3600e3) });
    await db.collection("exams").doc("e5").set({ teacherId: "t1", openAt: Timestamp.fromMillis(now + 86400e3) });
    await db.collection("exams").doc("e9").set({ teacherId: "t1", closeAt: Timestamp.fromMillis(now + 3600e3) });
    await db.collection("exams").doc("e9").set({ teacherId: "t1", closeAt: Timestamp.fromMillis(now + 3600e3) });
    // مستندات بدء: قديمة (10 دقايق) وجديدة (5 ثواني)
    const old = serverTimestamp; // placeholder
    await db.collection("quizStarts").doc("att_s1_x_e1").set({ studentId: "s1", teacherId: "t1", quizId: null, examId: "e1", at: Timestamp.fromMillis(now - 600e3) });
    await db.collection("quizStarts").doc("att_s1_x_e3").set({ studentId: "s1", teacherId: "t1", quizId: null, examId: "e3", at: Timestamp.fromMillis(now - 600e3) });
    await db.collection("quizStarts").doc("att_s1_x_e4").set({ studentId: "s1", teacherId: "t1", quizId: null, examId: "e4", at: Timestamp.fromMillis(now - 600e3) });
    await db.collection("quizStarts").doc("att_s1_x_e5").set({ studentId: "s1", teacherId: "t1", quizId: null, examId: "e5", at: Timestamp.fromMillis(now - 600e3) });
    await db.collection("quizStarts").doc("att_s1_q2").set({ studentId: "s1", teacherId: "t1", quizId: "q2", examId: null, at: Timestamp.fromMillis(now - 5e3) });
  });
  const st = auth("s1", "s1@x.com");
  const att = (id, extra) => st.collection("quizAttempts").doc(id).set(Object.assign({
    studentId: "s1", studentName: "سارة", teacherId: "t1", quizId: null, examId: null, lessonId: null,
    score: 4, total: 5, answers: [], given: [1, 2, null, "x", 0], updatedAt: serverTimestamp(),
  }, extra));

  // بند 3: نافذة الامتحان على توقيت السيرفر
  await ok("امتحان مفتوح + بدء قديم: مقبول", assertSucceeds(att("att_s1_x_e1", { examId: "e1" })));
  await ok("امتحان مقفول: مرفوض", assertFails(att("att_s1_x_e2", { examId: "e2" })));
  await ok("امتحان قفل من ساعة (سماحية 24س): مقبول", assertSucceeds(att("att_s1_x_e3", { examId: "e3" })));
  await ok("امتحان قفل من 25 ساعة: مرفوض", assertFails(att("att_s1_x_e4", { examId: "e4" })));
  await ok("امتحان يفتح بكرة: مرفوض", assertFails(att("att_s1_x_e5", { examId: "e5" })));
  await ok("امتحان مش موجود: مرفوض", assertFails(att("att_s1_x_e404", { examId: "e404" })));
  // بند 1: حد زمن الحل
  await ok("امتحان من غير مستند بدء: مرفوض", assertFails(att("att_s1_x_e9", { examId: "e9" })));
  await ok("كويز ببدء جديد (5ث): مرفوض", assertFails(att("att_s1_q2", { quizId: "q2" })));
  await ok("كويز من غير مستند بدء: مقبول (أوفلاين/قديم)", assertSucceeds(att("att_s1_q1", { quizId: "q1" })));
  await ok("كويز ببدء قديم: مقبول", assertSucceeds((async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await ctx.firestore().collection("quizStarts").doc("att_s1_q3").set({ studentId: "s1", teacherId: "t1", quizId: "q3", examId: null, at: Timestamp.fromMillis(now - 600e3) }); });
    await att("att_s1_q3", { quizId: "q3" });
  })()));
  // quizStarts نفسها: الطالب يكتب لنفسه بتوقيت السيرفر، ومينفعش لغيره ولا بتاريخ مفبرك
  await ok("بدء لنفسه بتوقيت السيرفر: مقبول", assertSucceeds(st.collection("quizStarts").doc("att_s1_q9").set({ studentId: "s1", teacherId: "t1", quizId: "q9", examId: null, at: serverTimestamp() })));
  await ok("بدء بتاريخ مفبرك: مرفوض", assertFails(st.collection("quizStarts").doc("att_s1_q10").set({ studentId: "s1", teacherId: "t1", quizId: "q10", examId: null, at: Timestamp.fromMillis(now - 86400e3) })));
  await ok("بدء لطالب تاني: مرفوض", assertFails(st.collection("quizStarts").doc("att_s2_q11").set({ studentId: "s2", teacherId: "t1", quizId: "q11", examId: null, at: serverTimestamp() })));
  await ok("بدء بحقل زيادة: مرفوض", assertFails(st.collection("quizStarts").doc("att_s1_q12").set({ studentId: "s1", teacherId: "t1", quizId: "q12", examId: null, at: serverTimestamp(), evil: 1 })));
  // بند 2: لوحة الشرف مربوطة بمحاولة فعلية في نفس الدفعة
  const bdoc = (sum, count, last, o) => Object.assign({ teacherId: "t1", studentId: "s1", name: "سارة", grade: "ج4", sum, count, avg: Math.round(sum / count), hidden: false, updatedAt: serverTimestamp(), v: 2, lastAttempt: last }, o || {});
  const adoc = (id, score) => ({ studentId: "s1", studentName: "سارة", teacherId: "t1", quizId: id.replace("att_s1_", ""), examId: null, lessonId: null, score, total: 5, answers: [], given: [1, 2, null, "x", 0], updatedAt: serverTimestamp() });
  const bref = st.collection("quizBoard").doc("s1_t1");
  const batchBoard = (attId, score, board) => { const b = st.batch(); b.set(st.collection("quizAttempts").doc(attId), adoc(attId, score)); b.set(bref, board); return b.commit(); };
  await ok("لوحة: إنشاء من غير محاولة في الدفعة: مرفوض", assertFails(bref.set(bdoc(80, 1, "att_s1_b0"))));
  await ok("لوحة: إنشاء بزيادة مش نسبة المحاولة: مرفوض", assertFails(batchBoard("att_s1_b1", 4, bdoc(100, 1, "att_s1_b1"))));
  await ok("لوحة: إنشاء مربوط بمحاولة (4/5 = 80): مقبول", assertSucceeds(batchBoard("att_s1_b2", 4, bdoc(80, 1, "att_s1_b2"))));
  await ok("لوحة: زيادة مربوطة بمحاولة جديدة (5/5): مقبول", assertSucceeds(batchBoard("att_s1_b3", 5, bdoc(180, 2, "att_s1_b3"))));
  await ok("لوحة: زيادة بإعادة استخدام محاولة قديمة: مرفوض", assertFails(bref.update(bdoc(260, 3, "att_s1_b2"))));
  await ok("لوحة: زيادة بعدد +2: مرفوض", assertFails(batchBoard("att_s1_b4", 5, bdoc(280, 4, "att_s1_b4"))));
  await ok("لوحة: زيادة من غير محاولة في الدفعة: مرفوض", assertFails(bref.update(bdoc(260, 3, "att_s1_b5"))));
  await ok("لوحة: إخفاء بس (من غير محاولة): مقبول", assertSucceeds(bref.update({ hidden: true, updatedAt: serverTimestamp() })));
  await ok("لوحة: إعادة حساب قديمة من الجهاز (من غير ربط): مرفوض", assertFails(bref.set({ teacherId: "t1", studentId: "s1", name: "سارة", grade: "ج4", sum: 500, count: 5, avg: 100, hidden: false, updatedAt: serverTimestamp() })));
  await ok("لوحة: مستند قديم بنسخة 1: مرفوض", assertFails(st.collection("quizBoard").doc("s1_t1x").set(bdoc(80, 1, "att_s1_b2", { v: 1 }))));
  await ok("لوحة: الطالب يمسح مستنده (تصفير): مقبول", assertSucceeds(bref.delete()));
  console.log(pass + " ناجح / " + fail + " فاشل");
  process.exit(fail ? 1 : 0);
})();
