/* مقبض Firebase (Auth + Firestore). الـ infrastructure هو المالك، والتهيئة بتتم من core/session.initFirebase. */
import { installReadCache } from "./read-cache.js";
export let fbAuth = null;
export let fbDb = null;
export function openFirebaseClient(config) {
  firebase.initializeApp(config);
  fbAuth = firebase.auth();
  fbAuth.languageCode = "ar"; // إيميلات التفعيل واسترجاع الباسورد توصل بالعربي
  fbDb = firebase.firestore();
  try { installReadCache(firebase.firestore); } catch (_) {}
  // تخزين محلي لبيانات Firestore: القراءات بترجع من الجهاز فورًا على الشبكات الضعيفة بدل ما تعلّق الواجهة.
  // الفشل متجاهَل عمدًا (متصفح قديم/تبويبات متضاربة): المنصة تفضل شغالة شبكة-مباشرة زي الأول.
  try { if (fbDb.enablePersistence) fbDb.enablePersistence({ synchronizeTabs: true }).catch(() => {}); } catch (_) {}
}
