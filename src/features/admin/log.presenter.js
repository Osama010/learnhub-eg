/* Presenter السجل والإحصائيات والإعلان العام (الأدمن): دوال صافية. */
import { tsToDate } from "../../domain/format.js";
import { subDateStr } from "../../domain/subscription.js";

/** تصفية سجل الأدمن بالحركة والتاريخ (from/to بصيغة yyyy-mm-dd). */
export function filterAdminLog(log, f) {
  let list = (log || []).slice();
  if (f.action) list = list.filter((l) => l.action === f.action);
  if (f.from) list = list.filter((l) => { const d = tsToDate(l.at); return d && subDateStr(d) >= f.from; });
  if (f.q && String(f.q).trim()) {
    const q = String(f.q).trim().toLowerCase();
    list = list.filter((l) => [l.action, l.targetName, l.details, l.by].some((v) => String(v || "").toLowerCase().includes(q)));
  }
  if (f.to) list = list.filter((l) => { const d = tsToDate(l.at); return d && subDateStr(d) <= f.to; });
  return list;
}

/** سجل الأدمن كـ CSV (بـ BOM عشان العربي يظهر صح في Excel). fmt بتحوّل وقت الحركة لنص. */
export function adminLogCsv(list, fmt) {
  const cell = (c) => { let s = String(c == null ? "" : c); if (/^[=+\-@\t\r ]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rows = [["التاريخ", "الحركة", "الهدف", "التفاصيل", "بواسطة"]].concat((list || []).map((l) => [fmt(l.at), l.action || "", l.targetName || "", l.details || "", l.by || ""]));
  return "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** عدد الطلاب المقبولين والمعلّقين. */
export function studentStatusCounts(students) {
  return { approved: (students || []).filter((s) => s.status === "approved").length, pending: (students || []).filter((s) => s.status === "pending").length };
}

/** رسالة خطأ لنص الإعلان أو null. */
export const validateBroadcastText = (text) => (text ? null : "اكتب نص الإعلان الأول.");

/** آخر لحظة في يوم الانتهاء (بعد days أيام من now). */
export function broadcastUntil(days, now) { const until = new Date(now.getTime()); until.setDate(until.getDate() + days); until.setHours(23, 59, 59, 0); return until; }
