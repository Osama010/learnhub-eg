/* الواجبات: دوال صافية (من غير DOM ولا Firebase). مسار منفصل تمامًا عن الدرجات (quizAttempts). */
import { stageOfGrade } from "./student.js";

export const HW_MAX_NOTE = 500;
export const HW_PDF_MAX_BYTES = 2 * 1024 * 1024;   // أقصى PDF 2 ميجا (بيتقسم على مستندات Firestore)
export const HW_PDF_CHUNK_CHARS = 600000;           // أقل من حد القواعد (700 ألف) ويتقسم على 4 (base64)
export const HW_PDF_MAX_PARTS = 5;                  // 2MB = حوالي 2.8 مليون حرف base64
export const RETENTION_DAYS = 30;                   // الملفات (صور/PDF) بتتمسح بعد 30 يوم من التسليم، والتسليم نفسه بيفضل
export const WARN_DAYS = 7;                         // تنبيه المدرس قبلها بـ 7 أيام

export function validateHomework({ title, stage, maxGrade }) {
  if (!String(title || "").trim()) return "اكتب عنوان الواجب الأول.";
  if (!stage) return "مفيش مرحلة مسجل فيها — راجع الأدمن.";
  const m = Number(maxGrade);
  if (!Number.isInteger(m) || m < 1 || m > 1000) return "الدرجة الكبرى لازم تكون رقم صحيح من 1 لـ 1000.";
  return null;
}

export function buildHomework({ uid, profile, title, desc, stage, grade, groups, dueAt, maxGrade, createdAt }) {
  return {
    teacherId: uid, teacherName: (profile && profile.name) || "", subject: (profile && profile.subject) || "",
    title: String(title).trim(), desc: String(desc || "").trim(), stage, grade: grade || "",
    groupIds: (groups || []).map((g) => g.id), groupNames: (groups || []).map((g) => g.name), dueAt: dueAt || "", maxGrade: Number(maxGrade), createdAt,
  };
}

/* الواجب ده يخص الصف ده؟ (صف محدد أو كل صفوف المرحلة) */
export function hwVisibleFor(hw, studentGrade, myGroupIds) {
  if (hw.groupIds && hw.groupIds.length) return !!myGroupIds && hw.groupIds.some((id) => myGroupIds.has(id)); // واجب لمجموعات: الأعضاء بس
  if (hw.grade) return hw.grade === studentGrade;
  return stageOfGrade(studentGrade) === hw.stage;
}

export const subId = (hwId, studentId) => hwId + "_" + studentId;

/* حالة الواجب عند الطالب: todo | late | submitted | graded */
export function hwState(hw, sub, today) {
  if (sub && sub.status === "graded") return "graded";
  if (sub) return "submitted";
  if (hw.dueAt && today && today > hw.dueAt) return "late";
  return "todo";
}

export function studentHomeworkList({ homework, subs, grade, suspended, today, myGroupIds }) {
  const byHw = new Map((subs || []).map((s) => [s.hwId, s]));
  const order = { late: 0, todo: 1, submitted: 2, graded: 3 };
  return (homework || [])
    .filter((h) => hwVisibleFor(h, grade, myGroupIds) && !(suspended && suspended.has(h.teacherId)))
    .map((h) => ({ hw: h, sub: byHw.get(h.id) || null, state: hwState(h, byHw.get(h.id), today) }))
    .sort((a, b) => order[a.state] - order[b.state] || (b.hw.createdAt && a.hw.createdAt ? b.hw.createdAt.seconds - a.hw.createdAt.seconds : 0));
}

/** تحقق من ملف PDF قبل الرفع: النوع والحجم ورأس %PDF (بنقرا أول 5 بايت) */
export function validatePdfFile({ name, type, size, head }) {
  if (!/pdf/i.test(type || "") && !/\.pdf$/i.test(name || "")) return "الملف لازم يكون PDF أو صورة.";
  if (!size) return "الملف فاضي.";
  if (size > HW_PDF_MAX_BYTES) return "الـ PDF كبير (" + (size / 1048576).toFixed(1) + " ميجا). أقصى حجم 2 ميجا. قلّل جودة المسح أو قسّمه لملفين.";
  if (head !== "%PDF-") return "الملف ده مش PDF سليم.";
  return null;
}

export function validateSubmission({ imageData, pdf, note }) {
  if (!imageData && !pdf) return "اختار صورة أو ملف PDF للحل الأول.";
  if (String(note || "").length > HW_MAX_NOTE) return "الملاحظة طويلة (أقصى " + HW_MAX_NOTE + " حرف).";
  return null;
}

/** file = { kind: "image" } أو { kind: "pdf", name, size, parts }. prev = تسليم الطالب السابق (لو فيه).
    hadImage / maxParts بيتتبعوا اللي اتكتب قبل كده عشان مسح الملفات بعد 30 يوم يمسح كله (والقواعد ما بتسمحش للطالب بالحذف). */
