import { fbProfile, fbStudentId, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { renderLogin } from "../auth/login.js";
import { closing } from "../../shared/common.js";
import { bindStudentTabs, sSuspendedSet, sTeacherChip, studentData, studentLoadAll, studentTabs } from "./shell.js";
import { bailIfSignedOut, alertDialog } from "../../shared/toast.js";
import { fmtTs } from "../../domain/format.js";
import { listByTeacherIn, listGroupHomework, listGroupsOfStudent, listHomeworkSubsOfStudent, submitHomework } from "../../main/data.js";
import { slotsText } from "../../domain/groups.js";
import { buildSubmission, studentHomeworkList, subId, validateSubmission } from "../../domain/homework.js";
import { hwFileSummary, mountHwFile, prepareHwFile } from "../../shared/hw-file.js";

const todayStr = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

export async function renderStudentHomework() {
  if (bailIfSignedOut()) return;
  if (!fbUser) return renderLogin();
  app.innerHTML = T("student.hw_loading");
  let items, myGroups = [];
  try {
    await studentLoadAll();
    const sus = sSuspendedSet();
    const adminSus = new Set((studentData.teachers || []).filter((t) => t.active === false).map((t) => t.id));
    const tids = ((fbProfile && fbProfile.teacherIds) || []).filter((t) => !sus.has(t) && !adminSus.has(t)).slice(0, 30);
    const chunks = []; for (let i = 0; i < tids.length; i += 10) chunks.push(tids.slice(i, i + 10));
    const [hw, subs, grp] = await Promise.all([
      Promise.all(chunks.map((c) => listByTeacherIn("homework", c))).then((r) => r.flat()),
      listHomeworkSubsOfStudent(fbStudentId()),
      listGroupsOfStudent(fbStudentId()).catch(() => []), // قواعد المجموعات لسه ما اتنشرتش: الواجبات تفضل شغالة
    ]);
    myGroups = grp.filter((g) => !sus.has(g.teacherId) && !adminSus.has(g.teacherId));
    // واجبات المجموعات: استعلام لكل مجموعة (القواعد بتسمح للأعضاء بس)، ولو فشل واحد الباقي يكمل
    const gh = (await Promise.all(myGroups.map((g) => listGroupHomework(g.teacherId, g.id).catch(() => [])))).flat();
    hw.push(...gh);
    items = studentHomeworkList({ homework: hw, subs, grade: (fbProfile && fbProfile.grade) || "", suspended: sus, today: todayStr(), myGroupIds: new Set(myGroups.map((g) => g.id)) });
  } catch (e) { app.innerHTML = T("student.hw_err", { e, esc }); return; }
  app.innerHTML = T("student.hw_list", { closing, esc, fbProfile, fmtTs, items, myGroups, sTeacherChip, slotsText, studentTabs });
  bindStudentTabs();
  const byId = (id) => items.find((x) => x.hw.id === id);
  document.querySelectorAll("[data-hview]").forEach((b) => b.onclick = async () => {
    const id = b.dataset.hview, box = document.querySelector(`[data-himg="${id}"]`), it = byId(id);
    await mountHwFile(box, { ...it.sub, id: subId(id, fbStudentId()) });
  });
  const picked = {};
  document.querySelectorAll("[data-hfile]").forEach((inp) => inp.onchange = async () => {
    const id = inp.dataset.hfile, prev = document.querySelector(`[data-hprev="${id}"]`), m = document.querySelector(`[data-hmsg="${id}"]`);
    picked[id] = null; prev.innerHTML = ""; m.className = "msg"; m.textContent = "";
    const f = inp.files && inp.files[0]; if (!f) return;
    prev.innerHTML = `<div class="spin">بنجهّز الملف...</div>`;
    try {
      picked[id] = await prepareHwFile(f);
      prev.innerHTML = (picked[id].kind === "image" ? `<img src="${picked[id].data}" alt="معاينة" style="max-width:100%;max-height:260px;border-radius:10px;border:1px solid var(--line);margin-top:8px">` : "") + `<div class="muted u-fs12px-m4px0">${hwFileSummary(picked[id])}</div>`;
    } catch (e) { prev.innerHTML = ""; m.className = "msg bad"; m.textContent = e.message || String(e); }
  });
  document.querySelectorAll("[data-hsend]").forEach((btn) => btn.onclick = async () => {
    const id = btn.dataset.hsend, m = document.querySelector(`[data-hmsg="${id}"]`), it = byId(id);
    const note = document.querySelector(`[data-hnote="${id}"]`).value;
    const pk = picked[id], bad = validateSubmission({ imageData: pk && pk.kind === "image" ? pk.data : null, pdf: pk && pk.kind === "pdf" ? pk : null, note });
    if (bad) { m.className = "msg bad"; m.textContent = bad; return; }
    btn.disabled = true; m.className = "msg"; m.textContent = "بنبعت الحل...";
    try {
      await submitHomework(subId(id, fbStudentId()), buildSubmission({ hw: it.hw, studentId: fbStudentId(), studentName: (fbProfile && fbProfile.name) || "", note, prev: it.sub, file: pk.kind === "pdf" ? { kind: "pdf", name: pk.name, size: pk.size, parts: pk.chunks.length } : { kind: "image" } }), pk.kind === "pdf" ? { chunks: pk.chunks } : pk.data);
      await alertDialog("الحل اتبعت للمدرس ✅");
      await renderStudentHomework();
    } catch (e) { btn.disabled = false; m.className = "msg bad"; m.textContent = "مشكلة: " + (e.message || e) + " (الحل ما اتبعتش، جرّب تاني)"; }
  });
  window.scrollTo(0, 0);
}
