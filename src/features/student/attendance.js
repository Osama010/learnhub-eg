import { fbStudentId, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { renderLogin } from "../auth/login.js";
import { closing } from "../../shared/common.js";
import { bailIfSignedOut } from "../../shared/toast.js";
import { bindStudentTabs, studentData, studentLoadAll, studentTabs } from "./shell.js";
import { listAttendanceOfStudent } from "../../main/data.js";
import { dayLabel, monthKey, monthLabel, rateOf, sortSessions, statusIn, todayKey } from "../../domain/attendance.js";

/* ---------- حضوري (شاشة الطالب) ----------
   قراءة واحدة عند فتح الشاشة: كل جلسات الحضور اللي فيها اسم الطالب عند مدرسيه.
   مفيش أي كتابة من هنا — التصحيح عند المدرس وبيتسجل في سجل الحضور. */
let cache = { sid: "", sessions: null };

/* نسبة حضور الطالب الكلية (قراءة واحدة بتتكاش) — للرئيسية. null لو مفيش حضور مسجل */
export async function sAttendanceOverall() {
  const sid = fbStudentId();
  if (!studentData.teachers || !studentData.teachers.length) await studentLoadAll();
  if (cache.sid !== sid || !cache.sessions) cache = { sid, sessions: sortSessions(await listAttendanceOfStudent(sid, (studentData.teachers || []).map((t) => t.id))) };
  const mine = (cache.sessions || []).filter((s) => statusIn(s, sid));
  const r = rateOf(mine, sid);
  return r.total ? r.pct : null;
}

export async function renderStudentAttendance() {
  if (bailIfSignedOut()) return; // رندر متأخر بعد الخروج يرجع للدخول
  if (!fbUser) return renderLogin();
  app.innerHTML = T("student.attLoading");
  const sid = fbStudentId();
  try {
    if (!studentData.teachers || !studentData.teachers.length) await studentLoadAll();
    if (cache.sid !== sid || !cache.sessions) {
      cache = { sid, sessions: sortSessions(await listAttendanceOfStudent(sid, (studentData.teachers || []).map((t) => t.id))) };
    }
  } catch (e) { app.innerHTML = T("student.attError", { e, esc }); return; }
  const sessions = (cache.sessions || []).filter((s) => statusIn(s, sid));
  const ym = monthKey(todayKey());
  const rate = rateOf(sessions.filter((s) => s.month === ym), sid);
  const overall = rateOf(sessions, sid);
  const teacherName = (tid) => (((studentData.teachers || []).find((t) => t.id === tid)) || {}).name || "";
  const recentHtml = sessions.length
    ? sessions.slice(-6).reverse().map((s) => `<div class="btnrow" style="justify-content:space-between; padding:8px 4px; border-bottom:1px solid var(--line);">
        <span><b>${esc(dayLabel(s.date))}</b>${teacherName(s.teacherId) ? `<span class="muted u-fs125px"> · ${esc(teacherName(s.teacherId))}</span>` : ""}${s.group ? `<span class="muted u-fs125px"> · ${esc(s.group)}</span>` : ""}</span>
        <span style="font-weight:700; color:${statusIn(s, sid) === "p" ? "#0f766e" : "#b91c1c"};">${statusIn(s, sid) === "p" ? "✓ حاضر" : "✗ غائب"}</span>
      </div>`).join("")
    : `<p class="muted">مفيش حضور مسجل لسه — أول ما مدرسك يسجّل حضور حصة، هتلاقيها هنا.</p>`;
  app.innerHTML = T("student.attPage", { closing, esc, monthLabel: monthLabel(ym), overall, rate, recentHtml, studentTabs });
  bindStudentTabs();
  window.scrollTo(0, 0);
}
