import { fbUser } from "../core/session.js";
import { T } from "../core/templates.js";
import { renderLogin } from "../features/auth/login.js";

/* ---------- رسائل التنبيه في منتصف الشاشة ----------
   كل التحذيرات والرسائل المهمة بتظهر في كارت في نص الشاشة:
   الأخطاء حمرا وبتفضل قدام المستخدم لحد ما يدوس تمام،
   ورسائل النجاح خضرا وبتختفي لوحدها بعد ثواني. */
export function showToast(msg, type) {
  const old = document.querySelector(".toastwrap");
  if (old) old.remove();
  const w = document.createElement("div");
  w.className = "toastwrap";
  const icon = type === "good" ? "✅" : "⚠️";
  w.innerHTML = T("app.showToast", { icon, type });
  w.querySelector(".tmsg").textContent = msg || "";
  const close = () => { if (w.parentNode) w.remove(); };
  w.querySelector("button").onclick = close;
  w.onclick = (e) => { if (e.target === w) close(); };
  document.body.appendChild(w);
  if (type === "good") setTimeout(close, 3500);
}

/* حوار تأكيد في نص الشاشة (بديل confirm الأصلي): بيرجّع Promise<boolean>.
   تأكيد = true، إلغاء أو ضغط على الخلفية = false. */
export function confirmDialog(msg) {
  return new Promise((resolve) => {
    const old = document.querySelector(".toastwrap");
    if (old) old.remove();
    const w = document.createElement("div");
    w.className = "toastwrap";
    w.innerHTML = T("app.confirmDialog");
    w.querySelector(".tmsg").textContent = msg || "";
    const done = (v) => { if (w.parentNode) w.remove(); resolve(v); };
    w.querySelector("[data-ok]").onclick = () => done(true);
    w.querySelector("[data-cancel]").onclick = () => done(false);
    w.onclick = (e) => { if (e.target === w) done(false); };
    document.body.appendChild(w);
  });
}

/* اختيار من قايمة في نافذة في نص الشاشة (بديل أي prompt أو select مخفي).
   بيرجع القيمة المختارة أو null لو المستخدم قفل. */
export function pickDialog(title, opts) {
  return new Promise((resolve) => {
    const old = document.querySelector(".toastwrap");
    if (old) old.remove();
    const w = document.createElement("div");
    w.className = "toastwrap";
    w.innerHTML = T("app.pickDialog", { esc: (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])), opts: opts || [], title: title || "" });
    const done = (v) => { if (w.parentNode) w.remove(); resolve(v); };
    w.querySelector("[data-ok]").onclick = () => done(w.querySelector("#pick-sel").value);
    w.querySelector("[data-cancel]").onclick = () => done(null);
    w.onclick = (e) => { if (e.target === w) done(null); };
    document.body.appendChild(w);
  });
}

/* رسالة معلومات/تنبيه في نص الشاشة (بديل alert الأصلي): بتفضل لحد ما المستخدم يدوس تمام. */
export function alertDialog(msg) {
  return new Promise((resolve) => {
    const old = document.querySelector(".toastwrap");
    if (old) old.remove();
    const w = document.createElement("div");
    w.className = "toastwrap";
    w.innerHTML = T("app.showToast", { icon: "ℹ️", type: "bad" });
    w.querySelector(".tmsg").textContent = msg || "";
    const close = () => { if (w.parentNode) w.remove(); resolve(); };
    w.querySelector("button").onclick = close;
    w.onclick = (e) => { if (e.target === w) close(); };
    document.body.appendChild(w);
  });
}

/* التقاط أي خطأ غير متوقع في الصفحة: يظهر كرسالة مفهومة في النص
   بدل ما الصفحة تضرب، والتفاصيل الفنية بتتسجل في الكونسول للمراجعة */
window.addEventListener("error", (e) => {
  console.error("خطأ غير متوقع:", e.error || e.message);
  if (!fbUser) return; // بعد الخروج: أي خطأ متأخر من جلسة قديمة يتجاهل بهدوء
  showToast("حصل خطأ غير متوقع في الصفحة. حدّث الصفحة وجرّب تاني.", "bad");
});
window.addEventListener("unhandledrejection", (e) => {
  console.error("عملية فشلت من غير التقاط:", e.reason);
  if (!fbUser) return; // بعد الخروج: أي عملية متأخرة من جلسة قديمة تتجاهل بهدوء
  showToast("حصلت مشكلة في الاتصال أو التحميل. جرّب تاني.", "bad");
});

/* حارس الصفحات المحمية: أي رندر متأخر بعد تسجيل الخروج يرجع لصفحة الدخول
   بدل ما يضرب قراءة فايرستور من غير جلسة فيظهر خطأ صلاحيات */
export function bailIfSignedOut() {
  if (fbUser) return false;
  renderLogin();
  return true;
}