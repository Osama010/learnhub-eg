import { app, esc } from "../../core/utils.js";
import { closing } from "../../shared/common.js";
import { themeCycle, themeIcon } from "../../shared/theme.js";
import { LOGO_FULL_SVG } from "../../shared/topbar.js";
import { pwaCanPrompt, pwaIsIOS, pwaIsStandalone, pwaPrompt } from "../../shared/pwa.js";
import { sha256Hex } from "../../shared/hash.js";
import { showToast } from "../../shared/toast.js";
import { listPortalChildren } from "../../main/data.js";
import { dayLabel } from "../../domain/attendance.js";
import { normalizeEgPhone } from "../../domain/student.js";
import { westDigits } from "../../domain/i18n.js";
import { PIN_RE, portalEntryView, portalFilter, portalKeyMaterial, portalLock, portalLockClear, portalLockFail, portalShareText, portalTabsOf } from "../../domain/parent-portal.js";

/* ---------- بوابة ولي الأمر (#/ahal): دخول برقم التليفون + كود البوابة، قائمة أولاد، تقرير شامل للقراءة بس ----------
   مفيش حساب ولا SMS: المفتاح = هاش(رقم:كود) والكود بيحدده المدرس وبيوصل في رسالة الواتساب.
   «افتكرني» وحد المحاولات الغلط (5 ثم 5 دقايق) محليين على الجهاز بس. */
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (_) {} };
const CRED_K = "t4kAhalCred", LOCK_K = "t4kAhalLock";
const loadLock = () => { try { return JSON.parse(lsGet(LOCK_K)) || { tries: 0, until: 0 }; } catch (_) { return { tries: 0, until: 0 }; } };

let kids = []; // تقارير الأولاد بعد الدخول (portalEntryView)
let curKid = null, curTab = "all";

const themeBtn = () => '<button type="button" class="themebtn u-posifixed-top14px-left14px-zind60 no-print" data-themebtn title="الوضع: تلقائي ← نهاري ← ليلي">' + themeIcon() + "</button>";
const bindTheme = () => { try { document.querySelectorAll("[data-themebtn]").forEach((b) => b.onclick = () => themeCycle()); } catch (_) {} };
const fmtAt = (ms) => { if (!ms) return ""; const d = new Date(ms); return d.getDate() + "/" + (d.getMonth() + 1) + "/" + d.getFullYear(); };
const tName = (k, tid) => { const t = (k.teachers || []).find((x) => x.id === tid); return t ? "أ/ " + t.name + (t.subject ? " · " + t.subject : "") : ""; };

const HW_LABEL = { todo: "مطلوب", late: "متأخر — لسه ماتسلّمش", submitted: "اتسلّم · مستني التصحيح", graded: "متصحّح" };

/* ---------- شاشة 1: الدخول ---------- */
function loginHtml(err) {
  const cred = (() => { try { return JSON.parse(lsGet(CRED_K)) || null; } catch (_) { return null; } })();
  const lk = portalLock(loadLock(), Date.now());
  return '<div class="loginwrap">' + themeBtn()
    + '<div class="hero">' + LOGO_FULL_SVG + "</div>"
    + '<div class="card center u-mw520px-m14pxauto0"><h2>👨‍👧‍👦 بوابة ولي الأمر</h2>'
    + '<p class="muted">اكتب رقم تليفونك + كود البوابة وهتلاقي تقارير أولادك في مكان واحد.</p>'
    + '<input class="inp" id="pp-phone" dir="ltr" inputmode="tel" maxlength="11" placeholder="01xxxxxxxxx" value="' + esc(cred ? cred.phone : "") + '" style="text-align:center;margin-top:8px;">'
    + '<input class="inp" id="pp-pin" dir="ltr" inputmode="numeric" maxlength="10" placeholder="كود البوابة (10 أرقام)" value="' + esc(cred ? cred.pin : "") + '" style="text-align:center;margin-top:8px;">'
    + '<div class="muted u-fs125px" style="margin-top:6px;">الكود 10 أرقام بيوصلك في رسالة الواتساب من المدرس مع لينك البوابة. <b>اطلبه من المدرس لو مش معاك.</b></div>'
    + '<label class="btnrow u-justcenter-mt12px" style="gap:6px;font-size:14px;"><input type="checkbox" id="pp-remember" checked> افتكرني على الجهاز ده</label>'
    + '<div class="btnrow u-justcenter-mt12px"><button type="button" class="btn" id="pp-go"' + (lk.locked ? " disabled" : "") + ">شوف أولادي 👨‍👧‍👦</button></div>"
    + (lk.locked ? '<div class="msg bad">محاولات غلط كتير. استنى ' + lk.waitMin + " دقيقة وجرّب تاني.</div>" : "")
    + '<div class="msg ' + (err ? "bad" : "") + '" id="pp-msg">' + esc(err || "") + "</div>"
    + '<div class="muted u-fs125px" style="margin-top:10px;">من غير تسجيل ولا تحميل تطبيق. لو الرقم أو الكود غلط هنقولك بهدوء من غير تفاصيل.<br>🔒 5 محاولات غلط = استنى 5 دقايق (على جهازك بس).</div>'
    + "</div>" + closing() + "</div>";
}

