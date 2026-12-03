const fs = require("fs");
const { serverTimestamp } = require("firebase/firestore");
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
const OWNER = "osamaasas0@gmail.com";
const G4 = "الصف الرابع الابتدائي", G5 = "الصف الخامس الابتدائي";
let pass = 0, fail = 0;
const ok = (name, p) => p.then(() => { pass++; console.log("PASS", name); }, (e) => { fail++; console.log("FAIL", name, e.message.split("\n")[0]); });

(async () => {
  const env = await initializeTestEnvironment({ projectId: "demo-test", firestore: { host: "127.0.0.1", port: 8180, rules: fs.readFileSync("firestore.rules", "utf8") } });
  const auth = (uid, email, extra = {}) => env.authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: "password" }, ...extra }).firestore();
  const unauth = () => env.unauthenticatedContext().firestore();
  // seed
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const admin = (email, doc) => db.collection("admins").doc(email).set(doc);
    await admin(OWNER, { email: OWNER, name: "الأدمن", level: "owner", active: true });
    await admin("sup-support@x.com", { email: "sup-support@x.com", name: "س", level: "support", perms: { students_manage: true, students_delete: false, announce_manage: true, reports_view: true, log_view: true, content_manage: false, content_review: false, teachers_manage: false }, active: true });
    await admin("sup-content@x.com", { email: "sup-content@x.com", name: "ص", level: "content", perms: { students_manage: true, students_delete: false, announce_manage: true, reports_view: true, log_view: true, content_manage: true, content_review: true, teachers_manage: false }, active: true });
    await admin("sup-full@x.com", { email: "sup-full@x.com", name: "ف", level: "full", perms: { students_manage: true, students_delete: true, announce_manage: true, reports_view: true, log_view: true, content_manage: true, content_review: true, teachers_manage: true }, active: true });
    await admin("sup-noann@x.com", { email: "sup-noann@x.com", name: "ن", level: "support", perms: { students_manage: true, students_delete: false, announce_manage: false, reports_view: true, log_view: true, content_manage: false, content_review: false, teachers_manage: false }, active: true });
    await admin("sup-off@x.com", { email: "sup-off@x.com", name: "م", level: "full", perms: { students_manage: true, students_delete: true, announce_manage: true, reports_view: true, log_view: true, content_manage: true, content_review: true, teachers_manage: true }, active: false });
    await admin("sup-legacy@x.com", { email: "sup-legacy@x.com", name: "ق", active: true }); // من غير level = كامل
    await db.collection("teachers").doc("t1").set({ name: "مدرس", active: true, subType: "free", subEnd: null, teacherIds: [] });
    await db.collection("teachersPublic").doc("t1").set({ name: "مدرس", active: true, subType: "free" });
    const stu = (id, status) => db.collection("students").doc(id).set({ name: "طالب", email: id + "@x.com", status, grade: G4, teacherIds: ["t1"], authLinked: true });
    await stu("s1", "approved"); await stu("s2", "pending"); await stu("s3", "rejected");
    await db.collection("lessons").doc("l1").set({ teacherId: "t1", title: "درس" });
    await db.collection("settings").doc("app").set({ currentTerm: 1 });
    await db.collection("broadcasts").doc("current").set({ text: "" });
  });
  const owner = auth("o1", OWNER);
  const supS = auth("u1", "sup-support@x.com"), supC = auth("u2", "sup-content@x.com"), supF = auth("u3", "sup-full@x.com"), supNoAnn = auth("u4", "sup-noann@x.com"), supOff = auth("u5", "sup-off@x.com"), supL = auth("u6", "sup-legacy@x.com");
  const teacher = auth("t1", "teacher@x.com");
  const stA = auth("s1", "s1@x.com"), stP = auth("s2", "s2@x.com"), stR = auth("s3", "s3@x.com");
  const stranger = auth("zz", "zz@x.com");

  // settings
  await ok("owner settings write", assertSucceeds(owner.collection("settings").doc("app").set({ currentTerm: 2 })));
  await ok("full sup settings write DENIED", assertFails(supF.collection("settings").doc("app").set({ currentTerm: 1 })));
  // admins
  await ok("support lists admins", assertSucceeds(supS.collection("admins").get()));
  await ok("support reads own doc", assertSucceeds(supS.collection("admins").doc("sup-support@x.com").get()));
  await ok("full sup creates admin DENIED", assertFails(supF.collection("admins").doc("new@x.com").set({ email: "new@x.com" })));
  await ok("owner creates admin", assertSucceeds(owner.collection("admins").doc("new@x.com").set({ email: "new@x.com", name: "جديد", level: "support", active: true })));
  await ok("support changes own PIN", assertSucceeds(supS.collection("admins").doc("sup-support@x.com").update({ pinHash: "h".repeat(64) })));
  await ok("support changes own level DENIED", assertFails(supS.collection("admins").doc("sup-support@x.com").update({ level: "full" })));
  await ok("support deletes admin DENIED", assertFails(supS.collection("admins").doc("new@x.com").delete()));
  await ok("owner deletes non-owner admin", assertSucceeds(owner.collection("admins").doc("new@x.com").delete()));
  // شريك أساسي (co-owner): مستند admins بمستوى owner نشط بيدي كل صلاحيات المالك
  await ok("owner creates co-owner", assertSucceeds(owner.collection("admins").doc("partner@x.com").set({ email: "partner@x.com", name: "شريك", level: "owner", active: true })));
  const co = auth("co1", "partner@x.com");
  await ok("co-owner writes settings", assertSucceeds(co.collection("settings").doc("app").set({ currentTerm: 1 })));
  await ok("co-owner writes promo", assertSucceeds(co.collection("promoCodes").doc("Y").set({ code: "Y" })));
  await ok("co-owner creates admin", assertSucceeds(co.collection("admins").doc("n2@x.com").set({ email: "n2@x.com", name: "ج", level: "support", active: true })));
  await ok("co-owner deletes other admin", assertSucceeds(co.collection("admins").doc("n2@x.com").delete()));
  await ok("co-owner changes own PIN", assertSucceeds(co.collection("admins").doc("partner@x.com").update({ pinHash: "h".repeat(64) })));
  // حماية حساب المالك الأصلي: ميتنزّلش ولا يتوقف ولا يتحذف — حتى من شريك أساسي أو من نفسه
  await ok("co-owner demotes founder DENIED", assertFails(co.collection("admins").doc(OWNER).update({ level: "full" })));
  await ok("co-owner suspends founder DENIED", assertFails(co.collection("admins").doc(OWNER).update({ active: false })));
  await ok("co-owner deletes founder DENIED", assertFails(co.collection("admins").doc(OWNER).delete()));
  await ok("founder self-demote DENIED", assertFails(owner.collection("admins").doc(OWNER).update({ level: "full" })));
  await ok("founder own PIN change", assertSucceeds(owner.collection("admins").doc(OWNER).update({ pinHash: "h".repeat(64) })));
  // إيقاف الشريك بيسحب كل صلاحيات المالك فورًا، وحذفه مسموح للمالك
  await ok("owner suspends co-owner", assertSucceeds(owner.collection("admins").doc("partner@x.com").update({ active: false })));
  await ok("suspended co-owner settings DENIED", assertFails(co.collection("settings").doc("app").set({ currentTerm: 2 })));
  await ok("suspended co-owner creates admin DENIED", assertFails(co.collection("admins").doc("n3@x.com").set({ email: "n3@x.com", name: "ح", level: "support" })));
  await ok("owner deletes co-owner", assertSucceeds(owner.collection("admins").doc("partner@x.com").delete()));
  // adminPins: كل مشرف يقرا/يكتب بتاعه بس
  await ok("support reads own adminPin", assertSucceeds(supS.collection("adminPins").doc("sup-support@x.com").get()));
  await ok("support reads OTHER adminPin DENIED", assertFails(supS.collection("adminPins").doc("sup-full@x.com").get()));
  await ok("support lists adminPins DENIED", assertFails(supS.collection("adminPins").get()));
  await ok("support writes own adminPin", assertSucceeds(supS.collection("adminPins").doc("sup-support@x.com").set({ salt: "s".repeat(32), pinHash: "h".repeat(64) })));
  await ok("support writes own adminPin bad shape DENIED", assertFails(supS.collection("adminPins").doc("sup-support@x.com").set({ salt: "s".repeat(32), pinHash: "h".repeat(64), extra: 1 })));
  await ok("support writes OTHER adminPin DENIED", assertFails(supS.collection("adminPins").doc("sup-full@x.com").set({ salt: "s".repeat(32), pinHash: "h".repeat(64) })));
  await ok("owner reads any adminPin", assertSucceeds(owner.collection("adminPins").doc("sup-support@x.com").get()));
  await ok("student writes adminPin DENIED", assertFails(stA.collection("adminPins").doc("s1@x.com").set({ salt: "s".repeat(32), pinHash: "h".repeat(64) })));
  // teachers
  await ok("support lists teachers", assertSucceeds(supS.collection("teachers").get()));
  await ok("full creates teacher free", assertSucceeds(supF.collection("teachers").doc("t2").set({ name: "ج", active: true, subType: "free" })));
  await ok("full creates teacher PAID DENIED", assertFails(supF.collection("teachers").doc("t3").set({ name: "ج", active: true, subType: "monthly", subAmount: 100 })));
  await ok("support creates teacher DENIED", assertFails(supS.collection("teachers").doc("t4").set({ name: "ج", active: true, subType: "free" })));
  await ok("full updates teacher name", assertSucceeds(supF.collection("teachers").doc("t2").update({ name: "ج2" })));
  await ok("full updates teacher subEnd DENIED", assertFails(supF.collection("teachers").doc("t2").update({ subEnd: 12345 })));
  await ok("owner updates teacher subEnd", assertSucceeds(owner.collection("teachers").doc("t2").update({ subEnd: 12345 })));
  await ok("full deletes teacher DENIED", assertFails(supF.collection("teachers").doc("t2").delete()));
  await ok("owner deletes teacher", assertSucceeds(owner.collection("teachers").doc("t2").delete()));
  // payments / promos
  await ok("full reads payments DENIED", assertFails(supF.collection("subscriptionPayments").get()));
  await ok("owner reads payments", assertSucceeds(owner.collection("subscriptionPayments").get()));
  await ok("full writes promo DENIED", assertFails(supF.collection("promoCodes").doc("X").set({ code: "X" })));
  await ok("owner writes promo", assertSucceeds(owner.collection("promoCodes").doc("X").set({ code: "X" })));
  // students access
  await ok("support lists students", assertSucceeds(supS.collection("students").get()));
  await ok("support deletes student DENIED", assertFails(supS.collection("students").doc("s1").delete()));
  await ok("full deletes student", assertSucceeds(supF.collection("students").doc("s3").delete()));
  await ok("approved student reads lesson", assertSucceeds(stA.collection("lessons").doc("l1").get()));
  await ok("pending student reads lesson DENIED", assertFails(stP.collection("lessons").doc("l1").get()));
  await ok("rejected student reads lesson DENIED", assertFails(stR.collection("lessons").doc("l1").get()));
  await ok("stranger reads lesson DENIED", assertFails(stranger.collection("lessons").doc("l1").get()));
  await ok("student edits own grade DENIED", assertFails(stA.collection("students").doc("s1").update({ grade: G5 })));
  await ok("student edits own avatar", assertSucceeds(stA.collection("students").doc("s1").update({ avatar: "data:image/jpeg;base64,/9j/4AAQ" })));
  // registrationMeta + الفهرس المقلّل
  const EM = "meta@x.com";
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("students").doc("ms1").set({ name: "م", email: EM, status: "pending", grade: G4, teacherIds: ["t1"] });
  });
  // التسجيل الذاتي القديم بالإيميل+PIN مات (اتستبدل بالتسجيل بالموبايل): إنشاء فهرس بدون دخول ممنوع دلوقتي
  const anonDb = unauth();
  const b1 = anonDb.batch();
  b1.set(anonDb.collection("registrationLookup").doc(EM), { pinHash: "a".repeat(64), salt: "s".repeat(32), status: "pending" });
  b1.set(anonDb.collection("registrationMeta").doc(EM), { studentId: "ms1", teacherIds: ["t1"] });
  await ok("unauth self-register batch DENIED (phone signup replaced it)", assertFails(b1.commit()));
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("registrationLookup").doc(EM).set({ pinHash: "a".repeat(64), salt: "s".repeat(32), status: "pending" });
    await ctx.firestore().collection("registrationMeta").doc(EM).set({ studentId: "ms1", teacherIds: ["t1"] });
  });
  await ok("lookup create with teacherIds inside DENIED", assertFails(anonDb.collection("registrationLookup").doc("m2@x.com").set({ pinHash: "a".repeat(64), salt: "s".repeat(32), status: "pending", teacherIds: ["t1"] })));
  await ok("unauth reads registrationMeta DENIED", assertFails(anonDb.collection("registrationMeta").doc(EM).get()));
  await ok("stranger reads registrationMeta DENIED", assertFails(stranger.collection("registrationMeta").doc(EM).get()));
  const mOwner = auth("msuid", EM);
  await ok("verified owner reads own meta", assertSucceeds(mOwner.collection("registrationMeta").doc(EM).get()));
  await ok("teacher reads meta", assertSucceeds(teacher.collection("registrationMeta").doc(EM).get()));
  await ok("teacher lists meta DENIED", assertFails(teacher.collection("registrationMeta").get()));
  const bt = teacher.batch();
  bt.set(teacher.collection("registrationLookup").doc("ta2@x.com"), { status: "approved" });
  bt.set(teacher.collection("registrationMeta").doc("ta2@x.com"), { studentId: "ta-uid", teacherIds: ["t1"], authLinked: true, addedBy: "t1" });
  await ok("teacher-add split docs batch", assertSucceeds(bt.commit()));
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("registrationLookup").doc(EM).set({ status: "approved" });
    await ctx.firestore().collection("students").doc("ms1").set({ name: "م", email: EM, status: "approved", grade: G4, teacherIds: ["t1"] });
  });
  await ok("relink create approved matches meta teacherIds", assertSucceeds(mOwner.collection("students").doc("msuid").set({ name: "م", email: EM, status: "approved", grade: G4, teacherIds: ["t1"], pinHash: "", authLinked: true })));
  // commentRate: سؤال واحد كل دقيقة لكل طالب
  const cmt = () => ({ lessonId: "l1", teacherId: "t1", studentId: "s1", studentName: "طالب", text: "سؤال", createdAt: serverTimestamp() });
  const batchCmt = () => { const b = stA.batch(); b.set(stA.collection("lessonComments").doc(), cmt()); b.set(stA.collection("commentRate").doc("s1"), { at: serverTimestamp() }); return b.commit(); };
  await ok("comment without rate doc DENIED", assertFails(stA.collection("lessonComments").doc("c0").set(cmt())));
  await ok("comment with rate doc batch", assertSucceeds(batchCmt()));
  await ok("second comment within a minute DENIED", assertFails(batchCmt()));
  await ok("rate doc with wrong time DENIED", assertFails(stA.collection("commentRate").doc("s1").set({ at: new Date(0) })));
  await ok("rate doc for someone else DENIED", assertFails(stA.collection("commentRate").doc("s9").set({ at: serverTimestamp() })));
  await ok("rate doc read DENIED", assertFails(stA.collection("commentRate").doc("s1").get()));
  await ok("teacher updates student grade", assertSucceeds(teacher.collection("students").doc("s1").update({ grade: G5 })));
  await ok("support (students_manage) updates student", assertSucceeds(supS.collection("students").doc("s1").update({ grade: G4 })));
  await ok("stranger updates student DENIED", assertFails(stranger.collection("students").doc("s1").update({ name: "هكر" })));
  // quizAttempts: score lock
  const att = (db, score) => db.collection("quizAttempts").doc("att_s1_q1").set({ studentId: "s1", studentName: "ط", teacherId: "t1", quizId: "q1", examId: null, lessonId: null, score, total: 10, answers: [], updatedAt: 1 });
  await ok("student creates attempt score<=total", assertSucceeds(att(stA, 8)));
  await ok("attempt overwrite DENIED (score locked)", assertFails(att(stA, 10)));
  await ok("attempt update DENIED", assertFails(stA.collection("quizAttempts").doc("att_s1_q1").update({ score: 10 })));
  await ok("attempt create score>total DENIED", assertFails(stA.collection("quizAttempts").doc("att_s1_q2").set({ studentId: "s1", studentName: "ط", teacherId: "t1", quizId: "q2", examId: null, lessonId: null, score: 11, total: 10, answers: [], updatedAt: 1 })));
  await ok("pending student attempt DENIED", assertFails(stP.collection("quizAttempts").doc("att_s2_q1").set({ studentId: "s2", studentName: "ط", teacherId: "t1", quizId: "q1", examId: null, lessonId: null, score: 1, total: 10, answers: [], updatedAt: 1 })));
  // gradeRequests
  const gr = (db, sid, over = {}) => db.collection("gradeRequests").doc(sid).set({ studentId: sid, studentName: "طالب", email: sid + "@x.com", fromGrade: G4, toGrade: G5, reason: "", teacherIds: ["t1"], status: "pending", createdAt: require("firebase/compat/firestore").default.firestore ? undefined : undefined, ...over });
  // createdAt must equal request time -> use serverTimestamp via compat FieldValue
  const firebase = require("firebase/compat/app").default; require("firebase/compat/firestore");
  const grDoc = (sid, over = {}) => ({ studentId: sid, studentName: "طالب", email: sid + "@x.com", fromGrade: G4, toGrade: G5, reason: "", teacherIds: ["t1"], status: "pending", createdAt: firebase.firestore.FieldValue.serverTimestamp(), ...over });
  await ok("approved student creates grade request", assertSucceeds(stA.collection("gradeRequests").doc("s1").set(grDoc("s1"))));
  await ok("same-grade request DENIED", assertFails(stP.collection("gradeRequests").doc("s9").set(grDoc("s9", { toGrade: G4 }))));
  await ok("rejected student request DENIED", assertFails(stR.collection("gradeRequests").doc("s3").set(grDoc("s3"))));
  await ok("request with wrong fromGrade DENIED", assertFails(stA.collection("gradeRequests").doc("s1").set(grDoc("s1", { fromGrade: G5 }))));
  await ok("request for someone else DENIED", assertFails(stA.collection("gradeRequests").doc("s2").set(grDoc("s2"))));
  await ok("teacher reads pending requests", assertSucceeds(teacher.collection("gradeRequests").where("teacherIds", "array-contains", "t1").where("status", "==", "pending").get()));
  await ok("student reads own request", assertSucceeds(stA.collection("gradeRequests").doc("s1").get()));
  await ok("teacher answers request", assertSucceeds(teacher.collection("gradeRequests").doc("s1").update({ status: "accepted", answeredAt: 1, answeredBy: "مدرس" })));
  await ok("teacher re-answers answered request DENIED", assertFails(teacher.collection("gradeRequests").doc("s1").update({ status: "rejected", answeredAt: 2, answeredBy: "مدرس" })));
  await ok("stranger creates request DENIED", assertFails(stranger.collection("gradeRequests").doc("zz").set(grDoc("zz"))));
  // quizBoard: ربط بمحاولة فعلية متغطي في tests/rules/quiz-security.test.js؛ هنا: الإنشاء من غير ربط مرفوض
  const bd = (sum, count) => ({ teacherId: "t1", studentId: "s1", name: "طالب", grade: G4, sum, count, avg: sum / count, hidden: false, updatedAt: 1, v: 2, lastAttempt: "att_s1_none" });
  await ok("board create unbound DENIED", assertFails(stA.collection("quizBoard").doc("s1_t1").set(bd(50, 1))));
  // broadcasts + legacy + suspended
  await ok("support writes broadcast", assertSucceeds(supS.collection("broadcasts").doc("current").set({ text: "x", audience: "all" })));
  await ok("no-announce toggle sup writes broadcast DENIED", assertFails(supNoAnn.collection("broadcasts").doc("current").set({ text: "x" })));
  await ok("legacy sup (no level) writes broadcast", assertSucceeds(supL.collection("broadcasts").doc("current").set({ text: "y" })));
  await ok("legacy sup deletes teacher DENIED (owner only)", assertFails(supL.collection("teachers").doc("t1").delete()));
  await ok("suspended sup lists students DENIED", assertFails(supOff.collection("students").get()));
  await ok("suspended sup writes broadcast DENIED", assertFails(supOff.collection("broadcasts").doc("current").set({ text: "z" })));
  await ok("content sup writes subject", assertSucceeds(supC.collection("subjects").doc("sub1").set({ name: "عربي", stage: "ابتدائي" })));
  await ok("support sup writes subject DENIED", assertFails(supS.collection("subjects").doc("sub2").set({ name: "علوم" })));
  await ok("unauth reads lesson DENIED", assertFails(unauth().collection("lessons").doc("l1").get()));

  // ---------- تسجيل الدخول بالموبايل: phoneIndex + studentAuth + mustChangePassword ----------
  const PH = "01099999999", PH_EMAIL = PH + "@phone.elmestar.app";
  const phUser = auth("phUid1", PH_EMAIL, { email_verified: false }); // حساب موبايل: مفيش تفعيل إيميل أصلاً
  const regDoc = { name: "طالب موبايل", email: PH_EMAIL, grade: G4, phone: PH, parentPhone: "01088888888", teacherIds: ["t1"], status: "pending", authLinked: true, createdAt: firebase.firestore.FieldValue.serverTimestamp() };
  const bReg = phUser.batch();
  bReg.set(phUser.collection("students").doc("phUid1"), regDoc);
  bReg.set(phUser.collection("phoneIndex").doc(PH), { alias: PH, sid: "phUid1", uid: "phUid1", prevUids: [] });
  await ok("phone self-signup batch (student+index)", assertSucceeds(bReg.commit()));
  await ok("phoneIndex public get (login resolves phone before sign-in)", assertSucceeds(unauth().collection("phoneIndex").doc(PH).get()));
  await ok("phoneIndex list DENIED", assertFails(unauth().collection("phoneIndex").get()));
  await ok("phone self-signup wrong email DENIED", assertFails(auth("phUidZ", PH_EMAIL, { email_verified: false }).collection("students").doc("phUidZ").set({ ...regDoc, phone: "01077777777" })));
  await ok("phone student reads own doc (unverified email ok)", assertSucceeds(phUser.collection("students").doc("phUid1").get()));
  await ok("pending phone student reads lesson DENIED", assertFails(phUser.collection("lessons").doc("l1").get()));
  await env.withSecurityRulesDisabled(async (ctx) => { await ctx.firestore().collection("teacherContact").doc("t1").set({ phone: "01000000000", groupLink: "", on: true, updatedAt: 1 }); });
  await ok("pending student reads teacher contact (WhatsApp activation)", assertSucceeds(phUser.collection("teacherContact").doc("t1").get()));
  await ok("teacher approves phone student", assertSucceeds(teacher.collection("students").doc("phUid1").update({ status: "approved" })));
  await ok("approved phone student reads lesson (no email verification)", assertSucceeds(phUser.collection("lessons").doc("l1").get()));
  await ok("teacher sets mustChangePassword", assertSucceeds(teacher.collection("students").doc("phUid1").update({ mustChangePassword: true })));
  await ok("temp-password student blocked from lessons", assertFails(phUser.collection("lessons").doc("l1").get()));
  await ok("temp-password student still reads own doc", assertSucceeds(phUser.collection("students").doc("phUid1").get()));
  await ok("student clears mustChangePassword", assertSucceeds(phUser.collection("students").doc("phUid1").update({ mustChangePassword: false })));
  await ok("phone student changes own phone DENIED (phone is the login identity)", assertFails(phUser.collection("students").doc("phUid1").update({ phone: "01077777777" })));
  const phDup = auth("phUidX", PH_EMAIL, { email_verified: false });
  const bDup = phDup.batch();
  bDup.set(phDup.collection("students").doc("phUidX"), { ...regDoc });
  bDup.set(phDup.collection("phoneIndex").doc(PH), { alias: PH, sid: "phUidX", uid: "phUidX", prevUids: [] });
  await ok("duplicate phone signup DENIED (index update not create)", assertFails(bDup.commit()));
  // المدرس بيضيف طالب موبايل
  const PH2 = "01066666666";
  const bAdd = teacher.batch();
  bAdd.set(teacher.collection("students").doc("tAdded1"), { name: "طالب مضاف", email: PH2 + "@phone.elmestar.app", grade: G4, phone: PH2, parentPhone: "01055555555", teacherIds: ["t1"], status: "approved", authLinked: true, mustChangePassword: true, addedBy: "t1", createdAt: firebase.firestore.FieldValue.serverTimestamp() });
  bAdd.set(teacher.collection("phoneIndex").doc(PH2), { alias: PH2, sid: "tAdded1", uid: "tAdded1", prevUids: [] });
  await ok("teacher adds phone student batch", assertSucceeds(bAdd.commit()));
  // التدوير: باسورد مؤقت جديد — حساب جديد يترابط بنفس الملف والقديم يتقفل
  const rotUid = "rotUid1", PH2A = PH2 + "+1";
  const bRot = teacher.batch();
  bRot.set(teacher.collection("studentAuth").doc(rotUid), { sid: "tAdded1" });
  bRot.set(teacher.collection("studentAuth").doc("tAdded1"), { sid: "tAdded1", disabled: true });
  bRot.update(teacher.collection("phoneIndex").doc(PH2), { alias: PH2A, uid: rotUid, prevUids: ["tAdded1"] });
  bRot.update(teacher.collection("students").doc("tAdded1"), { mustChangePassword: true });
  await ok("teacher rotates temp password batch", assertSucceeds(bRot.commit()));
  const rotUser = auth(rotUid, PH2A + "@phone.elmestar.app", { email_verified: false });
  const oldUser = auth("tAdded1", PH2 + "@phone.elmestar.app", { email_verified: false });
  await ok("rotated account resolves original student doc", assertSucceeds(rotUser.collection("students").doc("tAdded1").get()));
  await ok("disabled old account reads doc DENIED", assertFails(oldUser.collection("students").doc("tAdded1").get()));
  await ok("studentAuth read by its owner", assertSucceeds(rotUser.collection("studentAuth").doc(rotUid).get()));
  await ok("studentAuth read by stranger DENIED", assertFails(stranger.collection("studentAuth").doc(rotUid).get()));
  await ok("studentAuth write by student DENIED", assertFails(rotUser.collection("studentAuth").doc(rotUid).set({ sid: "s1" })));
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("teachers").doc("t2").set({ name: "مدرس2", active: true, subType: "free", subEnd: null });
    await ctx.firestore().collection("quizAttempts").doc("att_tAdded1_q1").set({ studentId: "tAdded1", studentName: "ط", teacherId: "t1", quizId: "q1", examId: null, lessonId: null, score: 7, total: 10, answers: [], updatedAt: 1 });
  });
  const teacher2 = auth("t2", "teacher2@x.com");
  await ok("other teacher rotates DENIED", assertFails(teacher2.collection("phoneIndex").doc(PH2).update({ alias: PH2 + "+9", uid: "evil" })));
  await ok("other teacher writes studentAuth DENIED", assertFails(teacher2.collection("studentAuth").doc("evilUid").set({ sid: "tAdded1" })));
  await ok("rotated account reads own old attempt (history kept)", assertSucceeds(rotUser.collection("quizAttempts").doc("att_tAdded1_q1").get()));
  await ok("disabled old account reads old attempt DENIED", assertFails(oldUser.collection("quizAttempts").doc("att_tAdded1_q1").get()));
  await ok("rotated clears flag after changing password", assertSucceeds(rotUser.collection("students").doc("tAdded1").update({ mustChangePassword: false })));
  await ok("rotated account reads lesson", assertSucceeds(rotUser.collection("lessons").doc("l1").get()));
  await ok("rotated account writes attempt with stable sid", assertSucceeds(rotUser.collection("quizAttempts").doc("att_tAdded1_q2").set({ studentId: "tAdded1", studentName: "ط", teacherId: "t1", quizId: "q2", examId: null, lessonId: null, score: 5, total: 10, answers: [], updatedAt: 1 })));
  const bDel = teacher.batch();
  bDel.delete(teacher.collection("students").doc("tAdded1"));
  bDel.delete(teacher.collection("phoneIndex").doc(PH2));
  bDel.delete(teacher.collection("studentAuth").doc(rotUid));
  bDel.delete(teacher.collection("studentAuth").doc("tAdded1"));
  await ok("teacher deletes phone student everywhere", assertSucceeds(bDel.commit()));
  console.log("TOTAL pass=" + pass + " fail=" + fail);
  await env.cleanup();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("ERR", e.message); process.exit(2); });
