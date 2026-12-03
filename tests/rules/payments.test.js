/* اختبارات قواعد مدفوعات الشهرية (paymentSettings + payments + paymentLogs). التشغيل: انسخ docs/firestore.rules جنب الملف وشغّل المحاكي. */
const fs = require("fs");
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
let pass = 0, fail = 0;
const ok = (name, p) => p.then(() => { pass++; console.log("PASS", name); }, (e) => { fail++; console.log("FAIL", name, e.message.split("\n")[0]); });

(async () => {
  const env = await initializeTestEnvironment({ projectId: "demo-test", firestore: { host: "127.0.0.1", port: 8180, rules: fs.readFileSync("firestore.rules", "utf8") } });
  const auth = (uid, email) => env.authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: "password" } }).firestore();
  const unauth = () => env.unauthenticatedContext().firestore();
  const { serverTimestamp } = require("firebase/firestore");
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("teachers").doc("t1").set({ name: "مدرس أول", active: true, subType: "free", subEnd: null });
    await db.collection("teachers").doc("t2").set({ name: "مدرس تاني", active: true, subType: "free", subEnd: null });
    await db.collection("students").doc("s1").set({ name: "سارة", email: "s1@x.com", status: "approved", grade: "ج4", teacherIds: ["t1"], authLinked: true });
    await db.collection("students").doc("s2").set({ name: "مريم", email: "s2@x.com", status: "approved", grade: "ج4", teacherIds: ["t1"], authLinked: true });
  });
  const stu1 = auth("s1", "s1@x.com"), tea1 = auth("t1", "t1@x.com"), tea2 = auth("t2", "t2@x.com"), anon = unauth();
  const item = (over = {}) => ({
    studentId: "s1", studentName: "سارة", grade: "ج4", month: "2026-12", paid: 300,
    paidAt: "2026-12-03", note: "", createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...over,
  });
  const items = (db, tid) => db.collection("payments").doc(tid).collection("items");
  const logs = (db, tid) => db.collection("paymentLogs").doc(tid).collection("items");

  // الإعدادات: المدرس نفسه يقرا ويكتب، الطالب بتاعه يقرا بس
  await ok("المدرس يكتب إعداداته", assertSucceeds(tea1.collection("paymentSettings").doc("t1").set({ grades: { "ج4": { amount: 300 } } })));
  await ok("المدرس يقرا إعداداته", assertSucceeds(tea1.collection("paymentSettings").doc("t1").get()));
  await ok("طالب المدرس يقرا الإعدادات", assertSucceeds(stu1.collection("paymentSettings").doc("t1").get()));
  await ok("مدرس تاني ميقراش ولا يكتب إعدادات غيره", assertFails(tea2.collection("paymentSettings").doc("t1").get()));
  await ok("الطالب ميكتبش إعدادات", assertFails(stu1.collection("paymentSettings").doc("t1").set({ grades: {} })));
  await ok("من غير دخول مفيش إعدادات", assertFails(anon.collection("paymentSettings").doc("t1").get()));

  // تسجيل دفع: المدرس لطالبه بالشكل الصح
  await ok("المدرس يسجّل دفع لطالبه", assertSucceeds(items(tea1, "t1").doc("s1_2026-12").set(item())));
  await ok("id لازم يكون طالب_شهر", assertFails(items(tea1, "t1").doc("WRONG").set(item())));
  await ok("شهر بصيغة غلط مرفوض", assertFails(items(tea1, "t1").doc("s1_2026-13x").set(item({ month: "2026-13x" }))));
  await ok("مبلغ سالب مرفوض", assertFails(items(tea1, "t1").doc("s1_2026-11").set(item({ month: "2026-11", paid: -50 }))));
  await ok("مبلغ ضخم مرفوض", assertFails(items(tea1, "t1").doc("s1_2026-11").set(item({ month: "2026-11", paid: 1000001 }))));
  await ok("حقل زيادة مرفوض", assertFails(items(tea1, "t1").doc("s1_2026-11").set(item({ month: "2026-11", secret: "x" }))));
  await ok("دفع لطالب مش بتاعه مرفوض", assertFails(items(tea1, "t1").doc("s9_2026-12").set(item({ studentId: "s9" }))));
  await ok("مدرس تاني ميسجلش عند مدرس", assertFails(items(tea2, "t1").doc("s1_2026-11").set(item({ month: "2026-11" }))));
  await ok("الطالب ميسجلش دفع", assertFails(items(stu1, "t1").doc("s1_2026-11").set(item({ month: "2026-11" }))));
  await ok("من غير دخول مفيش تسجيل", assertFails(items(anon, "t1").doc("s1_2026-11").set(item({ month: "2026-11" }))));

  // تعديل: حقول محدودة بس
  await ok("المدرس يعدّل المبلغ", assertSucceeds(items(tea1, "t1").doc("s1_2026-12").update({ paid: 450, updatedAt: serverTimestamp() })));
  await ok("تعديل الطالب نفسه مرفوض", assertFails(items(tea1, "t1").doc("s1_2026-12").update({ studentId: "s2", updatedAt: serverTimestamp() })));
  await ok("تعديل الشهر مرفوض", assertFails(items(tea1, "t1").doc("s1_2026-12").update({ month: "2026-11", updatedAt: serverTimestamp() })));

  // القراءة: المدرس يقرا كله، الطالب يقرا بتاعه بس
  await ok("المدرس يقرا دفعاته", assertSucceeds(items(tea1, "t1").get()));
  await ok("الطالب يقرا دفعه", assertSucceeds(items(stu1, "t1").doc("s1_2026-12").get()));
  await ok("الطالب يقرا قائمة دفعاته بفلتر", assertSucceeds(items(stu1, "t1").where("studentId", "==", "s1").get()));
  await ok("الطالب ميقراش دفع غيره", assertFails(items(stu1, "t1").where("studentId", "==", "s2").get()));
  await ok("مدرس تاني ميقراش", assertFails(items(tea2, "t1").get()));
  await ok("المسح من المدرس بس", assertSucceeds(items(tea1, "t1").doc("s1_2026-12").delete()));
  await ok("الطالب ميمسحش", assertFails(items(stu1, "t1").doc("s1_2026-12").delete()));

  // سجل التعديلات: إضافة بس، قفل تعديل ومسح
  const log = { action: "record", studentId: "s1", studentName: "سارة", month: "2026-12", text: "سجّل دفع", at: serverTimestamp() };
  await ok("المدرس يضيف سطر سجل", assertSucceeds(logs(tea1, "t1").add(log)));
  const ref = await logs(tea1, "t1").add(log).catch(() => null);
  await ok("المدرس يقرا السجل", assertSucceeds(logs(tea1, "t1").get()));
  await ok("السجل ميتعدّلش", assertFails(logs(tea1, "t1").doc(ref && ref.id).update({ text: "غلط" })));
  await ok("السجل ميتمسحش", assertFails(logs(tea1, "t1").doc(ref && ref.id).delete()));
  await ok("الطالب ميقراش سجل المدرس", assertFails(logs(stu1, "t1").get()));
  await ok("مدرس تاني ميضيفش في سجل غيره", assertFails(logs(tea2, "t1").add(log)));
  await ok("سطر ناقص حقول مرفوض", assertFails(logs(tea1, "t1").add({ action: "record" })));

  console.log(pass + " ناجح / " + fail + " فاشل");
  await env.cleanup();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("crash:", e.message); process.exit(1); });
