/* اختبارات قواعد بوابة ولي الأمر (parentIndex + تثبيت parentPin). التشغيل: انسخ docs/firestore.rules جنب الملف وشغّل المحاكي. */
const fs = require("fs");
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
let pass = 0, fail = 0;
const ok = (name, p) => p.then(() => { pass++; console.log("PASS", name); }, (e) => { fail++; console.log("FAIL", name, e.message.split("\n")[0]); });

(async () => {
  const env = await initializeTestEnvironment({ projectId: "demo-test", firestore: { host: "127.0.0.1", port: 8180, rules: fs.readFileSync("firestore.rules", "utf8") } });
  const auth = (uid, email, extra = {}) => env.authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: "password" }, ...extra }).firestore();
  const unauth = () => env.unauthenticatedContext().firestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("teachers").doc("t1").set({ name: "مدرس أول", active: true, subType: "free", subEnd: null, teacherIds: [] });
    await db.collection("teachers").doc("t2").set({ name: "مدرس تاني", active: true, subType: "free", subEnd: null, teacherIds: [] });
    await db.collection("settings").doc("app").set({ currentTerm: 1 });
    const stu = (id) => db.collection("students").doc(id).set({ name: "طالب", email: id + "@x.com", status: "approved", grade: "ج4", teacherIds: ["t1"], parentPhone: "01012345678", parentPin: "111111", authLinked: true });
    await stu("s1"); await stu("s2");
    await db.collection("students").doc("s3").set({ name: "موقوف", email: "s3@x.com", status: "suspended", grade: "ج4", teacherIds: ["t1"], authLinked: true });
  });
  const KEY = "a".repeat(64);
  const child = (sid) => ({ studentId: sid, name: "أحمد", grade: "ج4", updatedAt: 1, stats: {}, points: {}, teachers: [], attendance: [], grades: [], lessonsList: [], homework: [], weak: [] });
  const stu1 = auth("s1", "s1@x.com"), stu2 = auth("s2", "s2@x.com"), stu3 = auth("s3", "s3@x.com"), tea1 = auth("t1", "t1@x.com"), tea2 = auth("t2", "t2@x.com"), anon = unauth();

  // القراءة: أي حد يقدر يقرا تحت مفتاح معروف (الحماية في تخمين المفتاح = الكود)
  await ok("قراءة لقطة طفل من غير دخول", assertSucceeds(anon.collection("parentIndex").doc(KEY).collection("children").doc("s1").get()));
  await ok("قراءة قائمة الأطفال من غير دخول", assertSucceeds(anon.collection("parentIndex").doc(KEY).collection("children").get()));
  await ok("قراءة مستند المفتاح نفسه", assertSucceeds(anon.collection("parentIndex").doc(KEY).get()));
  await ok("list على parentIndex نفسه ممنوعة", assertFails(anon.collection("parentIndex").get()));

  // الكتابة: الطالب بيكتب لقطته هو بس وبالشكل الصح
  await ok("الطالب يكتب لقطته", assertSucceeds(stu1.collection("parentIndex").doc(KEY).collection("children").doc("s1").set(child("s1"))));
  await ok("الأخ التاني يكتب لقطته تحت نفس المفتاح", assertSucceeds(stu2.collection("parentIndex").doc(KEY).collection("children").doc("s2").set(child("s2"))));
  await ok("طالب يكتب لقطة باسم طالب تاني ممنوع", assertFails(stu1.collection("parentIndex").doc(KEY).collection("children").doc("s2").set(child("s1"))));
  await ok("اسم المستند لازم يطابق الطالب", assertFails(stu1.collection("parentIndex").doc(KEY).collection("children").doc("ghost").set(child("s1"))));
  await ok("حقل زيادة ممنوع", assertFails(stu1.collection("parentIndex").doc(KEY).collection("children").doc("s1").set({ ...child("s1"), secret: "x" })));
  await ok("قيم ضخمة فوق الحد ممنوعة", assertFails(stu1.collection("parentIndex").doc(KEY).collection("children").doc("s1").set({ ...child("s1"), grades: Array(51).fill({}) })));
  await ok("طالب موقوف ميكتبش", assertFails(stu3.collection("parentIndex").doc(KEY).collection("children").doc("s3").set(child("s3"))));
  await ok("من غير دخول مفيش كتابة", assertFails(anon.collection("parentIndex").doc(KEY).collection("children").doc("s1").set(child("s1"))));
  await ok("المدرس ميكتبش لقطة طفل", assertFails(tea1.collection("parentIndex").doc(KEY).collection("children").doc("s1").set(child("s1"))));
  await ok("مستند المفتاح نفسه ميتكتبش", assertFails(stu1.collection("parentIndex").doc(KEY).set({ a: 1 })));

  // المسح: الطالب لنفسه، أو المدرس اللي في teacherIds بتاعته
  await ok("المدرس صاحب الطالب يمسح اللقطة", assertSucceeds(tea1.collection("parentIndex").doc(KEY).collection("children").doc("s1").delete()));
  await ok("مدرس غريب ميمسحش", assertFails(tea2.collection("parentIndex").doc(KEY).collection("children").doc("s2").delete()));
  await ok("الطالب يمسح لقطته", assertSucceeds(stu2.collection("parentIndex").doc(KEY).collection("children").doc("s2").delete()));
  await ok("طالب ميمسحش لقطة غيره", assertFails(stu1.collection("parentIndex").doc(KEY).collection("children").doc("s2").delete()));

  // parentPin: الطالب ميقدرش يغيّر كود البوابة بتاعه
  const base = { name: "طالب", email: "s1@x.com", status: "approved", grade: "ج4", teacherIds: ["t1"], parentPhone: "01012345678", parentPin: "111111", authLinked: true };
  await ok("الطالب يحدّث بياناته والكود ثابت", assertSucceeds(stu1.collection("students").doc("s1").set({ ...base, name: "طالب محدث" })));
  await ok("الطالب يغيّر parentPin ممنوع", assertFails(stu1.collection("students").doc("s1").set({ ...base, parentPin: "222222" })));
  await ok("الطالب يمسح parentPin ممنوع", assertFails(stu1.collection("students").doc("s1").update({ parentPin: "" })));
  await ok("المدرس يغيّر parentPin", assertSucceeds(tea1.collection("students").doc("s1").update({ parentPin: "333333" })));

  await env.cleanup();
  console.log(fail ? "FAILED (" + fail + ")" : "parent-portal rules: all " + pass + " pass");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
