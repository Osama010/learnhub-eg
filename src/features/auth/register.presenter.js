/* Presenter شاشة التسجيل: دوال صافية (من غير DOM). بتحوّل بيانات الفورم الخام لقيم نضيفة أو لرسالة خطأ للعرض. */
import { normalizeEgPhone, stageOfGrade } from "../../domain/student.js";

export const REG_DUPLICATE_MSG = "الرقم ده مسجل قبل كده. سجّل دخولك بيه، ولو نسيت الباسورد كلّم مدرسك يولّدلك باسورد مؤقت جديد.";

/** raw: {name,phone,grade,parentPhone,password,password2,teacherIds} كما اتكتبت. بترجّع {error} أو {values}. */
export function presentRegistration(raw) {
  const name = String(raw.name || "").trim();
  const grade = raw.grade;
  const phone = normalizeEgPhone(raw.phone) || "";
  const parentPhone = normalizeEgPhone(raw.parentPhone) || "";
  const password = String(raw.password || "");
  const password2 = String(raw.password2 || "");
  const teacherIds = raw.teacherIds || [];
  if (!name) return { error: "اكتب اسمك." };
  if (!phone) return { error: "اكتب رقم موبايلك (11 رقم يبدأ بـ 01) — ده اللي هتدخل بيه." };
  if (!grade) return { error: "اختار السنة الدراسية." };
  if (!parentPhone) return { error: "اكتب رقم موبايل ولي الأمر مصري صح (11 رقم يبدأ بـ 01)." };
  if (parentPhone === phone) return { error: "رقم ولي الأمر لازم يكون مختلف عن رقمك." };
  if (password.length < 6) return { error: "الباسورد لازم يكون 6 أحرف أو أرقام على الأقل." };
  if (password !== password2) return { error: "الباسوردين مش زي بعض." };
  if (!teacherIds.length) return { error: "اختار مدرس واحد على الأقل." };
  return { values: { name, phone, grade, parentPhone, password, teacherIds } };
}

/** المدرس اللي معملوله قبل ميزة المراحل (مفيش stages) يظهر لكل المراحل. */
export function teacherShownForGrade(stagesCsv, grade, gradesCsv) {
  const st = stageOfGrade(grade);
  const stages = String(stagesCsv || "").split(",").filter(Boolean);
  const grades = String(gradesCsv || "").split(",").filter(Boolean); // مدرس معاه صفوف محددة: بنطابق الصف نفسه
  if (grade && grades.length) return grades.includes(grade);
  return !st || !stages.length || stages.includes(st);
}
