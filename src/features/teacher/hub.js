import { fbProfile, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { aboutTeaserHtml, bindAboutTeaser, loadAboutSettings } from "../about/about.js";
import { renderLogin } from "../auth/login.js";
import { closing } from "../../shared/common.js";
import { broadcastBannerHtml } from "../../shared/subscriptions.js";
import { waLink } from "../../shared/transfer.js";
import { bailIfSignedOut } from "../../shared/toast.js";
import { getBroadcast } from "../../main/data.js";
import { lessonsState } from "./lessons.js";
import { bindTeacherTabs, teacherCache, teacherLoadFresh, teacherTabs } from "./dashboard.js";
import { buildHubModel, lateOfGrade, weeklyDigest } from "./hub.presenter.js";

const MORE = [
  { ic: "📊", t: "التحليل", d: "أرقام الطلاب والكويزات والدروس", h: "#/teacher/analytics" },
  { ic: "👥", t: "المجموعات", d: "مجموعات الصفوف ومواعيدها وأعضاؤها", h: "#/teacher/groups" },
  { ic: "📝", t: "الواجبات", d: "انشر واجب وصحّح حلول الطلاب", h: "#/teacher/homework" },
  { ic: "📢", t: "الإعلانات", d: "انشر إعلان لطلابك", h: "#/teacher/announcements" },
  { ic: "🔎", t: "متابعة الطلاب", d: "المتأخرين عن النشاط ورسايل التذكير", h: "#/teacher/follow" },
  { ic: "💾", t: "نسخ احتياطي وتصدير", d: "حمّل بياناتك أو استرجعها (جوه صفحة المتابعة)", h: "#/teacher/follow" },
  { ic: "📄", t: "التقارير", d: "تقارير الطلاب وأولياء الأمور", h: "#/teacher/reports" },
  { ic: "➕", t: "إضافة طلاب", d: "ضيف طلاب بالجملة", h: "#/teacher/add-students" },
  { ic: "👤", t: "حسابي", d: "بياناتك واشتراكك", h: "#/teacher/profile" },
];

/* ---------- رئيسية المدرس: النهارده ---------- */
export async function renderTeacherHub() {
  if (bailIfSignedOut()) return;
  if (!fbUser) return renderLogin();
  app.innerHTML = T("teacher.renderTeacherHub");
  const att = await import("./attendance.js");
  const dom = await import("../../domain/attendance.js");
  const today = dom.todayKey();
  try { await teacherLoadFresh(); }
  catch (e) { app.innerHTML = T("teacher.renderTeacherDash_2", { e, esc }); return; }
  let sessions = [];
  try { sessions = await att.loadMonth(dom.monthKey(today)); } catch (_) {}
  let bcData = null;
  try { bcData = await getBroadcast(); } catch (_) {}
  try { await loadAboutSettings(); } catch (_) {}
  const m = buildHubModel({ students: teacherCache, attempts: lessonsState.attempts || [], sessions, today, now: Date.now(), days: 7 });
  app.innerHTML = T("teacher.renderTeacherHub_2", { aboutTeaserHtml, bcData, broadcastBannerHtml, closing, esc, fbProfile, m, more: MORE, teacherTabs, today: dom.dayLabel(today), waLink });
  bindTeacherTabs();
  import("./backup-extras.js").then((x) => x.mountBackupReminder(document.querySelector(".pnav"))).catch(() => {});
  bindAboutTeaser();
  try {
    let wk = sessions;
    if (Number(today.slice(8, 10)) <= 7) { try { wk = sessions.concat(await att.loadMonth(dom.shiftMonth(dom.monthKey(today), -1))); } catch (_) {} }
    const dg = weeklyDigest({ students: teacherCache, attempts: lessonsState.attempts || [], sessions: wk, today, now: Date.now() });
    const box = document.getElementById("th-digest");
    if (box) box.innerHTML = T("teacher.hubDigest", { esc, absent: dg.absent, dropped: dg.dropped, waLink });
  } catch (_) { const box = document.getElementById("th-digest"); if (box) box.textContent = "مقدرناش نجهّز الخلاصة دلوقتي."; }
  const approved = (teacherCache || []).filter((s) => s.status === "approved");
  const draw = (g) => { document.getElementById("th-late").innerHTML = T("teacher.hubLateRows", { esc, rows: lateOfGrade(m.late, approved, g), waLink }); };
  draw("");
  const sel = document.getElementById("th-grade");
  if (sel) sel.onchange = () => draw(sel.value);
  document.querySelectorAll("[data-tatt]").forEach((b) => b.onclick = () => { att.attState.grade = b.dataset.tatt; att.attState.group = ""; att.attState.draftKey = ""; att.attState.date = today; location.hash = "#/teacher/attendance"; });
  window.scrollTo(0, 0);
}
