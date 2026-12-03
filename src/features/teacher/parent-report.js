import { fbProfile, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { renderLogin } from "../auth/login.js";
import { closing } from "../../shared/common.js";
import { bindTeacherTabs, teacherCache, teacherLoadFresh, teacherLoadLessons, teacherTabs } from "./dashboard.js";
import { lessonsState } from "./lessons.js";
import { bailIfSignedOut } from "../../shared/toast.js";
import { waLink } from "../../shared/transfer.js";
import { buildParentReport, parentReportText } from "./parent-report.presenter.js";
import { phoneFor, phoneOk } from "./recipient.presenter.js";
import { getRecipientMode, recipientPickHtml, setRecipientMode } from "./recipient.js";
import { newParentPin, parentPortalText, portalKeyMaterial, portalLink } from "../../domain/parent-portal.js";
import { sha256Hex } from "../../shared/hash.js";
import { deletePortalChild, updateStudent } from "../../main/data.js";
import { confirmDialog } from "../../shared/toast.js";

/* ---------- تقرير ولي الأمر لطالب: عرض + واتساب (اختيار المستلم) + طباعة/PDF ---------- */
export async function renderTeacherParentReport(studentId) {
  if (bailIfSignedOut()) return;
  if (!fbUser) return renderLogin();
  app.innerHTML = T("teacher.renderPReport");
  try { await Promise.all([teacherLoadFresh(), teacherLoadLessons()]); } catch (e) { app.innerHTML = T("teacher.renderPReport_2", { e, esc }); return; }
  const student = (teacherCache || []).find((s) => s.id === studentId);
  if (!student) { app.innerHTML = T("teacher.renderPReport_4", { closing, teacherTabs }); bindTeacherTabs(); return; }
  const rep = buildParentReport({ student, attempts: lessonsState.attempts || [], quizzes: lessonsState.quizzes || [], lessons: lessonsState.lessons || [], exams: lessonsState.exams || [], now: new Date() });
  const draw = () => {
    const mode = getRecipientMode();
    const to = phoneFor(student, mode);
    const pin = String(student.parentPin || "");
    const link = portalLink(location.href);
    const text = parentReportText(rep, mode, (fbProfile && fbProfile.name) || "", (mode === "parent" && pin && student.parentPhone) ? { link, pin } : null);
    // كارت كود البوابة: الكود بيتحكم فيه المدرس بس — الطالب مبيشوفوش في تطبيقه
    const portalCard = '<div style="border-top:1px dashed var(--line);margin-top:10px;padding-top:10px;">'
      + '<b>🔑 كود بوابة ولي الأمر</b> <span class="muted u-fs125px">(ولي الأمر يدخل بيه مع رقمه لبوابة التقارير — بيتحط تلقائي في رسالة الواتساب لولي الأمر)</span>'
      + (pin
        ? '<div class="btnrow" style="margin-top:6px;"><b dir="ltr" style="font-size:20px;letter-spacing:4px;color:var(--primary-dark);">' + esc(pin) + '</b><button type="button" class="btn sm" id="pr-pincopy">نسخ</button><button type="button" class="btn sm ghost" id="pr-pingen">تغيير الكود</button></div>'
          + (student.parentPhone ? "" : '<div class="msg bad">مفيش رقم ولي أمر مسجل للطالب — البوابة مش هتشتغل من غيره. سجّله من شاشة الطالب.</div>')
        : '<div class="muted u-fs125px" style="margin:4px 0;">لسه مفيش كود اتولّد لـ ' + esc(rep.name) + '.</div><button type="button" class="btn sm" id="pr-pingen">توليد كود البوابة</button>')
      + "</div>";
    app.innerHTML = T("teacher.renderPReport_3", { closing, esc, mode, portalCard, rep, recipientPickHtml, teacherTabs, text, to, valid: phoneOk(to), waLink, teacherName: (fbProfile && fbProfile.name) || "" });
    bindTeacherTabs();
    document.getElementById("pr-mode").onchange = (e) => { setRecipientMode(e.target.value); draw(); };
    document.getElementById("pr-print").onclick = () => window.print();
    const cp = document.getElementById("pr-pincopy");
    if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(pin); } catch (_) {} };
    const gen = document.getElementById("pr-pingen");
    if (gen) gen.onclick = async () => {
      if (pin && !await confirmDialog("تغيير الكود؟ الكود القديم هيبطّل — ابعت الجديد لولي الأمر.")) return;
      gen.disabled = true;
      try {
        const next = newParentPin();
        await updateStudent(student.id, { parentPin: next });
        student.parentPin = next;
        // الكود القديم يبطّل: نشيل لقطة الطالب من تحت المفتاح القديم (أفضل مجهود — القواعد بتسمح للمدرس)
        if (pin && student.parentPhone) { try { await deletePortalChild(await sha256Hex(portalKeyMaterial(student.parentPhone, pin)), student.id); } catch (_) {} }
        draw();
      } catch (e) { gen.disabled = false; }
    };
  };
  draw();
}
