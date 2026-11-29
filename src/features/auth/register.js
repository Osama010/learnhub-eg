import { route, routeByRole } from "../../core/router.js";
import { authErrAr, fbUser, resolveRole } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { closing } from "../../shared/common.js";
import { themeCycle, themeIcon } from "../../shared/theme.js";
import { LOGO_FULL_SVG } from "../../shared/topbar.js";
import { createAuthUser, listActiveTeachersPublic, signInWithPassword } from "../../main/data.js";
import { GRADES, phoneToAuthEmail } from "../../domain/student.js";
import { presentRegistrationAll, REG_DUPLICATE_MSG } from "./register.presenter.js";
import { filterRegTeachers, preselectTeacher, readRegisterForm, showRegFieldErrors, showRegMessage } from "./register.view.js";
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

/* مهلة شبكة لأي خطوة فايربيز في التسجيل: من غيرها الكول بيعلّق للأبد على نت ضعيف والزرار يفضل واقف.
   لو المهلة عدّت والعملية كمّلت في الخلفية فعلاً، إعادة المحاولة هتقابل DuplicatePhoneError → رسالة مسجل قبل كده. */
const NET_TIMEOUT_MS = 20000;
const withNetTimeout = (p) => Promise.race([
  p,
  new Promise((_, rej) => setTimeout(() => { const e = new Error("net-timeout"); e.code = "net-timeout"; rej(e); }, NET_TIMEOUT_MS)),
]);
const REG_NET_MSG = "النت ضعيف دلوقتي وممكن الطلب مكملش. جرّب تاني بنفس الرقم والباسورد — لو الحساب اتعمل في المحاولة اللي فاتت هنكمّل عليه تلقائيًا.";

async function doRegister() {
  const r = presentRegistrationAll(readRegisterForm());
  if (r.errors) return showRegFieldErrors(r.errors);
  showRegMessage("");
  const { name, phone, grade, parentPhone, password, teacherIds } = r.values;
  const btn = document.getElementById("rg-btn");
  btn.disabled = true;
  try {
    // الرقم مسجل قبل كده؟ (الفهرس العام مقروء قبل الدخول) — أوضح رسالة قبل ما نعمل أي حساب
    try { await withNetTimeout(useCases.resolveStudentLoginEmail(phone)); btn.disabled = false; return showRegMessage(REG_DUPLICATE_MSG); }
    catch (e) { if (e.code !== "phone-not-registered") throw e; }
    // حساب الدخول بيتعمل الأول (إيميل صناعي من الرقم) وبيدخّل الطالب تلقائيًا، وبعدين ملفه + فهرسه في دفعة واحدة ذرّية
    const authEmail = phoneToAuthEmail(phone);
    let cred;
    try {
      cred = await withNetTimeout(createAuthUser(authEmail, password));
    } catch (e) {
      // محاولة سابقة وقفت بعد إنشاء الحساب وقبل الدفعة (الحساب يتيم من غير ملف ولا فهرس):
      // لو نفس الباسورد اللي اتكتب بيدخّل، يبقى ده حساب الطالب نفسه ونكمّل التسجيل عليه بدل ما نرفضه
      if (!(e && e.code === "auth/email-already-in-use")) throw e;
      try { cred = await withNetTimeout(signInWithPassword(authEmail, password)); }
      catch (e2) { if (e2 && e2.code === "net-timeout") throw e2; btn.disabled = false; return showRegMessage(REG_DUPLICATE_MSG); }
    }
    try {
      await withNetTimeout(useCases.registerStudentPhone({ uid: cred.user.uid, name, phone, grade, parentPhone, teacherIds }));
    } catch (e) {
      // الرقم اتاخد في اللحظة دي من حد تاني، أو الدفعة فشلت بعد ما عملنا حساب جديد: نمسح اليتيم لو نقدر
      try { await cred.user.delete(); } catch (_) {}
      throw e;
    }
    await resolveRole(cred.user);
    route(); // بوابة الطالب هتعرض شاشة الانتظار وفيها زرار واتساب المدرس
  } catch (e) {
    btn.disabled = false;
    if (e instanceof DuplicatePhoneError) return showRegMessage(REG_DUPLICATE_MSG);
    if (e && e.code === "auth/email-already-in-use") return showRegMessage(REG_DUPLICATE_MSG);
    if (e && e.code === "net-timeout") return showRegMessage(REG_NET_MSG);
    showRegMessage(e && e.code ? authErrAr(e) : "حصلت مشكلة في التسجيل: " + (e.message || e));
  }
}
