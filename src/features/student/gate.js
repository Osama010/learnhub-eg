import { fbProfile, fbRole, fbUser, set_fbRole, signOut, resolveRole } from "../../core/session.js";
import { route } from "../../core/router.js";
import { T } from "../../core/templates.js";
import { app } from "../../core/utils.js";
import { closing } from "../../shared/common.js";
import { renderForcePasswordChange, renderParentPhoneGate } from "./first-login.js";
import { renderStudentDash } from "./home.js";
import { bailIfSignedOut } from "../../shared/toast.js";
import { getTeacherContact, getTeacherPublic } from "../../main/data.js";
import { waLink } from "../../shared/transfer.js";
import { esc } from "../../core/utils.js";
import { studentGateView } from "./gate.presenter.js";

/* ---------- بوابة الطالب ----------
   أول دخول بعد القبول: إيميل + الرقم السري → يختار باسورده → دخول عادي.
   لو عنده حساب Auth من غير باسورد معروف، الرقم السري بيأكد هويته. */

export async function renderStudentHome(view) {
  if (bailIfSignedOut()) return; // رندر متأخر بعد الخروج يرجع للدخول
  const gate = studentGateView({ role: fbRole, profile: fbProfile });
  if (gate.view === "force-password") return renderForcePasswordChange();
  if (gate.view === "blocked") {
    const st = gate.status;
    const isSus = gate.suspended;
    // طالب pending: زرار واتساب لكل مدرس اختاره عشان يفعّل حسابه (الرقم من teacherContact، مسموح للطالب يقراه)
    let waContacts = [];
    if (st === "pending" && fbProfile && (fbProfile.teacherIds || []).length) {
      const list = await Promise.all((fbProfile.teacherIds || []).map(async (tid) => {
        try {
          const [pub, contact] = await Promise.all([getTeacherPublic(tid).catch(() => null), getTeacherContact(tid).catch(() => null)]);
          const phone = contact && contact.on !== false ? String(contact.phone || "") : "";
          return { name: (pub && pub.name) || "مدرسك", url: phone ? waLink(phone, "أنا " + (fbProfile.name || "") + "، سجلت في المنصة برقم " + (fbProfile.phone || "") + " ومحتاج تفعيل حسابي.") : "" };
        } catch (_) { return null; }
      }));
      waContacts = list.filter((x) => x && x.url);
    }
    app.innerHTML = T("student.renderStudentHome", { closing, esc, isSus, st, waContacts });
    document.getElementById("so").onclick = signOut;
    const rc = document.getElementById("recheck");
    if (rc) rc.onclick = async () => {
      rc.disabled = true; rc.textContent = "بنحدّث...";
      try { await resolveRole(fbUser); route(); } catch (_) { rc.disabled = false; rc.textContent = "🔄 المدرس فعّلني، حدّث الحالة"; }
    };
    return;
  }
  if (gate.view === "unknown") {
    app.innerHTML = T("student.renderStudentHome_2", { closing });
    document.getElementById("so").onclick = signOut;
    return;
  }
  // طالب قديم من غير رقم ولي أمر؟ شاشة إلزامية قبل أي صفحة تانية لحد ما يسجله
  if (gate.view === "parent-phone") return renderParentPhoneGate();
  if (view === "lessons") return renderStudentDash();
  return (await import("./hub.js")).renderStudentHub();
}