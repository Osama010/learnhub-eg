import { PORTAL } from "../core/session.js";
import { esc } from "../core/utils.js";

/* ---------- البحث السريع (19) ----------
   بحث واحد في الشريط العلوي لكل بوابة: طالب/مدرس/أدمن.
   النطاق بيتبع الشاشة المفتوحة: في «طلابي» بيدور في الطلاب بس، في «دروسي»
   في الدروس بس، في شاشة الكويزات في الكويزات والامتحانات بس، وهكذا.
   بيشتغل على البيانات المحمّلة بالفعل في الشاشة (ومش بيعمل قراءة جديدة
   إلا أول مرة لو البيانات لسه ما اتحملتش)، والنتيجة بتفتح الشاشة على طول. */
const MAX = 8;
let items = [];
let loading = false;
let loaded = false;
let teacherLessonsMod = null;

const norm = (s) => String(s == null ? "" : s).toLowerCase()
  .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
  .replace(/[ً-ْ]/g, "").replace(/\s+/g, " ").trim();

function push(arr, it) { if (it && it.label) arr.push(it); }

/* نطاق البحث حسب الشاشة الحالية: kinds=null يعني بحث عام في كل الأنواع */
function scopeNow() {
  const h = location.hash || "";
  if (PORTAL === "teacher") {
    if (h.startsWith("#/teacher/lessons")) {
      const tab = (teacherLessonsMod && teacherLessonsMod.lessonsState && teacherLessonsMod.lessonsState.innerTab) || "lessons";
      if (tab === "quizexams") return { kinds: ["quiz", "exam"], placeholder: "ابحث عن كويز أو امتحان…", noun: "كويز أو امتحان" };
      return { kinds: ["lesson"], placeholder: "ابحث عن درس…", noun: "درس" };
    }
    if (h === "#/teacher" || h === "" || h === "#/" || h === "#/teacher/students") return { kinds: ["student"], placeholder: "ابحث عن طالب…", noun: "طالب" };
    return { kinds: null, none: true, placeholder: "", noun: "" };
  }
  if (PORTAL === "student") {
    if (h === "#/student" || h === "" || h === "#/") return { kinds: null, none: true, placeholder: "", noun: "" };
    if (h.startsWith("#/student/lessons")) return { kinds: ["lesson"], placeholder: "ابحث عن درس…", noun: "درس" };
    if (h === "#/student/quizexams" || h === "#/student/upcoming") return { kinds: ["quiz", "exam"], placeholder: "ابحث عن كويز أو امتحان…", noun: "كويز أو امتحان" };
    return { kinds: null, none: true, placeholder: "", noun: "" };
  }
  if (PORTAL === "admin") {
    if (h === "#/admin/teachers") return { kinds: ["teacher"], placeholder: "ابحث عن مدرس…", noun: "مدرس" };
    if (h === "#/admin/students") return { kinds: ["student"], placeholder: "ابحث بالاسم أو الإيميل…", noun: "طالب", table: true };
    if (h === "#/admin/subjects") return { kinds: ["subject"], placeholder: "ابحث عن مادة…", noun: "مادة" };
    return { kinds: null, placeholder: "ابحث عن مدرس، طالب، مادة…", noun: "" };
  }
  return { kinds: null, placeholder: "ابحث…", noun: "" };
}

function applyPlaceholder() {
  const ph = scopeNow().placeholder;
  const inp = document.getElementById("qs-in");
  if (inp) inp.placeholder = ph;
  const inl = document.getElementById("qs-inline-in");
  if (inl) inl.placeholder = ph;
}

/* صندوق البحث داخل الشاشة: بيتزرع قبل #app مباشرة عشان يعيش مع إعادة رندر الشاشة */
function inlineBox() {
  let box = document.getElementById("qs-inline");
  if (box) return box;
  const app = document.getElementById("app");
  if (!app || !app.parentNode) return null;
  box = document.createElement("div");
  box.id = "qs-inline";
  box.className = "qs-inline";
  box.style.display = "none";
  box.innerHTML = `<div class="qsi-wrap"><span class="qsi-ic">🔍</span><input id="qs-inline-in" type="search" autocomplete="off" aria-label="بحث في الشاشة"><div class="qs-panel" id="qs-inline-panel" style="display:none;"></div></div>`;
  app.parentNode.insertBefore(box, app);
  wireInput(document.getElementById("qs-inline-in"), document.getElementById("qs-inline-panel"));
  return box;
}

