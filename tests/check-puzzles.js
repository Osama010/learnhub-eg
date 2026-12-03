/* اختبارات ألغاز صفحة الهبوط (domain/puzzles.js) */
const path = require("path"), assert = require("assert");
(async () => {
const m = await import(path.resolve(__dirname, "../src/domain/puzzles.js"));
let n = 0; const ok = (c, msg) => { assert(c, msg); n++; };

ok(m.PUZZLES.length >= 45, "مخزون 45+ لغز");
ok(m.PUZZLES.every((p) => p.q && p.o.length === 4 && p.c >= 0 && p.c < 4), "كل لغز: سؤال + 4 اختيارات + صح في الحدود");
ok(new Set(m.PUZZLES.map((p) => p.q)).size === m.PUZZLES.length, "مفيش لغز مكرر");
ok(m.PUZZLES.every((p) => p.o.every((x) => String(x).trim().length > 0)), "مفيش اختيار فاضي");

// الاختيار العشوائي: n مختلفين وبتوزيع يحترم rand
const seq = [0.99, 0.5, 0.1, 0.7, 0.3, 0.9, 0.05, 0.6, 0.4, 0.8];
let k = 0; const det = () => seq[k++ % seq.length];
const picked = m.pickPuzzles(3, det);
ok(picked.length === 3 && new Set(picked.map((p) => p.q)).size === 3, "3 ألغاز مختلفين");
ok(m.pickPuzzles(100, det).length === m.PUZZLES.length, "طلب أكتر من المخزون يرجع الكل من غير تكرار");
ok(m.pickPuzzles(0, det).length === 0, "صفر يرجع صفر");

// الجولة: صح ينقل، غلط يتقفل وميخصمش محاولة تانية لنفس الاختيار، والفوز في الآخر
let run = m.newPuzzleRun(m.pickPuzzles(3, det));
ok(m.puzzleCurrent(run) && !m.puzzleDone(run), "بداية الجولة");
const wrong = (m.puzzleCurrent(run).c + 1) % 4;
let r = m.answerPuzzle(run, wrong);
ok(r.verdict === "no" && r.run.wrong.length === 1 && r.run.i === 0, "الغلط بيتسجل واللغز ثابت");
r = m.answerPuzzle(r.run, wrong);
ok(r.verdict === "repeat" && r.run.wrong.length === 1, "نفس الغلط ميتسجلش مرتين");
r = m.answerPuzzle(r.run, m.puzzleCurrent(r.run).c);
ok(r.verdict === "ok" && r.run.i === 1 && r.run.solved === 1 && r.run.wrong.length === 0, "الصح ينقل ويصفّر الغلط");
r = m.answerPuzzle(r.run, m.puzzleCurrent(r.run).c);
r = m.answerPuzzle(r.run, m.puzzleCurrent(r.run).c);
ok(r.verdict === "win" && m.puzzleDone(r.run) && r.run.solved === 3, "آخر صح = فوز");
r = m.answerPuzzle(r.run, 0);
ok(r.verdict === "done", "مفيش لغز بعد الفوز");

// الترحيب حسب الساعة
ok(/صباح/.test(m.timeGreeting(8)), "8ص = صباح");
ok(/نهارك/.test(m.timeGreeting(13)), "1م = نهار");
ok(/مساء/.test(m.timeGreeting(19)), "7م = مساء");
ok(/صاحي/.test(m.timeGreeting(2)) && /صاحي/.test(m.timeGreeting(23)), "الليل = لسه صاحي");
console.log("puzzles:" + n + " passed");
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
