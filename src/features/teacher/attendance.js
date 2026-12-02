import { fbProfile, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { renderLogin } from "../auth/login.js";
import { closing, downloadBlob } from "../../shared/common.js";
import { alertDialog, bailIfSignedOut, confirmDialog, showToast } from "../../shared/toast.js";
import { waLink } from "../../shared/transfer.js";
import { listAttendanceLog, listAttendanceMonth, listTeacherGroups, saveAttendanceSession } from "../../main/data.js";
import { bindTeacherTabs, teacherCache, teacherLoad, teacherTabs } from "./dashboard.js";
import {
  ATT_STATUS, atRiskRows, buildSession, dateColumns, dayLabel, diffEntries, groupAverage,
  monthKey, monthLabel, recount, sessionIdOf, sessionsOfMonth, shiftMonth, sortSessions,
  statusIn, studentRows, todayKey,
} from "../../domain/attendance.js";
import { groupByName, groupMembers, groupsOfGrade } from "../../domain/groups.js";
import { attCsv, attWaText, gradeOptions, groupOptions, sessionOf } from "./attendance.presenter.js";

/* ---------- الحضور (تاب المدرس) ----------
   تلات تابات ظاهرة بالاسم: تسجيل الحضور / سجل الحضور / الملخص.
   الحفظ كله دفعة واحدة (مستند الجلسة + سجلات التصحيح)، والقراءة شهر واحد باستعلام واحد،
   والبيانات بتتخزن في الكاش بعد أول تحميل فالتنقل بين التابات مابيقراش تاني. */
export const attState = {
  sub: "mark", // mark | log | summary
  grade: "",
  group: "",
  date: todayKey(),
  month: monthKey(todayKey()),
  statuses: {},
  draftKey: "",
  prev: null,
  months: {}, // ym -> sessions[]
  log: null,
  logView: "day", // day | month
  logDate: "",
  logEdit: false, // التعديل مقفول لحد ما المدرس يدوس زرار «تعديل الحضور»
  tid: "",
  groupsList: [], groupsAt: 0, // مجموعات المدرس (نفس مصدر الواجبات): استعلام واحد، بيتجدد كل 45 ثانية
};

const myTid = () => (fbUser && fbUser.uid) || "";
const myName = () => (fbProfile && fbProfile.name) || "";

/* كاش الشهور والمدرس: بيتفضّى لو الحساب اتغير (خروج/دخول تاني) */
function cacheOk() {
  if (attState.tid === myTid()) return;
  attState.tid = myTid();
  attState.months = {};
  attState.log = null;
  attState.statuses = {};
  attState.draftKey = "";
  attState.prev = null;
  attState.grade = "";
  attState.group = "";
  attState.groupsList = []; attState.groupsAt = 0;
}

export async function loadMonth(ym) {
  cacheOk();
  if (!attState.months[ym]) attState.months[ym] = sortSessions(await listAttendanceMonth(myTid(), ym));
  return attState.months[ym];
}
const monthList = (ym) => attState.months[ym] || [];
const allCached = () => Object.values(attState.months).flat();

/* الصف الافتراضي: الصف اللي فيه أكبر عدد طلاب مقبولين (ولو مفيش، أول صف) */
function defaultGrade(grades) {
  let best = "", bestN = -1;
  (grades || []).forEach((g) => {
    const n = (teacherCache || []).filter((s) => s.grade === g && s.status === "approved").length;
    if (n > bestN) { bestN = n; best = g; }
  });
  return best || (grades || [])[0] || "";
}

/* طلاب الصف المقبولين، ولو المجموعة محددة (ومعروفة) بس أعضاؤها */
const studentsOf = (grade, group) => {
  const g = group ? groupByName(attState.groupsList, grade, group) : null;
  const pool = g ? groupMembers(g, teacherCache || []) : (teacherCache || []);
  return pool
  .filter((s) => s.grade === grade && s.status === "approved")
  .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"));
};

/* أسماء المجموعات اللي المدرس استخدمها قبل كده — محفوظة على الجهاز، مش في قاعدة البيانات */
function savedGroups() {
  try { return JSON.parse(localStorage.getItem("att-groups") || "[]").filter(Boolean).slice(0, 8); } catch (_) { return []; }
}
function rememberGroup(g) {
  if (!g) return;
  try {
    const list = savedGroups().filter((x) => x !== g);
    list.unshift(g);
    localStorage.setItem("att-groups", JSON.stringify(list.slice(0, 8)));
  } catch (_) {}
}

export async function renderTeacherAttendance(sub) {
  if (bailIfSignedOut()) return; // رندر متأخر بعد الخروج يرجع للدخول
  if (!fbUser) return renderLogin();
  if (sub === "mark" || sub === "log" || sub === "summary") attState.sub = sub;
  cacheOk();
  app.innerHTML = T("teacher.attLoading");
  try {
    if (!teacherCache) await teacherLoad();
    if (Date.now() - attState.groupsAt > 45000) { attState.groupsList = await listTeacherGroups(myTid()).catch(() => attState.groupsList); attState.groupsAt = Date.now(); }
    if (attState.sub === "mark") await loadMonth(monthKey(attState.date));
    else {
      await loadMonth(attState.month);
      if (attState.sub === "log" && attState.log === null) attState.log = await listAttendanceLog(myTid()).catch(() => []);
    }
  } catch (e) { app.innerHTML = T("teacher.attError", { e, esc }); return; }
  paint();
}

function paint() {
  const grades = gradeOptions(teacherCache || [], allCached());
  if (!grades.includes(attState.grade)) attState.grade = defaultGrade(grades);
  const subTabs = '<div class="tabs">' + [
    ["mark", "✋", "تسجيل الحضور"], ["log", "📋", "سجل الحضور"], ["summary", "📊", "الملخص"],
  ].map(([id, icon, lbl]) => T("teacher.attSubTab", { active: attState.sub === id, h: id, icon, lbl })).join("") + "</div>";
  const content = attState.sub === "log" ? logHtml(grades) : attState.sub === "summary" ? summaryHtml(grades) : markHtml(grades);
  app.innerHTML = T("teacher.attPage", { closing, content, subTabs, teacherTabs });
  bindTeacherTabs();
  document.querySelectorAll("[data-att-sub]").forEach((b) => b.onclick = () => renderTeacherAttendance(b.dataset.attSub));
  bindPickers();
  if (attState.sub === "mark") bindMark();
  else if (attState.sub === "log") bindLog();
  else bindSummary();
  window.scrollTo(0, 0);
}

/* شريط الفلاتر المشترك (صف + مجموعة + الشهر) لتابي السجل والملخص */
function filterBar(grades, groups, allGroups) {
  const gradesHtml = grades.length
    ? grades.map((g) => `<option value="${esc(g)}" ${g === attState.grade ? "selected" : ""}>${esc(g)}</option>`).join("")
    : `<option value="">مفيش صفوف</option>`;
  const opts = (allGroups ? [`<option value="">كل المجموعات</option>`] : [])
    .concat(groups.map((g) => `<option value="${esc(g)}" ${g === attState.group ? "selected" : ""}>${esc(g)}</option>`));
  return `<div class="card"><div class="btnrow" style="align-items:flex-end; gap:12px;">
    <div style="display:flex; flex-direction:column; flex:1 1 200px; min-width:180px;">
      <label class="flabel" for="att-grade">الصف</label>
      <select id="att-grade" class="inp">${gradesHtml}</select>
    </div>
    <div style="display:flex; flex-direction:column; flex:1 1 200px; min-width:180px;">
      <label class="flabel" for="att-group">المجموعة</label>
      <select id="att-group" class="inp">${opts.join("")}</select>
    </div>
    <div style="display:flex; flex-direction:column; flex:1 1 100%;">
      <label class="flabel">الشهر</label>
      <div class="btnrow" style="align-items:center; gap:6px;">
        <button type="button" class="btn ghost small" id="att-mprev">◀ السابق</button>
        <b style="min-width:120px; text-align:center;">${monthLabel(attState.month)}</b>
        <button type="button" class="btn ghost small" id="att-mnext">التالي ▶</button>
      </div>
    </div>
  </div></div>`;
}

function bindPickers() {
  const g = document.getElementById("att-grade");
  if (g) g.onchange = () => { attState.logEdit = false; attState.grade = g.value; attState.group = ""; attState.draftKey = ""; paint(); };
  const grp = document.getElementById("att-group");
  if (grp && grp.tagName === "SELECT") grp.onchange = () => { attState.logEdit = false; attState.group = grp.value; paint(); };
  else if (grp) grp.onchange = () => { attState.group = grp.value.trim(); attState.draftKey = ""; paint(); };
  const d = document.getElementById("att-date");
  if (d) d.onchange = async () => {
    if (!d.value) return;
    attState.date = d.value;
    attState.draftKey = "";
    try { await loadMonth(monthKey(attState.date)); } catch (_) {}
    paint();
  };
  const prev = document.getElementById("att-mprev"), next = document.getElementById("att-mnext");
  if (prev) prev.onclick = () => { attState.logEdit = false; attState.month = shiftMonth(attState.month, -1); renderTeacherAttendance(attState.sub); };
  if (next) next.onclick = () => { attState.logEdit = false; attState.month = shiftMonth(attState.month, 1); renderTeacherAttendance(attState.sub); };
}

/* ---------- تاب تسجيل الحضور ---------- */
function syncDraft(students) {
  const prev = sessionOf(monthList(monthKey(attState.date)), attState.date, attState.grade, attState.group);
  const st = {};
  students.forEach((s) => { st[s.id] = "p"; });
  if (prev) (prev.entries || []).forEach((e) => { if (e.sid in st) st[e.sid] = e.status; });
  attState.statuses = st;
  attState.prev = prev;
  attState.draftKey = [attState.date, attState.grade, attState.group].join("|");
}

function markHtml(grades) {
  const students = studentsOf(attState.grade, attState.group);
  if (attState.draftKey !== [attState.date, attState.grade, attState.group].join("|")) syncDraft(students);
  const present = students.filter((s) => attState.statuses[s.id] !== "a").length;
  const badge = students.length ? `الحاضرين دلوقتي: ${present} من ${students.length}` : "مفيش طلاب";
  const rows = students.length
    ? students.map((s) => T("teacher.attRow", { activeA: attState.statuses[s.id] === "a", activeP: attState.statuses[s.id] !== "a", esc, s })).join("")
    : T("teacher.attEmptyGrade");
  const gl = groupsOfGrade(attState.groupsList, attState.grade).map((g) => g.name);
  if (attState.group && !gl.includes(attState.group)) gl.push(attState.group); // اسم قديم من سجل الحضور لسه مش مجموعة حقيقية
  const groupsHtml = `<option value="">كل الصف (من غير مجموعة)</option>` + gl.map((x) => `<option value="${esc(x)}" ${x === attState.group ? "selected" : ""}>${esc(x)}${groupByName(attState.groupsList, attState.grade, x) ? "" : " (اسم قديم)"}</option>`).join("");
  const gradesHtml = grades.length
    ? grades.map((x) => `<option value="${esc(x)}" ${x === attState.grade ? "selected" : ""}>${esc(x)}</option>`).join("")
    : `<option value="">مفيش صفوف</option>`;
  const saveLabel = attState.prev ? "💾 تحديث حضور اليوم" : "💾 حفظ حضور اليوم";
  return T("teacher.attMark", { badge, count: students.length, date: attState.date, esc, gradesHtml, group: attState.group, groupsHtml, rows, saveLabel });
}

function bindMark() {
  document.querySelectorAll("[data-att-sid]").forEach((b) => b.onclick = () => {
    attState.statuses[b.dataset.attSid] = b.dataset.attSt === "a" ? "a" : "p";
    paint();
  });
  const allp = document.getElementById("att-allp");
  if (allp) allp.onclick = () => { Object.keys(attState.statuses).forEach((k) => { attState.statuses[k] = "p"; }); paint(); };
  const copy = document.getElementById("att-copy");
  if (copy) copy.onclick = () => copyLast();
  const save = document.getElementById("att-save");
  if (save) save.onclick = () => saveMarking();
}

function copyLast() {
  const candidates = allCached().filter((s) => s.grade === attState.grade && (s.group || "") === (attState.group || "") && String(s.date) < attState.date);
  if (!candidates.length) return showToast("مفيش حصة سابقة مسجلة أنسخ منها — سجّل الحضور عادي.", "bad");
  const last = sortSessions(candidates).slice(-1)[0];
  const st = {};
  studentsOf(attState.grade, attState.group).forEach((s) => { st[s.id] = "p"; });
  (last.entries || []).forEach((e) => { if (e.sid in st) st[e.sid] = e.status; });
  attState.statuses = st;
  showToast(`اتنسخ حضور ${dayLabel(last.date)} — راجعه وبعدين اضغط حفظ.`, "good");
  paint();
}

async function saveMarking() {
  const students = studentsOf(attState.grade, attState.group);
  if (!students.length) return showToast("مفيش طلاب في الصف ده — اختار صف تاني.", "bad");
  const present = students.filter((s) => attState.statuses[s.id] !== "a").length;
  const absent = students.length - present;
  const where = dayLabel(attState.date) + (attState.group ? " · " + attState.group : "");
  const noun = students.length === 1 ? "طالب" : students.length === 2 ? "طالبين" : students.length <= 10 ? "طلاب" : "طالب";
  if (!(await confirmDialog(`هيتحفظ حضور ${students.length} ${noun} — ${where}: ${present} حاضر و${absent} غائب. تأكد؟`))) return;
  const data = buildSession({ teacherId: myTid(), date: attState.date, grade: attState.grade, group: attState.group, students, statuses: attState.statuses, by: myName() });
  const id = sessionIdOf(attState.date, attState.grade, attState.group);
  const prev = attState.prev;
  const corrections = prev
    ? diffEntries(prev.entries, data.entries).map((c) => ({ ...c, date: data.date, grade: data.grade, group: data.group, by: myName(), byUid: myTid() }))
    : [];
  try {
    await saveAttendanceSession(myTid(), id, data, corrections);
    const ym = data.month;
    attState.months[ym] = sortSessions([...(attState.months[ym] || []).filter((s) => s.id !== id), { id, ...data }]);
    attState.prev = { id, ...data };
    rememberGroup(attState.group);
    showToast(corrections.length ? `اتحفظ الحضور، واتسجل ${corrections.length} تصحيح في السجل ✅` : "اتحفظ حضور اليوم ✅", "good");
    paint();
  } catch (e) {
    await alertDialog("مفيش حاجة اتكتبت — الحفظ فشل: " + (e.message || e));
  }
}

/* ---------- تاب سجل الحضور ---------- */
function logHtml(grades) {
  const all = sessionsOfMonth(monthList(attState.month), attState.month);
  const groups = [...new Set([...groupOptions(all, attState.grade), ...groupsOfGrade(attState.groupsList, attState.grade).map((g) => g.name)])].sort((a, b) => a.localeCompare(b, "ar"));
  if (attState.group && !groups.includes(attState.group)) attState.group = "";
  if (!attState.group && groups.length === 1) attState.group = groups[0];
  const sessions = all.filter((s) => s.grade === attState.grade && (s.group || "") === (attState.group || ""));
  const rows = studentRows(sessions);
  const dates = dateColumns(sessions);
  if (!dates.includes(attState.logDate)) { attState.logDate = dates[dates.length - 1] || ""; attState.logEdit = false; }
  const day = attState.logView === "day" && !!dates.length;
  const edit = day && attState.logEdit;
  const table = !rows.length ? T("teacher.attLogEmpty") : day ? dayTable(rows, sessions, edit) : buildTable(rows, dates, sessions, false);
  const i = dates.indexOf(attState.logDate);
  const dayBar = day ? `<div class="btnrow" style="align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
      <button type="button" class="btn ghost small" id="att-dprev" ${i > 0 ? "" : "disabled"}>◀ اليوم اللي قبله</button>
      <select id="att-dsel" class="inp" style="flex:1 1 160px;">${dates.map((d) => `<option value="${esc(d)}" ${d === attState.logDate ? "selected" : ""}>${esc(dayLabel(d))}</option>`).join("")}</select>
      <button type="button" class="btn ghost small" id="att-dnext" ${i < dates.length - 1 ? "" : "disabled"}>اليوم اللي بعده ▶</button>
    </div>` : "";
  const viewBtn = dates.length ? `<button type="button" class="btn ghost small" id="att-view">${day ? "📅 عرض الشهر كله" : "📆 عرض يوم يوم"}</button>` : "";
  const editBtn = day ? (edit
    ? `<button type="button" class="btn small" id="att-edit">✅ خلّصت التعديل (قفل)</button>`
    : `<button type="button" class="btn ghost small" id="att-edit">✏️ تعديل حضور اليوم ده</button>`) : "";
  const hint = day ? (edit ? "وضع التعديل شغال: اضغط على حالة أي طالب لتغييرها، وهيسألك تأكيد قبل ما يتغيّر." : "السجل للعرض بس. لو عايز تصحح حاجة اضغط «تعديل حضور اليوم ده».") : "عرض الشهر للقراءة بس. للتصحيح اختار «عرض يوم يوم».";
  return T("teacher.attLog", { count: dates.length, dayBar, editBtn, esc, filters: filterBar(grades, groups, true), hint, table, viewBtn });
}

/* جدول يوم واحد: الطالب + الحالة (كلمة واضحة) + نسبة الشهر. الخلايا بتبقى أزرار بس في وضع التعديل */
function dayTable(rows, sessions, edit) {
  const s = sessions.find((x) => x.date === attState.logDate);
  const head = `<tr><th>الطالب</th><th>${esc(dayLabel(attState.logDate))}</th><th>النسبة</th></tr>`;
  const body = rows.map((r) => {
    const st = statusIn(s, r.sid);
    let cell;
    if (!st) cell = `<span class="muted">—</span>`;
    else if (edit) cell = `<button type="button" class="btn small ${st === "p" ? "" : "red"}" data-att-cell="${esc(r.sid)}|${attState.logDate}">${st === "p" ? "✓ حاضر" : "✗ غائب"}</button>`;
    else cell = `<b style="color:${st === "p" ? "var(--good, #2fbf8f)" : "var(--bad, #e5484d)"}">${st === "p" ? "✓ حاضر" : "✗ غائب"}</b>`;
    return `<tr><td data-h="الطالب">${esc(r.name)}</td><td data-h="${esc(dayLabel(attState.logDate))}">${cell}</td><td data-h="النسبة"><b>${r.pct}%</b></td></tr>`;
  }).join("");
  return `<table class="ttable resp"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

function buildTable(rows, dates, sessions, edit) {
  const byDate = new Map(sessions.map((s) => [s.date, s]));
  const head = `<tr><th>الطالب</th>${dates.map((d) => `<th>${esc(dayLabel(d).replace(/^\S+\s+/, ""))}</th>`).join("")}<th>النسبة</th></tr>`;
  const body = rows.map((r) => {
    const cells = dates.map((d) => {
      const st = statusIn(byDate.get(d), r.sid);
      if (!st) return `<td data-h="${esc(dayLabel(d))}"><span class="muted">—</span></td>`;
      return `<td data-h="${esc(dayLabel(d))}"><b style="color:${st === "p" ? "var(--good, #2fbf8f)" : "var(--bad, #e5484d)"}">${st === "p" ? "✓" : "✗"}</b></td>`;
    }).join("");
    return `<tr><td data-h="الطالب">${esc(r.name)}</td>${cells}<td data-h="النسبة"><b>${r.pct}%</b></td></tr>`;
  }).join("");
  return `<table class="ttable resp"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

function logSessions() {
  return sessionsOfMonth(monthList(attState.month), attState.month)
    .filter((s) => s.grade === attState.grade && (s.group || "") === (attState.group || ""));
}

function bindLog() {
  const go = (d) => { attState.logDate = d; attState.logEdit = false; paint(); };
  const dates = dateColumns(logSessions()), i = dates.indexOf(attState.logDate);
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on("att-dprev", () => i > 0 && go(dates[i - 1]));
  on("att-dnext", () => i < dates.length - 1 && go(dates[i + 1]));
  const dsel = document.getElementById("att-dsel");
  if (dsel) dsel.onchange = () => go(dsel.value);
  on("att-view", () => { attState.logView = attState.logView === "day" ? "month" : "day"; attState.logEdit = false; paint(); });
  on("att-edit", () => { attState.logEdit = !attState.logEdit; paint(); });
  document.querySelectorAll("[data-att-cell]").forEach((b) => b.onclick = () => {
    const [sid, date] = String(b.dataset.attCell || "").split("|");
    toggleCell(sid, date);
  });
  const csv = document.getElementById("att-csv");
  if (csv) csv.onclick = () => {
    const sessions = logSessions();
    const rows = studentRows(sessions);
    if (!rows.length) return showToast("مفيش بيانات تتنزّل في الشهر ده.", "bad");
    const text = attCsv({ grade: attState.grade, group: attState.group, month: attState.month, sessions, rows, teacherName: myName() });
    downloadBlob(new Blob([text], { type: "text/csv;charset=utf-8" }), `حضور-${attState.grade || "الصف"}-${attState.month}.csv`);
    showToast("اتنزّل سجل الحضور (CSV) ✅", "good");
  };
}

async function toggleCell(sid, date) {
  const s = logSessions().find((x) => x.date === date);
  if (!s) return;
  const st = statusIn(s, sid);
  if (!st) return;
  const name = ((s.entries || []).find((e) => e.sid === sid) || {}).name || "الطالب";
  const next = st === "p" ? "a" : "p";
  if (!(await confirmDialog(`تحويل ${name} في ${dayLabel(date)} من «${ATT_STATUS[st]}» لـ «${ATT_STATUS[next]}»؟ التعديل بيتسجل في سجل الحضور.`))) return;
  const entries = (s.entries || []).map((e) => (e.sid === sid ? { ...e, status: next } : e));
  const data = {
    teacherId: myTid(), date: s.date, month: s.month, grade: s.grade, group: s.group || "",
    entries, studentIds: entries.map((e) => e.sid), counts: recount(entries), savedBy: myName(),
  };
  try {
    await saveAttendanceSession(myTid(), s.id, data, [{ sid, studentName: name, fromStatus: st, toStatus: next, date: s.date, grade: s.grade, group: s.group || "", by: myName(), byUid: myTid() }]);
    const ym = s.month;
    attState.months[ym] = sortSessions([...(attState.months[ym] || []).filter((x) => x.id !== s.id), { id: s.id, ...data }]);
    showToast(`اتعدّل حضور ${name} واتسجل التصحيح ✅`, "good");
    paint();
  } catch (e) {
    await alertDialog("التعديل ما اتحفظش: " + (e.message || e));
  }
}

/* ---------- تاب الملخص ---------- */
function summaryHtml(grades) {
  const all = sessionsOfMonth(monthList(attState.month), attState.month);
  const groups = [...new Set([...groupOptions(all, attState.grade), ...groupsOfGrade(attState.groupsList, attState.grade).map((g) => g.name)])].sort((a, b) => a.localeCompare(b, "ar"));
  if (attState.group && !groups.includes(attState.group)) attState.group = "";
  const sessions = all.filter((s) => s.grade === attState.grade && (!attState.group || (s.group || "") === attState.group));
  const rows = studentRows(sessions);
  const risk = atRiskRows(rows);
  const avg = groupAverage(sessions);
  const rowsHtml = rows.length
    ? rows.map((r) => T("teacher.attBar", { name: esc(r.name), pct: r.pct, warn: r.pct < 70 })).join("")
    : `<p class="muted">مفيش حضور مسجل الشهر ده — سجّله من تاب «تسجيل الحضور».</p>`;
  const riskHtml = risk.length
    ? risk.map((r) => {
      const st = (teacherCache || []).find((x) => x.id === r.sid) || {};
      const href = waLink(st.parentPhone || st.phone || "", attWaText(r, { grade: attState.grade, group: attState.group, teacherName: myName() }));
      return T("teacher.attRiskRow", { esc, href, row: r });
    }).join("")
    : T("teacher.attNoRisk");
  return T("teacher.attSummary", { avg, count: dateColumns(sessions).length, filters: filterBar(grades, groups, true), monthLabel: monthLabel(attState.month), riskHtml, rowsHtml, students: rows.length });
}

function bindSummary() {
  // أزرار واتساب لينكات جاهزة (بتفتح واتساب برسالة مكتوبة) — مفيش إرسال من المنصة
}
