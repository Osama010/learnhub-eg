/* Presenter الحضور: قوايم الصفوف والمجموعات، جدول السجل، تصدير Excel، ونص تنبيه ولي الأمر (دوال صافية). */
import { GRADES } from "../../domain/student.js";
import { dateColumns, dayLabel, monthLabel, statusIn } from "../../domain/attendance.js";

/** صفوف المدرس مرتبة بترتيب المنصة، ولو مفيش طلاب بنعرض الصفوف اللي ليها حضور مسجل. */
export function gradeOptions(students, sessions) {
  const have = new Set((students || []).map((s) => s.grade).filter(Boolean));
  (sessions || []).forEach((s) => { if (s.grade) have.add(s.grade); });
  const known = GRADES.filter((g) => have.has(g));
  const extra = [...have].filter((g) => !GRADES.includes(g)).sort((a, b) => String(a).localeCompare(String(b), "ar"));
  return known.concat(extra);
}

/** أسماء المجموعات المسجلة في شهر معين لصف معين (من غير تكرار). */
export function groupOptions(sessions, grade) {
  const set = new Set();
  (sessions || []).forEach((s) => { if ((!grade || s.grade === grade) && s.group) set.add(s.group); });
  return [...set].sort((a, b) => String(a).localeCompare(String(b), "ar"));
}

/** الجلسة اللي بتخص (صف + مجموعة) في يوم معين من قايمة جلسات محمّلة. */
export function sessionOf(sessions, date, grade, group) {
  return (sessions || []).find((s) => s.date === date && s.grade === grade && (s.group || "") === (group || "")) || null;
}

const csvCell = (c) => {
  let s = String(c == null ? "" : c);
  if (/^[=+\-@\t\r ]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
};
const csvRow = (cells) => cells.map(csvCell).join(",");

/** سجل الحضور كـ CSV (بـ BOM عشان العربي يظهر صح في Excel). */
export function attCsv({ grade, group, month, sessions, rows, teacherName }) {
  const dates = dateColumns(sessions);
  const lines = [];
  lines.push(csvRow(["سجل الحضور", teacherName || "", grade || "", group || "كل المجموعات", monthLabel(month)]));
  lines.push("");
  lines.push(csvRow(["الطالب", ...dates.map(dayLabel), "حاضر", "غائب", "النسبة"]));
  const byDate = new Map((sessions || []).map((s) => [s.date, s]));
  rows.forEach((r) => {
    lines.push(csvRow([
      r.name,
      ...dates.map((d) => { const st = statusIn(byDate.get(d), r.sid); return st === "p" ? "حاضر" : st === "a" ? "غائب" : ""; }),
      r.present, r.absent, r.pct + "%",
    ]));
  });
  return "\ufeff" + lines.join("\r\n") + "\r\n";
}

/** نص تنبيه ولي الأمر — بيراجع قبل ما يبعته من واتساب. */
export function attWaText(row, { grade, group, teacherName }) {
  const where = [group, grade].filter(Boolean).join(" — ");
  return "السلام عليكم، بنبلغكم إن " + row.name + " غاب " + row.absent + " من " + row.total + " حصة"
    + (where ? " في " + where : "") + ". نسبة حضوره " + row.pct + "%."
    + " الحضور المنتظم بيفرق في المستوى — لو فيه ظرف أو الغياب متسجل بالغلط كلمونا."
    + (teacherName ? " — " + teacherName : "");
}
