
import { T } from "../../core/templates.js";
import { fbUser } from "../../core/session.js";
import { esc } from "../../core/utils.js";
import { adminCache, adminLayout, adminLoad, adminLogAction, myAdminAccess } from "./shell.js";
import { adminTabsFor, canDo } from "../../domain/permissions.js";
import { teacherStagesText } from "./subjects.js";
import { STAGES } from "./subjects.presenter.js";
import { adminShowStudent, adminShowTeacher, editingTeacherId, set_editingTeacherId } from "./teachers.js";
import { downloadBlob, statusChip } from "../../shared/common.js";
import { subChip } from "../../shared/subscriptions.js";
import { appSettings, termCurrent } from "../../shared/terms.js";
import { alertDialog, confirmDialog, bailIfSignedOut, showToast  } from "../../shared/toast.js";
import { gradesOfStage, stageOfGrade } from "../../domain/student.js";
import { fmtTs, tsToDate } from "../../domain/format.js";
import { activeBroadcastText, subFmtDate, subInfo } from "../../domain/subscription.js";
import { termName } from "../../domain/term.js";
import { useCases } from "../../main/compose.js";
import { adminLogCsv, broadcastUntil, filterAdminLog, studentStatusCounts, validateBroadcastText } from "./log.presenter.js";
import { adminBackupCardHtml, bindAdminBackup } from "./backup.js";

/* ---------- تاب السجل ----------
   كل حركات الأدمن الحساسة (إضافة/إيقاف/حذف/نقل/دفعات/إعلانات) مرتبة بالأحدث.
   السجل قراءة فقط من اللوحة — مفيش تعديل أو مسح، والقواعد بتمنعهم من أساسه. */
let logFilter = { action: "", from: "", to: "", q: "" };
export function adminLogPage() {
  if (bailIfSignedOut()) return; // رندر متأخر بعد الخروج يرجع للدخول
  const ACTIONS = ["إضافة مدرس", "تعديل مدرس", "إيقاف مدرس مؤقتًا", "إلغاء إيقاف مدرس", "حذف مدرس نهائيًا", "قبول طالب", "حذف طالب نهائيًا", "نقل جماعي", "تغيير الترم", "إضافة مادة", "حذف مادة", "تسجيل دفعة", "نشر إعلان", "إيقاف إعلان"];
  const list = filterAdminLog(adminCache.log, logFilter);
  const content = T("admin.adminLogPage", { ACTIONS, esc, fmtTs, list, logFilter });
  adminLayout(content + (myAdminAccess().isOwner ? adminBackupCardHtml() : ""), "log");
  if (myAdminAccess().isOwner) bindAdminBackup();
  const lf = (id, key) => { const el = document.getElementById(id); if (el) el.onchange = (e) => { logFilter[key] = e.target.value; adminLogPage(); }; };
  lf("lf-action", "action"); lf("lf-from", "from"); lf("lf-to", "to"); lf("lf-q", "q");
  const csvBtn = document.getElementById("lf-csv");
  if (csvBtn) csvBtn.onclick = () => {
    try {
      if (!list.length) return showToast("مفيش حركات تتنزّل بالفلاتر دي.", "bad");
      downloadBlob(new Blob([adminLogCsv(list, fmtTs)], { type: "text/csv;charset=utf-8" }), "سجل-النشاط.csv");
      showToast("اتنزّل سجل النشاط (CSV) ✅", "good");
    } catch (e) { showToast("التنزيل ما نفعش: " + (e.message || e), "bad"); }
  };
}

