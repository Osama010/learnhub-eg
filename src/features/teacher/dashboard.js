import { authErrAr, fbProfile, fbUser } from "../../core/session.js";
import { showTempPasswordDialog } from "./temp-password.js";
import { T } from "../../core/templates.js";
import { bindLangSync } from "../../shared/lang-sync.js";
import { app, esc } from "../../core/utils.js";
import { aboutTeaserHtml, bindAboutTeaser, loadAboutSettings } from "../about/about.js";
import { renderLogin } from "../auth/login.js";
import { closing, downloadBlob } from "../../shared/common.js";
import { backupStudentsCsv } from "./backup.presenter.js";
import { dashGradeFilter, set_dashGradeFilter, lessonsState } from "./lessons.js";
import { openStudentNotes } from "./notes.js";
import { broadcastBannerHtml } from "../../shared/subscriptions.js";
import { bindPlatNav, platNavHtml } from "../../shared/theme.js";
import { alertDialog, confirmDialog, bailIfSignedOut, showToast  } from "../../shared/toast.js";
import { confirmDeleteStudent, renderTransferPage, waLink } from "../../shared/transfer.js";
import { getBroadcast, listLessonsOfTeacher, listExamsOfTeacher, listQuizzesOfTeacher, addQuizRaw, dropLessonQuizField } from "../../main/data.js";
import { listStudentsOfTeacher } from "../../main/data.js";
import { listAttemptsOfTeacher, listRatingsOfTeacher, listActivityOfTeacher } from "../../main/data.js";
import { listPendingRequestsOfTeacher, listGradeRequestsOfTeacher, setGradeRequestStatus, deleteGradeRequest, updateStudent } from "../../main/data.js";
import { GRADES, gradesOfStage, isPhoneAuthEmail, normalizeEgPhone, stageOfGrade } from "../../domain/student.js";
import { fmtTs } from "../../domain/format.js";
import { subFmtDate, subInfo, weekStartFriday } from "../../domain/subscription.js";
import { lessonRatingOf, studentQuizAvgOf } from "../../domain/progress.js";
import { useCases } from "../../main/compose.js";
import { activitiesSince, honorBoardModel, medalStyle, newestFirst, partitionStudents } from "./dashboard.presenter.js";
import { serverNow, listTeacherGroups } from "../../main/data.js";
import { groupLabelOf, openMoveGroupDialog } from "./move-group.js";

/* ---------- لوحة المدرس ----------
   طلبات الطلاب الجدد (قبول/رفض)، طلابه المقبولين، واتساب الطالب،
   إعادة ضبط الباسورد بإيميل، حذف طالب، وتغيير باسورده هو. */

export let teacherCache = null;

/* شريط تنقل واحد للمدرس: كل الشاشات الرئيسية ظاهرة مرة واحدة بأسمائها (من غير «المزيد» ومن غير شريطين).
   حسابي مش هنا لأنه في الصورة/الاسم فوق (نفس الصفحة). */
const TNAV = [
  ["home", "🏠", "الرئيسية", "#/teacher"], ["attendance", "✋", "الحضور", "#/teacher/attendance"], ["students", "🎓", "طلابي", "#/teacher/students"],
  ["lessons", "📚", "الدروس", "#/teacher/lessons"], ["msgs", "💬", "رسائل", "#/teacher/bulk"], ["groups", "👥", "المجموعات", "#/teacher/groups"],
  ["homework", "📝", "الواجبات", "#/teacher/homework"], ["analytics", "📊", "التحليل", "#/teacher/analytics"], ["announcements", "📢", "الإعلانات", "#/teacher/announcements"],
  ["payments", "💰", "المدفوعات", "#/teacher/payments"],
  ["follow", "🔎", "المتابعة", "#/teacher/follow"], ["reports", "📄", "التقارير", "#/teacher/reports"], ["add", "➕", "إضافة طلاب", "#/teacher/add-students"],
];
const TTAB_OF = { students: "students", attendance: "attendance", lessons: "lessons", bulk: "msgs", profile: "" };
export function teacherTabs(active) {
  const h = (typeof location !== "undefined" && location.hash) || "";
  const byHash = TNAV.slice(5).find(([, , , g]) => h.startsWith(g));
  const on = byHash ? byHash[0] : (active in TTAB_OF ? TTAB_OF[active] : "home");
  const myAv = (fbProfile && (fbProfile.avatar || fbProfile.photoData)) || "";
  return platNavHtml((fbProfile && fbProfile.name) || "", myAv, "#/teacher/profile") + T("teacher.teacherTabs", { on, items: TNAV });
}

