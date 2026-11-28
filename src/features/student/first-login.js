import { authErrAr, fbProfile, fbStudentId, fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { clearLookupPinAfterLink, renderLogin } from "../auth/login.js";
import { useCases } from "../../main/compose.js";
import { EMAIL_IN_USE_MSG, PARENT_PHONE_MSG, presentParentPhone, validateFirstLogin } from "./first-login.presenter.js";
import { closing } from "../../shared/common.js";
import { renderStudentHome } from "./gate.js";
import { showToast } from "../../shared/toast.js";
import { changeMyPassword, sendPasswordReset, signOutUser } from "../../main/data.js";

/* شاشة إلزامية: تسجيل رقم ولي الأمر للطلبة المسجلين قبل إضافة الحقل.
   بتظهر عند كل دخول لحد ما الرقم يتحفظ — مفيش تخطي. */
export function renderParentPhoneGate() {
  app.innerHTML = T("student.renderParentPhoneGate", { closing });
  document.getElementById("pp-save").onclick = async () => {
    const v = presentParentPhone(document.getElementById("pp-phone").value);
    const m = document.getElementById("pp-msg");
    if (!v) { m.textContent = PARENT_PHONE_MSG; return; }
    const btn = document.getElementById("pp-save");
    btn.disabled = true;
    try {
      await useCases.saveParentPhone(fbStudentId(), v);
      if (fbProfile) fbProfile.parentPhone = v;
      if (location.hash === "#/student/analytics") window.dispatchEvent(new Event("hashchange")); else location.hash = "#/student/analytics";
    } catch (e) {
      btn.disabled = false;
      m.textContent = "حصلت مشكلة: " + (e.message || e);
    }
  };
  window.scrollTo(0, 0);
}

/* تغيير إجباري للباسورد المؤقت (طلبة الموبايل اللي المدرس ضافهم أو عملّهم إعادة توليد):
   شاشة قافلة قبل أي محتوى — والقواعد نفسها كمان مانعة المحتوى لحد ما العلامة تتشال بعد التغيير. */
export function renderForcePasswordChange() {
  app.innerHTML = T("student.renderForcePasswordChange", { closing });
  document.getElementById("fp-btn").onclick = async () => {
    const p1 = document.getElementById("fp-pass1").value;
    const p2 = document.getElementById("fp-pass2").value;
    const m = document.getElementById("fp-msg");
    if (p1.length < 6) { m.textContent = "الباسورد لازم يكون 6 أحرف على الأقل."; return; }
    if (p1 !== p2) { m.textContent = "الباسوردين مش زي بعض."; return; }
    const btn = document.getElementById("fp-btn");
    btn.disabled = true;
    try {
      await changeMyPassword(p1);
      await useCases.clearMustChangePassword(fbStudentId());
      if (fbProfile) fbProfile.mustChangePassword = false;
      showToast("تمام، باسوردك الجديد اتسجل ✅", "good");
      renderStudentHome();
    } catch (e) {
      btn.disabled = false;
      m.textContent = e && e.code === "auth/requires-recent-login"
        ? "لازم تسجّل دخولك تاني بالباسورد المؤقت الأول (الجلسة قديمة). اخرج وادخل تاني."
        : (e && e.code ? authErrAr(e) : "حصلت مشكلة: " + (e.message || e));
    }
  };
  window.scrollTo(0, 0);
}

/* أول دخول بالرقم السري: بعد تسجيل الدخول المؤقت بالإيميل فقط ما ينفعش
   من غير باسورد، فالحل: الطالب يكتب إيميله ورقمه السري، نتأكد من الرقم السري
   من Firestore، وبعدين نعمله حساب Auth بباسورد يختاره. لأن إنشاء حساب Auth
   من المتصفح بيعمل تسجيل دخول تلقائي، ننفذه بعد ما نتأكد من البيانات. */

const studentFirstLogin = (email, pin, newPass) => useCases.completeFirstLogin(email, pin, newPass);

/* هل الطالب عنده حساب Auth أصلاً؟ نحاول تسجيل الدخول العادي، ولو فشل
   بسبب كلمة السر وعنده pinHash نعرض له شاشة اختيار باسورد. */
let firstLoginEmail = "";

export function renderFirstLogin(email) {
  firstLoginEmail = email;
  app.innerHTML = T("student.renderFirstLogin", { closing, email, esc });
  document.getElementById("fl-btn").onclick = async () => {
    const pin = document.getElementById("fl-pin").value.trim();
    const p1 = document.getElementById("fl-pass1").value;
    const p2 = document.getElementById("fl-pass2").value;
    const m = document.getElementById("fl-msg");
    const flm = (t) => { m.textContent = t; showToast(t, "bad"); };
    m.textContent = "";
    const verr = validateFirstLogin({ pin, pass1: p1, pass2: p2 });
    if (verr) return flm(verr);
    try {
      await studentFirstLogin(email, pin, p1);
      // الحساب اتعمل وبعتنا لينك التفعيل. الملف بيتنقل عند أول تسجيل دخول بعد التفعيل،
      // فبنخرج الطالب ونوديه لصفحة الدخول برسالة واضحة.
      await signOutUser();
      renderLogin();
      showToast("عملنا حسابك وبعتنا لينك تفعيل على إيميلك. دوس اللينك وبعدين سجّل دخولك بالباسورد الجديد.", "good");
    } catch (e) {
      // عندها حساب Auth قديم بنفس الإيميل (من ربط سابق اتمسح ملفه): نبعت لينك إعادة ضبط
      // وبعد ما تدخل بالباسورد الجديد، صفحة الدخول بتربط ملفها بحسابها تلقائياً
      if (e && e.code === "auth/email-already-in-use") {
        try {
          await sendPasswordReset(email.toLowerCase());
          flm(EMAIL_IN_USE_MSG);
        } catch (_) { flm(authErrAr(e)); }
        return;
      }
      flm(e.code ? authErrAr(e) : (e.message || "حصلت مشكلة."));
    }
  };
  // الرابط وجهته #/login واحنا أصلاً عليها، فالهاش مبيتغيرش ومفيش حدث بيشتغل —
  // لازم نرسم صفحة الدخول بأنفسنا بدل ما نستنى hashchange مش هيجي أبداً
  document.getElementById("fl-back").onclick = (e) => { e.preventDefault(); renderLogin(); };
  window.scrollTo(0, 0);
}