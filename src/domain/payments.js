/* ---------- مدفوعات الشهرية (Domain خالص، مفيهوش Firebase) ----------
   مبلغ ثابت لكل صف في الشهر، وأي طالب بينضم بياخد مبلغ صفه تلقائي من غير أي تجهيز.
   ممكن مبلغ خاص (نهائي بالجنيه، مفيش نسب) لطالب معين. تغيير مبلغ الصف بيطبّق من الشهر الجاي.
   التسجيل يدوي بس (كاش)، ومفيش دفع أونلاين. */

export const PAY_STATUS = { paid: "paid", part: "part", unpaid: "unpaid", none: "none" };

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/** مفتاح الشهر "YYYY-MM" من تاريخ (محلي). */
export function monthKey(d) {
  d = d || new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

/** اسم الشهر بالعربي: "ديسمبر 2026". */
export function monthLabel(key) {
  const [y, m] = String(key || "").split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return key || "";
  return AR_MONTHS[m - 1] + " " + y;
}

/** تحريك شهر بـ delta (موجب/سالب): shiftMonth("2026-12", 1) === "2027-01". */
export function shiftMonth(key, delta) {
  const [y, m] = String(key).split("-").map(Number);
  const total = y * 12 + (m - 1) + delta;
  const yy = Math.floor(total / 12);
  const mm = total - yy * 12 + 1;
  return yy + "-" + String(mm).padStart(2, "0");
}

/** قائمة شهور من fromKey لـ toKey (شامل، تصاعدي). لو from بعد to بترجع فاضية. */
export function monthRange(fromKey, toKey) {
  const out = [];
  let k = fromKey;
  let guard = 0;
  while (k <= toKey && guard < 600) { out.push(k); k = shiftMonth(k, 1); guard++; }
  return out;
}

/** مفتاح الشهر الحالي. */
export const currentMonthKey = () => monthKey(new Date());

/** id مستند الدفع: طالب + شهر (كتابة واحدة مدمجة = مفيش تكرار أبدًا). */
export const payId = (studentId, mKey) => studentId + "_" + mKey;

const num = (v) => (typeof v === "number" && isFinite(v) && v >= 0 ? Math.round(v) : null);

/** إعدادات المدفوعات الافتراضية. */
export const emptyPaySettings = () => ({ grades: {}, overrides: {} });

/** المبلغ المطلوب من طالب في شهر معين:
    مبلغ خاص (override) لو موجود، وإلا مبلغ الصف مع احترام "التغيير من الشهر الجاي".
    المبلغ الخاص بيشتغل من شهر تحديده (fromMonth) ومبيغيّرش الشهور الأقدم — والمبالغ القديمة (من غير fromMonth) بتفضل سارية على كل الشهور زي ما كانت.
    0 معناها المدرس لسه ما حددش مبلغ للصف ده. */
export function requiredFor(settings, grade, studentId, mKey) {
  const s = settings || {};
  const ov = s.overrides && studentId ? s.overrides[studentId] : null;
  if (ov && num(ov.amount) !== null && (!ov.fromMonth || mKey >= ov.fromMonth)) return num(ov.amount);
  const g = s.grades && grade ? s.grades[grade] : null;
  if (!g) return 0;
  if (g.nextFrom && mKey >= g.nextFrom && num(g.nextAmount) !== null) return num(g.nextAmount);
  return num(g.amount) || 0;
}

/** حالة شهر لطالب: paid (دفع كامل) / part (دفع جزء) / unpaid (مطلوب ومادفعش) / none (مفيش مبلغ محدد للصف). */
export function statusOf(required, paid) {
  paid = Number(paid) || 0;
  if (!(required > 0)) return paid > 0 ? PAY_STATUS.paid : PAY_STATUS.none;
  if (paid >= required) return PAY_STATUS.paid;
  if (paid > 0) return PAY_STATUS.part;
  return PAY_STATUS.unpaid;
}

export const STATUS_LABEL = { paid: "✅ دفع", part: "⚠️ دفع جزء", unpaid: "❌ لسه", none: "—" };

/** تغيير مبلغ صف: التغيير بيطبّق من الشهر الجاي بس (الشهور اللي فاتت والشهر الحالي زي ما هما).
    لو نفس المبلغ الحالي بيمسح أي تغيير مجدول. بيرجع إعدادات جديدة (مش بيعدّل في الأصل). */
export function applyGradeAmount(settings, grade, amount, curKey) {
  const s = { grades: { ...((settings && settings.grades) || {}) }, overrides: { ...((settings && settings.overrides) || {}) } };
  const amt = num(amount);
  if (amt === null) throw new Error("amount");
  const g = { ...(s.grades[grade] || {}) };
  if (num(g.amount) === null) { g.amount = amt; delete g.nextAmount; delete g.nextFrom; } // أول تحديد: يشتغل فورًا
  else if (num(g.amount) === amt) { delete g.nextAmount; delete g.nextFrom; } // رجّعنا للمبلغ الحالي: إلغاء المجدول
  else { g.nextAmount = amt; g.nextFrom = shiftMonth(curKey || currentMonthKey(), 1); } // من الشهر الجاي
  s.grades[grade] = g;
  return s;
}

/** المبلغ المعروض حاليًا للصف (لشهر معين) + هل فيه تغيير مجدول. */
export function gradeAmountView(settings, grade, mKey) {
  const g = ((settings && settings.grades) || {})[grade] || {};
  const cur = requiredFor(settings, grade, null, mKey);
  const pend = g.nextFrom && num(g.nextAmount) !== null ? { amount: num(g.nextAmount), from: g.nextFrom } : null;
  return { current: cur, pending: pend };
}

/** حفظ مبلغ خاص لطالب (نهائي بالجنيه) أو مسحه (amount null). بيرجع إعدادات جديدة.
    التحديد/التعديل بيسري من الشهر الحالي (fromMonth) — الشهور اللي فاتت مبتتغيرش. */
export function applyOverride(settings, studentId, amount, note, curKey) {
  const s = { grades: { ...((settings && settings.grades) || {}) }, overrides: { ...((settings && settings.overrides) || {}) } };
  const amt = num(amount);
  if (amt === null) delete s.overrides[studentId];
  else s.overrides[studentId] = { amount: amt, note: String(note || "").trim(), fromMonth: curKey || currentMonthKey() };
  return s;
}

/** ملخص شهر لمجموعة طلاب: عدد اللي دفعوا/جزء/لسه + المحصّل من المتوقع. */
export function monthSummary(students, paymentsById, settings, mKey) {
  let paid = 0, part = 0, unpaid = 0, none = 0, collected = 0, expected = 0;
  (students || []).forEach((st) => {
    const req = requiredFor(settings, st.grade, st.id, mKey);
    const p = paymentsById[payId(st.id, mKey)];
    const amt = p ? Number(p.paid) || 0 : 0;
    const stt = statusOf(req, amt);
    if (stt === PAY_STATUS.paid) paid++;
    else if (stt === PAY_STATUS.part) part++;
    else if (stt === PAY_STATUS.unpaid) unpaid++;
    else none++;
    collected += amt;
    expected += req;
  });
  return { total: (students || []).length, paid, part, unpaid, none, collected, expected };
}

/** سطر طالب في قائمة الشهر. */
export function payRowOf(st, paymentsById, settings, mKey, groupLabel) {
  const req = requiredFor(settings, st.grade, st.id, mKey);
  const p = paymentsById[payId(st.id, mKey)];
  const paid = p ? Number(p.paid) || 0 : 0;
  const stt = statusOf(req, paid);
  return {
    id: st.id, name: st.name || "—", grade: st.grade || "", parentPhone: st.parentPhone || "", phone: st.phone || "",
    group: groupLabel || "", required: req, paid, remaining: Math.max(0, req - paid), status: stt,
    paidAt: (p && p.paidAt) || "", note: (p && p.note) || "", hasOverride: !!(settings && settings.overrides && settings.overrides[st.id]),
  };
}

/** شهور الطالب من أول انضمامه (createdAt) لحد الشهر الحالي، تنازلي (الأحدث الأول). */
export function studentMonths(student, curKey) {
  const cur = curKey || currentMonthKey();
  let from = cur;
  const c = student && student.createdAt;
  const d = c && c.toDate ? c.toDate() : (c ? new Date(c) : null);
  if (d && !isNaN(d)) from = monthKey(d);
  if (from > cur) from = cur;
  return monthRange(from, cur).reverse();
}

/** نص رسالة تذكير واتساب لولي الأمر. */
export function waReminderText(row, mKey, teacherName) {
  const tname = teacherName ? "أ/ " + teacherName : "مدرس " + (row.name || "");
  const month = monthLabel(mKey);
  if (row.status === PAY_STATUS.part) {
    return "أهلاً بحضرتك، معاك " + tname + ". بنفكركم بباقي مصاريف شهر " + month + " للطالب " + row.name + ": متبقي " + row.remaining + " ج.م من " + row.required + " ج.م. شكراً لتعاونكم.";
  }
  return "أهلاً بحضرتك، معاك " + tname + ". بنفكركم بمصاريف شهر " + month + " للطالب " + row.name + ": " + row.required + " ج.م. شكراً لتعاونكم.";
}

/** نص سطر سجل التعديلات (بيتخزن في paymentLogs ومبيتمسحش). */
export function logText(action, info) {
  const month = monthLabel(info.month);
  if (action === "record") return "سجّل دفع " + month + " " + info.paid + " ج.م";
  if (action === "edit") return "عدّل دفع " + month + " من " + info.from + " إلى " + info.to + " ج.م";
  if (action === "delete") return "مسح دفع " + month + " (" + info.paid + " ج.م)";
  if (action === "grade") return "غيّر مبلغ " + info.grade + " من " + info.from + " إلى " + info.to + " ج.م (من " + monthLabel(info.fromMonth) + ")";
  if (action === "override") return "حدّد مبلغ خاص " + info.amount + " ج.م" + (info.fromMonth ? " (من " + monthLabel(info.fromMonth) + ")" : "");
  if (action === "override-del") return "رجّع مبلغ الصف (إلغاء المبلغ الخاص " + info.amount + " ج.م)";
  return action;
}

/** تحقق من نص تاريخ YYYY-MM-DD: لازم يكون تاريخ موجود فعلاً (شهر 1-12 ويوم جوه عدد أيام الشهر، مع حساب السنة الكبيسة). */
export function isValidDayStr(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1) return false;
  const dim = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  return d <= dim;
}

/** فلترة طلاب المدفوعات: صف + مجموعة + بحث بالاسم. */
export function payFilter(students, f) {
  f = f || {};
  const q = String(f.query || "").trim();
  return (students || []).filter((st) => {
    if (st.status && st.status !== "approved") return false;
    if (f.grade && st.grade !== f.grade) return false;
    if (f.groupId && !(f.groupMembers && f.groupMembers.has(st.id))) return false;
    if (q && !(st.name || "").includes(q)) return false;
    return true;
  });
}

/** ترتيب قائمة الشهر: اللسه الأول، بعده الجزء، بعده اللي دفع، وبعدين غير المحددين؛ وجوّه كل فئة أبجدي. */
export function paySort(rows) {
  const rank = { unpaid: 0, part: 1, paid: 2, none: 3 };
  return (rows || []).slice().sort((a, b) => (rank[a.status] - rank[b.status]) || String(a.name).localeCompare(String(b.name), "ar"));
}
