/* طلبات تغيير الصف (v22، دومين صافي): الطالب يبعت طلب واحد (مستنده باسمه)،
   والمدرس أو الأدمن يوافق أو يرفض. القواعد بتقفل تعديل الصف المباشر من الطالب. */

/* تحقق من اختيار الطالب: يرجع نص الخطأ أو null */
export function validateGradeRequestChoice(fromGrade, toGrade, allGrades) {
  if (!fromGrade) return "صفك الحالي مش مسجل — كلّم مدرسك.";
  if (!toGrade || !(allGrades || []).includes(toGrade)) return "اختار الصف الجديد.";
  if (toGrade === fromGrade) return "الصف الجديد لازم يكون مختلف عن الحالي.";
  return null;
}

/* مستند الطلب (id = uid الطالب، فمفيش أكتر من طلب مفتوح) */
export function buildGradeRequestDoc({ studentId, studentName, email, fromGrade, toGrade, reason, teacherIds, now }) {
  return {
    studentId,
    studentName: studentName || "",
    email: (email || "").toLowerCase(),
    fromGrade: fromGrade || "",
    toGrade: toGrade || "",
    reason: (reason || "").trim().slice(0, 200),
    teacherIds: teacherIds || [],
    status: "pending",
    createdAt: now,
  };
}

/* حالة الطلب للعرض: نص ودرجة لون */
export function gradeRequestState(req) {
  if (!req) return { kind: "none" };
  if (req.status === "pending") return { kind: "pending" };
  if (req.status === "rejected") return { kind: "rejected" };
  return { kind: "none" }; // المقبول بيتحذف بعد نقل الصف
}
