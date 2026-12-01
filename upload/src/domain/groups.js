/* مجموعات المدرس (studentGroups): مجموعة = اسم + صف + مواعيد + أعضاء. الطالب في مجموعة واحدة بس عند كل مدرس،
   والصف الواحد ممكن يبقى فيه أكتر من مجموعة. دوال صافية (من غير DOM ولا Firebase). */
export const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const MAX_SLOTS = 7;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "17:30" -> "5:30 م" */
export function fmtTime(t) {
  if (!TIME_RE.test(t || "")) return "";
  let [h, m] = t.split(":").map(Number); const ap = h >= 12 ? "م" : "ص";
  h = h % 12 || 12;
  return h + ":" + String(m).padStart(2, "0") + " " + ap;
}

/** ينضّف المواعيد: يرمي الغلط، يشيل التكرار، يرتّب بالأيام. بيرجع { slots, error } */
export function cleanSlots(slots) {
  const out = [], seen = new Set();
  for (const s of slots || []) {
    const day = Number(s.day);
    if (!Number.isInteger(day) || day < 0 || day > 6) return { slots: [], error: "يوم الميعاد غلط." };
    if (!TIME_RE.test(s.from || "")) return { slots: [], error: "اكتب وقت بداية صحيح لكل ميعاد (" + DAY_NAMES[day] + ")." };
    if (s.to && (!TIME_RE.test(s.to) || s.to <= s.from)) return { slots: [], error: "وقت النهاية لازم يكون بعد البداية (" + DAY_NAMES[day] + ")." };
    const k = day + "|" + s.from;
    if (seen.has(k)) continue; seen.add(k);
    out.push({ day, from: s.from, to: s.to || "" });
  }
  if (out.length > MAX_SLOTS) return { slots: [], error: "أقصى عدد مواعيد " + MAX_SLOTS + "." };
  out.sort((a, b) => a.day - b.day || a.from.localeCompare(b.from));
  return { slots: out, error: null };
}

export const slotText = (s) => DAY_NAMES[s.day] + " " + fmtTime(s.from) + (s.to ? " - " + fmtTime(s.to) : "");
export const slotsText = (slots) => (slots || []).length ? slots.map(slotText).join("، ") : "من غير مواعيد";

/** تحقق قبل الحفظ: اسم + صف + مواعيد، والاسم ما يتكررش في نفس الصف عند نفس المدرس. */
export function validateGroup({ name, grade, slots, groups, selfId }) {
  const n = String(name || "").trim();
  if (!n) return { error: "اكتب اسم المجموعة." };
  if (n.length > 40) return { error: "اسم المجموعة طويل (أقصى 40 حرف)." };
  if (!grade) return { error: "اختار الصف." };
  if ((groups || []).some((g) => g.id !== selfId && g.grade === grade && g.name === n)) return { error: "فيه مجموعة بنفس الاسم في الصف ده." };
  const c = cleanSlots(slots);
  if (c.error) return { error: c.error };
  return { error: null, name: n, slots: c.slots };
}

export function buildGroup({ uid, name, grade, slots, studentIds }) {
  return { teacherId: uid, name, grade, slots: slots || [], studentIds: [...new Set(studentIds || [])] };
}

export const groupsOfGrade = (groups, grade) => (groups || []).filter((g) => !grade || g.grade === grade)
  .sort((a, b) => String(a.name).localeCompare(String(b.name), "ar"));
/** نص اختيار المجموعة: الاسم + الأيام والمواعيد، عشان مجموعتين في نفس اليوم يتفرقوا. */
export const groupOptionLabel = (g) => g.name + " — " + slotsText(g.slots);

/** مجموعات تانية في نفس الصف عندها نفس اليوم والميعاد (تنبيه بس، مش منع). */
export function clashingGroups(groups, g) {
  if (!g) return [];
  const keys = new Set((g.slots || []).map((s) => s.day + "|" + s.from));
  return (groups || []).filter((o) => o.id !== g.id && o.grade === g.grade && (o.slots || []).some((s) => keys.has(s.day + "|" + s.from)));
}

export const groupByName = (groups, grade, name) => (groups || []).find((g) => g.grade === grade && g.name === name) || null;
export const groupsOfStudent = (groups, sid) => (groups || []).filter((g) => (g.studentIds || []).includes(sid));

/** طلاب المجموعة (المقبولين بس) من قايمة طلاب المدرس. */
export function groupMembers(group, students) {
  const set = new Set((group && group.studentIds) || []);
  return (students || []).filter((s) => set.has(s.id) && (s.status || "approved") === "approved");
}

/** الطلاب اللي المجموعة دي تخصهم في الصف: اللي في الصف ومقبولين (للاختيار كأعضاء). */
export const candidatesOf = (grade, students) => (students || [])
  .filter((s) => s.grade === grade && (s.status || "approved") === "approved")
  .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"));

/** تغيير أعضاء مجموعة (طالب واحد في مجموعة واحدة بس عند المدرس): بيحسب مين اتضاف ومين اتشال ومين هيتنقل من مجموعة تانية.
    بيرجع { studentIds, removed, moves:[{sid, fromId, fromName}], patches:[{id, studentIds}] } (patches = المجموعات التانية اللي هتتشال منها الطلاب). */