/* الشاشات اللي ليها نطاق طبيعي: البحث جوه الشاشة والشريط العلوي بيختفي.
   الشاشات العامة (تحليل، نظرة عامة…): بحث الشريط العلوي العام هو الموجود. */
function syncPlacement() {
  const sc = scopeNow();
  const scoped = !!sc.kinds;
  const top = document.getElementById("qs");
  if (top) top.style.display = (scoped || sc.none) ? "none" : "";
  const box = inlineBox();
  if (box) box.style.display = scoped ? "" : "none";
  applyPlaceholder();
}

async function buildItems() {
  const out = [];
  if (PORTAL === "teacher") {
    const d = await import("../features/teacher/dashboard.js");
    const ls = await import("../features/teacher/lessons.js");
    teacherLessonsMod = ls;
    if (!d.teacherCache) { try { await d.teacherLoad(); } catch (_) {} }
    if (!ls.lessonsState.lessons || !ls.lessonsState.lessons.length) { try { await d.teacherLoadLessons(); } catch (_) {} }
    (d.teacherCache || []).forEach((s) => push(out, {
      kind: "student", icon: "👤", label: s.name || "طالب", sub: "طالب" + (s.grade ? " · " + s.grade : ""),
      hash: "#/teacher/preport/" + encodeURIComponent(s.id),
    }));
    (ls.lessonsState.lessons || []).forEach((l) => push(out, {
      kind: "lesson", icon: "📚", label: l.title, sub: "درس" + (l.unit ? " · وحدة " + l.unit : ""),
      hash: "#/teacher/lesson/" + encodeURIComponent(l.id),
    }));
    (ls.lessonsState.quizzes || []).forEach((q) => push(out, {
      kind: "quiz", icon: "📝", label: q.title, sub: "كويز" + (q.subject ? " · " + q.subject : ""), hash: "#/teacher/lessons",
    }));
    (ls.lessonsState.exams || []).forEach((e) => push(out, {
      kind: "exam", icon: "🧪", label: e.title, sub: "امتحان" + (e.subject ? " · " + e.subject : ""), hash: "#/teacher/lessons",
    }));
  } else if (PORTAL === "student") {
    const sh = await import("../features/student/shell.js");
    const d = sh.studentData;
    if (!d.lessons || !d.lessons.length) { try { await sh.studentLoadAll(); } catch (_) {} }
    (d.lessons || []).forEach((l) => push(out, {
      kind: "lesson", icon: "📚", label: l.title, sub: "درس" + (l.subject ? " · " + l.subject : ""),
      hash: "#/student/lesson/" + encodeURIComponent(l.id),
    }));
    (d.quizzes || []).forEach((q) => push(out, {
      kind: "quiz", icon: "📝", label: q.title, sub: "كويز" + (q.subject ? " · " + q.subject : ""),
      hash: "#/student/quiz/" + encodeURIComponent(q.id),
    }));
    (d.exams || []).forEach((e) => push(out, {
      kind: "exam", icon: "🧪", label: e.title, sub: "امتحان" + (e.subject ? " · " + e.subject : ""),
      hash: "#/student/exam/" + encodeURIComponent(e.id),
    }));
  } else if (PORTAL === "admin") {
    const sh = await import("../features/admin/shell.js");
    ((sh.adminCache && sh.adminCache.teachers) || []).forEach((t) => push(out, {
      kind: "teacher", icon: "👨‍🏫", label: t.name || "مدرس", sub: "مدرس" + (t.subject ? " · " + t.subject : ""), hash: "#/admin/teachers",
    }));
    ((sh.adminCache && sh.adminCache.students) || []).forEach((s) => push(out, {
      kind: "student", icon: "👤", label: s.name || "طالب", sub: "طالب" + (s.grade ? " · " + s.grade : ""), hash: "#/admin/students",
    }));
    ((sh.adminCache && sh.adminCache.subjects) || []).forEach((su) => push(out, {
      kind: "subject", icon: "📚", label: su.name || "مادة", sub: "مادة" + (su.stage ? " · " + su.stage : ""), hash: "#/admin/subjects",
    }));
  }
  return out;
}

async function ensure() {
  if (loaded || loading) return;
  loading = true;
  try { items = await buildItems(); loaded = true; } catch (_) {}
  loading = false;
}

function resultsFor(q) {
  const nq = norm(q);
  if (nq.length < 2) return [];
  const kinds = scopeNow().kinds;
  const out = [];
  for (const it of items) {
    if (kinds && !kinds.includes(it.kind)) continue;
    if (norm(it.label + " " + (it.sub || "")).includes(nq)) out.push(it);
    if (out.length >= MAX) break;
  }
  return out;
}

