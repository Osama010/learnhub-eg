/* Presenter مدفوعات الشهرية (المدرس): دوال صافية للعرض. */
import { monthLabel, STATUS_LABEL } from "../../domain/payments.js";
import { analyticsCsv } from "./analytics.presenter.js";

/** تنسيق مبلغ: 300 → "300 ج.م" */
export const money = (x) => (Number(x) || 0) + " ج.م";

/** "2026-12-03" → "3 ديسمبر" */
export function fmtDay(s) {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return s || "";
  return Number(m[3]) + " " + monthLabel(m[1] + "-" + m[2]).split(" ")[0];
}

/** نسبة التحصيل لشريط التقدم. */
export const collectPct = (sum) => (sum.expected > 0 ? Math.min(100, Math.round((sum.collected / sum.expected) * 100)) : 0);

/** class الشارة حسب الحالة. */
export const statusChipCls = (st) => (st === "paid" ? "chip green" : st === "part" ? "chip amber" : st === "unpaid" ? "chip red" : "chip");

/** مجموعات المدرس كخيارات فلتر + خريطة طالب→اسم مجموعة. */
export function groupTools(groups) {
  const labelOf = {};
  (groups || []).forEach((g) => (g.studentIds || []).forEach((sid) => { labelOf[sid] = g.name || ""; }));
  const membersOf = (gid) => {
    const g = (groups || []).find((x) => x.id === gid);
    return new Set((g && g.studentIds) || []);
  };
  return { labelOf, membersOf };
}

/** أسماء صفوف المدرس (من ملفه: stages → grades أو grades مباشرة). */
export function teacherGrades(profile, gradesOfStage) {
  const direct = (profile && profile.grades) || [];
  if (direct.length) return direct.slice();
  const out = [];
  ((profile && profile.stages) || []).forEach((st) => gradesOfStage(st).forEach((g) => { if (!out.includes(g)) out.push(g); }));
  return out;
}

/** CSV مدفوعات شهر: نفس الصفوف المعروضة بعد الفلترة — اللي شايفه المدرس هو اللي بينزل. */
export function paymentsCsv(rows) {
  const out = [["الاسم", "الصف", "المجموعة", "المطلوب", "المدفوع", "المتبقي", "الحالة", "تاريخ الدفع", "ملاحظة"]];
  (rows || []).forEach((r) => {
    const d = r.paidAt && r.paidAt.toDate ? r.paidAt.toDate() : (r.paidAt ? new Date(r.paidAt) : null);
    out.push([r.name, r.grade, r.group || "", r.required, r.paid, r.remaining, STATUS_LABEL[r.status] || r.status, d && !isNaN(d) ? d.toISOString().slice(0, 10) : "", r.note || ""]);
  });
  return analyticsCsv(out);
}
