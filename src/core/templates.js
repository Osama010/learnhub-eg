/* محرك القوالب: القوالب ملفات .html جوه /src (جنب كل ملف JS) بتتحمّل مرة واحدة قبل ما التطبيق يشتغل،
   وبعدها T("اسم", بيانات) بيرجّع النص (متزامن، فمفيش حاجة في العرض بتبقى async).
   صيغة الملف: سطر  <!-- @@ الاسم | متغير1,متغير2 -->  وبعده جسم القالب، والـ ${...} بتتحسب وقت العرض. */
const ROOT = new URL("../../", import.meta.url);
const sources = new Map();   // اسم القالب -> { args, body }
const compiled = new Map();  // اسم القالب -> دالة
const texts = new Map();     // مسار ملف نصي (css) -> محتواه

async function fetchText(rel) {
  const res = await fetch(new URL(rel, ROOT));
  if (!res.ok) throw new Error("تعذر تحميل " + rel + " (" + res.status + ")");
  return res.text();
}

export function parseTemplates(text) {
  const re = /^<!-- @@ (\S+) \| ([^\n]*?) -->\n/gm;
  const marks = [...text.matchAll(re)];
  marks.forEach((mk, i) => {
    const start = mk.index + mk[0].length;
    const end = i + 1 < marks.length ? marks[i + 1].index - 1 : text.length - 1;
    sources.set(mk[1], { args: mk[2] ? mk[2].split(",") : [], body: text.slice(start, end) });
  });
}

/* النسخة المجمّعة: build.mjs بيلزق كل القوالب + الـ css في ملف واحد (اسمه فيه hash المحتوى)، فبدل ~80 طلب بنعمل طلب واحد.
   من غير بناء (تطوير/اختبارات) بنرجع لتحميل الملفات واحد واحد. */
/* global __TPL_BUNDLE__ */
export async function loadTemplates() {
  if (typeof __TPL_BUNDLE__ !== "undefined") {
    try {
      const res = await fetch(new URL("bundle/" + __TPL_BUNDLE__, ROOT));
      if (res.ok) {
        const { css, tpls } = await res.json();
        texts.set("src/shared/analytics-kit.css", css);
        tpls.forEach(parseTemplates);
        return;
      }
    } catch (_) {}
  }
  const files = await (await fetch(new URL("src/templates.json", ROOT))).json();
  const [css, ...tpls] = await Promise.all([fetchText("src/shared/analytics-kit.css"), ...files.map((f) => fetchText("src/" + f + ".html"))]);
  texts.set("src/shared/analytics-kit.css", css);
  tpls.forEach(parseTemplates);
}

export function getText(path) { return texts.get(path) || ""; }

export function T(name, data) {
  let fn = compiled.get(name);
  if (!fn) {
    const t = sources.get(name);
    if (!t) throw new Error("القالب مش موجود: " + name);
    fn = { args: t.args, run: new Function(...t.args, "return `" + t.body + "`;\n//# sourceURL=template/" + name) };
    compiled.set(name, fn);
  }
  const d = data || {};
  return fn.run(...fn.args.map((a) => d[a]));
}
