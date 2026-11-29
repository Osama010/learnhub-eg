/* Presenter شاشة التسجيل: دوال صافية (من غير DOM). بتحوّل بيانات الفورم الخام لقيم نضيفة أو لرسالة خطأ للعرض. */
import { normalizeEgPhone, stageOfGrade } from "../../domain/student.js";

export const REG_DUPLICATE_MSG = "الرقم ده مسجل قبل كده. سجّل دخولك بيه، ولو نسيت الباسورد كلّم مدرسك يولّدلك باسورد مؤقت جديد.";

/** raw: {name,phone,grade,parentPhone,password,password2,teacherIds} كما اتكتبت.
   بيرجّع {errors: [{f, msg}...]} بكل الحقول الغلط مرة واحدة، أو {values} لو كل حاجة صح. */
export function presentRegistrationAll(raw) {
  const name = String(raw.name || "").trim();
  const grade = raw.grade;
  const phone = normalizeEgPhone(raw.phone) || "";
  const parentPhone = normalizeEgPhone(raw.parentPhone) || "";
  const password = String(raw.password || "");
  const password2 = String(raw.password2 || "");
  const teacherIds = raw.teacherIds || [];
  const errors = [];
  if (!name) errors.push({ f: "name", msg: "اكتب اسمك." });
  else if (name.length < 3) errors.push({ f: "name", msg: "اكتب اسمك كامل (3 حروف على الأقل) — القواعد بترفض الأسماء الأقصر." });
  if (!phone) errors.push({ f: "phone", msg: "اكتب رقم موبايلك (11 رقم يبدأ بـ 01) — ده اللي هتدخل بيه." });
  if (!grade) errors.push({ f: "grade", msg: "اختار السنة الدراسية." });
  if (!parentPhone) errors.push({ f: "parentPhone", msg: "اكتب رقم موبايل ولي الأمر مصري صح (11 رقم يبدأ بـ 01)." });
  else if (parentPhone === phone) errors.push({ f: "parentPhone", msg: "رقم ولي الأمر لازم يكون مختلف عن رقمك." });
  if (password.length < 6) errors.push({ f: "password", msg: "الباسورد لازم يكون 6 أحرف أو أرقام على الأقل." });
  else if (password !== password2) errors.push({ f: "password2", msg: "الباسوردين مش زي بعض." });
  if (!teacherIds.length) errors.push({ f: "teacherIds", msg: "اختار مدرس واحد على الأقل." });
  if (errors.length) return { errors };
  return { values: { name, phone, grade, parentPhone, password, teacherIds } };
}

/** raw: {name,phone,grade,parentPhone,password,password2,teacherIds} كما اتكتبت. بترجّع {error} أو {values}. */
export function presentRegistration(raw) {
  const r = presentRegistrationAll(raw);
  if (r.errors) return { error: r.errors[0].msg };
  return r;
}

/** المدرس اللي معملوله قبل ميزة المراحل (مفيش stages) يظهر لكل المراحل. */
export function teacherShownForGrade(stagesCsv, grade, gradesCsv) {
  const st = stageOfGrade(grade);
  const stages = String(stagesCsv || "").split(",").filter(Boolean);
  const grades = String(gradesCsv || "").split(",").filter(Boolean); // مدرس معاه صفوف محددة: بنطابق الصف نفسه
  if (grade && grades.length) return grades.includes(grade);
  return !st || !stages.length || stages.includes(st);
}
