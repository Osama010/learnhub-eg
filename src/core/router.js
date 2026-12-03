import { closeLoginModal, renderLogin } from "../features/auth/login.js";
import { PORTAL, PORTAL_INFO, fbProfile, fbReady, fbRole, fbUser, set_fbRole, signOut } from "./session.js";
import { T } from "./templates.js";
import { app, esc } from "./utils.js";
import { needsEmailVerify, renderVerifyGate } from "../features/auth/email-verify.js";
import { renderLanding } from "../features/landing/landing.js";
import { renderAboutPage, renderAdminSuspended, renderTeacherSubExpired, renderTeacherSuspended } from "../shared/pwa.js";
import { rolePortal } from "../domain/student.js";

/* ---------- الراوتر ----------
   الشاشات بتتحمّل عند الطلب بـ import() (أول ما الطالب/المدرس/الأدمن يفتح الشاشة، مش عند التشغيل).
   الدخول والهبوط والبوابات بتفضل متصلة مباشرة لأنها أول حاجة بتظهر. */
function renderWrongPortal() {
  const info = PORTAL_INFO[PORTAL] || {};
  const mine = rolePortal(fbRole);
  const where = { student: "student/", teacher: "teacher/", admin: "admin/" }[mine] || "./";
  app.innerHTML = T("app.renderWrongPortal", { PORTAL, esc, info });
  document.getElementById("wp-out").onclick = signOut;
}

