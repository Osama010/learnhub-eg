/* بناء نسخة النشر المجمّعة: esbuild يجمع 130+ موديول في ملف رئيسي + شظايا كسولة (الشاشات لسه بتتحمّل عند الطلب).
   بعدها بنحدّث index.html و sw.js عن طريق gen-registries (وضع التجميع بيتفعّل بوجود bundle/manifest.json).
   الرجوع للنسخة غير المجمّعة: امسح bundle/ وشغّل gen-registries (أو git revert). */
import { build } from "esbuild";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

fs.rmSync(path.join(ROOT, "bundle"), { recursive: true, force: true });

const result = await build({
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

fs.writeFileSync(
  path.join(ROOT, "bundle/manifest.json"),
  JSON.stringify({ builtAt: new Date().toISOString(), entry: "main.js", esbuild: "0.28" }, null, 2) + "\n"
);

const outs = Object.entries(result.metafile.outputs);
const total = outs.reduce((s, [, v]) => s + v.bytes, 0);
console.log(`esbuild: ${outs.length} ملف، ${Math.round(total / 1024)}KB مضغوط`);

execSync("node scripts/gen-registries.js", { cwd: ROOT, stdio: "inherit" });
console.log("build: تم — bundle/ + بوابات + sw.js محدّثين للوضع المجمّع");
