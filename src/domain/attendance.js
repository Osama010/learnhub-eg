/* حضور الطلاب: منطق صافي (مفيش DOM ولا Firebase ولا حالة عامة).
   الجلسة = حضور صف في يوم واحد: teacherId + date + grade + group، وكل طالب ليه حالة واحدة (حاضر/غائب). */

export const ATT_STATUS = { p: "حاضر", a: "غائب" };
export const ATT_MARK = { p: "✓ حاضر", a: "✗ غائب" };

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const AR_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const pad2 = (n) => (n < 10 ? "0" + n : String(n));

/** مفتاح اليوم المحلي YYYY-MM-DD (مش UTC عشان اليوم ما يتزحلقش مع فارق التوقيت). */
export function dayKey(d) {
  const x = d instanceof Date ? d : new Date(d == null ? Date.now() : d);
  return x.getFullYear() + "-" + pad2(x.getMonth() + 1) + "-" + pad2(x.getDate());
}
export const todayKey = () => dayKey(new Date());

export function monthKey(day) { return String(day || "").slice(0, 7); }

export function monthLabel(ym) {
  const [y, m] = String(ym || "").split("-");
  const i = Number(m) - 1;
  return (AR_MONTHS[i] || m || "") + " " + (y || "");
}

/** الشهر اللي بعده أو اللي قبله (delta بالسالب) بصيغة YYYY-MM. */
export function shiftMonth(ym, delta) {
  const [y, m] = String(ym || "").split("-").map(Number);
  const d = new Date(y, (m - 1) + Number(delta || 0), 1);
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1);
}

/** «السبت 29 نوفمبر» — للعرض في الشاشات. */
export function dayLabel(day) {
  const [y, m, d] = String(day || "").split("-").map(Number);
  if (!y || !m || !d) return String(day || "");
  return AR_DAYS[new Date(y, m - 1, d).getDay()] + " " + d + " " + (AR_MONTHS[m - 1] || "");
}

/** جزء آمن من معرّف المستند: مسافات لشرطات، ومن غير الرموز اللي بتكسر مسار Firestore. */
export function attSlug(v) {
  const s = String(v == null ? "" : v).trim().replace(/\s+/g, "-").replace(/[\/\\#?\[\]*~]/g, "");
  return s.slice(0, 40) || "-";
}

/** معرّف جلسة الحضور: يوم + صف + مجموعة (كلهم مقروءين وبيرتّبوا بالتاريخ). */
export function sessionIdOf(date, grade, group) {
  return [String(date || ""), attSlug(grade), attSlug(group || "عام")].join("__");
}

/** إعادة حساب عدادات الجلسة بعد تصحيح حالة طالب. */
export function recount(entries) {
  const list = entries || [];
  const present = list.filter((e) => e.status === "p").length;
  return { present, absent: list.length - present, total: list.length };
}

/** مستند الجلسة اللي بيتكتب في دفعة واحدة (بيانات بس — التوقيتات بيضيفها الريبوزيتوري). */
export function buildSession({ teacherId, date, grade, group, students, statuses, by }) {
  const list = students || [];
  const st = statuses || {};
  const entries = list.map((s) => ({ sid: s.id, name: s.name || "", status: st[s.id] === "a" ? "a" : "p" }));
  return {
    teacherId: teacherId || "",
    date: String(date || ""),
    month: monthKey(date),
    grade: grade || "",
    group: group || "",
    entries,
    studentIds: entries.map((e) => e.sid),
    counts: recount(entries),
    savedBy: by || "",
  };
}

/** الفروق بين حضور محفوظ وحضور جديد — كل تغيير بيتسجل في سجل التعديلات. */
export function diffEntries(prevEntries, nextEntries) {
  const before = new Map((prevEntries || []).map((e) => [e.sid, e.status]));
  return (nextEntries || [])
    .filter((e) => before.has(e.sid) && before.get(e.sid) !== e.status)
    .map((e) => ({ sid: e.sid, studentName: e.name || "", fromStatus: before.get(e.sid), toStatus: e.status }));
}

export function sortSessions(list) {
  return (list || []).slice().sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) || String(a.grade || "").localeCompare(String(b.grade || ""), "ar"));
}

export function sessionsOfMonth(list, ym) {
  return sortSessions((list || []).filter((s) => s.month === ym));
}

/** أيام الحضور المسجلة في الشهر (أعمدة جدول السجل). */
export function dateColumns(sessions) {
  const seen = new Map();
  (sessions || []).forEach((s) => { if (s.date && !seen.has(s.date)) seen.set(s.date, true); });
  return [...seen.keys()].sort();
}

/** حالة طالب في جلسة معينة من غير ما نلف على كل الطلاب. */
export function statusIn(session, sid) {
  const e = ((session && session.entries) || []).find((x) => x.sid === sid);
  return e ? e.status : "";
}

/** صفوف الملخص: لكل طالب عدد الحضور والغياب والنسبة (الاسم الأحدث من الجلسات). */
export function studentRows(sessions) {
  const map = new Map();
  sortSessions(sessions).forEach((s) => {
    (s.entries || []).forEach((e) => {
      const r = map.get(e.sid) || { sid: e.sid, name: e.name || "طالب", present: 0, absent: 0, total: 0, pct: 0 };
      if (e.name) r.name = e.name;
      r.total += 1;
      if (e.status === "p") r.present += 1; else r.absent += 1;
      map.set(e.sid, r);
    });
  });
  const out = [...map.values()];
  out.forEach((r) => { r.pct = r.total ? Math.round((r.present / r.total) * 100) : 0; });
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name), "ar"));
}

/** حضور طالب واحد: النسبة + عدد الحصص المتتالية اللي حضرها + آخر حالة. */
export function rateOf(sessions, sid) {
  const mine = sortSessions(sessions).filter((s) => ((s.entries || []).some((e) => e.sid === sid)));
  let present = 0, absent = 0, streak = 0, streakOn = true;
  for (let i = mine.length - 1; i >= 0; i--) {
    const st = statusIn(mine[i], sid);
    if (st === "p") present += 1; else if (st === "a") absent += 1;
    if (streakOn && st === "p") streak += 1; else streakOn = false;
  }
  const total = present + absent;
  const last = mine.length ? mine[mine.length - 1] : null;
  return { present, absent, total, pct: total ? Math.round((present / total) * 100) : 0, streak, lastDate: last ? last.date : "", lastStatus: last ? statusIn(last, sid) : "" };
}

/** متوسط حضور الصف: إجمالي الحضور ÷ إجمالي التسجيلات (مش متوسط نسب). */
export function groupAverage(sessions) {
  let present = 0, total = 0;
  (sessions || []).forEach((s) => (s.entries || []).forEach((e) => { total += 1; if (e.status === "p") present += 1; }));
  return total ? Math.round((present / total) * 100) : 0;
}

/** الطلاب اللي محتاجين تدخل: نسبته أقل من الحد (بعد حصتين على الأقل عشان ما نظلمش حد). */
export function atRiskRows(rows, minPct = 70) {
  return (rows || []).filter((r) => r.total >= 2 && r.pct < minPct).sort((a, b) => a.pct - b.pct);
}