export function route() {
  const h = location.hash || "#/login";
  if (!fbReady) { renderLoading(); return; }
  closeLoginModal();
  // مفيش صفحة اختيار دور: #/login من الرابط الرئيسي بيرجع لصفحة الهبوط (الدخول نافذة فيها)
  if (!PORTAL && !fbUser && h === "#/login") { try { history.replaceState(null, "", location.pathname + location.search); } catch (_) { location.hash = ""; } return renderLanding(); }
  if (!PORTAL && !fbUser && (location.hash === "" || location.hash === "#" || location.hash === "#/")) return renderLanding();
  if (h === "#/teacher-request") return (!PORTAL || PORTAL === "teacher") ? import("../features/auth/teacher-signup.js").then((m) => m.renderTeacherSignup()) : renderLogin();
  // صفحات عامة من غير دخول: صفحة المدرس ولينك الدعوة (بتتحمّل عند الطلب بس)
  if (h.startsWith("#/t/")) { const id = decodeURIComponent(h.slice(4)); return import("../features/public/teacher-page.js").then((m) => m.renderTeacherPage(id)); }
  if (h.startsWith("#/p/")) { const code = decodeURIComponent(h.slice(4)); return import("../features/public/parent-page.js").then((m) => m.renderParentPage(code)); }
  if (h === "#/ahal") return import("../features/public/parent-portal.js").then((m) => m.renderParentPortal()); // بوابة ولي الأمر: رقم + كود، من غير حساب
  if (h.startsWith("#/join/") && !fbUser) { const id = decodeURIComponent(h.slice(7)); return import("../features/public/teacher-page.js").then((m) => m.renderJoin(id, (x) => { location.hash = x; })); }
  if (h === "#/register") return (!PORTAL || PORTAL === "student") ? import("../features/auth/register.js").then((m) => m.renderRegister()) : renderLogin();
  if (h === "#/login" || h === "#/" || h === "") return fbUser ? routeByRole() : renderLogin();
  if (!fbUser) return renderLogin();
  // بوابة دور: حساب من دور تاني يوقف هنا برسالة واضحة (الحماية الحقيقية في القواعد)
  if (PORTAL && rolePortal(fbRole) && rolePortal(fbRole) !== PORTAL) return renderWrongPortal();
  if (fbRole === "teacherSuspended") return renderTeacherSuspended();
  if (fbRole === "adminSuspended") return renderAdminSuspended();
  if (fbRole === "teacherSubExpired") return renderTeacherSubExpired();
  // بوابة تأكيد الإيميل: حساب جديد لسه مفعّلش إيميله يقف هنا مهما كان الرابط
  if (needsEmailVerify()) return renderVerifyGate();
  if (h === "#/about") return renderAboutPage();
  if (fbRole === "admin") {
    if (h.startsWith("#/admin")) return import("../features/admin/shell.js").then((m) => m.renderAdmin(h));
    return import("../features/admin/shell.js").then((m) => m.renderAdmin("#/admin/analytics"));
  }
  if (fbRole === "teacher") {
    if (h === "#/teacher/profile") return import("../features/teacher/account.js").then((m) => m.renderTeacherProfile());
    if (h === "#/teacher/reports") return import("../features/teacher/reports.js").then((m) => m.renderTeacherReports());
    if (h === "#/teacher/analytics") return import("../features/teacher/analytics.js").then((m) => m.renderTeacherAnalytics());
    if (h === "#/teacher/transfer") return import("../features/teacher/dashboard.js").then((m) => m.renderTeacherTransfer());
    if (h === "#/teacher/add-students") return import("../features/teacher/add-students.js").then((m) => m.renderTeacherAddStudents());
    if (h === "#/teacher/groups" || h.startsWith("#/teacher/groups/")) return import("../features/teacher/groups.js").then((m) => m.renderTeacherGroups(h));
    if (h === "#/teacher/homework" || h.startsWith("#/teacher/homework/")) return import("../features/teacher/homework.js").then((m) => m.renderTeacherHomework(h));
    if (h === "#/teacher/announcements") return import("../features/teacher/announcements.js").then((m) => m.renderTeacherAnnouncements());
    if (h === "#/teacher/bulk") return import("../features/teacher/bulk-message.js").then((m) => m.renderTeacherBulk());
    if (h === "#/teacher/follow") return import("../features/teacher/follow.js").then((m) => m.renderTeacherFollow());
    if (h === "#/teacher/attendance" || h.startsWith("#/teacher/attendance/")) {
      const sub = h.slice("#/teacher/attendance".length).replace(/^\//, "");
      return import("../features/teacher/attendance.js").then((m) => m.renderTeacherAttendance(sub || "mark"));
    }
    if (h === "#/teacher/payments") return import("../features/teacher/payments.js").then((m) => m.renderTeacherPayments());
    if (h === "#/teacher/payments/settings") return import("../features/teacher/payments.js").then((m) => m.renderTeacherPaySettings());
    if (h.startsWith("#/teacher/payments/student/")) return import("../features/teacher/payments.js").then((m) => m.renderTeacherPayLedger(decodeURIComponent(h.slice("#/teacher/payments/student/".length))));
    if (h.startsWith("#/teacher/preport/")) return import("../features/teacher/parent-report.js").then((m) => m.renderTeacherParentReport(decodeURIComponent(h.slice("#/teacher/preport/".length))));
    if (h.startsWith("#/teacher/cert/")) return import("../features/teacher/certificate.js").then((m) => m.renderTeacherCertificate(decodeURIComponent(h.slice("#/teacher/cert/".length))));
    if (h.startsWith("#/teacher/lesson/")) {
      const lid = decodeURIComponent(h.slice("#/teacher/lesson/".length));
      return import("../features/teacher/lesson-preview.js").then((m) => m.renderTeacherLessonView(lid));
    }
    if (h.startsWith("#/teacher/lessons")) {
      const st = decodeURIComponent(h.slice("#/teacher/lessons".length).replace(/^\//, "") || "");
      return import("../features/teacher/lessons.js").then((m) => m.renderTeacherLessons(st || null));
    }
    if (h === "#/teacher/students") return import("../features/teacher/dashboard.js").then((m) => m.renderTeacherDash());
    return import("../features/teacher/hub.js").then((m) => m.renderTeacherHub());
  }
  if (fbRole === "student") {
    // باسورد مؤقت: أي رابط بيروح لبوابة تغيير الباسورد الإجباري الأول (القواعد كمان قافلة المحتوى)
    if (fbProfile && fbProfile.mustChangePassword) return import("../features/student/gate.js").then((m) => m.renderStudentHome());
    if (h === "#/student") return import("../features/student/gate.js").then((m) => m.renderStudentHome());
    if (h === "#/student/lessons") return import("../features/student/gate.js").then((m) => m.renderStudentHome("lessons"));
    if (h === "#/student/quizexams") return import("../features/student/quizzes.js").then((m) => m.renderStudentQuizExams());
    if (h === "#/student/upcoming") return import("../features/student/upcoming.js").then((m) => m.renderStudentUpcoming());
    if (h === "#/student/review" || h === "#/student/review/all") return import("../features/student/srs.js").then((m) => m.renderStudentReview(h.endsWith("/all") ? "all" : "due"));
    if (h === "#/student/examnight") return import("../features/student/srs.js").then((m) => m.renderExamNight());
    if (h === "#/student/mistakes") return import("../features/student/mistakes.js").then((m) => m.renderStudentMistakes());
    if (h === "#/student/library") return import("../features/student/library.js").then((m) => m.renderStudentLibrary());
    if (h === "#/student/homework") return import("../features/student/homework.js").then((m) => m.renderStudentHomework());
    if (h === "#/student/ann") return import("../features/student/announcements.js").then((m) => m.renderStudentAnn());
    if (h === "#/student/grades") return import("../features/student/grades.js").then((m) => m.renderStudentGrades());
    if (h === "#/student/payments") return import("../features/student/payments.js").then((m) => m.renderStudentPayments());
    if (h === "#/student/attendance") return import("../features/student/attendance.js").then((m) => m.renderStudentAttendance());
    if (h === "#/student/analytics") return import("../features/student/analytics.js").then((m) => m.renderStudentAnalytics());
    if (h === "#/student/profile") return import("../features/student/teachers.js").then((m) => m.renderStudentProfile());
    if (h.startsWith("#/student/lesson/")) {
      const lid = decodeURIComponent(h.slice("#/student/lesson/".length));
      return import("../features/student/lesson.js").then((m) => m.renderStudentLesson(lid));
    }
    if (h.startsWith("#/student/quiz/")) {
      const qid = decodeURIComponent(h.slice("#/student/quiz/".length));
      return import("../features/student/quiz-runner.js").then((m) => m.renderStudentTake(qid, false));
    }
    if (h.startsWith("#/student/exam/")) {
      const eid = decodeURIComponent(h.slice("#/student/exam/".length));
      return import("../features/student/quiz-runner.js").then((m) => m.renderStudentTake(eid, true));
    }
    return import("../features/student/gate.js").then((m) => m.renderStudentHome());
  }
  renderLogin();
}

export function routeByRole() {
  if (fbRole === "admin") location.hash = "#/admin/analytics";
  else if (fbRole === "teacher") location.hash = "#/teacher";
  else if (fbRole === "student") location.hash = "#/student";
  else location.hash = "#/login";
}

function renderLoading() {
  app.innerHTML = T("app.renderLoading");
  window.scrollTo(0, 0);
}