export function adminStats() {
  if (bailIfSignedOut()) return; // رندر متأخر بعد الخروج يرجع للدخول
  const teachers = adminCache.teachers || [];
  const students = adminCache.students || [];
  const { approved, pending } = studentStatusCounts(students);
  const acc = myAdminAccess();
  const isOwner = acc.isOwner, canAnnounce = canDo(acc, "announce_manage");
  // اختصارات اللوحة الموحّدة (13): كل شاشة متاحة لصلاحية المشرف الحالي في صف واحد
  const SHORTCUT_ICONS = { analytics: "📊", teachers: "👨‍🏫", students: "🎓", subjects: "📚", library: "🗂️", reports: "📈", log: "🧾", admins: "🛡️" };
  const shortcuts = adminTabsFor(acc).filter((t) => t.id !== "stats" && t.id !== "profile" && t.id !== "transfer")
    .map((t) => ({ hash: t.hash, icon: SHORTCUT_ICONS[t.id] || "•", label: t.label.replace(/\s*[\u{1F300}-\u{1FAFF}\u2600-\u27BF]+\s*/gu, " ").trim() }));
  const content = T("admin.adminStats", { STAGES, canAnnounce, isOwner, activeBroadcastText, adminCache, approved, esc, gradesOfStage, pending, shortcuts, stageOfGrade, statusChip, students, subChip, subFmtDate, subInfo, teacherStagesText, teachers, termCurrent, termName, tsToDate });
  adminLayout(content, "stats");
  document.querySelectorAll("[data-goto]").forEach((b) => b.onclick = () => { location.hash = b.dataset.goto; });
  mountHealth();
  if (isOwner) import("./renewals.js").then((m) => { const tb = document.querySelector(".tab[data-g]"); m.mountRenewals(tb && tb.parentElement, teachers); }).catch(() => {});
  // تجديد سريع: يفتح فورم المدرس في تاب المدرسين
  document.querySelectorAll("[data-subren]").forEach((b) => b.onclick = () => { set_editingTeacherId(b.dataset.subren); location.hash = "#/admin/teachers"; });
  const termSave = document.getElementById("term-save");
  if (termSave) termSave.onclick = async () => {
    if (!myAdminAccess().isOwner) return;
    const v = Number((document.querySelector('input[name="cur-term"]:checked') || {}).value || 1);
    const m = document.getElementById("term-msg");
    try {
      await useCases.setCurrentTerm(v);
      adminLogAction("تغيير الترم", "settings", "app", "", `الترم الحالي بقى: ${termName(v)}`);
      appSettings.currentTerm = v;
      showToast("الترم الحالي بقى: " + termName(v) + " ✅", "good");
      adminStats();
    } catch (e) { m.className = "msg bad"; m.textContent = "مشكلة: " + (e.message || e); }
  };
  // نشر/إيقاف الإعلان العام
  const bcPub = document.getElementById("bc-pub");
  if (bcPub) bcPub.onclick = async () => {
    if (!canDo(myAdminAccess(), "announce_manage")) { showToast("مش عندك صلاحية الإعلانات."); return; }
    const m = document.getElementById("bc-msg");
    const text = document.getElementById("bc-text").value.trim();
    const audience = document.getElementById("bc-aud").value;
    const days = Number(document.getElementById("bc-days").value || 3);
    const badText = validateBroadcastText(text);
    if (badText) { m.className = "msg bad"; m.textContent = badText; return; }
    try {
      const until = broadcastUntil(days, new Date());
      await useCases.publishBroadcast({ text, audience, until });
      adminLogAction("نشر إعلان", "broadcast", "current", "", text.slice(0, 80));
      showToast("اتنشر الإعلان ✅", "good");
      await adminLoad();
      adminStats();
    } catch (e) { m.className = "msg bad"; m.textContent = "مشكلة: " + (e.message || e); }
  };
  const bcDel = document.getElementById("bc-del");
  if (bcDel) bcDel.onclick = async () => {
    if (!canDo(myAdminAccess(), "announce_manage")) { showToast("مش عندك صلاحية الإعلانات."); return; }
    if (!await confirmDialog("إيقاف الإعلان الحالي؟ هيختفي من عند الكل فورًا.")) return;
    try {
      await useCases.clearBroadcast();
      adminLogAction("إيقاف إعلان", "broadcast", "current", "", "");
      showToast("اتوقف الإعلان.", "good");
      await adminLoad();
      adminStats();
    } catch (e) { await alertDialog("مشكلة: " + (e.message || e)); }
  };
  document.querySelectorAll("[data-rv-t]").forEach((tr) => tr.onclick = () => adminShowTeacher(tr.dataset.rvT));
  document.querySelectorAll("[data-rv-s]").forEach((tr) => tr.onclick = () => adminShowStudent(tr.dataset.rvS));
}
/* صحة النظام (18): فحص من المتصفح بس — اتصال، كاش، تخزين، جلسة، خدمة الأوفلاين.
   مفيش أي قراءة من فايرستور، ومفيش أي تعديل — عرض للقراءة بس. */
