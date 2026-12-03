/* مدفوعات الشهرية (collection: paymentSettings + payments/{tid}/items + paymentLogs/{tid}/items).
   إعدادات المدرس مستند واحد (id = uid المدرس). مستند الدفع id = studentId_YYYY-MM تحت مستند المدرس،
   فالتسجيل كتابة واحدة مدمجة (set+merge) ومفيش تكرار. سجل التعديلات إضافة بس (append-only). */
import { db } from "./db.js";
import { rows } from "./mapping.js";

const one = (s) => (s.exists ? { id: s.id, ...s.data() } : null);

export const getPaymentSettings = (tid) => db.paymentSettings().doc(tid).get().then(one);
export const savePaymentSettings = (tid, data) => db.paymentSettings().doc(tid).set(data, { merge: true });

export const listPaymentsOfTeacher = (tid) => db.payments().doc(tid).collection("items").get().then(rows);
export const getPaymentItem = (tid, id) => db.payments().doc(tid).collection("items").doc(id).get().then(one);
export const savePaymentItem = (tid, id, data) => db.payments().doc(tid).collection("items").doc(id).set(data, { merge: true });
export const deletePaymentItem = (tid, id) => db.payments().doc(tid).collection("items").doc(id).delete();
export const listPaymentsOfStudent = (tid, studentId) => db.payments().doc(tid).collection("items").where("studentId", "==", studentId).get().then(rows);

export const addPaymentLog = (tid, data) => db.paymentLogs().doc(tid).collection("items").add(data);
export const listPaymentLogsOfTeacher = (tid) => db.paymentLogs().doc(tid).collection("items").orderBy("at", "desc").limit(200).get().then(rows);

const ts = () => firebase.firestore.FieldValue.serverTimestamp();

/* تسجيل/تعديل دفع + سطر سجل في كتابة واحدة: يا إما الاتنين ينجحوا يا مفيش أي حاجة بتتكتب */
export function recordPaymentWithLog(tid, id, item, log) {
  const b = db.batch();
  const t = ts();
  const { isNew, ...rest } = item;
  const data = { ...rest, updatedAt: t };
  if (isNew) data.createdAt = t;
  b.set(db.payments().doc(tid).collection("items").doc(id), data, { merge: true });
  b.set(db.paymentLogs().doc(tid).collection("items").doc(), { ...log, at: t });
  return b.commit();
}

/* مسح دفع + سطر سجل في كتابة واحدة */
export function deletePaymentWithLog(tid, id, log) {
  const b = db.batch();
  b.delete(db.payments().doc(tid).collection("items").doc(id));
  b.set(db.paymentLogs().doc(tid).collection("items").doc(), { ...log, at: ts() });
  return b.commit();
}

/* حفظ إعدادات + سطر سجل اختياري في كتابة واحدة */
export function savePaymentSettingsWithLog(tid, settings, log) {
  const b = db.batch();
  b.set(db.paymentSettings().doc(tid), settings, { merge: true });
  if (log) b.set(db.paymentLogs().doc(tid).collection("items").doc(), { ...log, at: ts() });
  return b.commit();
}
