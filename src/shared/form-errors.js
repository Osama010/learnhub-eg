/* أخطاء الفورم تحت كل حقل: بدل ما التحقق يطلّع رسالة واحدة كل مرة في حوار،
   كل الحقول الغلط بتتعلّم مرة واحدة — إطار أحمر للحقل وسطر تحته بالسبب —
   والمؤشر بيروح لأول حقل غلط. الرسائل الكبيرة (أخطاء السيرفر) بتفضل بحواراتها. */

/** بيشيل أي تعليم سابق للأخطاء جوه root (أو الصفحة كلها). */
export function clearFieldErrors(root) {
  try {
    (root || document).querySelectorAll(".ferr").forEach((m) => m.remove());
    (root || document).querySelectorAll(".inp-err").forEach((f) => f.classList.remove("inp-err"));
  } catch (_) {}
}

/** errors: مصفوفة { id, msg, container } — id بتاع الحقل أو الحاوية (مثلاً جروب تشيك بوكس).
   container=true يعني التعليم على الحاوية من غير إطار أحمر لعنصر واحد.
   بيرجّع عدد الحقول اللي اتعلّمت. */
export function showFieldErrors(errors, root) {
  clearFieldErrors(root);
  let first = null;
  try {
    (errors || []).forEach((e) => {
      const f = document.getElementById(e.id);
      if (!f || !e.msg) return;
      if (!e.container) f.classList.add("inp-err");
      const m = document.createElement("div");
      m.className = "ferr";
      m.textContent = "⚠ " + e.msg;
      f.insertAdjacentElement("afterend", m);
      if (!first) first = f;
    });
    if (first) {
      first.focus({ preventScroll: true });
      first.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  } catch (_) {}
  return (errors || []).length;
}
