/* بناء نسخة النشر المجمّعة: esbuild يجمع 130+ موديول في ملف رئيسي + شظايا كسولة (الشاشات لسه بتتحمّل عند الطلب).
   بعدها بنحدّث index.html و sw.js عن طريق gen-registries (وضع التجميع بيتفعّل بوجود bundle/manifest.json).
   الرجوع للنسخة غير المجمّعة: امسح bundle/ وشغّل gen-registries (أو git revert). */
import { build } from "esbuild";
import { execSync } from "node:child_process";
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

fs.rmSync(path.join(ROOT, "bundle"), { recursive: true, force: true });

/* القوالب في ملف واحد: اسمه فيه hash المحتوى عشان نسخة قديمة منه ماتتحمّلش مع كود جديد */
const tplFiles = JSON.parse(fs.readFileSync(path.join(ROOT, "src/templates.json"), "utf8"));
const tplPayload = JSON.stringify({
  css: fs.readFileSync(path.join(ROOT, "src/shared/analytics-kit.css"), "utf8"),
  tpls: tplFiles.map((f) => fs.readFileSync(path.join(ROOT, "src", f + ".html"), "utf8")),
});
const tplName = "templates-" + createHash("sha256").update(tplPayload).digest("hex").slice(0, 10) + ".json";

/* الـ CSS (8 ملفات بالترتيب) في ملف واحد: طلب واحد بدل 8 في رأس الصفحة (render-blocking). مفيش url() ولا @import جواهم */
const CSS_FILES = ["src/core/base.css", "src/shared/components.css", "src/shared/topbar.css", "src/shared/brand.css", "src/features/student/student.css", "src/shared/theme.css", "src/features/landing/landing.css", "src/shared/analytics-kit.css"];
const cssPayload = CSS_FILES.map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n");
const cssName = "styles-" + createHash("sha256").update(cssPayload).digest("hex").slice(0, 10) + ".css";

const result = await build({
  define: { __TPL_BUNDLE__: JSON.stringify(tplName) },
  entryPoints: [path.join(ROOT, "src/main.js")],
  bundle: true,
  format: "esm",
  splitting: true,          // import() الديناميكية تفضل شظايا منفصلة تتحمّل عند الطلب
  minify: true,
  target: "es2022",         // top-level await (src/main.js) مدعوم من كروم/سفاري الحديث
  outdir: path.join(ROOT, "bundle"),
  chunkNames: "chunks/[name]-[hash]",
  metafile: true,
  logLevel: "warning",
});

fs.writeFileSync(path.join(ROOT, "bundle", tplName), tplPayload);
fs.writeFileSync(path.join(ROOT, "bundle", cssName), cssPayload);
fs.writeFileSync(
  path.join(ROOT, "bundle/manifest.json"),
  JSON.stringify({ builtAt: new Date().toISOString(), entry: "main.js", styles: cssName, esbuild: "0.28" }, null, 2) + "\n"
);

const outs = Object.entries(result.metafile.outputs);
const total = outs.reduce((s, [, v]) => s + v.bytes, 0);
console.log(`esbuild: ${outs.length} ملف، ${Math.round(total / 1024)}KB مضغوط`);

execSync("node scripts/gen-registries.js", { cwd: ROOT, stdio: "inherit" });
console.log("build: تم — bundle/ + بوابات + sw.js محدّثين للوضع المجمّع");
