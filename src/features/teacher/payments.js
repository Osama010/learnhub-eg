import { fbProfile, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { renderLogin } from "../auth/login.js";
import { closing } from "../../shared/common.js";
import { bindTeacherTabs, teacherCache, teacherLoadFresh, teacherTabs } from "./dashboard.js";
import { gradesOfStage } from "../../domain/student.js";
import { bailIfSignedOut, alertDialog, confirmDialog, showToast } from "../../shared/toast.js";
import { waLink } from "../../shared/transfer.js";
import { fmtTs } from "../../domain/format.js";
import { getPaymentSettings, listPaymentsOfTeacher, listPaymentLogsOfTeacher, listTeacherGroups } from "../../main/data.js";
import { recordPaymentWithLog, deletePaymentWithLog, savePaymentSettingsWithLog } from "../../main/data.js";
import { PAY_STATUS, STATUS_LABEL, applyGradeAmount, applyOverride, currentMonthKey, isValidDayStr, gradeAmountView, logText, monthKey, monthLabel, monthSummary, payFilter, payId, payRowOf, paySort, requiredFor, shiftMonth, studentMonths, waReminderText } from "../../domain/payments.js";
import { collectPct, fmtDay, groupTools, statusChipCls, teacherGrades, paymentsCsv } from "./payments.presenter.js";
import { downloadBlob } from "../../shared/common.js";

/* ---------- مدفوعات الشهرية (المدرس) ----------
   قائمة الشهر: مين دفع/دفع جزء/لسه + تسجيل دفع يدوي + تذكير واتساب + سجل لكل طالب.
   مبالغ الصفوف والمبالغ الخاصة في شاشة الإعدادات. كل كتابة (دفع + سطر سجل) في دفعة واحدة ذرّية. */

let payMonth = "";
let paySettings = null;
let payMap = {};
let payGroups = [];
let fGrade = "", fGroup = "", fQuery = "";

const todayStr = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};

async function payLoadAll() {
  const [st, items, groups] = await Promise.all([
    getPaymentSettings(fbUser.uid).catch(() => null),
    listPaymentsOfTeacher(fbUser.uid).catch(() => []),
    listTeacherGroups(fbUser.uid).catch(() => []),
  ]);
  paySettings = st || { grades: {}, overrides: {} };
  payMap = {};
  (items || []).forEach((p) => { payMap[p.id] = p; });
  payGroups = groups || [];
}

function payStudentById(sid) {
  return (teacherCache || []).find((x) => x.id === sid);
}

