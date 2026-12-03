/* اختبارات مدفوعات الشهرية (domain/payments.js + teacher/payments.presenter.js) */
const path = require("path"), assert = require("assert");
(async () => {
const m = await import(path.resolve(__dirname, "../src/domain/payments.js"));
const pr = await import(path.resolve(__dirname, "../src/features/teacher/payments.presenter.js"));
let n = 0; const ok = (c, msg) => { assert(c, msg); n++; };

// الشهور: مفاتيح وتحريك وأسماء
ok(m.monthKey(new Date(2026, 11, 2)) === "2026-12", "monthKey تنسيق");
ok(m.shiftMonth("2026-12", 1) === "2027-01", "تحريك عبر السنة");
ok(m.shiftMonth("2027-01", -1) === "2026-12", "تحريك بالسالب");
ok(m.shiftMonth("2026-12", 12) === "2027-12", "سنة كاملة");
ok(m.monthLabel("2026-12") === "ديسمبر 2026", "اسم الشهر بالعربي");
ok(m.monthLabel("2026-01") === "يناير 2026", "يناير");
ok(m.monthLabel("بضائع") === "بضائع", "مفتاح بايظ بيرجع زي ما هو");
const rng = m.monthRange("2026-10", "2027-02");
ok(rng.length === 5 && rng[0] === "2026-10" && rng[4] === "2027-02", "مدى شهور شامل");
ok(m.monthRange("2027-01", "2026-12").length === 0, "مدى معكوس فاضي");
ok(m.payId("abc", "2026-12") === "abc_2026-12", "id الدفع");

// المطلوب: صف، خاص، وتغيير من الشهر الجاي
let s = m.emptyPaySettings();
ok(m.requiredFor(s, "الصف الثالث الإعدادي", "s1", "2026-12") === 0, "من غير إعدادات = 0");
s = m.applyGradeAmount(s, "الصف الثالث الإعدادي", 300, "2026-12");
ok(m.requiredFor(s, "الصف الثالث الإعدادي", "s1", "2026-12") === 300, "أول تحديد يشتغل فورًا");
ok(m.requiredFor(s, "الصف الثالث الإعدادي", "s1", "2026-01") === 300, "ويطبق على الشهور اللي فاتت في أول تحديد");
s = m.applyGradeAmount(s, "الصف الثالث الإعدادي", 350, "2026-12");
ok(m.requiredFor(s, "الصف الثالث الإعدادي", "s1", "2026-12") === 300, "التغيير ميطبقش على الشهر الحالي");
ok(m.requiredFor(s, "الصف الثالث الإعدادي", "s1", "2027-01") === 350, "التغيير بيطبق من الشهر الجاي");
ok(m.requiredFor(s, "الصف الثالث الإعدادي", "s1", "2026-11") === 300, "الشهور اللي فاتت ما بتتغيرش");
s = m.applyGradeAmount(s, "الصف الثالث الإعدادي", 300, "2026-12");
ok(m.requiredFor(s, "الصف الثالث الإعدادي", "s1", "2027-01") === 300, "الرجوع للمبلغ الحالي بيلغي المجدول");
s = m.applyOverride(s, "s1", 200, "أخو طالب");
ok(m.requiredFor(s, "الصف الثالث الإعدادي", "s1", "2026-12") === 200, "المبلغ الخاص بيغلب");
ok(m.requiredFor(s, "الصف الثالث الإعدادي", "s2", "2026-12") === 300, "باقي الطلاب على مبلغ الصف");
s = m.applyOverride(s, "s1", null);
ok(m.requiredFor(s, "الصف الثالث الإعدادي", "s1", "2026-12") === 300, "مسح الخاص بيرجع مبلغ الصف");
let threw = false; try { m.applyGradeAmount(s, "x", -5, "2026-12"); } catch (e) { threw = true; }
ok(threw, "مبلغ سالب مرفوض");
const v = m.gradeAmountView(m.applyGradeAmount(m.applyGradeAmount(m.emptyPaySettings(), "g", 100, "2026-12"), "g", 150, "2026-12"), "g", "2026-12");
ok(v.current === 100 && v.pending && v.pending.amount === 150 && v.pending.from === "2027-01", "عرض المبلغ الحالي + المجدول");

// الحالات
ok(m.statusOf(300, 300) === "paid" && m.statusOf(300, 400) === "paid", "دفع كامل");
ok(m.statusOf(300, 150) === "part", "دفع جزء");
ok(m.statusOf(300, 0) === "unpaid", "لسه");
ok(m.statusOf(0, 0) === "none", "مفيش مبلغ محدد");
ok(m.statusOf(0, 50) === "paid", "دفع من غير مبلغ محدد يتحسب مدفوع");

// الملخص
const students = [{ id: "a", grade: "g" }, { id: "b", grade: "g" }, { id: "c", grade: "g" }];
let st2 = m.applyGradeAmount(m.emptyPaySettings(), "g", 300, "2026-12");
const items = { "a_2026-12": { paid: 300 }, "b_2026-12": { paid: 150 } };
const sum = m.monthSummary(students, items, st2, "2026-12");
ok(sum.total === 3 && sum.paid === 1 && sum.part === 1 && sum.unpaid === 1, "عدّادات الملخص");
ok(sum.collected === 450 && sum.expected === 900, "المحصّل والمتوقع");

// صف الطالب + الفلترة والترتيب
const row = m.payRowOf(students[1], items, st2, "2026-12", "مجموعة السبت");
ok(row.paid === 150 && row.remaining === 150 && row.status === "part" && row.group === "مجموعة السبت", "صف الدفع الجزئي");
const filtered = m.payFilter([{ id: "a", name: "سارة محمود", grade: "g", status: "approved" }, { id: "b", name: "أحمد", grade: "h" }, { id: "c", name: "معلق", grade: "g", status: "pending" }], { grade: "g", query: "سارة" });
ok(filtered.length === 1 && filtered[0].id === "a", "الفلترة بالصف + البحث + استبعاد المعلقين");
const sorted = m.paySort([
  { name: "ب", status: "paid" }, { name: "ج", status: "unpaid" }, { name: "أ", status: "part" }, { name: "د", status: "none" },
]);
ok(sorted.map((x) => x.status).join(",") === "unpaid,part,paid,none", "ترتيب: لسه، جزء، دفع، غير محدد");

// شهور الطالب من انضمامه
const mos = m.studentMonths({ createdAt: new Date(2026, 9, 15) }, "2026-12");
ok(mos.join(",") === "2026-12,2026-11,2026-10", "شهور من الانضمام تنازلي");
ok(m.studentMonths({}, "2026-12").join(",") === "2026-12", "من غير تاريخ انضمام: الشهر الحالي بس");
ok(m.studentMonths({ createdAt: new Date(2027, 5, 1) }, "2026-12").join(",") === "2026-12", "انضمام في المستقبل مقصوص للحالي");

// رسالة الواتساب وسجل التعديلات
const waUnpaid = m.waReminderText({ name: "سارة محمود", required: 300, remaining: 300, status: "unpaid" }, "2026-12", "أحمد سامي");
ok(waUnpaid.includes("أ/ أحمد سامي") && waUnpaid.includes("سارة محمود") && waUnpaid.includes("ديسمبر 2026") && waUnpaid.includes("300 ج.م"), "تذكير اللي لسه");
const waPart = m.waReminderText({ name: "أحمد", required: 300, remaining: 150, status: "part" }, "2026-12", "أحمد سامي");
ok(waPart.includes("متبقي 150 ج.م من 300 ج.م"), "تذكير دفع الجزء فيه الباقي");
ok(m.logText("record", { month: "2026-12", paid: 300 }).includes("سجّل دفع ديسمبر 2026 300 ج.م"), "سطر سجل التسجيل");
ok(m.logText("edit", { month: "2026-12", from: 250, to: 300 }).includes("من 250 إلى 300"), "سطر سجل التعديل");
ok(m.logText("delete", { month: "2026-12", paid: 300 }).includes("مسح دفع ديسمبر 2026"), "سطر سجل المسح");
ok(m.logText("grade", { grade: "الثالث الإعدادي", from: 300, to: 350, fromMonth: "2027-01" }).includes("من يناير 2027"), "سطر تغيير مبلغ الصف");

// presenter
ok(pr.money(300) === "300 ج.م", "تنسيق الفلوس");
ok(pr.fmtDay("2026-12-03") === "3 ديسمبر", "تنسيق اليوم");
ok(pr.fmtDay("بايظ") === "بايظ", "تاريخ بايظ بيرجع زي ما هو");
ok(pr.collectPct({ collected: 5400, expected: 7500 }) === 72, "نسبة التحصيل");
ok(pr.collectPct({ collected: 10, expected: 0 }) === 0, "متوقع صفر = صفر من غير قسمة على صفر");
ok(pr.statusChipCls("paid").includes("green") && pr.statusChipCls("part").includes("amber") && pr.statusChipCls("unpaid").includes("red"), "ألوان الشارات");
const gt = pr.groupTools([{ id: "g1", name: "السبت 5م", studentIds: ["a", "b"] }]);
ok(gt.labelOf.a === "السبت 5م" && gt.membersOf("g1").has("b") && !gt.membersOf("g1").has("z"), "خريطة المجموعات");
ok(pr.teacherGrades({ grades: ["أ", "ب"] }).join(",") === "أ,ب", "صفوف المدرس المباشرة");
ok(pr.teacherGrades({ stages: [] }, () => []).length === 0, "من غير صفوف");

// تصدير CSV: نفس الصفوف المعروضة + حماية المعادلات موروثة من analyticsCsv
{
  const csv = pr.paymentsCsv([
    { name: "مريم أحمد", grade: "ج3", group: "أ", required: 300, paid: 300, remaining: 0, status: "paid", paidAt: "2026-12-01", note: "كاش" },
    { name: "=خطير", grade: "ج3", group: "", required: 250, paid: 150, remaining: 100, status: "part", paidAt: null, note: "" },
  ]);
  const lines = csv.split("\r\n");
  ok(csv.charCodeAt(0) === 0xFEFF, "CSV فيه BOM");
  ok(lines[0].includes("الاسم") && lines[0].includes("المتبقي"), "CSV عناوين");
  ok(lines[1].includes('"مريم أحمد"') && lines[1].includes('"300"') && lines[1].includes('"2026-12-01"'), "CSV صف مدفوع كامل");
  ok(lines[2].includes("\"'=خطير\"") || lines[2].includes("'=خطير"), "CSV حماية معادلات");
  ok(lines[2].includes("دفع جزء"), "CSV ترجمة الحالة");
  ok(pr.paymentsCsv([]).split("\r\n").length === 1, "CSV فاضي = عناوين بس");
}
// المبلغ الخاص يسري من شهر تحديده ومبيغيّرش الشهور الأقدم (بند 4)
{
  const s1 = m.applyOverride({ grades: { g: { amount: 300 } }, overrides: {} }, "s1", 250, "خصم", "2026-12");
  ok(s1.overrides.s1.fromMonth === "2026-12", "المبلغ الخاص بيتسجل بشهر البداية");
  ok(m.requiredFor(s1, "g", "s1", "2026-11") === 300, "شهر أقدم من التحديد = مبلغ الصف");
  ok(m.requiredFor(s1, "g", "s1", "2026-12") === 250 && m.requiredFor(s1, "g", "s1", "2027-01") === 250, "من شهر التحديد وبعده = المبلغ الخاص");
  const legacy = { grades: { g: { amount: 300 } }, overrides: { s1: { amount: 250, note: "" } } };
  ok(m.requiredFor(legacy, "g", "s1", "2026-01") === 250, "مبلغ خاص قديم (من غير fromMonth) ساري على كل الشهور زي ما كان");
  ok(m.applyOverride(s1, "s1", null).overrides.s1 === undefined, "مسح المبلغ الخاص");
  ok(m.logText("override", { amount: 250, fromMonth: "2026-12" }).includes("ديسمبر 2026"), "سطر السجل فيه شهر البداية");
}

// رفض التواريخ غير الموجودة (بند 6)
ok(m.isValidDayStr("2026-12-03") && m.isValidDayStr("2024-02-29") && m.isValidDayStr("2000-02-29"), "تواريخ صحيحة مقبولة");
ok(!m.isValidDayStr("2026-02-29") && !m.isValidDayStr("2026-02-31") && !m.isValidDayStr("2026-04-31") && !m.isValidDayStr("2026-13-01") && !m.isValidDayStr("2026-00-10") && !m.isValidDayStr("2026-1-5") && !m.isValidDayStr("") && !m.isValidDayStr("abc") && !m.isValidDayStr("2100-02-29"), "تواريخ غير موجودة مرفوضة");

console.log("check-payments: " + n + " اختبار ناجح");
})().catch((e) => { console.error("check-payments فشل:", e.message); process.exit(1); });