export function bindTeacherTabs() {
  bindPlatNav();
  bindLangSync();
}

/* توفير القراءات: فتح اللوحة تاني خلال دقيقة من آخر تحميل لنفس المدرس بيستخدم نفس البيانات (التحميل = كل الطلاب + المحاولات + التقييمات).
   أي نداء مباشر لـ teacherLoad (بعد قبول/رفض/نقل طالب...) بيحمّل جديد دايمًا. */
let tlAt = 0, tlUid = "";
const TL_TTL_MS = 60000;
export function teacherCacheBust() { tlAt = 0; }
export function teacherLoadFresh() {
  if (teacherCache && tlUid === fbUser.uid && Date.now() - tlAt < TL_TTL_MS) return Promise.resolve();
  return teacherLoad();
}
export async function teacherLoad() {
  const uid0 = fbUser.uid;
  const [snap, at, rt] = await Promise.all([
    listStudentsOfTeacher(fbUser.uid),
    listAttemptsOfTeacher(fbUser.uid),
    listRatingsOfTeacher(fbUser.uid),
  ]);
  teacherCache = newestFirst(snap);
  lessonsState.attempts = at;
  lessonsState.ratings = rt;
  tlAt = Date.now(); tlUid = uid0;
}

/* لوحة الشرف الأسبوعية: أوائل كل صف من طلاب المدرس حسب نقاط الأسبوع (بتتصفر كل جمعة).
   الترتيب بين طلاب نفس المدرس ونفس الصف بس — زي ما اتفقنا. */
function honorBoardCard(students, weekActs) {
  const model = honorBoardModel(students, weekActs);
  if (!model) return "";
  const pts = model.pts;
  const sections = model.grades.map(({ grade: g, top }) => T("teacher.honorBoardCard", { esc, g, medalStyle, pts, tAvatarHtml, top })).join("");
  return T("teacher.honorBoardCard_2", { sections });
}

/* متوسط تقييم درس بالنجوم وعدد المقيّمين — بيرجع null لو مفيش تقييمات لسه */
function tLessonRating(lid) {
  return lessonRatingOf(lessonsState.ratings, lid);
}
export function tLessonRatingHtml(lid) {
  const r = tLessonRating(lid);
  return r ? T("teacher.tLessonRatingHtml", { r }) : "";
}

// متوسط درجات الطالب في الكويزات كنسبة مئوية
export function studentQuizAvg(sid) {
  return studentQuizAvgOf(lessonsState.attempts, sid);
}

export async function teacherLoadLessons() {
  // ترحيل لمرة واحدة: أي كويز قديم متخزن جوه درس بينقل لمجموعة quizzes مربوط بنفس الدرس،
  // ونتايج الطلبة القديمة بتفضل شغالة لأن الكويز الجديد بيحتفظ بـ lessonId الأصلي
  const legacy = await listLessonsOfTeacher(fbUser.uid);
  const withQuiz = legacy.filter((l) => Array.isArray(l.quiz) && l.quiz.length);
  for (const l of withQuiz) {
    await addQuizRaw({
      teacherId: fbUser.uid,
      teacherName: l.teacherName || "",
      subject: l.subject || "",
      stage: l.stage || "",
      title: "كويز " + (l.title || "الدرس"),
      lessonId: l.id,
      questions: l.quiz,
      createdAt: l.createdAt || serverNow(),
    });
    await dropLessonQuizField(l.id);
  }
  const [ls, at, ex, qz, st] = await Promise.all([
    listLessonsOfTeacher(fbUser.uid),
    listAttemptsOfTeacher(fbUser.uid),
    listExamsOfTeacher(fbUser.uid),
    listQuizzesOfTeacher(fbUser.uid),
    listStudentsOfTeacher(fbUser.uid),
  ]);
  teacherCache = st;
  lessonsState.lessons = newestFirst(ls);
  lessonsState.attempts = at;
  lessonsState.exams = newestFirst(ex);
  lessonsState.quizzes = newestFirst(qz);
}

// صورة الطالب الصغيرة في قوائم المدرس (أو أول حرف من اسمه لو مفيش صورة)
function tAvatarHtml(s) {
  const size = 30;
  if (s.avatar) return T("teacher.tAvatarHtml", { esc, s, size });
  const nm = (s.name || "").trim();
  return T("teacher.tAvatarHtml_2", { esc, nm, size });
}

