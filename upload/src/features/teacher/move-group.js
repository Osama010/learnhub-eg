import { fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { esc } from "../../core/utils.js";
import { listTeacherGroups, saveGroupMembers } from "../../main/data.js";
import { clashingGroups, groupOptionLabel, groupsOfGrade, groupsOfStudent, planStudentMove, slotText, slotsText } from "../../domain/groups.js";

/* نقل طالب موجود لمجموعة (أو شيله من مجموعته): نافذة في نص الشاشة، والكتابة دفعة واحدة (كله أو ولا حاجة).
   لو فشلت: مفيش حاجة اتكتبت، وبيظهر زرار إعادة المحاولة. */
export const groupLabelOf = (groups, sid) => {
  const g = groupsOfStudent(groups, sid);
  return g.length ? g.map((x) => x.name).join("، ") : "";
};

export function openMoveGroupDialog(s, groups, onDone) {
  const ov = document.createElement("div");
  ov.className = "overlay";
  const cur = groupsOfStudent(groups, s.id);
  const list = groupsOfGrade(groups, s.grade);
  const options = '<option value="">من غير مجموعة</option>' + list.map((g) => `<option value="${esc(g.id)}" ${cur.some((c) => c.id === g.id) ? "selected" : ""}>${esc(groupOptionLabel(g))}${cur.some((c) => c.id === g.id) ? " (الحالية)" : ""}</option>`).join("");
  ov.innerHTML = T("teacher.moveGroupDialog", { cur: cur.length ? cur.map((g) => esc(g.name) + " — " + esc(slotsText(g.slots))).join("<br>") : "من غير مجموعة", esc, options, s });
  document.body.appendChild(ov);
  const $ = (id) => ov.querySelector(id);
  const close = () => ov.remove();
  ov.onclick = (e) => { if (e.target === ov) close(); };
  $("#mg-cancel").onclick = close;
  if (!list.length) $("#mg-msg").textContent = "مفيش مجموعات للصف ده. اعمل مجموعة من تبويب المجموعات الأول.";
  const showTime = () => {
    const g = groups.find((x) => x.id === $("#mg-sel").value);
    $("#mg-time").innerHTML = g ? T("teacher.addStudentsGroupTime", { clash: clashingGroups(groups, g), esc, g, slots: (g.slots || []).map(slotText) }) : "";
  };
  $("#mg-sel").onchange = showTime; showTime();
  const say = (t, good) => { const m = $("#mg-msg"); m.textContent = t; m.className = "msg " + (good ? "good" : "bad"); };
  const run = async () => {
    const btn = $("#mg-save"); btn.disabled = true; $("#mg-retry").innerHTML = "";
    try {
      const fresh = await listTeacherGroups(fbUser.uid);
      const pl = planStudentMove({ groups: fresh, studentId: s.id, targetId: $("#mg-sel").value });
      if (!pl) { say("مفيش تغيير: الطالب كده كده في المجموعة دي.", true); btn.disabled = false; return; }
      await saveGroupMembers({ teacherId: fbUser.uid, groupId: pl.groupId, studentIds: pl.studentIds, removed: pl.removed, patches: pl.patches });
      say("اتحفظ ✅", true);
      close(); if (onDone) onDone();
    } catch (e) {
      btn.disabled = false;
      say("⚠ النقل ما اتحفظش (مفيش حاجة اتكتبت): " + String(e.message || e).replace(/\.+$/, "") + ". دوس «إعادة المحاولة».");
      $("#mg-retry").innerHTML = '<div class="btnrow u-justcenter-mt12px"><button type="button" class="btn sm" id="mg-retry-btn">↻ إعادة المحاولة</button></div>';
      $("#mg-retry-btn").onclick = run;
    }
  };
  $("#mg-save").onclick = run;
}
