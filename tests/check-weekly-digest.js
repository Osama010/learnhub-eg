/* خلاصة الأسبوع للمدرس: غياب آخر 7 أيام + نزول مستوى الكويزات. دوال صافية. */
const assert = require("assert"), path = require("path");
(async () => {
const { weeklyDigest } = await import(path.resolve(__dirname, "../src/features/teacher/hub.presenter.js"));
const now = new Date("2026-11-30T10:00:00Z").getTime();
const ts = (daysAgo) => ({ toDate: () => new Date(now - daysAgo * 86400000) });
const st = (id, name, extra) => ({ id, name, grade: "الثالث الإعدادي", status: "approved", parentPhone: "01011110001", ...extra });
const students = [st("a", "أحمد"), st("b", "بسمة"), st("c", "كريم"), { ...st("d", "دعاء"), status: "pending" }];
const sessions = [
  { date: "2026-11-29", entries: [{ sid: "a", status: "a" }, { sid: "b", status: "p" }, { sid: "d", status: "a" }] },
  { date: "2026-11-26", entries: [{ sid: "a", status: "a" }, { sid: "b", status: "p" }] },
  { date: "2026-11-10", entries: [{ sid: "c", status: "a" }] },
];
const attempts = [
  { studentId: "b", score: 9, total: 10, ts: ts(15) }, { studentId: "b", score: 5, total: 10, ts: ts(2) },
  { studentId: "c", score: 8, total: 10, ts: ts(12) }, { studentId: "c", score: 8, total: 10, ts: ts(1) },
  { studentId: "a", score: 0, total: 0, ts: ts(1) },
];
const dg = weeklyDigest({ students, attempts, sessions, today: "2026-11-30", now });
assert.deepStrictEqual(dg.absent.map((r) => r.id), ["a"], "غاب آخر 7 أيام: أحمد فقط (دعاء مش مقبولة، كريم غيابه قديم)");
assert.strictEqual(dg.absent[0].n, 2);
assert.match(dg.absent[0].detail, /مرتين|2 مرات|غاب 2/);
assert.deepStrictEqual(dg.dropped.map((r) => r.id), ["b"], "نزول 90% لـ50% لبسمة فقط");
assert.match(dg.dropped[0].detail, /90%.*50%/);
assert.ok(dg.dropped[0].valid && dg.absent[0].valid, "الرقم صالح");
const none = weeklyDigest({ students: [], attempts: [], sessions: [], today: "2026-11-30", now });
assert.deepStrictEqual([none.absent.length, none.dropped.length], [0, 0]);
console.log("check-weekly-digest OK");
})().catch((e) => { console.error(e); process.exit(1); });
