/* اختبار الحوارات المركزية: يمنع رجوع alert/confirm/prompt الأصلية للكود.
   كل التأكيدات والتحذيرات لازم تعدّي على confirmDialog/alertDialog من shared/toast.js
   عشان تظهر في كارت في نص الشاشة بدل نوافذ المتصفح اللي بتظهر فوق. */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
const SRC = path.join(root, "src");

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name.endsWith(".js")) yield p;
  }
}

// native call = alert( / confirm( / prompt( مش مسبوقة بحرف أو نقطة (يعني مش alertDialog ولا window.alert موثّقة)
const NATIVE = /(?<![\w.])(alert|confirm|prompt)\s*\(/;

const bad = [];
for (const f of walk(SRC)) {
  const lines = fs.readFileSync(f, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (NATIVE.test(line)) bad.push(`${path.relative(root, f)}:${i + 1}: ${line.trim().slice(0, 100)}`);
  });
}

if (bad.length) {
  console.error("check-centered-dialogs FAILED: native alert/confirm/prompt في:");
  bad.forEach((b) => console.error("  " + b));
  process.exit(1);
}
console.log("check-centered-dialogs: مفيش أي alert/confirm/prompt أصلية في src — كل الحوارات مركزية ✅");
