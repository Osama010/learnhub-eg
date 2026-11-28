/* فحص السجلات المتولدة: templates.json و sw.js (SHELL + CACHE) و docs/firestore-rules.txt
   لازم يكونوا مطابقين للي بيطلعه scripts/gen-registries.js. لو الفحص فشل شغّل: node scripts/gen-registries.js
   تشغيل من جذر المشروع: node tests/check-registries.js */
const { execFileSync } = require("child_process");
const path = require("path");
try {
  execFileSync(process.execPath, [path.join(__dirname, "../scripts/gen-registries.js"), "--check"], { cwd: path.join(__dirname, ".."), stdio: "pipe" });
  console.log("REGISTRIES OK: templates.json و sw.js و firestore-rules.txt مطابقين للملفات الفعلية");
} catch (e) {
  console.log(String(e.stdout || "").trim());
  console.log("REGISTRIES FAIL: السجلات مش محدثة — شغّل: node scripts/gen-registries.js");
  process.exit(1);
}