export function planMembership({ groups, groupId, newIds }) {
  const g = (groups || []).find((x) => x.id === groupId);
  const ids = [...new Set(newIds || [])];
  const old = new Set((g && g.studentIds) || []), now = new Set(ids);
  const removed = [...old].filter((x) => !now.has(x));
  const moves = [], patchMap = new Map();
  for (const sid of ids) {
    if (old.has(sid)) continue;
    for (const o of groups || []) {
      if (o.id === groupId || !(o.studentIds || []).includes(sid)) continue;
      moves.push({ sid, fromId: o.id, fromName: o.name });
      if (!patchMap.has(o.id)) patchMap.set(o.id, new Set(o.studentIds));
      patchMap.get(o.id).delete(sid);
    }
  }
  return { studentIds: ids, removed, moves, patches: [...patchMap].map(([id, set]) => ({ id, studentIds: [...set] })) };
}

/** نقل طالب واحد لمجموعة (أو شيله من مجموعته لو targetId فاضي). بيرجع null لو مفيش تغيير، وإلا
    { groupId, studentIds, removed, patches, from:[أسماء المجموعات اللي هيتشال منها] } جاهزة لـ saveGroupMembers. */
export function planStudentMove({ groups, studentId, targetId }) {
  const cur = (groups || []).filter((g) => (g.studentIds || []).includes(studentId));
  if (!targetId) {
    if (!cur.length) return null;
    const g = cur[0];
    return { groupId: g.id, studentIds: (g.studentIds || []).filter((x) => x !== studentId), removed: [studentId],
      patches: cur.slice(1).map((o) => ({ id: o.id, studentIds: (o.studentIds || []).filter((x) => x !== studentId) })), from: cur.map((x) => x.name) };
  }
  const t = (groups || []).find((g) => g.id === targetId);
  if (!t || (t.studentIds || []).includes(studentId)) return null;
  const pl = planMembership({ groups, groupId: targetId, newIds: [...(t.studentIds || []), studentId] });
  return { groupId: targetId, studentIds: pl.studentIds, removed: pl.removed, patches: pl.patches, from: cur.map((x) => x.name) };
}

/** طلاب في أكتر من مجموعة عند نفس المدرس (بيانات قديمة/غلط): [{ sid, names }] */
export function multiGroupStudents(groups) {
  const m = new Map();
  for (const g of groups || []) for (const sid of g.studentIds || []) { if (!m.has(sid)) m.set(sid, []); m.get(sid).push(g.name); }
  return [...m].filter(([, n]) => n.length > 1).map(([sid, names]) => ({ sid, names }));
}

/** استيراد المجموعات القديمة (الاسم الحر في جلسات الحضور): مجموعة لكل (صف + اسم) من غير ما يتكرر مجموعة موجودة.
    الطالب في مجموعة واحدة بس: لو اتسجل في أكتر من مجموعة قديمة بيروح للمجموعة اللي حضر فيها أكتر (ولو اتساووا، الأحدث)،
    ويتسجل في conflicts عشان المدرس يشوفه. طالب هو أصلًا في مجموعة حقيقية ما بيتنقلش (بيتسجل في skipped).
    بيرجع { plan:[{name,grade,studentIds}], conflicts:[{sid, names, chosen}], skipped:[sid] } */
export function planMigrationDetailed({ sessions, groups, students }) {
  const alive = new Set((students || []).map((s) => s.id));
  const taken = new Set((groups || []).flatMap((g) => g.studentIds || []));
  const map = new Map(), per = new Map(); // per: sid -> Map(key -> {n, last})
  (sessions || []).forEach((s, idx) => {
    const name = String(s.group || "").trim(); if (!name || !s.grade) return;
    const k = s.grade + "\u0000" + name;
    if (!map.has(k)) map.set(k, { name: name.slice(0, 40), grade: s.grade, studentIds: new Set() });
    const last = String(s.date || "") + "|" + String(idx).padStart(8, "0");
    (s.studentIds || (s.entries || []).map((e) => e.sid)).forEach((id) => {
      if (!alive.has(id)) return;
      if (!per.has(id)) per.set(id, new Map());
      const pm = per.get(id), cur = pm.get(k) || { n: 0, last: "" };
      pm.set(k, { n: cur.n + 1, last: last > cur.last ? last : cur.last });
    });
  });
  const fresh = new Set([...map].filter(([, m]) => !groupByName(groups, m.grade, m.name)).map(([k]) => k));
  const conflicts = [], skipped = [];
  for (const [sid, pm] of per) {
    const cands = [...pm].filter(([k]) => fresh.has(k));
    if (!cands.length) continue;
    if (taken.has(sid)) { skipped.push(sid); continue; }
    cands.sort((a, b) => b[1].n - a[1].n || (a[1].last < b[1].last ? 1 : -1) || a[0].localeCompare(b[0], "ar"));
    map.get(cands[0][0]).studentIds.add(sid);
    if (cands.length > 1) conflicts.push({ sid, names: cands.map(([k]) => map.get(k).name), chosen: map.get(cands[0][0]).name });
  }
  const plan = [...map].filter(([k]) => fresh.has(k)).map(([, m]) => ({ name: m.name, grade: m.grade, studentIds: [...m.studentIds] }))
    .sort((a, b) => a.grade.localeCompare(b.grade, "ar") || a.name.localeCompare(b.name, "ar"));
  return { plan, conflicts, skipped };
}
export const planMigration = (o) => planMigrationDetailed(o).plan;