function drawLogin(err) {
  app.innerHTML = loginHtml(err);
  bindTheme();
  document.title = "بوابة ولي الأمر | المستر";
  const go = document.getElementById("pp-go");
  go.onclick = async () => {
    const phone = normalizeEgPhone(westDigits(document.getElementById("pp-phone").value.trim()));
    const pin = westDigits(document.getElementById("pp-pin").value.trim());
    const remember = document.getElementById("pp-remember").checked;
    if (!phone) { drawLogin("اكتب رقم تليفون مصري صح (11 رقم يبدأ بـ 01)."); return; }
    if (!PIN_RE.test(pin)) { drawLogin("اكتب كود البوابة: 10 أرقام."); return; }
    const lk = portalLock(loadLock(), Date.now());
    if (lk.locked) { drawLogin(""); return; }
    go.disabled = true; go.textContent = "بنحمّل...";
    try {
      const key = await sha256Hex(portalKeyMaterial(phone, pin));
      const docs = await listPortalChildren(key);
      const list = (docs || []).map(portalEntryView).filter(Boolean);
      if (!list.length) throw new Error("bad-cred");
      lsSet(LOCK_K, JSON.stringify(portalLockClear));
      if (remember) lsSet(CRED_K, JSON.stringify({ phone, pin })); else lsSet(CRED_K, null);
      kids = list;
      if (kids.length === 1) { curKid = kids[0]; curTab = "all"; drawReport(); } else drawKids();
    } catch (e) {
      const after = portalLockFail(loadLock(), Date.now());
      lsSet(LOCK_K, JSON.stringify(after));
      const lk2 = portalLock(after, Date.now());
      drawLogin(lk2.locked ? "" : "الرقم أو الكود غلط، أو لسه مفيش تقرير اتنشر. راجع المدرس." + (lk2.tries ? " (" + (5 - lk2.tries) + " محاولات فاضلة)" : ""));
    }
    window.scrollTo(0, 0);
  };
  document.getElementById("pp-pin").addEventListener("keydown", (e) => { if (e.key === "Enter") go.click(); });
}

