#!/usr/bin/env node
/* مولّد السجلات: بيحدّث الملفات اللي كانت بتتعدّل بالإيد لما حد يضيف شاشة أو ملف:
     1. src/templates.json  = كل ملفات .html تحت src/ (كلها قوالب فيها أسطر <!-- @@ ... -->)
     2. sw.js               = قايمة SHELL (كل ملفات الموقع الثابتة) + بيطلّع رقم CACHE لو القايمة اتغيرت
     3. docs/firestore-rules.txt = نسخة مطابقة من docs/firestore.rules (المصدر الوحيد للقواعد)
   التشغيل من جذر المشروع:
     node scripts/gen-registries.js          يعيد توليد الملفات
     node scripts/gen-registries.js --bump   يرفع رقم الكاش حتى لو القايمة ماتغيرتش (قبل النشر)
     node scripts/gen-registries.js --check  يتحقق بس من غير ما يكتب (بيستخدمه tests/check-registries.js)
   مفيش أي dependencies، node بس. */
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
const CHECK = process.argv.includes("--check");
const FORCE_BUMP = process.argv.includes("--bump");

const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name).replace(/\\/g, "/")]);

/* ---- 1. القوالب: كل .html تحت src/ ---- */
const templates = walk("src").filter((f) => f.endsWith(".html")).map((f) => f.slice(4, -5)).sort();

/* ---- 2. شيل الـ service worker ---- */
/* الفيديوهات مبتتخزنش (الـ fetch handler بيمرّرها للشبكة)، والـ intro بتتحمّل عند الحاجة بس.
   الملفات التقيلة/نادرة الاستخدام (قارئ PDF، صورة المعاينة الاجتماعية، الأيقونة الكبيرة، الصور، الخط الزخرفي)
   كمان مبتتخزنش مسبقًا: بتتحمّل عند أول استخدام والـ fetch handler بيخزنها وقتها (شبكة-أولاً).
   الهدف: تثبيت خفيف يعدّي على الشبكات الضعيفة بدل عاصفة 3+ ميجا بتفشل كاملة لو ملف واحد وقع. */
const SKIP_EXT = /\.(mp4|webm|vtt)$/i;
const SKIP_FILES = new Set(["assets/intro-poster.jpg", "assets/og-image.png", "assets/icon-512.png"]);
const SKIP_DIR = /^(vendor\/pdfjs\/|assets\/photos\/|assets\/fonts\/)/;
/* وضع التجميع: بوجود bundle/manifest.json (نتيجة npm run build) الموديولات المصدرية مابتتخزنش مسبقًا
   (الشظايا المجمعة بديلها)، وtheme-init.js يفضل خارج الحزمة لأنه سكربت head عادي. */
const BUNDLED = fs.existsSync(path.join(ROOT, "bundle/manifest.json"));
/* CSS: في الوضع المجمّع 8 ملفات بتتحمّل كملف واحد (bundle/styles-<hash>.css) من اسمه في manifest.json */
const CSS_FILES = ["src/core/base.css", "src/shared/components.css", "src/shared/topbar.css", "src/shared/brand.css", "src/features/student/student.css", "src/shared/theme.css", "src/features/landing/landing.css", "src/shared/analytics-kit.css"];
const STYLES = BUNDLED ? (JSON.parse(fs.readFileSync(path.join(ROOT, "bundle/manifest.json"), "utf8")).styles || "") : "";
const cssLinks = (pre) => (STYLES ? [`<link rel="stylesheet" href="${pre}bundle/${STYLES}">`] : CSS_FILES.map((f) => `<link rel="stylesheet" href="${pre}${f}">`)).join("\n");
const CSS_RE = (pre) => new RegExp("(?:<link rel=\"stylesheet\" href=\"" + pre.replace(/\./g, "\\.") + "(?:src/[^\"]+\\.css|bundle/styles-[0-9a-f]+\\.css)\">\\n?)+");
function shellList() {
  const out = ["./", "./index.html", "./manifest.webmanifest"];
  for (const d of ["admin", "student", "teacher"]) out.push("./" + d + "/", "./" + d + "/manifest.webmanifest", "./" + d + "/portal.js");
  const dirs = BUNDLED ? ["assets", "bundle", "config", "src", "vendor"] : ["assets", "config", "src", "vendor"];
  for (const dir of dirs)
    for (const f of walk(dir)) {
      if (SKIP_EXT.test(f) || SKIP_FILES.has(f) || SKIP_DIR.test(f)) continue;
      if (BUNDLED && f.startsWith("src/") && f.endsWith(".js") && f !== "src/theme-init.js") continue;
      out.push("./" + f);
    }
  return [...new Set(out)];
}

/* ---- البوابات: قالب واحد بيتولّد منه admin/ student/ teacher/ ----
   القالب هو المصدر الوحيد؛ ملفات البوابات ماتتعدّلش بالإيد. الروابط القديمة (/admin/ إلخ) شغالة زي ما هي،
   والـ manifests بتفضل ملفات ثابتة لكل دور (اسم ولون التطبيق المثبّت). */