/* نافذة تسجيل/تعديل دفع (مودال في النص) */
function openPayDlg(st, mode, mKey, onDone) {
  mKey = mKey || payMonth;
  const existing = payMap[payId(st.id, mKey)];
  const required = requiredFor(paySettings, st.grade, st.id, mKey);
  const paid = existing ? Number(existing.paid) || 0 : 0;
  const row = {
    name: st.name || "—", grade: st.grade || "", required, paid,
    remaining: Math.max(0, required - paid),
    hasOverride: !!(paySettings.overrides && paySettings.overrides[st.id]),
    note: (existing && existing.note) || "",
    suggest: mode === "edit" ? paid : (paid > 0 ? Math.max(1, required - paid) : (required > 0 ? required : "")),
  };
  const ov = document.createElement("div");
  ov.className = "overlay";
  ov.innerHTML = T("teacher.payDlg", {
    esc, row, mode,
    title: mode === "edit" ? "✏️ تعديل الدفع" : "💰 تسجيل دفع",
    today: (existing && existing.paidAt) || todayStr(),
    monthLbl: monthLabel(mKey),
  });
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  document.body.appendChild(ov);
  ov.querySelector("#payd-cancel").onclick = () => ov.remove();
  const msg = ov.querySelector("#payd-msg");
  ov.querySelector("#payd-ok").onclick = async () => {
    const amt = Math.round(Number(ov.querySelector("#payd-amount").value));
    const date = ov.querySelector("#payd-date").value || todayStr();
    const note = ov.querySelector("#payd-note").value.trim();
    if (!amt || amt < 1 || amt > 1000000) { msg.className = "msg bad"; msg.style.display = ""; msg.textContent = "اكتب مبلغ صحيح (من 1 لـ 1000000)."; return; }
    if (!isValidDayStr(date)) { msg.className = "msg bad"; msg.style.display = ""; msg.textContent = "اختار تاريخ صحيح موجود فعلاً."; return; }
    const btn = ov.querySelector("#payd-ok");
    btn.disabled = true;
    const newPaid = mode === "edit" ? amt : paid + amt;
    const action = existing ? "edit" : "record";
    const text = action === "edit"
      ? logText("edit", { month: mKey, from: paid, to: newPaid })
      : logText("record", { month: mKey, paid: newPaid });
    try {
      await recordPaymentWithLog(fbUser.uid, payId(st.id, mKey), {
        isNew: !existing,
        studentId: st.id, studentName: st.name || "", grade: st.grade || "", month: mKey,
        paid: newPaid, paidAt: date, note,
      }, { action, studentId: st.id, studentName: st.name || "", month: mKey, text });
      payMap[payId(st.id, mKey)] = { ...(existing || {}), id: payId(st.id, mKey), studentId: st.id, studentName: st.name || "", grade: st.grade || "", month: mKey, paid: newPaid, paidAt: date, note };
      ov.remove();
      showToast("اتسجل ✅ " + newPaid + " ج.م — " + monthLabel(mKey));
      if (onDone) onDone();
    } catch (e) {
      btn.disabled = false;
      msg.className = "msg bad"; msg.style.display = ""; msg.textContent = "مشكلة: " + (e.message || e);
    }
  };
}

function currentRows() {
  const { labelOf, membersOf } = groupTools(payGroups);
  const students = payFilter(teacherCache || [], { grade: fGrade, groupId: fGroup, groupMembers: fGroup ? membersOf(fGroup) : null, query: fQuery });
  return paySort(students.map((st) => payRowOf(st, payMap, paySettings, payMonth, labelOf[st.id] || "")));
}

function drawPayList() {
  const students = payFilter(teacherCache || [], { grade: fGrade, groupId: fGroup, groupMembers: fGroup ? groupTools(payGroups).membersOf(fGroup) : null, query: fQuery });
  const rows = currentRows();
  const sum = monthSummary(students, payMap, paySettings, payMonth);
  const sumEl = document.getElementById("pay-sum");
  if (sumEl) sumEl.innerHTML = T("teacher.paySumHtml", { sum, pct: collectPct(sum) });
  const tname = (fbProfile && fbProfile.name) || "";
  const waLinkOf = (r) => waLink(r.parentPhone, waReminderText(r, payMonth, tname));
  document.getElementById("pay-list").innerHTML = T("teacher.payListHtml", { esc, rows, waLinkOf, fmtDay, statusChipCls, STATUS_LABEL });
  document.querySelectorAll("[data-rec]").forEach((b) => b.onclick = () => { const st = payStudentById(b.dataset.rec); if (st) openPayDlg(st, "record", payMonth, drawPayList); });
  document.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => { const st = payStudentById(b.dataset.edit); if (st) openPayDlg(st, "edit", payMonth, drawPayList); });
}

function drawGradeCard() {
  const el = document.getElementById("pay-gcard");
  if (!el) return;
  const grades = teacherGrades(fbProfile, gradesOfStage);
  const g = fGrade || grades[0] || "";
  el.outerHTML = T("teacher.payGradeCard", { esc, gradeLbl: g || "الصف", view: gradeAmountView(paySettings, g, payMonth), monthLbl: monthLabel }).replace('class="card"', 'class="card" id="pay-gcard"');
}

