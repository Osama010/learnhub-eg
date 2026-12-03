/* اختبارات domain/usage.js (مراقبة استهلاك فايربيس) */
const path = require("path"), assert = require("assert");
(async () => {
const u = await import(path.resolve(__dirname, "../src/domain/usage.js"));
let n = 0; const ok = (c, msg) => { assert(c, msg); n++; };

ok(u.FREE_DAILY_READS === 50000, "الحد المجاني 50k");
ok(u.estimateDailyReads(0) === 0 && u.estimateDailyReads(100) === 5500, "تقدير الاستهلاك");
ok(u.capacityAt(100) === Math.floor(50000 / 55), "السعة القصوى");
ok(u.usageLevel(0).level === "ok" && u.usageLevel(0).pct === 0, "صفر = تمام");
ok(u.usageLevel(34999).level === "ok", "تحت 70% تمام");
ok(u.usageLevel(35000).level === "warn" && u.usageLevel(38500).pct === 77, "70% تنبيه");
ok(u.usageLevel(45000).level === "crit", "90% خطر");
ok(u.usageMessage(u.usageLevel(100)) === "", "مفيش رسالة لما تمام");
ok(u.usageMessage(u.usageLevel(40000)).includes("70%"), "رسالة التنبيه");
ok(u.usageMessage(u.usageLevel(46000)).includes("🚨"), "رسالة الخطر");
ok(u.usageLevel(999999, 0).limit === 50000, "حد صفري يرجع للافتراضي");

// عداد الجهاز
const store = { v: null, getItem() { return this.v; }, setItem(k, x) { this.v = x; } };
let rec = u.meterToday(store, new Date("2026-12-02T10:00:00Z"));
ok(rec.total === 0 && rec.day === "2026-12-02", "عداد فاضي ليوم جديد");
rec = u.meterBump(rec, "listStudentsOfTeacher");
rec = u.meterBump(rec, "listStudentsOfTeacher");
rec = u.meterBump(rec, "savePaymentItem");
ok(rec.total === 3 && rec.calls.listStudentsOfTeacher === 2, "العد والتجميع");
store.setItem("t4kUsageMeter", JSON.stringify(rec));
const back = u.meterToday(store, new Date("2026-12-02T23:00:00Z"));
ok(back.total === 3 && back.calls.savePaymentItem === 1, "قراءة السجل من التخزين");
ok(u.meterToday(store, new Date("2026-12-03T01:00:00Z")).total === 0, "يوم جديد يصفّر");
ok(u.meterTop(rec, 1)[0][0] === "listStudentsOfTeacher", "الأعلى تكراراً");
store.v = "مش-جيسون";
ok(u.meterToday(store, new Date("2026-12-02T10:00:00Z")).total === 0, "تخزين بايظ مابيعلقش");

console.log("check-usage: " + n + " اختبار ناجح");
})().catch((e) => { console.error("check-usage فشل:", e.message); process.exit(1); });
