const fs = require("fs");
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
const { serverTimestamp } = require("firebase/firestore");
const G4 = "الصف الرابع الابتدائي";
let pass = 0, fail = 0;
const ok = (name, p) => p.then(() => { pass++; console.log("PASS", name); }, (e) => { fail++; console.log("FAIL", name, String(e.message || e).split("\n")[0]); });

(async () => {
  const env = await initializeTestEnvironment({ projectId: "demo-test", firestore: { host: "127.0.0.1", port: 8180, rules: fs.readFileSync("firestore.rules", "utf8") } });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("teachers").doc("t1").set({ name: "مدرس", active: true, subType: "free", subEnd: null, teacherIds: [] });
    await db.collection("teachersPublic").doc("t1").set({ name: "مدرس", active: true, subType: "free" });
    await db.collection("registrationLookup").doc("victim@x.com").set({ saltEmail: "victim@x.com", status: "approved", studentId: "old-student-doc", teacherIds: ["t1"], pinHash: "abc123" });
    await db.collection("students").doc("old-student-doc").set({ name: "ضحية", email: "victim@x.com", status: "approved", grade: G4, teacherIds: ["t1"], authLinked: false });
    await db.collection("students").doc("stud1").set({ name: "ط", email: "s@x.com", status: "approved", grade: G4, teacherIds: ["t1"], authLinked: true });
  });
  const anon = env.unauthenticatedContext().firestore();

  // ===== الإصلاح 1: لازم إيميل مفعّل =====
  // الهجوم: حساب Auth جديد بإيميل الضحية (مش مفعّل) يحاول يسرق الحساب
  const attacker = env.authenticatedContext("attacker-uid", { email: "victim@x.com", email_verified: false, firebase: { sign_in_provider: "password" } }).firestore();
  await ok("FIX1: unverified attacker canNOT create students doc as approved (takeover dead)",
    assertFails(attacker.doc("students/attacker-uid").set({
      name: "ضحية", email: "victim@x.com", status: "approved", grade: G4, teacherIds: ["t1"], pinHash: "", authLinked: true, emailVerifyRequired: true,
    })));
  // ولو حاول يقرأ بيانات طلاب تانيين: studentActive بتلفظه
  await ok("FIX1: unverified attacker canNOT read other students",
    assertFails(attacker.doc("students/old-student-doc").get()));
  await ok("FIX1: unverified attacker canNOT read lessons/quizzes",
    assertFails(attacker.doc("quizAttempts/a1").get()));
  await ok("FIX1: unverified attacker still reads public lookup (by design, hashed PIN only)",
    assertSucceeds(attacker.doc("registrationLookup/victim@x.com").get()));

  // المسار الشرعي: نفس الإيميل لكن مفعّل — relink-on-login بينقل الملف
  const verified = env.authenticatedContext("new-uid", { email: "victim@x.com", email_verified: true, firebase: { sign_in_provider: "password" } }).firestore();
  await ok("FIX1: verified student CAN create own approved profile (relink after verification)",
    assertSucceeds(verified.doc("students/new-uid").set({
      name: "ضحية", email: "victim@x.com", status: "approved", grade: G4, teacherIds: ["t1"], pinHash: "", authLinked: true, emailVerifyRequired: true,
    })));
  // وبيقدر يشتغل عادي بعدها
  await ok("FIX1: verified student reads own doc",
    assertSucceeds(verified.doc("students/new-uid").get()));

  // التسجيل الذاتي القديم بدون دخول اتقفل (اتستبدل بالتسجيل بالموبايل وهو داخل بحسابه)
  await ok("FIX1: unauth pending create DENIED (phone signup replaced it)",
    assertFails(anon.doc("students/p1").set({
      name: "طالب جديد", email: "n@x.com", status: "pending", grade: G4, phone: "01012345678", parentPhone: "01112345678", pinHash: "a".repeat(64), teacherIds: ["t1"],
    })));

  // مدرس بيضيف طالب بلينك ضبط الباسورد: اللينك بيفعّل الإيميل، فالطالب يقدر يكمل
  const teacherAdded = env.authenticatedContext("ta-uid", { email: "ta@x.com", email_verified: true, firebase: { sign_in_provider: "password" } }).firestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("registrationLookup").doc("ta@x.com").set({ saltEmail: "ta@x.com", status: "approved", studentId: "ta-uid", teacherIds: ["t1"], pinHash: "" });
  });
  await ok("FIX1: teacher-added student (verified via reset link) can create profile",
    assertSucceeds(teacherAdded.doc("students/ta-uid").set({
      name: "طالب مضاف", email: "ta@x.com", status: "approved", grade: G4, teacherIds: ["t1"], pinHash: "", authLinked: true, emailVerifyRequired: true,
    })));

  // طالب مفعّل لسه بيقرأ المحتوى عادي (مفيش كسر للمسار الشرعي)
  const stud = env.authenticatedContext("stud1", { email: "s@x.com", email_verified: true, firebase: { sign_in_provider: "password" } }).firestore();
  await ok("FIX1: verified student still updates parentPhone on own doc",
    assertSucceeds(stud.doc("students/stud1").update({ parentPhone: "01099999999" })));

  // ===== الإصلاح 2: سد قنوات الـ XSS =====
  const teacher = env.authenticatedContext("t1", { email: "t@x.com", email_verified: true, firebase: { sign_in_provider: "password" } }).firestore();
  // الهجوم: مدرس (أو حساب مدرس مسروق) يكتب avatar فيه كود — القواعد بقت ترفض
  await ok("FIX2: teacher canNOT write script-injection avatar to teachersPublic",
    assertFails(teacher.doc("teachersPublic/t1").update({ avatar: 'x" onerror="alert(1)' })));
  await ok("FIX2: teacher canNOT write javascript: avatar",
    assertFails(teacher.doc("teachersPublic/t1").update({ avatar: "javascript:alert(1)" })));
  await ok("FIX2: teacher CAN write data:image avatar (legit photo)",
    assertSucceeds(teacher.doc("teachersPublic/t1").update({ avatar: "data:image/jpeg;base64,/9j/4AAQ" })));
  await ok("FIX2: teacher CAN clear avatar",
    assertSucceeds(teacher.doc("teachersPublic/t1").update({ avatar: "" })));
  // طالب يحاول يحط avatar أو تليفون خبيث في مستنده
  await ok("FIX2: student canNOT write injection avatar on own doc",
    assertFails(stud.doc("students/stud1").update({ avatar: 'x" onerror="alert(1)' })));
  await ok("FIX2: student canNOT write non-digit phone",
    assertFails(stud.doc("students/stud1").update({ phone: '010" onfocus="alert(1)' })));
  await ok("FIX2: student CAN write data:image avatar and digit phone",
    assertSucceeds(stud.doc("students/stud1").update({ avatar: "data:image/jpeg;base64,/9j/4AAQ", phone: "01012345678" })));

  // ===== الإصلاح 12: حد أقصى لأسئلة الدروس (سؤال كل دقيقة) =====
  const cmt = () => ({ lessonId: "l1", teacherId: "t1", studentId: "stud1", studentName: "ط", text: "سؤال", createdAt: serverTimestamp() });
  const cBatch = () => { const b = stud.batch(); b.set(stud.collection("lessonComments").doc(), cmt()); b.set(stud.collection("commentRate").doc("stud1"), { at: serverTimestamp() }); return b.commit(); };
  await ok("FIX12: comment spam without rate doc DENIED",
    assertFails(stud.collection("lessonComments").doc("c1").set(cmt())));
  await ok("FIX12: first comment with rate doc works",
    assertSucceeds(cBatch()));
  await ok("FIX12: second comment within a minute DENIED (spam capped)",
    assertFails(cBatch()));

  // ===== الإصلاح 6: هاشات PIN المشرفين معزولة =====
  const sup1 = env.authenticatedContext("u1", { email: "sup-a@x.com", email_verified: true, firebase: { sign_in_provider: "password" } }).firestore();
  const sup2 = env.authenticatedContext("u2", { email: "sup-b@x.com", email_verified: true, firebase: { sign_in_provider: "password" } }).firestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("admins").doc("sup-a@x.com").set({ email: "sup-a@x.com", name: "أ", level: "support", active: true });
    await db.collection("admins").doc("sup-b@x.com").set({ email: "sup-b@x.com", name: "ب", level: "support", active: true });
    await db.collection("adminPins").doc("sup-b@x.com").set({ salt: "s".repeat(32), pinHash: "h".repeat(64) });
  });
  await ok("FIX6: supervisor canNOT read another supervisor's PIN hash",
    assertFails(sup1.doc("adminPins/sup-b@x.com").get()));
  await ok("FIX6: supervisor canNOT list PIN hashes",
    assertFails(sup1.collection("adminPins").get()));
  await ok("FIX6: supervisor reads own PIN doc (gate works)",
    assertSucceeds(sup1.doc("adminPins/sup-a@x.com").get()));
  await ok("FIX6: supervisor writes own PIN doc with valid shape",
    assertSucceeds(sup1.doc("adminPins/sup-a@x.com").set({ salt: "s".repeat(32), pinHash: "f".repeat(64) })));

  // ===== الإصلاح 4: الفهرس العام مقلّل + الميتا محمية =====
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("students").doc("ms1").set({ name: "م", email: "meta@x.com", status: "pending", grade: G4, teacherIds: ["t1"] });
  });
  const b1 = anon.batch();
  b1.set(anon.collection("registrationLookup").doc("meta@x.com"), { pinHash: "a".repeat(64), salt: "s".repeat(32), status: "pending" });
  b1.set(anon.collection("registrationMeta").doc("meta@x.com"), { studentId: "ms1", teacherIds: ["t1"] });
  await ok("FIX4: unauth self-register lookup+meta DENIED (phone signup replaced it)",
    assertFails(b1.commit()));
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("registrationLookup").doc("meta@x.com").set({ pinHash: "a".repeat(64), salt: "s".repeat(32), status: "pending" });
    await db.collection("registrationMeta").doc("meta@x.com").set({ studentId: "ms1", teacherIds: ["t1"] });
  });
  await ok("FIX4: lookup can no longer carry studentId/teacherIds",
    assertFails(anon.doc("registrationLookup/m4@x.com").set({ pinHash: "a".repeat(64), salt: "s".repeat(32), status: "pending", studentId: "x", teacherIds: ["t1"] })));
  await ok("FIX4: unauthenticated canNOT read registrationMeta",
    assertFails(anon.doc("registrationMeta/meta@x.com").get()));
  await ok("FIX4: random verified user canNOT read someone else's meta",
    assertFails(stud.doc("registrationMeta/meta@x.com").get()));
  // relink بالشكل الجديد: الفهرس فيه status بس والميتا فيها teacherIds
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("registrationLookup").doc("meta@x.com").set({ status: "approved" });
    await db.collection("students").doc("ms1").set({ name: "م", email: "meta@x.com", status: "approved", grade: G4, teacherIds: ["t1"] });
  });
  const mOwner = env.authenticatedContext("ms-uid", { email: "meta@x.com", email_verified: true, firebase: { sign_in_provider: "password" } }).firestore();
  await ok("FIX4: verified relink matches meta teacherIds",
    assertSucceeds(mOwner.doc("students/ms-uid").set({ name: "م", email: "meta@x.com", status: "approved", grade: G4, teacherIds: ["t1"], pinHash: "", authLinked: true })));
  await ok("FIX4: verified relink with WRONG teacherIds DENIED",
    assertFails(mOwner.doc("students/ms-other").set({ name: "م", email: "meta@x.com", status: "approved", grade: G4, teacherIds: ["t2"], pinHash: "", authLinked: true })));

  // ===== الإصلاح 5: تحقق من حقول التسجيل الذاتي =====
  const validReg = { name: "طالب جديد", email: "n2@x.com", status: "pending", grade: G4, phone: "01012345678", parentPhone: "01112345678", pinHash: "a".repeat(64), teacherIds: ["t1"] };
  // الهجوم: سبام بحقول عشوائية / أحجام ضخمة — بقى مرفوض
  await ok("FIX5: pending create with junk extra field DENIED",
    assertFails(anon.doc("students/sp1").set({ ...validReg, junk: "x".repeat(5000) })));
  await ok("FIX5: pending create with missing pinHash DENIED",
    assertFails(anon.doc("students/sp2").set({ name: "طالب جديد", email: "n2@x.com", status: "pending", grade: G4, teacherIds: ["t1"] })));
  await ok("FIX5: pending create with bad email DENIED",
    assertFails(anon.doc("students/sp3").set({ ...validReg, email: "not-an-email" })));
  await ok("FIX5: pending create with uppercase email DENIED",
    assertFails(anon.doc("students/sp4").set({ ...validReg, email: "N2@X.com" })));
  await ok("FIX5: pending create with wrong pinHash size DENIED",
    assertFails(anon.doc("students/sp5").set({ ...validReg, pinHash: "abc" })));
  await ok("FIX5: pending create with huge name DENIED",
    assertFails(anon.doc("students/sp6").set({ ...validReg, name: "x".repeat(500) })));
  await ok("FIX5: pending create with empty teacherIds DENIED",
    assertFails(anon.doc("students/sp7").set({ ...validReg, teacherIds: [] })));
  await ok("FIX5: pending create with junk phone DENIED",
    assertFails(anon.doc("students/sp8").set({ ...validReg, phone: "call me maybe" })));
  // الشرعي القديم (بدون دخول) اتقفل برضه: التسجيل الجديد بالموبايل بيكتب وهو داخل بحساب Auth
  await ok("FIX5: unauth pending registration DENIED (phone signup replaced it)",
    assertFails(anon.doc("students/sp9").set(validReg)));
  await ok("FIX5: unauth pending registration with server timestamp DENIED",
    assertFails(anon.doc("students/sp10").set({ ...validReg, createdAt: serverTimestamp() })));

  console.log("TOTAL pass=" + pass + " fail=" + fail);
  await env.cleanup();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
