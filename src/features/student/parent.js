import { fbProfile, fbStudentId, fbUser } from "../../core/session.js";
import { esc } from "../../core/utils.js";
import { parentLink, parentSnapshot, parentText, newParentCode } from "../../domain/parent.js";
import { PIN_RE, portalAttendanceRows, portalEntry, portalGrades, portalHomeworkRows, portalKeyMaterial, portalLessonRows, portalPoints, portalTeachers, portalWeak } from "../../domain/parent-portal.js";
import { badgesOf, passedCountOf, pointsOf, watchedCountOf } from "../../domain/progress.js";
import { sLessonOpen } from "../../domain/reporting.js";
import { sLevelFor } from "../../domain/student.js";
import { streakInfo } from "../../domain/study-plan.js";
import { todayKey } from "../../domain/attendance.js";
import { studentHomeworkList } from "../../domain/homework.js";
import { weakAreas } from "../../domain/weak-points.js";
import { deleteParentView, deletePortalChild, findParentViewOf, listAttendanceOfStudent, listByTeacherIn, listGroupsOfStudent, listHomeworkSubsOfStudent, saveParentView, savePortalChild } from "../../main/data.js";
import { levelProgressPct } from "./levels.presenter.js";
import { initUserState, usGet, usSet } from "../../shared/user-state.js";
import { sSuspendedSet, sVisible, sWatchedSet, studentData } from "./shell.js";
import { sha256Hex } from "../../shared/hash.js";
import { alertDialog, confirmDialog } from "../../shared/toast.js";

