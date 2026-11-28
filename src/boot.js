/* تشغيل التطبيق: بيربط الموديولات الأساسية، وبعدين الراوتر وفايربيز وعامل الخدمة.
   الشاشات نفسها بتتحمّل عند الطلب من الراوتر (import() لكل مسار)، فمفيش قايمة استيرادات هنا. */
import { route } from "./core/router.js";
import { PORTAL, fbRole, fbUser, initFirebase } from "./core/session.js";
import { initBackBar } from "./shared/backbar.js";

initBackBar(document.getElementById("app"), () => ({ user: fbUser, role: fbRole, portal: PORTAL, hash: location.hash || "" }));
window.addEventListener("hashchange", route);
route();
initFirebase();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register(new URL("../sw.js", import.meta.url)).catch(() => {}));
}
