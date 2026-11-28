import { T } from "../../core/templates.js";
import { esc } from "../../core/utils.js";
import { showToast } from "../../shared/toast.js";
import { waLink } from "../../shared/transfer.js";

/* نافذة الباسورد المؤقت: بتتعرض للمدرس مرة واحدة بعد إضافة طالب أو توليد باسورد جديد.
   الباسورد مش بيتخزن في أي مكان (بيتعرض هنا بس)، فلو المدرس قفل النافذة من غير ما يبعته يولّد واحد جديد. */
export function tempPasswordMessage({ name, phone, temp }) {
  return "أهلاً " + name + "، حسابك على المنصة جاهز.\nالدخول برقم موبايلك: " + phone + "\nالباسورد المؤقت: " + temp + "\nهتطلب منك المنصة تغييره أول ما تدخل.";
}

export function showTempPasswordDialog({ name, phone, temp, reset }) {
  const ov = document.createElement("div");
  ov.className = "overlay";
  ov.innerHTML = T("teacher.tempPasswordDialog", { esc, name, phone, temp, reset: !!reset, waUrl: phone ? waLink(phone, tempPasswordMessage({ name, phone, temp })) : "" });
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  document.body.appendChild(ov);
  ov.querySelector("#tp-close").onclick = () => ov.remove();
  ov.querySelector("#tp-copy").onclick = async () => {
    try { await navigator.clipboard.writeText(temp); showToast("اتنسخ الباسورد المؤقت ✅", "good"); } catch (_) { showToast("انسخه يدوي: " + temp, "bad"); }
  };
  return ov;
}
