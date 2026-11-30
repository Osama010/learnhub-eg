/* الرئيسية الجديدة للطالب: كارت «كمّل» باسم المادة + خطة النهارده من كل المواد + كروت المواد.
   دوال صافية من الداتا المحمّلة بالفعل (من غير قراءات فايرستور جديدة). */
const SUBJ_DEFAULT = "عام";

export function subjectOfItem(item, lessons) {
  if (!item) return SUBJ_DEFAULT;
  if (item.subject) return item.subject;
  const l = item.lessonId ? (lessons || []).find((x) => x.id === item.lessonId) : null;
  return (l && l.subject) || SUBJ_DEFAULT;
}

/* آخر درس اتفتح (وإلا أول درس لسه ما اتشافش) مع اسم مادته */
export function pickContinue({ lessons, lastSeenId, isWatched, lessonOpen }) {
  const open = (lessons || []).filter((l) => lessonOpen(l));
  if (!open.length) return null;
  const last = open.find((l) => l.id === lastSeenId);
  const lesson = last || open.find((l) => !isWatched(l.id)) || open[0];
  return { lesson, resumed: !!last, subj: lesson.subject || SUBJ_DEFAULT };
}

/* مهام النهارده من كل المواد، كل مهمة بتاخد اسم مادتها. tasks جاية من studyPlan. */
export function tagTasks(tasks, lessons, quizzes) {
  const all = (tasks || []).map((t) => {
    const src = t.kind === "lesson" || t.kind === "review"
      ? (lessons || []).find((l) => l.id === t.id)
      : (quizzes || []).find((q) => q.id === t.id);
    return { ...t, subj: subjectOfItem(src, lessons) };
  });
  const subjects = [];
  all.forEach((t) => { if (!subjects.includes(t.subj)) subjects.push(t.subj); });
  return { tasks: all, subjects };
}

/* كارت لكل مادة: المدرس، التقدم، والدرس الجاي */
export function subjectCards({ groups, gkeys, isWatched, lessonOpen, quizzes, attemptFor }) {
  return (gkeys || []).map((k) => {
    const g = groups[k];
    const open = g.items.filter((l) => lessonOpen(l));
    const watched = open.filter((l) => isWatched(l.id)).length;
    const next = open.find((l) => !isWatched(l.id)) || null;
    const ids = new Set(g.items.map((l) => l.id));
    const qs = (quizzes || []).filter((q) => q.lessonId && ids.has(q.lessonId));
    const qDone = qs.filter((q) => attemptFor(q.id, null)).length;
    return { key: k, subj: g.subj, tname: g.tname, total: open.length, watched, pct: open.length ? Math.round((watched / open.length) * 100) : 0, next, quizTotal: qs.length, quizDone: qDone };
  });
}

const DAYS_AR = ["أحد", "اتنين", "تلات", "أربع", "خميس", "جمعة", "سبت"];
const DAY_MS = 86400000;
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

/* أحداث القادم: الدروس المجدولة والامتحانات، كل حدث بوقته (ms) ومادته */
export function upcomingEvents({ lessons, exams, examTs }) {
  const ev = [];
  (lessons || []).forEach((l) => { if (l.publishAt && l.publishAt.seconds) ev.push({ ts: l.publishAt.seconds * 1000, subj: l.subject || SUBJ_DEFAULT, kind: "درس", label: "درس «" + (l.title || "") + "» بينزل" }); });
  (exams || []).forEach((e) => { const t = examTs(e); if (t) ev.push({ ts: t * 1000, subj: e.subject || SUBJ_DEFAULT, kind: "امتحان", label: "امتحان «" + (e.title || "") + "»" }); });
  return ev.sort((a, b) => a.ts - b.ts);
}

/* الأسبوع (من السبت للجمعة) اللي فيه النهارده، وفي كل يوم أحداثه */
export function weekModel({ now, events }) {
  const today = startOfDay(now);
  const start = new Date(today.getTime() - ((today.getDay() + 1) % 7) * DAY_MS);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start.getTime() + i * DAY_MS);
    const evs = (events || []).filter((e) => startOfDay(e.ts).getTime() === d.getTime());
    return { name: DAYS_AR[d.getDay()], n: d.getDate(), today: d.getTime() === today.getTime(), evs };
  });
}

/* وصف قرب الموعد: النهارده / بكرة / بعد N أيام (عاجل لو 3 أيام أو أقل) */
export function whenOf(ts, now) {
  const n = Math.round((startOfDay(ts).getTime() - startOfDay(now).getTime()) / DAY_MS);
  return { n, text: n <= 0 ? "النهارده" : n === 1 ? "بكرة" : "بعد " + n + " أيام", urgent: n <= 3 };
}

/* متوسط درجات الكويزات لكل مادة وعام (null لو مفيش محاولات) */
export function gradeAverages({ quizzes, attempts, lessons }) {
  const by = {}; let sum = 0, cnt = 0;
  (attempts || []).forEach((a) => {
    if (a.examId || !(a.total > 0)) return;
    const q = (quizzes || []).find((x) => x.id === a.quizId);
    if (!q) return;
    const subj = subjectOfItem(q, lessons);
    const pct = (a.score / a.total) * 100;
    (by[subj] = by[subj] || { s: 0, c: 0 }); by[subj].s += pct; by[subj].c++; sum += pct; cnt++;
  });
  const per = {}; Object.keys(by).forEach((k) => { per[k] = Math.round(by[k].s / by[k].c); });
  return { per, overall: cnt ? Math.round(sum / cnt) : null };
}