let teacherGradeReqs = [];
let teacherGroups = []; // مجموعات المدرس (قراءة واحدة عند فتح اللوحة)
const groupLabel = (sid) => groupLabelOf(teacherGroups, sid);
export async function renderTeacherDash() {
  if (bailIfSignedOut()) return; // رندر متأخر بعد الخروج يرجع للدخول
  if (!fbUser) return renderLogin();
  app.innerHTML = T("teacher.renderTeacherDash");
  /* كل القراءات مستقلة عن بعض فبتتبعت مع بعض (كانت 7 رحلات ورا بعض). فشل أي حاجة غير تحميل الطلاب ميوقفش اللوحة. */
  const soft = (p, fallback) => p.catch(() => fallback);
  let bcData = null, weekActs = [], addReqs = [], grqs = [];
  try {
    const [, bc, rq, gr, tg, , act] = await Promise.all([
      teacherLoadFresh(),
      soft(getBroadcast(), null),
      soft(listPendingRequestsOfTeacher(fbUser.uid), []),
      soft(listGradeRequestsOfTeacher(fbUser.uid), []),
      soft(listTeacherGroups(fbUser.uid), []),
      soft(loadAboutSettings(), null), // تيذر «عن المهندس» في آخر اللوحة
      soft(listActivityOfTeacher(fbUser.uid), null),
    ]);
    bcData = bc; addReqs = rq; grqs = gr; teacherGroups = tg;
    try { weekActs = act ? activitiesSince(act, weekStartFriday()) : []; } catch (_) {}
  } catch (e) { app.innerHTML = T("teacher.renderTeacherDash_2", { e, esc }); return; }
  const { pending, approved } = partitionStudents(teacherCache);
  teacherGradeReqs = grqs;
  teacherAddReqs = addReqs;
  app.innerHTML = T("teacher.renderTeacherDash_3", { groupLabel, aboutTeaserHtml, addReqs, grqs, approved, bcData, broadcastBannerHtml, closing, dashGradeFilter, esc, fbProfile, fbUser, gradesOfStage, honorBoardCard, pending, stageOfGrade, studentQuizAvg, subFmtDate, subInfo, tAvatarHtml, teacherTabs, waLink, weekActs });
  bindTeacherTabs();
  bindAboutTeaser();
  document.querySelectorAll("[data-glink]").forEach((el) => el.onclick = () => location.hash = el.dataset.glink);
  document.querySelectorAll("[data-req-ok]").forEach((b) => b.onclick = () => teacherAnswerAddReq(b.dataset.reqOk, true));
  document.querySelectorAll("[data-req-no]").forEach((b) => b.onclick = () => teacherAnswerAddReq(b.dataset.reqNo, false));
  document.querySelectorAll("[data-ok]").forEach((b) => b.onclick = () => teacherSetStatus(b.dataset.ok, "approved"));
  document.querySelectorAll("[data-no]").forEach((b) => b.onclick = () => teacherSetStatus(b.dataset.no, "rejected"));
  document.querySelectorAll("[data-rs]").forEach((b) => b.onclick = () => teacherResetStudent(b.dataset.rs));
  document.querySelectorAll("[data-dl]").forEach((b) => b.onclick = () => teacherDeleteStudent(b.dataset.dl));
  document.querySelectorAll("[data-ss]").forEach((b) => b.onclick = () => teacherSuspendToggle(b.dataset.ss, true));
  document.querySelectorAll("[data-us]").forEach((b) => b.onclick = () => teacherSuspendToggle(b.dataset.us, false));
  document.querySelectorAll("[data-spop]").forEach((b) => b.onclick = () => teacherShowStudent(b.dataset.spop));
  const stExp = document.getElementById("st-export");
  if (stExp) stExp.onclick = () => {
    try {
      const shown = dashGradeFilter ? approved.filter((x) => x.grade === dashGradeFilter) : approved;
      downloadBlob(new Blob([backupStudentsCsv(shown)], { type: "text/csv;charset=utf-8" }), "t4k-students-" + new Date().toISOString().slice(0, 10) + ".csv");
      showToast("اتنزل ملف الطلاب ✅");
    } catch (e) { showToast("معرفتش أصدّر الملف. جرّب تاني."); }
  };
  document.querySelectorAll("[data-mvg]").forEach((b) => b.onclick = () => { const st = teacherCache.find((x) => x.id === b.dataset.mvg); if (st) openMoveGroupDialog(st, teacherGroups, () => renderTeacherDash()); });
  document.querySelectorAll("[data-snotes]").forEach((b) => b.onclick = () => openStudentNotes(b.dataset.snotes));
  document.querySelectorAll("[data-grq-ok]").forEach((b) => b.onclick = () => teacherAnswerGradeReq(b.dataset.grqOk, true));
  document.querySelectorAll("[data-grq-no]").forEach((b) => b.onclick = () => teacherAnswerGradeReq(b.dataset.grqNo, false));
  document.querySelectorAll("[data-dgf]").forEach((b) => b.onclick = () => { set_dashGradeFilter(b.dataset.dgf); renderTeacherDash(); });
  const dgfSel = document.getElementById("dgf-sel");
  if (dgfSel) dgfSel.onchange = () => { set_dashGradeFilter(dgfSel.value); renderTeacherDash(); };
  window.scrollTo(0, 0);
}