async function mountHealth() {
  const box = document.getElementById("health-rows");
  if (!box) return;
  const rows = [];
  const add = (state, icon, label, note) => rows.push({ state, icon, label, note });
  add(navigator.onLine ? "good" : "bad", navigator.onLine ? "✅" : "⛔", "الاتصال بالإنترنت", navigator.onLine ? "متصل" : "مقطوع — الشاشات المحفوظة بس اللي هتشتغل");
  try {
    const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
    add(sw ? "good" : "warn", sw ? "✅" : "⚠️", "خدمة الأوفلاين", sw ? "شغالة" : "مش مسجلة في التاب ده (بتتفعّل بعد أول تحميل)");
  } catch (_) { add("warn", "⚠️", "خدمة الأوفلاين", "المتصفح مش مدعّم"); }
  try {
    const keys = (await caches.keys()) || [];
    add(keys.length ? "good" : "warn", keys.length ? "✅" : "⚠️", "نسخة الكاش", keys.length ? keys.join(" · ") : "مفيش كاش محفوظ");
  } catch (_) { add("warn", "⚠️", "نسخة الكاش", "مش متاح في المتصفح ده"); }
  try {
    const est = await navigator.storage.estimate();
    const mb = (n) => Math.round((n || 0) / 1048576);
    const pct = est.quota ? Math.round((est.usage / est.quota) * 100) : 0;
    add(pct > 85 ? "warn" : "good", pct > 85 ? "⚠️" : "✅", "مساحة التخزين", mb(est.usage) + " م.ب مستخدمة من " + mb(est.quota) + " م.ب (" + pct + "%)");
  } catch (_) { add("warn", "⚠️", "مساحة التخزين", "المتصفح مش بيوفر الرقم ده"); }
  const email = (fbUser && fbUser.email) || "";
  add(email ? "good" : "bad", email ? "✅" : "⛔", "الجلسة", email ? (email + " · " + (fbUser.emailVerified ? "إيميل مفعّل" : "إيميل لسه مش مفعّل")) : "مفيش جلسة");
  const errs = [window.__t4kWatchErr, window.__t4kLastErr].filter(Boolean);
  add(errs.length ? "warn" : "good", errs.length ? "⚠️" : "✅", "آخر أخطاء مسجلة", errs.length ? errs.join(" · ") : "مفيش أخطاء من آخر تشغيل");
  const color = { good: "var(--green)", warn: "var(--amber, #d97706)", bad: "var(--red)" };
  box.innerHTML = rows.map((r) => '<div style="display:flex;align-items:flex-start;gap:9px;padding:7px 0;border-bottom:1px solid var(--line);">'
    + '<span style="font-size:15px;">' + r.icon + "</span>"
    + '<span style="flex:1;min-width:0;"><b style="font-size:13px;">' + r.label + '</b><span style="display:block;font-size:12px;color:var(--muted);word-break:break-word;">' + String(r.note).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])) + "</span></span>"
    + '<span style="width:8px;height:8px;border-radius:50%;margin-top:6px;background:' + (color[r.state] || color.good) + ';"></span>'
    + "</div>").join("");
  const rb = document.getElementById("hl-refresh");
  if (rb) rb.onclick = () => mountHealth();
}
