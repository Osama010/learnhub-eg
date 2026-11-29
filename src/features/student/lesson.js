import { fbProfile, fbStudentId, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { renderLogin } from "../auth/login.js";
import { closing } from "../../shared/common.js";
import { sPingActivity } from "./activity.js";
import { sLastSeenSet, bindStudentTabs, sAttemptFor, sIsWatched, sMarkWatched, sMyRating, sQuizBlocked, sQuizBtnHtml, sRate, sTeacherLocked, sTeacherName, sUnavailable, sVisible, studentData, studentLoadAll, studentTabs } from "./shell.js";
import { mountLessonMedia } from "../../shared/lesson-media.js";
import { bailIfSignedOut } from "../../shared/toast.js";
import { fmtTs } from "../../domain/format.js";
import { sLessonOpen } from "../../domain/reporting.js";
import { findLesson, lessonAccess, linkedQuizzes } from "./lesson.presenter.js";
import { lessonHasPdf, lessonHasVideo } from "../../domain/media.js";

/* ---------- صفحة الدرس ---------- */
export async function renderStudentLesson(id) {
  if (bailIfSignedOut()) return; // رندر متأخر بعد الخروج يرجع للدخول
  if (!fbUser) return renderLogin();
  app.innerHTML = T("student.renderStudentLesson");
  try { await studentLoadAll(); }
  catch (e) { app.innerHTML = T("student.renderStudentLesson_2", { e, esc }); return; }
  const l = findLesson(studentData, id);
  const access = lessonAccess(l, { visible: sVisible, teacherLocked: sTeacherLocked, isOpen: sLessonOpen, fmtTs });
  if (!access.ok) return sUnavailable(access.message);
  const firstWatch = !sIsWatched(id); // أول مشاهدة بس اللي بتتحسب نقاط
  sMarkWatched(id);
  sLastSeenSet(id); // كارت «كمّل من حيث وقفت» علامة «شوفت الدرس» لشريط التقدم والتذكير
  if (firstWatch) sPingActivity("lesson", id, l.teacherId, 10);
  import("./lesson-activity.js").then((m) => m.lessonActivity(l).note({ openedAt: Date.now() }).flush()).catch(() => {});
  const myStars = sMyRating(id);
  const hasV = lessonHasVideo(l), hasP = lessonHasPdf(l);
  const linked = linkedQuizzes(studentData, id, { visible: sVisible, teacherLocked: sTeacherLocked });
  app.innerHTML = T("student.renderStudentLesson_3", { closing, esc, hasP, hasV, l, linked, myStars, sAttemptFor, sQuizBlocked, sQuizBtnHtml, sTeacherName, studentTabs });
  bindStudentTabs();
  document.querySelectorAll("[data-sq]").forEach((b) => b.onclick = () => { location.hash = "#/student/quiz/" + b.dataset.sq; });
  document.querySelectorAll("[data-star]").forEach((b) => b.onclick = () => sRate(id, Number(b.dataset.star)));
  mountLessonMedia(app, l, { student: true });
  // الأسئلة بتتحمّل لما الطالب يحتاجها بس (كود خفيف + قراءة واحدة عند الضغط)
  import("./comments.js").then((m) => m.mountLessonComments(document.querySelector("[data-star]") && document.querySelector("[data-star]").closest(".card"), l, fbStudentId(), fbProfile)).catch(() => {});
  window.scrollTo(0, 0);
}