/* ---------- شاشة 2: الأولاد ---------- */
function drawKids() {
  const card = (k, i) => {
    const s = k.stats;
    return '<div class="card" style="text-align:right;">'
      + '<div class="btnrow" style="justify-content:space-between;"><b style="font-size:17px;">' + esc(k.name) + '</b><span class="muted u-fs125px">' + esc(k.grade) + "</span></div>"
      + '<div class="muted u-fs125px" style="margin-top:4px;">متوسط: <b style="color:var(--primary-dark);">' + (s.avg == null ? "-" : s.avg + "%") + "</b> · سلسلة: <b>" + s.streak + " يوم" + (s.streak >= 3 ? " 🔥" : "") + "</b> · " + (s.activeToday ? "ذاكر النهارده ✅" : "لسه ماذاكرش النهارده") + "</div>"
      + '<div class="btnrow u-justcenter-mt12px"><button type="button" class="btn sm" data-kid="' + i + '">شوف التقرير الكامل 📄</button></div></div>';
  };
  app.innerHTML = '<div class="loginwrap">' + themeBtn()
    + '<div class="hero">' + LOGO_FULL_SVG + "</div>"
    + '<div style="max-width:560px;margin:0 auto;padding:16px;"><h2 class="center">أهلاً بيك 👋</h2>'
    + '<p class="muted center">لقينا ' + kids.length + " أولاد على الرقم ده — اختار اللي عايز تشوف تقريره:</p>"
    + kids.map(card).join("")
    + installHint()
    + '<div class="btnrow u-justcenter-mt12px"><button type="button" class="btn ghost sm" id="pp-out">خروج</button></div>'
    + "</div>" + closing() + "</div>";
  bindTheme();
  document.querySelectorAll("[data-kid]").forEach((b) => b.onclick = () => { curKid = kids[Number(b.dataset.kid)]; curTab = "all"; drawReport(); });
  document.getElementById("pp-out").onclick = () => { lsSet(CRED_K, null); kids = []; drawLogin(""); };
  bindInstall();
  window.scrollTo(0, 0);
}

/* ---------- شاشة 3: التقرير الشامل ---------- */
const pill = (txt, kind) => '<span class="msg" style="display:inline-block;padding:2px 10px;margin:0;font-size:12px;' + (kind === "ok" ? "background:#0f766e1a;color:#0f766e;" : kind === "bad" ? "background:#b91c1c1a;color:#b91c1c;" : kind === "mid" ? "background:#b079161a;color:#b07916;" : "background:#0001;color:var(--muted,#5c6b70);") + 'border-radius:99px;">' + txt + "</span>";
const row = (right, left) => '<div class="btnrow" style="justify-content:space-between;border-top:1px solid var(--line);padding:6px 0;">' + right + left + "</div>";
const secCard = (title, inner, countTxt) => inner ? '<div class="card"><h2 class="u-fs18px-mt0">' + title + (countTxt ? ' <span class="muted u-fs125px">' + countTxt + "</span>" : "") + "</h2>" + inner + "</div>" : "";

function reportSections(k) {
  const t = curTab, tag = (tid) => { const n = tName(k, tid); return n ? ' <span class="muted u-fs12px">· ' + esc(n) + "</span>" : ""; };
  const att = portalFilter(k.attendance, t);
  const attOk = att.filter((a) => a.status === "p").length;
  const attHtml = att.length
    ? att.slice(0, 12).map((a) => row("<span>" + esc(dayLabel(a.date) || a.date) + (a.group ? ' <span class="muted u-fs12px">· ' + esc(a.group) + "</span>" : "") + tag(a.teacherId) + "</span>", a.status === "p" ? pill("✓ حاضر", "ok") : pill("✗ غائب", "bad"))).join("")
    : '<p class="muted">مفيش حضور مسجل.</p>';
  const gr = portalFilter(k.grades, t);
  const grHtml = gr.length
    ? gr.map((g) => row("<span>" + esc(g.title) + ' <span class="muted u-fs12px">' + esc(g.kind) + " · " + esc(g.day) + "</span>" + tag(g.teacherId) + "</span>", "<b>" + g.score + "/" + g.total + " · " + g.pct + "%</b>")).join("")
    : '<p class="muted">لسه مفيش نتايج.</p>';
  const ls = portalFilter(k.lessonsList, t);
  const lsHtml = ls.length
    ? ls.map((l) => row("<span>" + (l.watched ? "✅ " : "⏳ ") + esc(l.title) + tag(l.teacherId) + "</span>", l.watched ? "" : pill("لسه", "mid"))).join("")
    : '<p class="muted">مفيش دروس متاحة.</p>';
  const hw = portalFilter(k.homework, t);
  const hwHtml = hw.length
    ? hw.map((h) => row("<span>" + esc(h.title) + tag(h.teacherId) + "</span>", h.state === "graded" ? pill("متصحّح · " + h.grade + "/" + h.maxGrade, "ok") : pill(HW_LABEL[h.state] || "مطلوب", h.state === "late" ? "bad" : h.state === "submitted" ? "gray" : "mid"))).join("")
    : '<p class="muted">مفيش واجبات.</p>';
  const weak = portalFilter(k.weak, t);
  const weakHtml = weak.length
    ? weak.map((w) => row("<span>" + esc(w.label) + tag(w.teacherId) + "</span>", '<b style="color:#b91c1c;">' + w.pct + "%</b>")).join("")
    : '<p class="muted">مفيش نقاط ضعف واضحة — ماشي كويس 👌</p>';
  const pts = k.points;
  const ptsHtml = '<div class="btnrow" style="flex-wrap:wrap;gap:6px;">'
    + (pts.badges.length ? pts.badges.map((b) => pill(esc(b.icon + " " + b.name), "ok")).join("") : '<span class="muted">لسه مفيش أوسمة</span>') + "</div>"
    + row("<span>إجمالي النقاط</span>", "<b>" + pts.pts + " نقطة</b>")
    + (pts.level ? row("<span>المستوى الحالي</span>", "<b>" + esc(pts.level) + (pts.levelPct ? " — " + pts.levelPct + "% للي بعده" : "") + "</b>") : "");
  return { att, attOk, attHtml, gr, grHtml, ls, lsHtml, hw, hwHtml, weakHtml, ptsHtml };
}