export async function renderTeacherPayments() {
  if (bailIfSignedOut()) return;
  if (!fbUser) return renderLogin();
  app.innerHTML = T("teacher.renderPay");
  try { await Promise.all([teacherLoadFresh(), payLoadAll()]); }
  catch (e) { app.innerHTML = T("teacher.renderPay_2", { e, esc }); return; }
  if (!payMonth) payMonth = currentMonthKey();
  const grades = teacherGrades(fbProfile, gradesOfStage);
  const gradeOptions = ['<option value="">كل الصفوف</option>'].concat(grades.map((g) => `<option value="${esc(g)}" ${fGrade === g ? "selected" : ""}>${esc(g)}</option>`)).join("");
  const groupOptions = ['<option value="">كل المجموعات</option>'].concat(payGroups.map((g) => `<option value="${g.id}" ${fGroup === g.id ? "selected" : ""}>${esc(g.name || "")}</option>`)).join("");
  app.innerHTML = T("teacher.renderPay_3", {
    esc, teacherTabs, monthLbl: monthLabel(payMonth), gradeCardHtml: '<div class="card" id="pay-gcard"></div>',
    gradeOptions, groupOptions, fGrade, fGroup,
  });
  bindTeacherTabs();
  const exBtn = document.getElementById("pay-export");
  if (exBtn) exBtn.onclick = () => {
    try {
      downloadBlob(new Blob([paymentsCsv(currentRows())], { type: "text/csv;charset=utf-8" }), "t4k-payments-" + payMonth + ".csv");
      showToast("اتنزل ملف المدفوعات ✅");
    } catch (e) { showToast("معرفتش أصدّر الملف. جرّب تاني."); }
  };
  document.getElementById("pay-prev").onclick = () => { payMonth = shiftMonth(payMonth, -1); refreshHead(); };
  document.getElementById("pay-next").onclick = () => { payMonth = shiftMonth(payMonth, 1); refreshHead(); };
  document.getElementById("pay-fgrade").onchange = (e) => { fGrade = e.target.value; drawGradeCard(); drawPayList(); };
  document.getElementById("pay-fgroup").onchange = (e) => { fGroup = e.target.value; drawPayList(); };
  const q = document.getElementById("pay-q");
  q.value = fQuery;
  q.oninput = (e) => { fQuery = e.target.value; drawPayList(); };
  function refreshHead() {
    const lbl = document.getElementById("pay-mlbl");
    if (lbl) lbl.textContent = monthLabel(payMonth);
    drawGradeCard();
    drawPayList();
  }
  drawGradeCard();
  drawPayList();
}

/* ---------- سجل طالب ---------- */
export async function renderTeacherPayLedger(sid) {
  if (bailIfSignedOut()) return;
  if (!fbUser) return renderLogin();
  app.innerHTML = T("teacher.renderPayLedger");
  try { await Promise.all([teacherLoadFresh(), payLoadAll()]); }
  catch (e) { app.innerHTML = T("teacher.renderPay_2", { e, esc }); return; }
  const student = payStudentById(sid);
  if (!student) { app.innerHTML = '<p class="msg bad">الطالب ده مش موجود عندك.</p>'; return; }
  let logs = [];
  try { logs = (await listPaymentLogsOfTeacher(fbUser.uid)).filter((l) => l.studentId === sid); } catch (_) {}
  const drawLedger = () => {
    const months = studentMonths(student);
    const rows = months.map((m) => {
      const r = payRowOf(student, payMap, paySettings, m, "");
      return { month: m, required: r.required, paid: r.paid, paidAt: r.paidAt, note: r.note, status: r.status };
    });
    const sum = { paid: 0, part: 0, unpaid: 0, collected: 0 };
    rows.forEach((r) => { if (r.status === PAY_STATUS.paid) sum.paid++; else if (r.status === PAY_STATUS.part) sum.part++; else if (r.status === PAY_STATUS.unpaid) sum.unpaid++; sum.collected += r.paid; });
    const monthly = requiredFor(paySettings, student.grade, student.id, currentMonthKey());
    app.innerHTML = T("teacher.renderPayLedger_2", {
      esc, closing, student,
      monthlyLbl: monthly > 0 ? monthly + " ج.م" : "لسه ما اتحددش",
      sumHtml: T("teacher.payLedgerSum", { esc, sum }),
      monthsHtml: T("teacher.payLedgerRows", { esc, rows, monthLabel, fmtDay, statusChipCls, STATUS_LABEL }),
      logHtml: T("teacher.payLogRows", { esc, logs, fmtTs }),
    });
    document.querySelectorAll("[data-rec]").forEach((b) => b.onclick = () => openPayDlg(student, "record", b.dataset.rec, drawLedger));
    document.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => openPayDlg(student, "edit", b.dataset.edit, drawLedger));
    document.querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => {
      const m = b.dataset.del;
      const p = payMap[payId(student.id, m)];
      if (!p) return;
      const ok = await confirmDialog("مسح دفع " + monthLabel(m) + "؟ هيتمسح دفع " + (p.paid || 0) + " ج.م من سجل " + (student.name || "") + ". المسح بيتسجل في سجل التعديلات.");
      if (!ok) return;
      try {
        await deletePaymentWithLog(fbUser.uid, payId(student.id, m), {
          action: "delete", studentId: student.id, studentName: student.name || "", month: m,
          text: logText("delete", { month: m, paid: p.paid || 0 }),
        });
        delete payMap[payId(student.id, m)];
        logs.unshift({ action: "delete", studentName: student.name || "", text: logText("delete", { month: m, paid: p.paid || 0 }), at: null });
        showToast("اتمسح واتسجل في السجل");
        drawLedger();
      } catch (e) { await alertDialog("مشكلة: " + (e.message || e)); }
    });
  };
  drawLedger();
}