/* ---------- وضع ولي الأمر ----------
   الطالب بيعمل لينك سرّي (كود عشوائي طويل). ولي الأمر بيفتحه من غير حساب ويشوف ملخص تقدّم الطالب للقراءة بس.
   الملخص لقطة بيكتبها الطالب نفسه (الاسم الأول، الصف، الأرقام) ومفيهاش موبايل ولا إيميل ولا كلمات سر. بتتحدّث لما الطالب يفتح المنصة. الطالب يوقف اللينك في أي وقت. */
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
const base = () => location.href;
export function snapshotNow() {
  const d = studentData, lessons = (d.lessons || []).filter((l) => sVisible(l) && sLessonOpen(l));
  const weak = weakAreas({ attempts: d.attempts, quizzes: (d.quizzes || []).filter(sVisible), exams: (d.exams || []).filter(sVisible), lessons });
  const ws = sWatchedSet();
  return parentSnapshot({ uid: fbStudentId(), profile: fbProfile, watched: lessons.filter((l) => ws.has(l.id)).length, lessons: lessons.length, attempts: d.attempts, quizzes: d.quizzes, weak, streak: streakInfo(fbProfile && fbProfile.activityDays, Date.now()), now: Date.now() });
}
async function sync(code) {
  try {
    const snap = snapshotNow(), sig = JSON.stringify({ ...snap, updatedAt: 0 }), last = JSON.parse(lsGet("t4kParentSync_" + fbStudentId()) || "{}");
    if (last.sig === sig && Date.now() - last.at < 6 * 3600000) return;
    await saveParentView(code, snap);
    await syncPortal(snap); // لو مفيش كود بوابة بتعدّي بهدوء؛ لو فشلت الكتابة المؤشر ميتسجلش فتتعاد المرة الجاية
    lsSet("t4kParentSync_" + fbStudentId(), JSON.stringify({ sig, at: Date.now() }));
  } catch (_) {}
}
/* مفتاح فهرس البوابة = SHA-256 hex لـ «رقم ولي الأمر:الكود» — الكود هو اللي بيحمي المستند */
export async function portalKeyOf(phone, pin) { return sha256Hex(portalKeyMaterial(phone, pin)); }
/* اللقطة الشاملة لبوابة ولي الأمر: كل الأقسام بتتجمّع الأول، وأي فشل بيلغي الكتابة كلها (مفيش لقطة ناقصة) */
async function buildPortalEntry(snap) {
  const p = fbProfile || {};
  if (!p.parentPhone || !PIN_RE.test(p.parentPin || "")) return null;
  const sid = fbStudentId(), tids = (p.teacherIds || []).slice(0, 30);
  const chunks = []; for (let i = 0; i < tids.length; i += 10) chunks.push(tids.slice(i, i + 10));
  const [hw, subs, grp, att] = await Promise.all([
    chunks.length ? Promise.all(chunks.map((c) => listByTeacherIn("homework", c))).then((r) => r.flat()) : [],
    listHomeworkSubsOfStudent(sid),
    listGroupsOfStudent(sid).catch(() => []),
    tids.length ? listAttendanceOfStudent(sid, tids) : [],
  ]);
  const d = studentData, lessons = (d.lessons || []).filter((l) => sVisible(l) && sLessonOpen(l)), ws = sWatchedSet();
  const weak = weakAreas({ attempts: d.attempts, quizzes: (d.quizzes || []).filter(sVisible), exams: (d.exams || []).filter(sVisible), lessons });
  const info = streakInfo(p.activityDays, Date.now());
  const pts = pointsOf({ lessons, attempts: d.attempts, watchedIds: ws }), lv = sLevelFor(pts);
  const hwList = studentHomeworkList({ homework: hw, subs, grade: p.grade || "", suspended: sSuspendedSet(), today: todayKey(), myGroupIds: new Set((grp || []).map((g) => g.id)) });
  return portalEntry({
    uid: sid, name: p.name, grade: p.grade, now: Date.now(), stats: snap.stats,
    points: portalPoints({ pts, levelName: (lv && lv.cur && (lv.cur.icon + " " + lv.cur.name)) || "", levelPct: levelProgressPct(pts, lv), badges: badgesOf({ watched: watchedCountOf(lessons, ws), passed: passedCountOf(d.attempts), streak: info.current }) }),
    teachers: portalTeachers(d.teachers),
    attendance: portalAttendanceRows({ sessions: att, sid }),
    grades: portalGrades({ attempts: d.attempts, quizzes: d.quizzes, exams: d.exams }),
    lessonsList: portalLessonRows({ lessons, watchedIds: ws }),
    homework: portalHomeworkRows({ list: hwList }),
    weak: portalWeak(weak),
  });
}
async function syncPortal(snap) {
  const entry = await buildPortalEntry(snap);
  if (!entry) return;
  const key = await portalKeyOf((fbProfile || {}).parentPhone, (fbProfile || {}).parentPin);
  await savePortalChild(key, fbStudentId(), entry);
}
export function cardHtml(code) {
  const link = code ? parentLink(base(), code) : "";
  return '<div class="card" id="sp-parent"><h2 class="u-fs18px-mt0">👨‍👩‍👦 وضع ولي الأمر</h2>'
    + (code ? '<div class="muted u-fs125px">ابعت اللينك ده لولي أمرك. بيشوف تقدّمك للقراءة بس، ومينفعش يغيّر حاجة.</div><input class="inp" id="pm-link" dir="ltr" readonly value="' + esc(link) + '" style="margin:6px 0;"><div class="btnrow"><button type="button" class="btn sm" id="pm-copy">نسخ اللينك</button><a class="btn sm ghost" id="pm-wa" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(parentText(fbProfile && fbProfile.name, link)) + '">واتساب</a><button type="button" class="btn sm ghost" id="pm-off">إيقاف اللينك</button></div>'
      : '<div class="muted u-fs125px">اعمل لينك سرّي يخلّي ولي أمرك يتابع تقدّمك (دروسك ودرجاتك ونقط ضعفك) من غير ما يحتاج حساب.</div><button type="button" class="btn sm" id="pm-make" style="margin-top:6px;">إنشاء لينك ولي الأمر</button>')
    + '<div class="msg" id="pm-msg"></div></div>';
}
export async function mountParentCard(anchor) {
  try {
    if (!anchor || !fbUser) return;
    await initUserState();
    let code = usGet("parentCode", "");
    const box = document.createElement("div");
    anchor.insertAdjacentElement("afterend", box);
    const draw = () => {
      box.innerHTML = cardHtml(code);
      const msg = (t, good) => { const m = box.querySelector("#pm-msg"); m.textContent = t; m.className = "msg " + (good ? "good" : "bad"); };
      const mk = box.querySelector("#pm-make");
      if (mk) mk.onclick = async () => {
        mk.disabled = true;
        try {
          const old = await findParentViewOf(fbStudentId()); // لو اتعمل من جهاز تاني نستخدم نفس اللينك
          code = old ? old.id : newParentCode();
          const snap = snapshotNow();
          await saveParentView(code, snap);
          await syncPortal(snap); // جزء من نفس الخطوة: لو فشل يفشل إنشاء اللينك برسالة واضحة
          usSet("parentCode", code); draw();
        } catch (e) { mk.disabled = false; msg("معرفتش أعمل اللينك. جرّب تاني."); }
      };
      const cp = box.querySelector("#pm-copy");
      if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(parentLink(base(), code)); msg("اتنسخ ✅", true); } catch (_) { box.querySelector("#pm-link").select(); msg("انسخه من الخانة."); } };
      const off = box.querySelector("#pm-off");
      if (off) off.onclick = async () => { if (!await confirmDialog("إيقاف اللينك؟ ولي الأمر مش هيقدر يفتحه تاني.")) return; off.disabled = true; try { await deleteParentView(code); try { const k = await portalKeyOf((fbProfile || {}).parentPhone, (fbProfile || {}).parentPin); await deletePortalChild(k, fbStudentId()); } catch (_) {} usSet("parentCode", ""); code = ""; draw(); } catch (e) { off.disabled = false; msg("معرفتش أوقفه. جرّب تاني."); } };
    };
    draw();
    if (code) sync(code);
  } catch (e) { console.warn("وضع ولي الأمر مش شغال", e); }
}