function drawReport() {
  const k = curKid; if (!k) return drawLogin("");
  const s = k.stats;
  const tabs = portalTabsOf(k);
  const R = reportSections(k);
  const stat = (n, l) => '<div><b style="display:block;font-size:22px;color:var(--primary-dark);">' + n + '</b><span class="muted u-fs125px">' + l + "</span></div>";
  app.innerHTML = '<div class="loginwrap">' + themeBtn()
    + '<div style="max-width:640px;margin:0 auto;padding:16px;">'
    + '<div class="card center"><h1 style="font-size:22px;margin:0 0 4px;">تقدّم ' + esc(k.name) + "</h1><div class=\"muted\">" + esc(k.grade) + (k.updatedAt ? " · آخر تحديث " + esc(fmtAt(k.updatedAt)) : "") + "</div></div>"
    + '<div class="btnrow u-justcenter-mt12px no-print" style="flex-wrap:wrap;gap:8px;">'
    + tabs.map((x) => '<button type="button" class="btn sm ' + (curTab === x.id ? "" : "ghost") + '" data-tab="' + esc(x.id) + '">' + esc(x.label) + "</button>").join("") + "</div>"
    + '<div class="card" style="display:grid;grid-template-columns:repeat(4,1fr);text-align:center;gap:8px;">'
    + stat(R.ls.filter((l) => l.watched).length + "/" + R.ls.length, "درس اتشاف")
    + stat(R.gr.length ? Math.round(R.gr.reduce((a, g) => a + g.pct, 0) / R.gr.length) + "%" : "-", "متوسط الدرجات")
    + stat(R.att.length ? R.attOk + "/" + R.att.length : "-", "حضور الجلسات")
    + stat(k.points.pts, "نقطة")
    + "</div>"
    + secCard("📅 الحضور", R.attHtml, "آخر " + Math.min(R.att.length, 12) + " جلسة")
    + secCard("📝 الدرجات", R.grHtml, "كل الكويزات والامتحانات")
    + secCard("🎬 الدروس", R.lsHtml, R.ls.filter((l) => l.watched).length + " من " + R.ls.length + " اتشاف")
    + secCard("📚 الواجبات", R.hwHtml, "")
    + (curTab === "all" ? secCard("🏅 النقاط والأوسمة", R.ptsHtml, "") : "")
    + secCard("🎯 محتاج مراجعة", R.weakHtml, "")
    + '<div class="btnrow u-justcenter-mt12px no-print" style="flex-wrap:wrap;gap:8px;">'
    + '<button type="button" class="btn sm" id="pp-print">🖨️ طباعة / حفظ PDF</button>'
    + '<button type="button" class="btn sm ghost" id="pp-share">📤 مشاركة</button>'
    + '<button type="button" class="btn sm ghost" id="pp-back">أولادي 👨‍👧‍👦</button>'
    + '<button type="button" class="btn sm ghost" id="pp-out">خروج</button></div>'
    + '<div class="muted u-fs125px center" style="padding:8px;">الصفحة دي للقراءة بس — مفيش أي تعديل منها. الأرقام بتتحدّث لما يفتح الطالب المنصة.<br>عندك سؤال؟ كلم المدرس على واتساب مباشرة.</div>'
    + installHint()
    + "</div>" + closing() + "</div>"
    + '<style>@media print{.no-print,.themebtn{display:none!important;}.card{break-inside:avoid;border:1px solid #ddd!important;}}</style>';
  bindTheme();
  document.title = "تقدّم " + k.name + " | المستر";
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { curTab = b.dataset.tab; drawReport(); });
  document.getElementById("pp-print").onclick = () => { try { window.print(); } catch (_) {} };
  document.getElementById("pp-share").onclick = async () => {
    const text = portalShareText(k);
    try { await navigator.share({ title: "تقرير " + k.name, text }); }
    catch (e) {
      if (e && e.name === "AbortError") return;
      try { await navigator.clipboard.writeText(text); showToast("اتنسخ ملخص التقرير ✅", true); } catch (_) { showToast("المشاركة مش مدعومة على جهازك."); }
    }
  };
  document.getElementById("pp-back").onclick = () => { kids.length > 1 ? drawKids() : drawLogin(""); };
  document.getElementById("pp-out").onclick = () => { lsSet(CRED_K, null); kids = []; curKid = null; drawLogin(""); };
  bindInstall();
  window.scrollTo(0, 0);
}

