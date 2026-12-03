import { fbProfile, fbUser, signOut } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { aboutTeaserHtml, bindAboutTeaser, loadAboutSettings, loadFooterSettings } from "../about/about.js";
import { adminProfile } from "./account.js";
import { adminAdmins } from "./admins.js";
import { adminAnalytics } from "./analytics.js";
import { adminLibrary } from "./library.js";
import { adminLogPage, adminStats } from "./log.js";
import { adminReports } from "./reports.js";
import { adminSubjects } from "./subjects.js";
import { adminStudents, adminTransferPage, renderAdminTeacherContent } from "./teacher-content.js";
import { adminTeachers } from "./teachers.js";
import { renderAdminUsage } from "./usage.js";
import { adminPinOk, renderAdminPinGate } from "../auth/admin-pin.js";
import { closing } from "../../shared/common.js";
import { bindLangSync } from "../../shared/lang-sync.js";
import { bindPlatNav, platNavHtml } from "../../shared/theme.js";
import { bailIfSignedOut, showToast } from "../../shared/toast.js";
import { addAdminLog, listSubjects, listAdmins, listLibraryNewestFirst, listPayments, listAdminLog, getBroadcast, setAdmin } from "../../main/data.js";
import { listTeachersNewestFirst, listTeachersPublic, batchSetTeacherPublic, batchUpdateTeacherPublic } from "../../main/data.js";
import { listAllStudentsNewestFirst, listTeacherSignups } from "../../main/data.js";
import { newBatch } from "../../main/data.js";
import { SUB_TYPES } from "../../domain/subscription.js";
import { serverNow } from "../../main/data.js";
import { ADMIN_TAB_PERM, adminTabsFor, canDo, levelLabel, resolveAdminAccess } from "../../domain/permissions.js";
import { adminTabOf, buildLogEntry, buildPaymentDoc, planPublicSync, sortSubjectsByStage } from "./shell.presenter.js";

/* ---------- لوحة الأدمن ----------
   يضيف مدرسين (بإنشاء حسابهم في Firebase Auth) ويقدر يعطّلهم أو يشطبهم.
   تقرير الطلاب بعدد طلاب كل مدرس ومستوى كل طالب في كل مادة. */

export let adminCache = { signups: [], signupsError: "", teachers: null, students: null, subjects: null, admins: null, library: null, payments: null, log: null, broadcast: null };

/* سجل نشاط الأدمن: بيتكتب مع كل حركة حساسة — نار ونسيان، فشل التسجيل ميوقفش الحركة */
export function adminLogAction(action, targetType, targetId, targetName, details) {
  try {
    addAdminLog(buildLogEntry({
      action, targetType, targetId, targetName, details,
      by: (fbProfile && fbProfile.name) || (fbUser && fbUser.email) || "الأدمن",
      at: serverNow(),
    })).catch((e) => console.warn("فشل تسجيل الحركة في السجل", e));
  } catch (_) {}
}

/* تسجيل دفعة اشتراك مدرس (تلقائي مع التجديد أو يدوي من صفحة المدرس) */
export function makePayment(t, subData, note) {
  const data = buildPaymentDoc({ teacher: t, sub: subData, note, paidAt: serverNow(), recordedBy: (fbProfile && fbProfile.name) || (fbUser && fbUser.email) || "الأدمن" });
  adminLogAction("تسجيل دفعة", "teacher", t.id, t.name || "", `${SUB_TYPES[subData.subType] || subData.subType} — ${data.amount} ج${note ? " — " + note : ""}`);
  return data;
}

/* صلاحيات المشرف الحالي من قايمة المشرفين المحمّلة (الأدمن الأساسي = كل شيء) */
export function myAdminAccess() {
  const email = ((fbUser && fbUser.email) || "").toLowerCase();
  const doc = (adminCache.admins || []).find((a) => a.id === email) || null;
  return resolveAdminAccess({ email, doc, ownerEmail: typeof ADMIN_EMAIL === "string" ? ADMIN_EMAIL : "" });
}

