/* رئيسية المدرس (متعددة الفصول): دوال صافية من الداتا المحمّلة بالفعل. */
import { inactiveRows } from "./follow.presenter.js";

/** كارت لكل صف: عدد الطلاب المقبولين، المتأخرين، وحالة حضور النهارده. */
export function classCards({ approved, sessions, today, lateIds }) {
  const by = {};
  (approved || []).forEach((s) => { const g = s.grade || "من غير صف"; (by[g] = by[g] || { grade: g, count: 0, late: 0 }).count++; if (lateIds.has(s.id)) by[g].late++; });
  return Object.values(by).sort((a, b) => b.count - a.count || a.grade.localeCompare(b.grade, "ar")).map((c) => {
    const ss = (sessions || []).filter((x) => x.date === today && x.grade === c.grade);
    const present = ss.reduce((n, x) => n + ((x.counts && x.counts.present) || 0), 0);
    const absent = ss.reduce((n, x) => n + ((x.counts && x.counts.absent) || 0), 0);
    return { ...c, done: ss.length > 0, present, absent };
  });
}

export function buildHubModel({ students, attempts, sessions, today, now, days }) {
  const approved = (students || []).filter((s) => s.status === "approved");
  const pending = (students || []).filter((s) => s.status === "pending").length;
  const late = inactiveRows(approved, attempts, now, days || 7, "student");
  const lateIds = new Set(late.map((r) => r.id));
  const classes = classCards({ approved, sessions, today, lateIds });
  return { approvedCount: approved.length, pending, late, classes, doneCount: classes.filter((c) => c.done).length };
}

/** فلترة قايمة المتابعة بالصف (فاضي = الكل). */
export const lateOfGrade = (late, approved, grade) => {
  if (!grade) return late;
  const ids = new Set((approved || []).filter((s) => s.grade === grade).map((s) => s.id));
  return late.filter((r) => ids.has(r.id));
};

/* ---------- خلاصة الأسبوع: غياب + نزول مستوى الكويزات (قراءة بس، ما بتغيّرش أي داتا) ---------- */
import { phoneFor, phoneOk } from "./recipient.presenter.js";
import { inactTs } from "./follow.presenter.js";

const DAY = 86400000;
const dateOnly = (key) => new Date(key + "T12:00:00").getTime();

export function weeklyDigest({ students, attempts, sessions, today, now }) {
  const approved = (students || []).filter((s) => s.status === "approved");
  const byId = new Map(approved.map((s) => [s.id, s]));
  const mk = (s, text) => { const to = phoneFor(s, "parent"); return { id: s.id, name: s.name || "—", grade: s.grade || "", to, valid: phoneOk(to), text }; };
  const since = dateOnly(today) - 6 * DAY;
  const abs = new Map();
  (sessions || []).forEach((se) => {
    if (!se.date || dateOnly(se.date) < since) return;
    (se.entries || []).forEach((e) => { if (e.status === "a" && byId.has(e.sid)) abs.set(e.sid, (abs.get(e.sid) || 0) + 1); });
  });
  const absent = [...abs.entries()].sort((a, b) => b[1] - a[1]).map(([sid, n]) => {
    const s = byId.get(sid);
    return { ...mk(s, "أهلاً بحضرتك، معاك مدرس الطالب " + (s.name || "") + ". " + (s.name || "") + " غاب " + (n === 1 ? "مرة" : n + " مرات") + " الأسبوع ده. لو في ظرف قولولنا ونساعده يعوّض."), detail: n === 1 ? "غاب مرة الأسبوع ده" : "غاب " + n + " مرات الأسبوع ده", n };
  });
  const recent = new Map(), prior = new Map();
  (attempts || []).forEach((a) => {
    const d = inactTs(a); if (!d || !byId.has(a.studentId) || !(a.total > 0)) return;
    const age = (now - d.getTime()) / DAY, pct = (a.score / a.total) * 100;
    const m = age <= 7 ? recent : age <= 30 ? prior : null; if (!m) return;
    const r = m.get(a.studentId) || { sum: 0, n: 0 }; r.sum += pct; r.n++; m.set(a.studentId, r);
  });
  const dropped = [];
  recent.forEach((r, sid) => {
    const p = prior.get(sid); if (!p) return;
    const now1 = Math.round(r.sum / r.n), before = Math.round(p.sum / p.n);
    if (before - now1 >= 10) { const s = byId.get(sid); dropped.push({ ...mk(s, "أهلاً بحضرتك، معاك مدرس الطالب " + (s.name || "") + ". لاحظت إن نتيجة " + (s.name || "") + " في الكويزات نزلت من " + before + "% لـ " + now1 + "% الأسبوع ده. ممكن نتابعه سوا."), detail: "الكويزات نزلت من " + before + "% لـ " + now1 + "%", drop: before - now1 }); }
  });
  dropped.sort((a, b) => b.drop - a.drop);
  return { absent, dropped };
}
