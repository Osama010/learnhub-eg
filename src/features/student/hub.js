import { fbProfile, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { aboutTeaserHtml, bindAboutTeaser, loadAboutSettings } from "../about/about.js";
import { renderLogin } from "../auth/login.js";
import { closing } from "../../shared/common.js";
import { sBadges, sMyWeeklyRank, sRankCardHtml, sStreak } from "./activity.js";
import { ico } from "../../shared/icons.js";
import { sAvatarHtml } from "./profile.js";
import { bindStudentTabs, sAttemptFor, sIsWatched, sLastSeenGet, sReminderHtml, sSecStateSet, sSubjColor, sSubjIcon, sSuspendedSet, sTeacherChip, sTeacherLocked, sTeacherName, sTerm, sVisible, sWatchedSet, set_sTermTab, studentData, studentLoadAll, studentTabs } from "./shell.js";
import { broadcastBannerHtml } from "../../shared/subscriptions.js";
import { bindTermTabs, termTabsHtml } from "../../shared/terms.js";
import { bailIfSignedOut } from "../../shared/toast.js";
import { getBroadcast } from "../../main/data.js";
import { fmtTs } from "../../domain/format.js";
import { sLessonOpen } from "../../domain/reporting.js";
import { termOf } from "../../domain/term.js";
import { studyPlan } from "../../domain/study-plan.js";
import { weakAreas } from "../../domain/weak-points.js";
import { buildDashModel } from "./home.presenter.js";
import { upcomingExams, upcomingLessons } from "./upcoming.presenter.js";
import { sUpcomingExamTs } from "../../domain/reporting.js";
import { gradeAverages, pickContinue, subjectCards, tagTasks, upcomingEvents, weekModel, whenOf } from "./hub.presenter.js";

/* كل الشاشات اللي كانت تابات قبل كده، دلوقتي صفوف واضحة بأسمائها */
/* أدواتي: كل الشاشات اللي كانت تابات قبل كده، أزرار ظاهرة بأسمائها */
const TOOLS = [
  { ic: "edit", t: "الواجبات", h: "#/student/homework" },
  { ic: "redo", t: "أخطائي", h: "#/student/mistakes" },
  { ic: "moon", t: "ليلة الامتحان", h: "#/student/examnight" },
  { ic: "lib", t: "المكتبة", h: "#/student/library" },
  { ic: "cal", t: "القادم", h: "#/student/upcoming" },
  { ic: "clk", t: "حضوري", h: "#/student/attendance" },
  { ic: "money", t: "مدفوعاتي", h: "#/student/payments" },
  { ic: "chart", t: "تحليلي", h: "#/student/analytics" },
  { ic: "user", t: "ملفي", h: "#/student/profile" },
];
const BADGE_ICON = { "⭐": "star", "📚": "book", "🎯": "chk", "🏆": "cup", "⚡": "fire", "🗓️": "cal" };

/* ---------- الرئيسية (A+C): كمّل + خطة النهارده + موادي + المزيد ---------- */
export async function renderStudentHub() {
  if (bailIfSignedOut()) return;
  if (!fbUser) return renderLogin();
  app.innerHTML = T("student.renderStudentDash");
  try { await studentLoadAll(); }
  catch (e) { app.innerHTML = T("student.renderStudentDash_2", { e, esc }); return; }
  let bcData = null;
  try { bcData = await getBroadcast(); } catch (_) {}
  const myRank = await sMyWeeklyRank();
  await loadAboutSettings();
  const s = fbProfile || {};
  const d = studentData;
  const { annVisible, lessons, quizzesVis, lockedTeachers, adminLockedTeachers, groups, gkeys } = buildDashModel({ data: d, rules: { visible: sVisible, suspended: sSuspendedSet, term: sTerm(), termOf, locked: sTeacherLocked, teacherName: sTeacherName } });
  const cont = pickContinue({ lessons, lastSeenId: sLastSeenGet(), isWatched: sIsWatched, lessonOpen: sLessonOpen });
  const weak = weakAreas({ attempts: d.attempts, quizzes: quizzesVis, exams: (d.exams || []).filter(sVisible), lessons: lessons.filter((l) => sLessonOpen(l)) });
  const plan = studyPlan({ lessons, quizzes: quizzesVis, attempts: d.attempts, watchedIds: sWatchedSet(), weak, lessonOpen: sLessonOpen, visible: sVisible });
  const { tasks, subjects: taskSubjects } = tagTasks(plan, lessons, quizzesVis);
  const subjects = subjectCards({ groups, gkeys, isWatched: sIsWatched, lessonOpen: sLessonOpen, quizzes: quizzesVis, attemptFor: sAttemptFor });
  const now = new Date();
  const upRules = { visible: sVisible, term: sTerm(), termOf, locked: sTeacherLocked, examTs: sUpcomingExamTs };
  const events = upcomingEvents({ lessons: upcomingLessons({ data: d, rules: upRules }), exams: upcomingExams({ data: d, now, rules: upRules }), examTs: sUpcomingExamTs });
  const week = weekModel({ now, events });
  const upList = events.filter((e) => e.ts >= now.getTime() - 86400000).slice(0, 4).map((e) => ({ ...e, ...whenOf(e.ts, now) }));
  const avgs = gradeAverages({ quizzes: quizzesVis, attempts: d.attempts, lessons });
  const badges = sBadges().map((b) => ({ ...b, ic: BADGE_ICON[b.icon] || "star" }));
  const kpi = [
    { ic: "fire", l: "سلسلة مذاكرة", v: sStreak() + " أيام" },
    { ic: "chk", l: "حضوري", v: "—", id: "h3-att" },
    { ic: "chart", l: "متوسط درجاتي", v: avgs.overall != null ? avgs.overall + "%" : "—" },
    { ic: "rank", l: "ترتيبي الأسبوعي", v: myRank ? myRank.rank + " من " + myRank.rivals : "—" },
    { ic: "star", l: "أوسمتي", v: badges.filter((b) => b.got).length + " من " + badges.length },
  ];
  app.innerHTML = T("student.renderStudentHub", { aboutTeaserHtml, adminLockedTeachers, annVisible, avgs, badges, bcData, broadcastBannerHtml, closing, cont, esc, fmtTs, ico, kpi, lessons, lockedTeachers, myRank, quizzesVis, s, sAvatarHtml, sColor: sSubjColor, sIcon: sSubjIcon, sRankCardHtml, sReminderHtml, sTeacherChip, sTerm, studentTabs, subjects, taskSubjects, tasks, termTabsHtml, tools: TOOLS, upList, week });
  import("./attendance.js").then((m) => m.sAttendanceOverall()).then((p) => { const el = document.getElementById("h3-att"); if (el && p != null) el.textContent = p + "%"; }).catch(() => {});
  bindStudentTabs();
  const segKey = "elmestar.hubSeg";
  const showSeg = (k) => { document.querySelectorAll(".h3-segb").forEach((b) => b.classList.toggle("on", b.dataset.seg === k)); document.querySelectorAll(".h3-sec").forEach((x) => x.classList.toggle("on", x.dataset.sec === k)); try { sessionStorage.setItem(segKey, k); } catch (e) {} };
  document.querySelectorAll(".h3-segb").forEach((b) => b.onclick = () => showSeg(b.dataset.seg));
  try { const k = sessionStorage.getItem(segKey); if (k) showSeg(k); } catch (e) {}
  import("./srs.js").then((m) => m.mountSrsCard(document.getElementById("hb-anchor"))).catch(() => {});
  import("./parent.js").then((m) => m.mountParentCard(document.getElementById("hb-anchor"))).catch(() => {});
  import("./live.js").then((m) => m.mountLive(document.getElementById("hb-live"))).catch(() => {});
  import("./honor.js").then((m) => m.mountHonorBoard(document.getElementById("hb-anchor"))).catch(() => {});
  bindAboutTeaser();
  document.querySelectorAll("[data-hf]").forEach((b) => b.onclick = () => {
    document.querySelectorAll("[data-hf]").forEach((x) => x.classList.toggle("on", x === b));
    document.querySelectorAll("[data-hs]").forEach((r) => { r.style.display = !b.dataset.hf || r.dataset.hs === b.dataset.hf ? "" : "none"; });
  });
  document.querySelectorAll("[data-sk]").forEach((b) => b.onclick = () => { sSecStateSet(b.dataset.sk, true); location.hash = "#/student/lessons"; });
  window.scrollTo(0, 0);
}