export async function adminLoad() {
  // أول خطوة: قايمة المشرفين — منها نعرف صلاحيات المشرف الحالي قبل تحميل الباقي،
  // عشان منقراش مجموعة القواعد بتمنعها عنه فيضرب التحميل كله
  adminCache.admins = await listAdmins();
  const acc = myAdminAccess();
  const [t, s, sub, lib, bc] = await Promise.all([
    listTeachersNewestFirst(),
    listAllStudentsNewestFirst(),
    listSubjects(),
    listLibraryNewestFirst(),
    getBroadcast(),
  ]);
  // المدفوعات للأدمن الأساسي بس، والسجل للي عنده صلاحية عرضه
  adminCache.payments = acc.isOwner ? await listPayments().catch(() => []) : [];
  adminCache.log = canDo(acc, "log_view") ? await listAdminLog().catch(() => []) : [];
  adminCache.broadcast = bc;
  // طلبات المدرسين الجداد: لصاحب صلاحية إدارة المدرسين بس
  if (canDo(acc, "teachers_manage")) {
    try {
      adminCache.signups = (await listTeacherSignups()).filter((g) => g.status === "pending");
      adminCache.signupsError = "";
    } catch (e) { adminCache.signups = []; adminCache.signupsError = (e && (e.code || e.message)) || "خطأ"; console.warn("تعذر تحميل طلبات المدرسين", e); }
  } else { adminCache.signups = []; adminCache.signupsError = ""; }
  await Promise.all([loadAboutSettings(), loadFooterSettings()]); // النبذة وجملة الأسفل
  adminCache.teachers = t;
  adminCache.students = s;
  adminCache.subjects = sortSubjectsByStage(sub);
  adminCache.library = lib;
  // مزامنة النسخة العامة من بيانات المدرسين: كتابة في teachersPublic، فبتتعمل لصاحب صلاحية إدارة المدرسين بس
  if (canDo(acc, "teachers_manage")) try {
    const pubs = await listTeachersPublic();
    const plan = planPublicSync(adminCache.teachers, pubs);
    const batch = newBatch();
    plan.creates.forEach((c) => batchSetTeacherPublic(batch, c.id, c.data));
    plan.fixes.forEach((f) => batchUpdateTeacherPublic(batch, f.id, f.fix));
    if (plan.creates.length + plan.fixes.length) await batch.commit();
  } catch (e) { console.warn("مزامنة النسخة العامة للمدرسين فشلت", e); }
  // أول تشغيل: سجّل الأدمن الأساسي في المجموعة لو مش موجود
  if (fbUser && fbUser.email === ADMIN_EMAIL && !adminCache.admins.some((a) => a.id === ADMIN_EMAIL)) {
    const doc = { email: ADMIN_EMAIL, name: "الأدمن الأساسي", level: "owner", addedAt: serverNow(), addedBy: "النظام" };
    await setAdmin(ADMIN_EMAIL, doc);
    adminCache.admins.unshift({ id: ADMIN_EMAIL, ...doc, addedAt: null });
  }
}

export function adminLayout(content, tab) {
  const myEmail = ((fbUser && fbUser.email) || "").toLowerCase();
  const me = (adminCache.admins || []).find((a) => a.id === myEmail);
  const acc = myAdminAccess();
  const myName = (me && me.name) || (myEmail === ADMIN_EMAIL ? "الأدمن الأساسي" : "مشرف");
  const myLevel = levelLabel(acc.level);
  const tabsHtml = adminTabsFor(acc).map((t) => `<button type="button" class="tab ${tab === t.id ? "active" : ""}" data-g="${t.hash}">${t.label}</button>`).join("");
  app.innerHTML = T("admin.adminLayout", { aboutTeaserHtml, closing, content, myLevel, myName, platNavHtml, tab, tabsHtml });
  document.querySelectorAll(".tab[data-g]").forEach((b) => b.onclick = () => location.hash = b.dataset.g);
  bindPlatNav();
  bindLangSync();
  bindAboutTeaser();
  window.scrollTo(0, 0);
}

export async function renderAdmin(h) {
  if (bailIfSignedOut()) return; // رندر متأخر بعد الخروج يرجع للدخول
  // بوابة الرقم السري قبل أي تحميل لبيانات اللوحة
  if (!adminPinOk()) return renderAdminPinGate(h);
  app.innerHTML = T("admin.renderAdmin");
  try { await adminLoad(); }
  catch (e) {
    // صلاحيات اتسحبت وهو فاتح (مثلاً الأدمن الأساسي أوقفه): خروج عشان يتحدد دوره من الأول
    if (e && String(e.code || "").includes("permission")) { signOut(); return; }
    app.innerHTML = T("admin.renderAdmin_2", { e, esc }); return;
  }
  const acc = myAdminAccess();
  // مشرف اتوقف وهو فاتح: القايمة اترفضت أو حالته اتغيرت — نطلّعه برسالة واضحة
  if (!acc.isOwner && !acc.active) { location.hash = "#/admin"; signOut(); return; }
  // حارس التابات: تاب مش في صلاحية المشرف يرجعه لنظرة عامة برسالة
  if (h.startsWith("#/admin/teacher-content/")) {
    if (!canDo(acc, "content_review")) { showToast("مراجعة محتوى المدرسين مش في صلاحياتك.", "bad"); location.hash = "#/admin/teachers"; return; }
    const tid = decodeURIComponent(h.slice("#/admin/teacher-content/".length));
    return renderAdminTeacherContent(tid);
  }
  const tab = adminTabOf(h);
  const need = ADMIN_TAB_PERM[tab];
  if (need && !canDo(acc, need)) {
    if (tab !== "analytics") showToast("الصفحة دي مش في صلاحياتك.", "bad"); // التحليل هو الصفحة الافتراضية: تحويل هادي
    location.hash = "#/admin";
    return;
  }
  if (tab === "profile") return adminProfile();
  if (tab === "transfer") return adminTransferPage();
  if (tab === "teachers") return adminTeachers();
  if (tab === "students") return adminStudents();
  if (tab === "subjects") return adminSubjects();
  if (tab === "library") return adminLibrary();
  if (tab === "reports") return adminReports();
  if (tab === "analytics") return adminAnalytics();
  if (tab === "log") return adminLogPage();
  if (tab === "usage") {
    // استهلاك فايربيس لصاحب المنصة بس — التاب مخفي عن المشرفين، وده الحارس لو حد كتب الرابط بإيده
    if (!acc.isOwner) { showToast("الصفحة دي لصاحب المنصة بس.", "bad"); location.hash = "#/admin"; return; }
    return renderAdminUsage();
  }
  if (tab === "admins") return adminAdmins();
  return adminStats();
}