const PORTALS = {
  admin: { title: "المستر - إدارة", theme: "#d97706" },
  student: { title: "المستر - طالب", theme: "#0d9488" },
  teacher: { title: "المستر - مدرس", theme: "#3b82f6" },
};
const PORTAL_HTML = (p) => `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${p.title}</title>
<meta name="robots" content="noindex">
<link rel="preconnect" href="https://www.gstatic.com">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;800&display=swap" rel="stylesheet">
<link rel="icon" type="image/svg+xml" href="../assets/logo-icon.svg">
<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="${p.theme}">
<link rel="apple-touch-icon" href="../assets/icon-192.png">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${p.title}">
<script src="portal.js"></script>
<script src="../src/theme-init.js"></script>
${cssLinks("../")}
</head>
<body>
<div id="app"></div>
<script defer src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script>
<script defer src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>
<script defer src="https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js"></script>
<script src="../config/firebase-config.js"></script>
<script type="module" src="../${BUNDLED ? "bundle" : "src"}/main.js"></script>
</body>
</html>
`;
const PORTAL_JS = (role) => `/* بيحدد دور البوابة والمسار الأساسي للمشروع — متولّد بـ scripts/gen-registries.js */
window.T4K_PORTAL="${role}"; window.T4K_BASE="../";
`;
/* ---- كتابة/تحقق ---- */
let diffs = 0;
function apply(rel, next, label) {
  const p = path.join(ROOT, rel);
  const prev = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
  if (prev === next) { console.log("ok: " + label); return; }
  diffs++;
  if (CHECK) { console.log("STALE: " + label); return; }
  fs.writeFileSync(p, next);
  console.log("wrote: " + label);
}

for (const [role, p] of Object.entries(PORTALS)) {
  apply(role + "/index.html", PORTAL_HTML(p), role + "/index.html (متولّد)");
  apply(role + "/portal.js", PORTAL_JS(role), role + "/portal.js (متولّد)");
}

const tplJson = JSON.stringify(templates, null, 1) + "\n";
apply("src/templates.json", tplJson, "src/templates.json (" + templates.length + " قالب)");

// صفحة الهبوط الجذرية: مرجع سكربت الدخول حسب الوضع (مجمّع/مصدري) — سطر واحد idempotent
{
  const p = "index.html";
  let html = fs.readFileSync(path.join(ROOT, p), "utf8");
  const next = BUNDLED
    ? html.replace('<script type="module" src="src/main.js"></script>', '<script type="module" src="bundle/main.js"></script>')
    : html.replace('<script type="module" src="bundle/main.js"></script>', '<script type="module" src="src/main.js"></script>');
  const withCss = next.replace(CSS_RE(""), cssLinks("") + "\n");
  const withPre = withCss.includes('href="https://www.gstatic.com"') ? withCss : withCss.replace('<link rel="preconnect" href="https://fonts.googleapis.com">', '<link rel="preconnect" href="https://www.gstatic.com">\n<link rel="preconnect" href="https://fonts.googleapis.com">');
  apply(p, withPre, "index.html (مرجع " + (BUNDLED ? "bundle" : "src") + "/main.js)");
}

const rulesSrc = fs.readFileSync(path.join(ROOT, "docs/firestore.rules"), "utf8");
apply("docs/firestore-rules.txt", rulesSrc, "docs/firestore-rules.txt (نسخة من firestore.rules)");

/* sw.js: بنستبدل سطر CACHE ومصفوفة SHELL بس، باقي الملف زي ما هو */
const swPath = path.join(ROOT, "sw.js");
const sw = fs.readFileSync(swPath, "utf8");
const shell = shellList();
const curShell = JSON.parse(sw.match(/const SHELL = (\[[\s\S]*?\]);/)[1]);
const sameShell = curShell.length === shell.length && curShell.every((x, i) => x === shell[i]);
const m = sw.match(/const CACHE = "elmoster-v(\d+)";/);
if (!m) { console.error("مش لاقي سطر CACHE في sw.js بالصيغة elmoster-vNN"); process.exit(2); }
const ver = Number(m[1]);
const bump = FORCE_BUMP || !sameShell;
const nextSw = sw
  .replace(/const CACHE = "[^"]+";/, 'const CACHE = "elmoster-v' + (bump ? ver + 1 : ver) + '";')
  .replace(/const SHELL = \[[\s\S]*?\];/, "const SHELL = " + JSON.stringify(shell) + ";");
if (!sameShell && !CHECK) console.log("قايمة SHELL اتغيرت: رفع الكاش لـ v" + (ver + 1));
if (FORCE_BUMP && sameShell && !CHECK) console.log("رفع الكاش لـ v" + (ver + 1) + " (--bump)");
apply("sw.js", nextSw, "sw.js (SHELL: " + shell.length + " ملف، CACHE v" + (bump ? ver + 1 : ver) + ")");

if (CHECK && diffs) { console.error("فيه ملفات متولدة مش محدثة — شغّل: node scripts/gen-registries.js"); process.exit(1); }
console.log(CHECK ? "CHECK OK: كل السجلات محدثة" : "DONE");