/* ---------- تثبيت البوابة كتطبيق ---------- */
function installHint() {
  if (pwaIsStandalone()) return "";
  return '<div class="card center no-print" style="border-style:dashed;"><b>📲 ثبّت البوابة على موبايلك</b><div class="muted u-fs125px">أيقونة تفتح تقارير أولادك بضغطة.</div><div class="btnrow u-justcenter-mt12px"><button type="button" class="btn sm" id="pp-install">تثبيت البوابة</button></div></div>';
}
function bindInstall() {
  const b = document.getElementById("pp-install");
  if (!b) return;
  b.onclick = async () => {
    try {
      if (pwaCanPrompt()) { await pwaPrompt(); return; }
      showToast(pwaIsIOS() ? "من Safari: مشاركة ← «إضافة إلى الشاشة الرئيسية»." : "من قايمة المتصفح ⋮ اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».");
    } catch (_) { showToast("من قايمة المتصفح اختار «تثبيت التطبيق»."); }
  };
}

/* ---------- نقطة الدخول ---------- */
export async function renderParentPortal() {
  app.innerHTML = '<div class="spin">بنحمّل...</div>';
  kids = []; curKid = null; curTab = "all";
  const cred = (() => { try { return JSON.parse(lsGet(CRED_K)) || null; } catch (_) { return null; } })();
  if (!cred || !normalizeEgPhone(cred.phone || "") || !PIN_RE.test(cred.pin || "")) return drawLogin("");
  // «افتكرني»: دخول مباشر من غير ما يكتب حاجة
  const lk = portalLock(loadLock(), Date.now());
  if (lk.locked) return drawLogin("");
  try {
    const key = await sha256Hex(portalKeyMaterial(normalizeEgPhone(cred.phone), cred.pin));
    const docs = await listPortalChildren(key);
    const list = (docs || []).map(portalEntryView).filter(Boolean);
    if (!list.length) throw new Error("gone");
    kids = list;
    if (kids.length === 1) { curKid = kids[0]; drawReport(); } else drawKids();
  } catch (e) {
    lsSet(CRED_K, null); // الكود اتغيّر أو التقرير اتشال: ارجع لشاشة الدخول
    drawLogin("الكود المحفوظ مبقاش شغال — اطلب الكود الجديد من المدرس.");
  }
  window.scrollTo(0, 0);
}
