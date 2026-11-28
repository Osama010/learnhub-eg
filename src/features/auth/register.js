import { route, routeByRole } from "../../core/router.js";
import { authErrAr, fbUser, resolveRole } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { closing } from "../../shared/common.js";
import { themeCycle, themeIcon } from "../../shared/theme.js";
import { LOGO_FULL_SVG } from "../../shared/topbar.js";
import { createAuthUser, listActiveTeachersPublic } from "../../main/data.js";
import { GRADES, phoneToAuthEmail } from "../../domain/student.js";
import { presentRegistration, REG_DUPLICATE_MSG } from "./register.presenter.js";
import { filterRegTeachers, preselectTeacher, readRegisterForm, showRegMessage } from "./register.view.js";
import { useCases } from "../../main/compose.js";
import { DuplicatePhoneError } from "../../application/usecases.js";

/* ---------- تسجيل طالب جديد (Controller): بيربط الـ view بالـ presenter والـ use case ---------- */
let regTeachersCache = null;

export async function renderRegister() {
  if (fbUser) return routeByRole();
  app.innerHTML = T("auth.renderRegister");
  if (!regTeachersCache) {
    try {
      const snap = await listActiveTeachersPublic();
      regTeachersCache = snap;
    } catch (e) { regTeachersCache = []; }
  }
  app.innerHTML = T("auth.renderRegister_2", { GRADES, LOGO_FULL_SVG, closing, esc, regTeachersCache, themeIcon });
  document.getElementById("rg-btn").onclick = doRegister;
  document.getElementById("rg-grade").onchange = filterRegTeachers;
  preselectTeacher();
  document.querySelectorAll("[data-themebtn]").forEach((b) => b.onclick = () => themeCycle());
  window.scrollTo(0, 0);
}

async function doRegister() {
  const r = presentRegistration(readRegisterForm());
  if (r.error) return showRegMessage(r.error);
  showRegMessage("");
  const { name, phone, grade, parentPhone, password, teacherIds } = r.values;
  const btn = document.getElementById("rg-btn");
  btn.disabled = true;
  try {
    // الرقم مسجل قبل كده؟ (الفهرس العام مقروء قبل الدخول) — أوضح رسالة قبل ما نعمل أي حساب
    try { await useCases.resolveStudentLoginEmail(phone); btn.disabled = false; return showRegMessage(REG_DUPLICATE_MSG); }
    catch (e) { if (e.code !== "phone-not-registered") throw e; }
    // حساب الدخول بيتعمل الأول (إيميل صناعي من الرقم) وبيدخّل الطالب تلقائيًا، وبعدين ملفه + فهرسه في دفعة واحدة
    const cred = await createAuthUser(phoneToAuthEmail(phone), password);
    try {
      await useCases.registerStudentPhone({ uid: cred.user.uid, name, phone, grade, parentPhone, teacherIds });
    } catch (e) {
      // الرقم اتاخد في اللحظة دي من حد تاني: نمسح الحساب اليتيم اللي اتعمل ونقول للطالب
      try { await cred.user.delete(); } catch (_) {}
      throw e;
    }
    await resolveRole(cred.user);
    route(); // بوابة الطالب هتعرض شاشة الانتظار وفيها زرار واتساب المدرس
  } catch (e) {
    btn.disabled = false;
    if (e instanceof DuplicatePhoneError) return showRegMessage(REG_DUPLICATE_MSG);
    if (e && e.code === "auth/email-already-in-use") return showRegMessage(REG_DUPLICATE_MSG);
    showRegMessage(e && e.code ? authErrAr(e) : "حصلت مشكلة في التسجيل: " + (e.message || e));
  }
}