/* ---------- إعدادات المبالغ ---------- */
export async function renderTeacherPaySettings() {
  if (bailIfSignedOut()) return;
  if (!fbUser) return renderLogin();
  app.innerHTML = T("teacher.renderPaySet");
  try { await Promise.all([teacherLoadFresh(), payLoadAll()]); }
  catch (e) { app.innerHTML = T("teacher.renderPay_2", { e, esc }); return; }
  const grades = teacherGrades(fbProfile, gradesOfStage);
  const drawSet = () => {
    const cur = currentMonthKey();
    const grow = grades.map((g, i) => {
      const v = gradeAmountView(paySettings, g, cur);
      return { key: "g" + i, grade: g, current: v.current, pending: v.pending, pendingFrom: v.pending ? monthLabel(v.pending.from) : "" };
    });
    const orow = Object.keys(paySettings.overrides || {}).map((sid) => {
      const st = payStudentById(sid);
      const o = paySettings.overrides[sid];
      return { id: sid, name: st ? st.name : "طالب سابق", amount: o.amount, note: o.note || "" };
    });
    app.innerHTML = T("teacher.renderPaySet_2", {
      esc, closing,
      gradeRowsHtml: T("teacher.payGradeRows", { esc, rows: grow }),
      overrideRowsHtml: T("teacher.payOverrideRows", { esc, rows: orow }),
      curMonthLbl: monthLabel(cur),
    });
    document.querySelectorAll("[data-saveg]").forEach((b) => b.onclick = async () => {
      const g = grow.find((x) => x.key === b.dataset.saveg);
      const inp = document.getElementById("payg-" + b.dataset.saveg);
      const amt = Math.round(Number(inp.value));
      if (!(amt >= 0) || amt > 1000000) { await alertDialog("اكتب مبلغ صحيح."); return; }
      b.disabled = true;
      try {
        const before = requiredFor(paySettings, g.grade, null, cur);
        paySettings = applyGradeAmount(paySettings, g.grade, amt, cur);
        const v = gradeAmountView(paySettings, g.grade, cur);
        const isFirst = !((paySettings.grades[g.grade] || {}).nextFrom);
        await savePaymentSettingsWithLog(fbUser.uid, paySettings, {
          action: "grade", text: logText("grade", { grade: g.grade, from: before, to: amt, fromMonth: v.pending ? v.pending.from : cur }),
        });
        showToast(isFirst || !v.pending ? "اتحفظ ✅" : "اتحفظ ✅ هيتطبّق من " + monthLabel(v.pending.from));
        drawSet();
      } catch (e) { b.disabled = false; await alertDialog("مشكلة: " + (e.message || e)); }
    });
    document.querySelectorAll("[data-saveo]").forEach((b) => b.onclick = async () => {
      const sid = b.dataset.saveo;
      const st = payStudentById(sid);
      const amt = Math.round(Number(document.getElementById("payo-" + sid).value));
      if (!(amt >= 0) || amt > 1000000) { await alertDialog("اكتب مبلغ صحيح."); return; }
      b.disabled = true;
      try {
        const note = (paySettings.overrides[sid] || {}).note || "";
        paySettings = applyOverride(paySettings, sid, amt, note);
        await savePaymentSettingsWithLog(fbUser.uid, paySettings, {
          action: "override", studentId: sid, studentName: st ? st.name : "", text: logText("override", { amount: amt, fromMonth: currentMonthKey() }),
        });
        showToast("اتحفظ ✅");
        drawSet();
      } catch (e) { b.disabled = false; await alertDialog("مشكلة: " + (e.message || e)); }
    });
    document.querySelectorAll("[data-delo]").forEach((b) => b.onclick = async () => {
      const sid = b.dataset.delo;
      const st = payStudentById(sid);
      const old = (paySettings.overrides[sid] || {}).amount || 0;
      const ok = await confirmDialog("رجّع مبلغ الصف لـ " + (st ? st.name : "الطالب") + "؟ هيتمسح المبلغ الخاص (" + old + " ج.م).");
      if (!ok) return;
      try {
        paySettings = applyOverride(paySettings, sid, null);
        await savePaymentSettingsWithLog(fbUser.uid, paySettings, {
          action: "override-del", studentId: sid, studentName: st ? st.name : "", text: logText("override-del", { amount: old }),
        });
        showToast("اتلغى المبلغ الخاص ✅");
        drawSet();
      } catch (e) { await alertDialog("مشكلة: " + (e.message || e)); }
    });
    document.getElementById("payov-add").onclick = () => {
      const students = (teacherCache || []).filter((st) => !st.status || st.status === "approved").filter((st) => !(paySettings.overrides || {})[st.id]);
      if (!students.length) { alertDialog("كل طلابك عندهم مبلغ خاص بالفعل."); return; }
      const options = students.map((st) => `<option value="${st.id}">${esc(st.name || "")} — ${esc(st.grade || "")}</option>`).join("");
      const ov = document.createElement("div");
      ov.className = "overlay";
      ov.innerHTML = T("teacher.payOvDlg", { esc, options });
      ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
      document.body.appendChild(ov);
      ov.querySelector("#payov-cancel").onclick = () => ov.remove();
      const msg = ov.querySelector("#payov-msg");
      ov.querySelector("#payov-ok").onclick = async () => {
        const sid = ov.querySelector("#payov-st").value;
        const amt = Math.round(Number(ov.querySelector("#payov-amount").value));
        const note = ov.querySelector("#payov-note").value.trim();
        if (!(amt >= 0) || amt > 1000000) { msg.className = "msg bad"; msg.style.display = ""; msg.textContent = "اكتب مبلغ صحيح."; return; }
        const st = payStudentById(sid);
        const btn = ov.querySelector("#payov-ok");
        btn.disabled = true;
        try {
          paySettings = applyOverride(paySettings, sid, amt, note);
          await savePaymentSettingsWithLog(fbUser.uid, paySettings, {
            action: "override", studentId: sid, studentName: st ? st.name : "", text: logText("override", { amount: amt, fromMonth: currentMonthKey() }),
          });
          ov.remove();
          showToast("اتحفظ ✅");
          drawSet();
        } catch (e) { btn.disabled = false; msg.className = "msg bad"; msg.style.display = ""; msg.textContent = "مشكلة: " + (e.message || e); }
      };
    };
  };
  drawSet();
}
