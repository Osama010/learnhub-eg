import { subInfo } from "./subscription.js";

/* نوع إشعار تغيّر حالة الدخول: init = أول إشعار بعد فتح الصفحة (لازم يشتغل)،
   refresh = نفس المستخدم (تجديد توكن تلقائي/الرجوع من تبويب تاني: تجاهل، وإلا بيتعمل رندر كامل يمسح الفورم),
   switch = دخول/خروج/تبديل حساب (لازم يشتغل). prevUid: undefined يعني لسه مفيش إشعار اتستلم. */
export function authEventKind(prevUid, nextUid) {
  if (prevUid === undefined) return "init";
  if (prevUid === nextUid) return "refresh";
  return "switch";
}

/* تحديد دور المستخدم من السجلات اللي اتقرت له: أدمن أساسي، أدمن إضافي، مدرس، طالب. من غير قراءة ولا DOM. */
export function roleFromRecords({ uid, isBaseAdmin, adminDoc, teacher, student, studentId }) {
  if (isBaseAdmin) return { role: "admin", profile: null };
  // مشرف موقوف من الأدمن الأساسي: دور مميز يوريه رسالة واضحة، والقواعد قافلة بياناته
  if (adminDoc && adminDoc.active === false) return { role: "adminSuspended", profile: { id: uid, ...adminDoc } };
  if (adminDoc) return { role: "admin", profile: { id: uid, ...adminDoc } };
  if (teacher && teacher.active !== false) {
    const profile = { id: uid, ...teacher };
    // مدرس اشتراكه انتهى: دور مميز يوريه رسالة التجديد، والقواعد بتقفل محتواه على طلابه
    return { role: subInfo(profile).status === "expired" ? "teacherSubExpired" : "teacher", profile };
  }
  // مدرس موقوف من الأدمن: دور مميز عشان تظهر له رسالة واضحة بدل "مش حساب مدرس"
  if (teacher && teacher.active === false) return { role: "teacherSuspended", profile: { id: uid, ...teacher } };
  if (student) return { role: student.status === "approved" ? "student" : "blocked", profile: { id: studentId || uid, ...student } };
  return { role: "unknown", profile: null };
}