/* الرد على طلب تغيير صف: القبول بينقل الطالب للصف الجديد ويحذف الطلب، والرفض بيسجّله للطالب */
async function teacherAnswerGradeReq(studentId, accept) {
  const r = teacherGradeReqs.find((x) => x.id === studentId);
  if (!r) return;
  if (accept && !await confirmDialog(`نقل ${r.studentName || "الطالب"} من «${r.fromGrade}» لـ «${r.toGrade}»؟`)) return;
  try {
    if (accept) {
      await updateStudent(studentId, { grade: r.toGrade });
      await deleteGradeRequest(studentId);
      showToast(`اتنقل ${r.studentName || "الطالب"} لـ «${r.toGrade}» ✅`, "good");
    } else {
      await setGradeRequestStatus(studentId, { status: "rejected", answeredAt: serverNow(), answeredBy: (fbProfile && fbProfile.name) || "المدرس" });
      showToast("اترفض الطلب.", "good");
    }
    renderTeacherDash();
  } catch (e) { showToast("مشكلة: " + (e.message || e), "bad"); }
}

// بوب-أب تفاصيل الطالب: بياناته + سجل كويزاته وامتحاناته + واتساب للطالب وولي أمره + تعديل رقم ولي الأمر
export function teacherShowStudent(id) {
  const s = teacherCache.find((x) => x.id === id);
  if (!s) return;
  const attempts = lessonsState.attempts.filter((a) => a.studentId === id)
    .sort((a, b) => (b.updatedAt && a.updatedAt ? b.updatedAt.seconds - a.updatedAt.seconds : 0));
  const avg = studentQuizAvg(id);
  const ov = document.createElement("div");
  ov.className = "overlay";
  ov.innerHTML = T("teacher.teacherShowStudent", { groupLabel, GRADES, attempts, avg, esc, fmtTs, s, stageOfGrade, teacherExams: lessonsState.exams, teacherLessons: lessonsState.lessons, teacherQuizzes: lessonsState.quizzes, waLink });
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  document.body.appendChild(ov);
  ov.querySelector("#ov-close").onclick = () => ov.remove();
  ov.querySelector("#ov-mvg").onclick = () => { ov.remove(); openMoveGroupDialog(s, teacherGroups, () => renderTeacherDash()); };
  ov.querySelectorAll("#ov-preport, #ov-cert").forEach((a) => a.addEventListener("click", () => ov.remove()));
  ov.querySelector("#gr-save").onclick = async () => {
    const v = ov.querySelector("#gr-edit").value;
    const m = ov.querySelector("#gr-msg");
    try {
      await useCases.changeStudentGrade(id, v);
      s.grade = v;
      m.className = "msg good"; m.textContent = "اتحفظ الصف الجديد ✅";
    } catch (e) { m.className = "msg bad"; m.textContent = "مشكلة: " + (e.message || e); }
  };
  ov.querySelector("#pp-save").onclick = async () => {
    const v = normalizeEgPhone(ov.querySelector("#pp-edit").value);
    const m = ov.querySelector("#pp-msg");
    if (!v) { m.className = "msg bad"; m.textContent = "اكتب رقم مصري صح (11 رقم يبدأ بـ 01)."; return; }
    try {
      await useCases.saveParentPhone(id, v);
      s.parentPhone = v;
      m.className = "msg good"; m.textContent = "اتحفظ الرقم ✅";
      setTimeout(() => { ov.remove(); renderTeacherDash(); }, 900);
    } catch (e) { m.className = "msg bad"; m.textContent = "مشكلة: " + (e.message || e); }
  };
}

