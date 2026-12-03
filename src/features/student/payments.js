import { fbProfile, fbStudentId, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { closing } from "../../shared/common.js";
import { renderLogin } from "../auth/login.js";
import { bailIfSignedOut } from "../../shared/toast.js";
import { bindStudentTabs, studentTabs } from "./shell.js";
import { getPaymentSettings, listPaymentsOfStudent, listTeachersPublicByIds } from "../../main/data.js";
import { STATUS_LABEL, currentMonthKey, payRowOf, requiredFor, studentMonths, monthLabel } from "../../domain/payments.js";
import { fmtDay, statusChipCls } from "../teacher/payments.presenter.js";

/* ---------- مدفوعاتي (الطالب): حالة مصاريف شهوره عند كل مدرس ----------
   قراءة بس: التسجيل من المدرس. الطالب بيشوف المطلوب شهريًا وشهوره من أول انضمامه. */
export async function renderStudentPayments() {
  if (bailIfSignedOut()) return;
  if (!fbUser) return renderLogin();
  app.innerHTML = T("student.renderPay");
  const sid = fbStudentId();
  const tids = (fbProfile && fbProfile.teacherIds) || [];
  let teachers = [];
  try { teachers = tids.length ? await listTeachersPublicByIds(tids).catch(() => []) : []; } catch (_) {}
  const cur = currentMonthKey();
  const cards = [];
  for (const tid of tids) {
    let settings = null, items = [];
    try { settings = await getPaymentSettings(tid); } catch (_) {}
    try { items = await listPaymentsOfStudent(tid, sid); } catch (_) {}
    const byId = {};
    (items || []).forEach((p) => { byId[p.id] = p; });
    const t = teachers.find((x) => x.id === tid) || { id: tid, name: "مدرسك" };
    const monthly = requiredFor(settings, (fbProfile && fbProfile.grade) || "", sid, cur);
    const curRow = payRowOf({ id: sid, name: "", grade: (fbProfile && fbProfile.grade) || "" }, byId, settings, cur, "");
    const rows = studentMonths(fbProfile || {}, cur).map((m) => {
      const r = payRowOf({ id: sid, grade: (fbProfile && fbProfile.grade) || "" }, byId, settings, m, "");
      return { month: m, required: r.required, paid: r.paid, paidAt: r.paidAt, status: r.status };
    });
    cards.push(T("student.payTeacherCard", {
      esc, t,
      monthlyLbl: monthly > 0 ? monthly + " ج.م" : "لسه ما اتحددش",
      curChipHtml: '<span class="' + statusChipCls(curRow.status) + '">' + STATUS_LABEL[curRow.status] + " — " + monthLabel(cur) + "</span>",
      rowsHtml: T("student.payRows", { esc, rows, monthLabel, fmtDay, statusChipCls, STATUS_LABEL }),
    }));
  }
  app.innerHTML = T("student.renderPay_3", {
    studentTabs,
    teachersHtml: cards.length ? cards.join("") : '<div class="card center muted">لسه مفيش مدفوعات — أول ما تسجل مع مدرس هتظهر هنا.</div>',
    closing,
  });
  bindStudentTabs();
}