export function buildSubmission({ hw, studentId, studentName, note, file, prev }) {
  const f = file || { kind: "image" };
  const prevImg = prev ? (prev.hadImage === true || !prev.fileKind) : false;
  const out = {
    hwId: hw.id, hwTitle: hw.title, teacherId: hw.teacherId, studentId, studentName: studentName || "",
    note: String(note || "").trim(), status: "submitted",
    fileKind: f.kind, hadImage: prevImg || f.kind === "image", maxParts: Math.max(prev ? (prev.maxParts || prev.parts || 0) : 0, f.kind === "pdf" ? f.parts : 0),
  };
  if (f.kind === "pdf") { out.fileName = String(f.name || "ملف.pdf").slice(0, 80); out.fileSize = f.size; out.parts = f.parts; }
  return out;
}

/** مدة الاحتفاظ بالملفات: expired = عدى 30 يوم (يتمسح)، soon = فاضل أقل من 7 أيام. التسليم نفسه (الدرجة والملاحظة والبيانات) بيفضل. */
export function fileAgeDays(sub, nowMs) {
  const t = sub && sub.submittedAt && (sub.submittedAt.seconds != null ? sub.submittedAt.seconds * 1000 : +new Date(sub.submittedAt));
  return t ? (nowMs - t) / 86400000 : 0;
}
export function retentionPlan(subs, nowMs) {
  const expired = [], soon = [];
  for (const s of subs || []) {
    if (s.fileDeleted) continue;
    const age = fileAgeDays(s, nowMs);
    if (age >= RETENTION_DAYS) expired.push(s);
    else if (age >= RETENTION_DAYS - WARN_DAYS) soon.push({ sub: s, daysLeft: Math.max(1, Math.ceil(RETENTION_DAYS - age)) });
  }
  return { expired, soon };
}
/** ids المستندات اللي بتخص ملف التسليم (صورة + أجزاء PDF) عشان الحذف ما يلمسش مستند مش موجود */
export function fileDocRefs(sub) {
  const id = sub.id, n = Math.max(sub.maxParts || 0, sub.parts || 0);
  return { image: sub.hadImage === true || !sub.fileKind, chunks: Array.from({ length: n }, (_, i) => id + "_" + i) };
}

export function validateGrade({ grade, maxGrade, feedback }) {
  const g = Number(grade);
  if (grade === "" || grade == null || !Number.isFinite(g)) return "اكتب الدرجة (رقم).";
  if (g < 0) return "الدرجة مينفعش تبقى سالب.";
  if (g > Number(maxGrade)) return "الدرجة أكبر من الدرجة الكبرى (" + maxGrade + ").";
  if (String(feedback || "").length > 1000) return "الملاحظة طويلة (أقصى 1000 حرف).";
  return null;
}

/* قايمة طلاب الواجب عند المدرس: كل طالب مقبول في الصف + حالته */
export function teacherRoster({ hw, students, subs, groups }) {
  const byStu = new Map((subs || []).filter((s) => s.hwId === hw.id).map((s) => [s.studentId, s]));
  const rows = (students || [])
    .filter((s) => (s.status || "approved") === "approved" && (hw.groupIds && hw.groupIds.length
      ? (groups || []).some((g) => hw.groupIds.includes(g.id) && (g.studentIds || []).includes(s.id))
      : hwVisibleFor(hw, s.grade || "")))
    .map((s) => ({ id: s.id, name: s.name || "", sub: byStu.get(s.id) || null }));
  // طالب سلّم وبعدين اتنقل/اتشال: يفضل ظاهر عشان التسليم مايضيعش
  byStu.forEach((sub, sid) => { if (!rows.some((r) => r.id === sid)) rows.push({ id: sid, name: sub.studentName || "", sub }); });
  const rank = (r) => !r.sub ? 2 : r.sub.status === "graded" ? 1 : 0; // اللي محتاج تصحيح الأول
  rows.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "ar"));
  return rows;
}

export function hwCounts(hw, students, subs, groups) {
  const rows = teacherRoster({ hw, students, subs, groups });
  return { total: rows.length, submitted: rows.filter((r) => r.sub).length, toGrade: rows.filter((r) => r.sub && r.sub.status !== "graded").length, graded: rows.filter((r) => r.sub && r.sub.status === "graded").length };
}

/* فلتر قايمة واجبات المدرس: مرحلة + صف + مجموعة (كلها اختيارية، فاضي = الكل). واجب "كل صفوف المرحلة" بيظهر مع أي صف من مرحلته. */
export function filterHomework(list, { stage, grade, group }) {
  return (list || []).filter((h) => (!stage || h.stage === stage)
    && (!grade || !h.grade || h.grade === grade)
    && (!group || (h.groupNames || []).includes(group)));
}
export const homeworkGroups = (list) => [...new Set((list || []).flatMap((h) => h.groupNames || []).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar"));
