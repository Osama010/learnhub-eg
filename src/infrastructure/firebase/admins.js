/* خدمة المشرفين (collection: admins): الأدمن الأساسي + مشرفين بإيميلاتهم.
   أرقام الـ PIN اتنقلت لـ collection لوحدها (adminPins): قايمة admins مقروءة لكل المشرفين،
   فأي هاش فيها كان بيتعرض لأي مشرف ويتكسر offline؛ adminPins مقروءة لصاحبها بس. */
import { db } from "./db.js";

export async function addAdmin(email, name, addedBy) {
  const doc = { email, name, addedAt: firebase.firestore.FieldValue.serverTimestamp(), addedBy };
  await db.admins().doc(email).set(doc);
  return doc;
}
export async function removeAdmin(email) {
  const b = db.batch();
  b.delete(db.admins().doc(email));
  b.delete(db.adminPins().doc(email));
  await b.commit();
}
export const updateAdmin = (email, patch) => db.admins().doc(email).update(patch);

/* مستند الرقم السري لمشرف: { salt, pinHash }. مفيش list — كل مشرف يقرا بتاعه بس. */
export const getAdminPin = (email) => db.adminPins().doc(email).get().then((d) => (d.exists ? d.data() : null));
export const setAdminPinDoc = (email, salt, pinHash) => db.adminPins().doc(email).set({ salt, pinHash });
/* تنضيف حقل pinHash القديم من مستند admins بعد الترحيل (بيفشل بهدوء لو مش موجود). */
export const clearLegacyAdminPin = (email) => db.admins().doc(email).update({ pinHash: firebase.firestore.FieldValue.delete() });
