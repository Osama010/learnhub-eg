import { fbProfile, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { renderLogin } from "../auth/login.js";
import { closing } from "../../shared/common.js";
import { bindTeacherTabs, teacherTabs } from "./dashboard.js";
import { gradeChip, gradeSelectHtml } from "./lessons.js";
import { STAGE_NAMES } from "./lessons.presenter.js";
import { resolveStage } from "./announcements.presenter.js";
import { bailIfSignedOut, alertDialog, confirmDialog } from "../../shared/toast.js";
import { addGroupHomeworkBatch, addHomework, deleteHomework, deleteHomeworkFiles, gradeHomework, listHomeworkSubsOfTeacher, listStudentsOfTeacher, listTeacherGroups, listTeacherHomework, serverNow } from "../../main/data.js";
import { gradesOfStage } from "../../domain/student.js";
import { groupsOfGrade } from "../../domain/groups.js";
import { fmtTs } from "../../domain/format.js";
import { mountHwFile } from "../../shared/hw-file.js";
import { RETENTION_DAYS, buildHomework, filterHomework, homeworkGroups, hwCounts, retentionPlan, subId, teacherRoster, validateGrade, validateHomework } from "../../domain/homework.js";

let hwStage = "", hwGrade = "";
let retNote = { deleted: 0, failed: false, soon: [] };
let hwFilter = { stage: "", grade: "", group: "" };

/* h = "#/teacher/homework" أو "#/teacher/homework/<hwId>" أو ".../<hwId>/<studentId>" */
export async function renderTeacherHomework(hash) {
  if (bailIfSignedOut()) return;
  if (!fbUser) return renderLogin();
  const parts = String(hash || location.hash).replace("#/teacher/homework", "").split("/").filter(Boolean).map(decodeURIComponent);
  app.innerHTML = T("teacher.hw_loading");
  let hwList, subs, students, groups;
  try {
    [hwList, subs, students, groups] = await Promise.all([listTeacherHomework(fbUser.uid), listHomeworkSubsOfTeacher(fbUser.uid), listStudentsOfTeacher(fbUser.uid), listTeacherGroups(fbUser.uid)]);
  } catch (e) { app.innerHTML = T("teacher.hw_err", { e, esc }); return; }
  // مسح الملفات القديمة (بعد 30 يوم) بيحصل لما المدرس يفتح شاشة الواجبات (مفيش سيرفر يشتغل لوحده في الخطة المجانية)
  const plan = retentionPlan(subs, Date.now());
  retNote = { deleted: 0, failed: false, soon: plan.soon.map((x) => ({ title: x.sub.hwTitle || "", name: x.sub.studentName || "", daysLeft: x.daysLeft })) };
  if (plan.expired.length) {
    try { await deleteHomeworkFiles(plan.expired); plan.expired.forEach((x) => { x.fileDeleted = true; }); retNote.deleted = plan.expired.length; }
    catch (e) { retNote.failed = true; }
  }
  try {
    const hw = parts[0] && hwList.find((h) => h.id === parts[0]);
    if (parts[0] && !hw) { location.hash = "#/teacher/homework"; return; }
    if (hw && parts[1]) return await gradeView(hw, subs.find((s) => s.id === subId(hw.id, parts[1])));
    if (hw) {
      app.innerHTML = T("teacher.hw_roster", { closing, esc, fmtTs, hw, roster: teacherRoster({ hw, students, subs, groups }), teacherTabs });
      bindTeacherTabs(); window.scrollTo(0, 0); return;
    }
    listView(hwList, subs, students, groups);
  } catch (e) { app.innerHTML = T("teacher.hw_err", { e, esc }); }
}

function listView(hwList, subs, students, groups) {
  const myStages = (fbProfile && fbProfile.stages) || [];
  hwStage = resolveStage(hwStage, myStages);
  const counts = (h) => hwCounts(h, students, subs, groups);
  const fil = hwFilter, hwAll = hwList;
  const fGroups = [...new Set([...homeworkGroups(hwAll), ...(groups || []).map((g) => g.name)])].sort((a, b) => a.localeCompare(b, "ar"));
  if (fil.group && !fGroups.includes(fil.group)) fil.group = "";
  const fGrades = fil.stage ? gradesOfStage(fil.stage) : [...new Set([].concat(...myStages.map((st) => gradesOfStage(st))))];
  if (fil.grade && !fGrades.includes(fil.grade)) fil.grade = "";
  const shown = filterHomework(hwAll, fil);
  const gboxHtml = () => { const gs = hwGrade ? groupsOfGrade(groups, hwGrade) : []; return `<label class="flabel">المجموعات (اختياري)</label>` + (!hwGrade ? `<p class="muted u-fs125px-mt6px">اختار صف معين فوق لو عايز الواجب يبقى لمجموعة أو أكتر من مجموعاته. من غير اختيار، الواجب لكل طلاب الصف/المرحلة.</p>` : gs.length ? `<div class="btnrow">${gs.map((g) => `<label class="chip" style="cursor:pointer;padding:10px 14px"><input type="checkbox" data-hwg="${g.id}" style="width:20px;height:20px;vertical-align:middle"> 👥 ${esc(g.name)} (${(g.studentIds || []).length})</label>`).join("")}</div><p class="muted u-fs125px-mt6px">لو اخترت مجموعة أو أكتر، الواجب بيظهر لأعضائها بس (ومحمي في القواعد: محدش غيرهم يقدر يوصله). من غير اختيار، لكل طلاب الصف. كل مجموعة بتاخد واجب مستقل بتسليماته.</p>` : `<p class="muted u-fs125px-mt6px">مفيش مجموعات للصف ده. اعمل مجموعة من <a href="#/teacher/groups">شاشة المجموعات</a>.</p>`); };
  app.innerHTML = T("teacher.hw_list", { retNote, RETENTION_DAYS, gboxHtml: gboxHtml(), STAGE_NAMES, closing, counts, esc, fGrades, fGroups, fil, fmtTs, gradeChip, gradeSelectHtml, hwAll, hwList: shown, hwGrade, hwStage, myStages, teacherTabs });
  bindTeacherTabs();
  const refilter = () => listView(hwList, subs, students, groups);
  document.getElementById("hf-stage").onchange = (e) => { hwFilter.stage = e.target.value; hwFilter.grade = ""; refilter(); };
  document.getElementById("hf-grade").onchange = (e) => { hwFilter.grade = e.target.value; refilter(); };
  document.getElementById("hf-group").onchange = (e) => { hwFilter.group = e.target.value; refilter(); };
  const clr = document.getElementById("hf-clear"); if (clr) clr.onclick = () => { hwFilter = { stage: "", grade: "", group: "" }; refilter(); };
  document.getElementById("hw-stage").onchange = (e) => { hwStage = e.target.value; hwGrade = ""; listView(hwList, subs, students, groups); };
  document.getElementById("hw-grade").onchange = (e) => { hwGrade = e.target.value; document.getElementById("hw-gbox").innerHTML = gboxHtml(); };
  document.getElementById("hw-add").onclick = async () => {
    const m = document.getElementById("hw-msg"), btn = document.getElementById("hw-add");
    const f = { title: document.getElementById("hw-title").value, desc: document.getElementById("hw-desc").value, dueAt: document.getElementById("hw-due").value, maxGrade: document.getElementById("hw-max").value, stage: hwStage, grade: hwGrade, groups: [...document.querySelectorAll("[data-hwg]:checked")].map((c) => groups.find((g) => g.id === c.dataset.hwg)).filter(Boolean) };
    const bad = validateHomework(f);
    if (bad) { m.className = "msg bad"; m.textContent = bad; return; }
    btn.disabled = true;
    try {
      const at = serverNow();
      // واجب لمجموعات: مستند لكل مجموعة (عشان القواعد تحمي كل مجموعة لوحدها). من غير مجموعات: واجب للصف زي الأول
      if (f.groups.length) await addGroupHomeworkBatch(f.groups.map((g) => ({ ...buildHomework({ uid: fbUser.uid, profile: fbProfile, ...f, groups: [g], createdAt: at }), groupId: g.id })));
      else await addHomework(buildHomework({ uid: fbUser.uid, profile: fbProfile, ...f, createdAt: at }));
      await renderTeacherHomework("#/teacher/homework");
    } catch (e) { btn.disabled = false; m.className = "msg bad"; m.textContent = "مشكلة: " + (e.message || e); }
  };
  document.querySelectorAll("[data-hdel]").forEach((b) => b.onclick = async () => {
    if (!await confirmDialog("تحذف الواجب ده بكل تسليمات الطلاب وصورهم؟ مينفعش ترجعه.")) return;
    try { await deleteHomework(b.dataset.hdel, fbUser.uid, !!(hwList.find((h) => h.id === b.dataset.hdel) || {}).groupId); await renderTeacherHomework("#/teacher/homework"); }
    catch (e) { await alertDialog("مشكلة: " + (e.message || e)); }
  });
  window.scrollTo(0, 0);
}

async function gradeView(hw, sub) {
  if (!sub) { location.hash = "#/teacher/homework/" + hw.id; return; }
  app.innerHTML = T("teacher.hw_grade", { closing, esc, fmtTs, hw, sub, teacherTabs });
  bindTeacherTabs(); window.scrollTo(0, 0);
  const box = document.getElementById("hw-img");
  mountHwFile(box, sub);
  document.getElementById("hw-save").onclick = async () => {
    const m = document.getElementById("hw-msg"), btn = document.getElementById("hw-save");
    const f = { grade: document.getElementById("hw-g").value, maxGrade: hw.maxGrade, feedback: document.getElementById("hw-fb").value };
    const bad = validateGrade(f);
    if (bad) { m.className = "msg bad"; m.textContent = bad; return; }
    btn.disabled = true;
    try {
      await gradeHomework(sub.id, f);
      await alertDialog("اتبعتت الدرجة والملاحظة للطالب ✅");
      location.hash = "#/teacher/homework/" + hw.id;
    } catch (e) { btn.disabled = false; m.className = "msg bad"; m.textContent = "مشكلة: " + (e.message || e); }
  };
}
