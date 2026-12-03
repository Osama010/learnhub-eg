/* تأكيد الإيميل: مين محتاج يفعّل، وكام ثانية فاضلة على إعادة الإرسال. */
export function verifyRequired({ user, role, profile }) {
  if (!user || user.emailVerified) return false;
  // حساب دخول بالموبايل: الإيميل صناعي ومفيش حاجة تتفعّل (القواعد أصلاً بتسمح بـ isPhoneAccount) — من غير السطر ده كل طالب موبايل كان بيقف عند بوابة التفعيل
  if (/^01\d{9}(\+\d+)?@phone\.elmestar\.app$/i.test(String(user.email || ""))) return false;
  // طالب من غير إيميل مفعّل يقف هنا دايماً (القواعد أصلاً بتمنع وصوله) — البوابة بتديه زرار إعادة الإرسال.
  // المدرسين زي ما هما: الجدد بس (علامة emailVerifyRequired) عشان الحسابات القديمة متتأثرش.
  if (role === "student") return true;
  return !!(role === "teacher" && profile && profile.emailVerifyRequired);
}
export function cooldownSecondsLeft(untilMs, nowMs) { return Math.max(0, Math.ceil((untilMs - nowMs) / 1000)); }