var teacherAddReqs = [];
/* قبول/رفض طلب طالب عاوز يضيف المدرس ده: القبول بيضيفه لـ teacherIds بتاعة الطالب
   (القواعد بتسمح بده بس لو الطلب موجود ومعلّق وموجّه لنفس المدرس) */
async function teacherAnswerAddReq(id, accept) {
  const r = teacherAddReqs.find((x) => x.id === id);
  if (!r) return;
  try {
    await useCases.answerJoinRequest(r, accept, fbUser.uid);
    renderTeacherDash();
  } catch (e) { await alertDialog("مشكلة: " + (e.message || e)); }
}

async function teacherSetStatus(id, status) {
  try {
    const s = teacherCache.find((x) => x.id === id);
    await useCases.changeStudentStatus(s || { id }, status);
    await teacherLoad();
    renderTeacherDash();
  } catch (e) { await alertDialog("مشكلة: " + (e.message || e)); }
}

async function teacherResetStudent(id) {
  const s = teacherCache.find((x) => x.id === id);
  if (!s) return;
  if (isPhoneAuthEmail(s.email)) {
    // طالب بالموبايل: باسورد مؤقت جديد (6 أرقام) بيتعرض للمدرس مرة واحدة، والطالب لازم يغيّره أول دخول. الملف والنتايج مابيتغيروش
    if (!await confirmDialog(`هتولّد باسورد مؤقت جديد لـ ${s.name}. الباسورد القديم هيتقفل فورًا. موافق؟`)) return;
    try {
      const r = await useCases.resetStudentTempPassword(s);
      showTempPasswordDialog({ name: s.name, phone: s.phone, temp: r.tempPassword, reset: true });
    } catch (e) { await alertDialog(e && e.code ? authErrAr(e) : "مشكلة: " + (e.message || e)); }
    return;
  }
  if (!await confirmDialog(`هيتبعت إيميل إعادة ضبط الباسورد لـ ${s.email}. موافق؟`)) return;
  try {
    await useCases.sendPasswordReset(s.email);
    await alertDialog("اتبعت الإيميل ✅ الطالب يفتحه ويعمل باسورد جديد.");
  } catch (e) { await alertDialog(authErrAr(e)); }
}

/* إيقاف طالب مؤقتًا عن محتوى المدرس ده بس (من غير ما يتأثر باقي مدرسيه): بنضيف/نشيل uid المدرس في suspendedBy */
async function teacherSuspendToggle(id, suspend) {
  const s = teacherCache.find((x) => x.id === id);
  if (!s) return;
  try {
    await useCases.suspendStudentForTeacher(id, fbUser.uid, suspend);
    showToast(suspend ? `اتوقف ${s.name} عن محتواك مؤقتًا ⛔` : `رجع وصول ${s.name} لمحتواك ✅`, "good");
    await teacherLoad();
    renderTeacherDash();
  } catch (e) { await alertDialog("مشكلة: " + (e.message || e)); }
}

/* حذف نهائي: مودال تأكيد بيوضح إن المحاولات والتقييمات والبيانات كلها هتتمسح */
function teacherDeleteStudent(id) {
  const s = teacherCache.find((x) => x.id === id);
  if (!s) return;
  confirmDeleteStudent(s, async () => { await teacherLoad(); renderTeacherDash(); });
}

/* صفحة النقل الجماعي للمدرس — طلابه المقبولين بس */
export async function renderTeacherTransfer() {
  if (bailIfSignedOut()) return; // رندر متأخر بعد الخروج يرجع للدخول
  if (!fbUser) return renderLogin();
  if (!teacherCache) {
    app.innerHTML = T("teacher.renderTeacherTransfer");
    try { await teacherLoad(); }
    catch (e) { app.innerHTML = T("teacher.renderTeacherTransfer_2", { e, esc }); return; }
  }
  renderTransferPage({
    students: teacherCache || [],
    wrap: (content) => { app.innerHTML = teacherTabs("students") + content + closing(); bindTeacherTabs(); },
    backHash: "#/teacher",
    onDone: async () => { await teacherLoad(); renderTeacherTransfer(); },
  });
}