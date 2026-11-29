/* اختبار الـ composition root: بيتأكد إن src/main/compose.js (سلسلة إقلاع المتصفح) بتتقيّم من غير ReferenceError.
   كتبناه بعد ما الموقع وقع على لايف بسبب معرّف غلط (hashPinV2) ومحدش من اختبارات الـ Node بيستورد compose.js. */
const path = require("path");
const root = path.resolve(__dirname, "..");
(async () => {
  globalThis.document = globalThis.document || { getElementById: () => null, addEventListener() {}, querySelector: () => null, documentElement: { dataset: {} } };
  globalThis.window = globalThis.window || globalThis;
  globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {} };
  globalThis.firebase = globalThis.firebase || { firestore: { FieldValue: { serverTimestamp: () => 0 } } };
  const assert = require("assert");
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };
  globalThis.ADMIN_EMAIL = "root@x.com";
  const m = await import(root + "/src/main/compose.js");
  ok(m && typeof m.useCases === "object" && m.useCases !== null, "compose.js لازم يصدّر useCases جاهز");
  ok(typeof m.useCases.registerStudent === "function", "useCases فيها الـ use cases الأساسية");
  console.log(`check-compose: ${n} passed`);
  process.exit(0);
})().catch((e) => { console.error("check-compose FAILED:", e.message); process.exit(1); });