function drawPanel(panel, q) {
  if (!panel) return;
  if (!q || norm(q).length < 2) { panel.style.display = "none"; panel.innerHTML = ""; return; }
  const sc = scopeNow();
  const res = resultsFor(q);
  panel.style.display = "block";
  if (!res.length) {
    const none = sc.noun ? ("مفيش " + sc.noun + " باسم «" + esc(q) + "»") : ("مفيش نتيجة لـ «" + esc(q) + "»");
    panel.innerHTML = `<div class="qs-empty">${loading ? "بندور…" : none}</div>`;
    return;
  }
  panel.innerHTML = res.map((it, i) => `<button type="button" class="qs-item" data-qsi="${i}">
    <span class="qs-ic">${it.icon || "•"}</span>
    <span class="qs-tx"><b>${esc(it.label)}</b><span>${esc(it.sub || "")}</span></span>
  </button>`).join("");
  panel.querySelectorAll("[data-qsi]").forEach((b) => {
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => { go(res[Number(b.dataset.qsi)]); };
  });
}

function go(it) {
  if (!it) return;
  close();
  location.hash = it.hash;
}

function closePair(panelId, inpId) {
  const panel = document.getElementById(panelId);
  const inp = document.getElementById(inpId);
  if (panel) { panel.style.display = "none"; panel.innerHTML = ""; }
  if (inp) { inp.value = ""; inp.blur(); }
}

function close() {
  closePair("qs-panel", "qs-in");
  closePair("qs-inline-panel", "qs-inline-in");
  const box = document.getElementById("qs");
  if (box) box.classList.remove("qs-open");
}

/* شاشة الطلاب في لوحة الأدمن: الصندوق بيفلتر جدول الطلاب نفسه بدل ما يفتح لوحة نتايج،
   عشان يبقى بحث واحد بس في الشاشة (الصندوق القديم «بحث بالاسم» اتشال). */
let tableHandler = null;
export function setInlineTableHandler(fn) { tableHandler = fn || null; }
function tableMode() { return !!(scopeNow() && scopeNow().table); }

/* توصيلة واحدة لأي زوج (حقل + لوحة نتائج): الشريط العلوي أو داخل الشاشة */
function wireInput(inp, panel) {
  if (!inp || !panel) return;
  const box = document.getElementById("qs");
  inp.onfocus = () => { applyPlaceholder(); if (box && inp.id === "qs-in") box.classList.add("qs-open"); ensure(); };
  inp.oninput = () => {
    if (inp.id === "qs-inline-in" && tableHandler && tableMode()) {
      panel.style.display = "none"; panel.innerHTML = "";
      tableHandler(inp.value);
      return;
    }
    drawPanel(panel, inp.value); ensure().then(() => drawPanel(panel, inp.value));
  };
  inp.onkeydown = (e) => {
    if (e.key === "Escape") { close(); return; }
    if (e.key === "Enter") { if (inp.id === "qs-inline-in" && tableHandler && tableMode()) return; const r = resultsFor(inp.value); if (r.length) go(r[0]); }
  };
}

export function mountQuickSearch() {
  const box = document.getElementById("qs");
  const inp = document.getElementById("qs-in");
  const panel = document.getElementById("qs-panel");
  const btn = document.querySelector("[data-qsopen]");
  if (!box || !inp || !panel) return;
  syncPlacement();
  const focusIn = () => { applyPlaceholder(); box.classList.add("qs-open"); inp.focus(); ensure(); };
  if (btn) btn.onclick = (e) => { e.stopPropagation(); focusIn(); };
  wireInput(inp, panel);
  if (!window.__qsOutBound) {
    window.__qsOutBound = true;
    document.addEventListener("click", (e) => {
      if (e && e.target && e.target.closest && e.target.closest("#qs")) return;
      const p = document.getElementById("qs-panel");
      if (p && p.style.display !== "none") { p.style.display = "none"; p.innerHTML = ""; }
      /* تبويبات دروس/كويزات جوه شاشة واحدة: حدّث نطاق البحث بعد التبديل */
      if (e && e.target && e.target.closest && e.target.closest("#it-lessons,#it-quizexams")) {
        setTimeout(() => { applyPlaceholder(); }, 0);
      }
    });
    window.addEventListener("hashchange", () => { close(); syncPlacement(); });
  }
}

/* يترجع من أي بوابة بعد تحميل بياناتها عشان البحث يبقى فوري */
export function refreshQuickSearch() { loaded = false; items = []; }
