import { fbProfile, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { renderLogin } from "../auth/login.js";
import { closing } from "../../shared/common.js";
import { bindTeacherTabs, teacherTabs } from "./dashboard.js";
import { bailIfSignedOut, alertDialog, confirmDialog, showToast } from "../../shared/toast.js";
import { addGroup, addGroupsBatch, deleteGroup, listAllAttendanceSessions, listStudentsOfTeacher, listTeacherGroups, listTeacherHomework, saveGroupMembers, updateGroup } from "../../main/data.js";
import { gradesOfStage } from "../../domain/student.js";
import { DAY_NAMES, MAX_SLOTS, buildGroup, candidatesOf, groupsOfGrade, groupsOfStudent, planMembership, planMigrationDetailed, slotsText, validateGroup } from "../../domain/groups.js";

export const slotRow = (s, i) => `<div class="btnrow" data-slot style="align-items:flex-end">
  <div><label class="flabel">اليوم</label><select class="inp" data-sday>${DAY_NAMES.map((d, k) => `<option value="${k}" ${Number(s.day) === k ? "selected" : ""}>${d}</option>`).join("")}</select></div>
  <div><label class="flabel">من</label><input type="time" class="inp" data-sfrom value="${esc(s.from || "")}"></div>
  <div><label class="flabel">إلى</label><input type="time" class="inp" data-sto value="${esc(s.to || "")}"></div>
  <button type="button" class="btn sm red" data-sdel>حذف الميعاد</button></div>`;

const readSlots = () => [...document.querySelectorAll("[data-slot]")].map((r) => ({ day: r.querySelector("[data-sday]").value, from: r.querySelector("[data-sfrom]").value, to: r.querySelector("[data-sto]").value }));
function bindSlots() {
  const box = document.getElementById("gp-slots");
  const wire = () => box.querySelectorAll("[data-sdel]").forEach((b) => b.onclick = () => { b.closest("[data-slot]").remove(); });
  wire();
  document.getElementById("gp-addslot").onclick = () => {
    if (box.querySelectorAll("[data-slot]").length >= MAX_SLOTS) return showToast("أقصى عدد مواعيد " + MAX_SLOTS + ".", "bad");
    box.insertAdjacentHTML("beforeend", slotRow({ day: 6, from: "17:00", to: "" }, 0)); wire();
  };
}
const myGrades = () => [...new Set([].concat(...(((fbProfile && fbProfile.stages) || []).map((st) => gradesOfStage(st)))))];

/* hash: "#/teacher/groups" أو "#/teacher/groups/<id>" */
export async function renderTeacherGroups(hash) {
  if (bailIfSignedOut()) return;
  if (!fbUser) return renderLogin();
  const id = String(hash || location.hash).replace("#/teacher/groups", "").split("/").filter(Boolean).map(decodeURIComponent)[0];
  app.innerHTML = T("teacher.gp_loading");
  let groups, students;
  try { [groups, students] = await Promise.all([listTeacherGroups(fbUser.uid), listStudentsOfTeacher(fbUser.uid)]); }
  catch (e) { app.innerHTML = T("teacher.gp_err", { e, esc }); return; }
  try {
    if (id) {
      const g = groups.find((x) => x.id === id);
      if (!g) { location.hash = "#/teacher/groups"; return; }
      return detail(g, groups, students);
    }
    list(groups, students);
  } catch (e) { app.innerHTML = T("teacher.gp_err", { e, esc }); }
}

function list(groups, students) {
  const grades = myGrades();
  const sorted = [...groups];
  const hasOldNames = true; // الزرار ظاهر دايمًا: بيعمل قراءة واحدة بس لما المدرس يدوس عليه (مش تلقائي عشان حصة Firebase)
  app.innerHTML = T("teacher.gp_list", { closing, esc, grades, groups: sorted, migrateHint: hasOldNames, slotRow, slotsText, students, teacherTabs });
  bindTeacherTabs(); bindSlots();
  document.getElementById("gp-add").onclick = async () => {
    const m = document.getElementById("gp-msg"), btn = document.getElementById("gp-add");
    const v = validateGroup({ name: document.getElementById("gp-name").value, grade: document.getElementById("gp-grade").value, slots: readSlots(), groups });
    if (v.error) { m.className = "msg bad"; m.textContent = v.error; return; }
    btn.disabled = true;
    try { await addGroup(buildGroup({ uid: fbUser.uid, name: v.name, grade: document.getElementById("gp-grade").value, slots: v.slots, studentIds: [] })); await renderTeacherGroups("#/teacher/groups"); }
    catch (e) { btn.disabled = false; m.className = "msg bad"; m.textContent = "مشكلة: " + (e.message || e); }
  };
  document.querySelectorAll("[data-gdel]").forEach((b) => b.onclick = async () => {
    const g = groups.find((x) => x.id === b.dataset.gdel);
    try {
      const hw = (await listTeacherHomework(fbUser.uid)).filter((h) => (h.groupIds || []).includes(g.id) || h.groupId === g.id);
      if (hw.length) return await alertDialog(`مينفعش تحذف المجموعة دي: فيه ${hw.length} واجب مخصص ليها (${hw.slice(0, 3).map((h) => h.title).join("، ")}). احذف الواجبات دي الأول من شاشة الواجبات.`);
      if (!await confirmDialog(`تحذف مجموعة «${g.name}»؟ الطلاب نفسهم مش بيتحذفوا، وسجل الحضور القديم بيفضل زي ما هو.`)) return;
      await deleteGroup(g); await renderTeacherGroups("#/teacher/groups");
    } catch (e) { await alertDialog("مشكلة: " + (e.message || e)); }
  });
  const mg = document.getElementById("gp-migrate");
  if (mg) mg.onclick = async () => {
    const m = document.getElementById("gp-mmsg"); mg.disabled = true; m.className = "msg"; m.textContent = "بنقرا سجل الحضور...";
    try {
      const { plan, conflicts, skipped } = planMigrationDetailed({ sessions: await listAllAttendanceSessions(fbUser.uid), groups, students });
      m.textContent = "";
      if (!plan.length) { mg.disabled = false; m.textContent = "مفيش مجموعات قديمة جديدة تتستورد."; return; }
      const txt = plan.map((p) => `• ${p.name} (${p.grade}): ${p.studentIds.length} طالب`).join("\n");
      const nm = (sid) => ((students.find((s) => s.id === sid) || {}).name || "طالب");
      const cf = conflicts.length ? `\n\nالطالب في مجموعة واحدة بس. ${conflicts.length} طالب كانوا في أكتر من مجموعة قديمة، واتحطوا في المجموعة اللي حضروا فيها أكتر (ولو اتساووا، الأحدث):\n` + conflicts.map((c) => `• ${nm(c.sid)}: كان في (${c.names.join("، ")}) ← ${c.chosen}`).join("\n") : "";
      const sk = skipped.length ? `\n\n${skipped.length} طالب هم أصلًا في مجموعة، فمش هيتنقلوا.` : "";
      if (!await confirmDialog(`هتتعمل ${plan.length} مجموعة من سجل الحضور:\n${txt}${cf}${sk}\n\nتقدر تعدّل الأعضاء بعد كده. تأكد؟`)) { mg.disabled = false; return; }
      await addGroupsBatch(plan.map((p) => buildGroup({ uid: fbUser.uid, name: p.name, grade: p.grade, slots: [], studentIds: p.studentIds })));
      await alertDialog(`اتعملت ${plan.length} مجموعة ✅ ضيف مواعيدها من «الطلاب والمواعيد».`);
      await renderTeacherGroups("#/teacher/groups");
    } catch (e) { mg.disabled = false; m.className = "msg bad"; m.textContent = "ما اتحفظش حاجة: " + (e.message || e); }
  };
  window.scrollTo(0, 0);
}

function detail(g, groups, students) {
  const rows = candidatesOf(g.grade, students);
  const others = {};
  rows.forEach((s) => { others[s.id] = groupsOfStudent(groups.filter((x) => x.id !== g.id), s.id).map((x) => x.name); });
  app.innerHTML = T("teacher.gp_detail", { closing, esc, g, others, rows, slotRow, teacherTabs });
  bindTeacherTabs(); bindSlots();
  const cnt = () => { document.getElementById("gp-cnt").textContent = document.querySelectorAll("[data-gsid]:checked").length; };
  cnt();
  document.querySelectorAll("[data-gsid]").forEach((c) => c.onchange = cnt);
  document.getElementById("gp-all").onclick = () => { document.querySelectorAll("[data-gsid]").forEach((c) => { c.checked = true; }); cnt(); };
  document.getElementById("gp-none").onclick = () => { document.querySelectorAll("[data-gsid]").forEach((c) => { c.checked = false; }); cnt(); };
  document.getElementById("gp-q").oninput = (e) => { const q = e.target.value.trim(); document.querySelectorAll("[data-gname]").forEach((l) => { l.style.display = !q || l.dataset.gname.includes(q) ? "flex" : "none"; }); };
  document.getElementById("gp-savemeta").onclick = async () => {
    const m = document.getElementById("gp-msg"), btn = document.getElementById("gp-savemeta");
    const v = validateGroup({ name: document.getElementById("gp-name").value, grade: g.grade, slots: readSlots(), groups, selfId: g.id });
    if (v.error) { m.className = "msg bad"; m.textContent = v.error; return; }
    btn.disabled = true;
    try { await updateGroup(g.id, { name: v.name, slots: v.slots }); await alertDialog("اتحفظ الاسم والمواعيد ✅"); await renderTeacherGroups("#/teacher/groups/" + g.id); }
    catch (e) { btn.disabled = false; m.className = "msg bad"; m.textContent = "مشكلة: " + (e.message || e); }
  };
  document.getElementById("gp-savemem").onclick = async () => {
    const m = document.getElementById("gp-mem-msg"), btn = document.getElementById("gp-savemem");
    const ids = [...document.querySelectorAll("[data-gsid]:checked")].map((c) => c.dataset.gsid);
    // طلاب اتنقلوا/اتشالوا من الصف لسه أعضاء: نسيبهم زي ما هم عشان الحفظ ما يمسحش حد من غير ما المدرس يشوفه
    const kept = (g.studentIds || []).filter((sid) => !rows.some((r) => r.id === sid));
    const pl = planMembership({ groups, groupId: g.id, newIds: [...ids, ...kept] });
    if (pl.moves.length) {
      const nm = (sid) => ((students.find((s) => s.id === sid) || {}).name || "طالب");
      if (!await confirmDialog(`الطالب في مجموعة واحدة بس. ${pl.moves.length} طالب هيتنقلوا لمجموعة «${g.name}» من مجموعاتهم الحالية:\n` + pl.moves.map((x) => `• ${nm(x.sid)}: من «${x.fromName}»`).join("\n") + "\nتأكد؟")) return;
    }
    const save = async () => {
      btn.disabled = true; document.getElementById("gp-mem-retry").innerHTML = "";
      try { await saveGroupMembers({ teacherId: fbUser.uid, groupId: g.id, studentIds: pl.studentIds, removed: pl.removed, patches: pl.patches }); await alertDialog("اتحفظ أعضاء المجموعة ✅"); await renderTeacherGroups("#/teacher/groups/" + g.id); }
      catch (e) {
        btn.disabled = false; m.className = "msg bad"; m.textContent = "⚠ الحفظ فشل ومفيش حاجة اتكتبت: " + String(e.message || e).replace(/\.+$/, "") + ". دوس «إعادة المحاولة».";
        document.getElementById("gp-mem-retry").innerHTML = '<button type="button" class="btn sm" id="gp-mem-retry-btn">↻ إعادة المحاولة</button>';
        document.getElementById("gp-mem-retry-btn").onclick = save;
      }
    };
    await save();
  };
  window.scrollTo(0, 0);
}
