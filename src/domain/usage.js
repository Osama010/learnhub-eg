/* مراقبة استهلاك فايربيس (تقدير + عداد جهاز) — منطق صافي قابل للاختبار.
   الحد المجاني للقراءات 50k/يوم. متوسط القراءات لكل طالب/يوم = 55 (مقاس فعلياً من موفّرات القراءات).
   التقدير مش رقم رسمي: الرقم الرسمي في كونسول فايربيس بس. */

export const FREE_DAILY_READS = 50000;
export const PER_STUDENT_DAILY_READS = 55;
export const USAGE_WARN_PCT = 70; // تنبيه مبكر
export const USAGE_CRIT_PCT = 90; // خطر

/** تقدير قراءات اليوم على مستوى المنصة من عدد الطلاب النشطين. */
export const estimateDailyReads = (studentsCount) => Math.round((Number(studentsCount) || 0) * PER_STUDENT_DAILY_READS);

/** أقصى عدد طلاب قبل النسبة المعطاة من الحد. */
export const capacityAt = (pct) => Math.floor((FREE_DAILY_READS * (pct / 100)) / PER_STUDENT_DAILY_READS);

/** حالة الاستهلاك: ok / warn / crit مع النسبة. */
export function usageLevel(estimated, limit) {
  const lim = Number(limit) || FREE_DAILY_READS;
  const raw = lim > 0 ? ((Number(estimated) || 0) / lim) * 100 : 0;
  const pct = Math.round(raw);
  const level = raw >= USAGE_CRIT_PCT ? "crit" : raw >= USAGE_WARN_PCT ? "warn" : "ok"; // المستوى من النسبة الخام مش المدوّرة
  return { pct, level, limit: lim };
}

/** رسالة التنبيه حسب المستوى. */
export function usageMessage(st) {
  if (!st || st.level === "ok") return "";
  if (st.level === "crit") return "🚨 الاستهلاك التقديري عدّى " + USAGE_CRIT_PCT + "% من حد المجاني — قلل الاستخدام أو رقّي الخطة قبل ما القراءات توقف.";
  return "⚠️ الاستهلاك التقديري وصل " + USAGE_WARN_PCT + "% من حد المجاني — عينك على الاستخدام الفترة الجاية.";
}

/* ---------- عداد الجهاز (localStorage): عمليات البوابة النهارده على الجهاز ده بس ---------- */
const KEY = "t4kUsageMeter";
export const meterDayKey = (d) => (d || new Date()).toISOString().slice(0, 10);

/** قراءة سجل اليوم من التخزين. store إلزامي (localStorage أو بديل اختبار) — الدومين مابيلمسش المتصفح. */
export function meterToday(store, now) {
  const day = meterDayKey(now);
  let rec = null;
  try { rec = JSON.parse(store.getItem(KEY) || "null"); } catch (_) { rec = null; }
  if (!rec || rec.day !== day) return { day, total: 0, calls: {} };
  return rec;
}

/** تسجيل عملية باسمها وبترجع السجل الجديد (مابتكتبش — الكاتب بيخزن). */
export function meterBump(rec, name) {
  const r = rec && rec.day ? rec : { day: meterDayKey(), total: 0, calls: {} };
  const calls = { ...r.calls }; calls[name] = (calls[name] || 0) + 1;
  return { day: r.day, total: (r.total || 0) + 1, calls };
}

/** أعلى n عمليات تكراراً من السجل، مرتبة تنازلي: [[name, count]]. */
export function meterTop(rec, n) {
  return Object.entries((rec && rec.calls) || {}).sort((a, b) => b[1] - a[1]).slice(0, n || 8);
}
