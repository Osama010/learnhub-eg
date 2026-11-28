/* خدمة الطلاب وفهرس التسجيل (collections: students, registrationLookup).
   الدوال اللي اسمها batch* بتضيف العملية لدفعة مفتوحة وماتكتبش لوحدها. */
import { db } from "./db.js";
import { rows, one } from "./mapping.js";

export const listStudentsOfTeacher = (teacherId) => db.students().where("teacherIds", "array-contains", teacherId).get().then(rows);
export const listAllStudentsNewestFirst = () => db.students().orderBy("createdAt", "desc").get().then(rows);
/** بيانات الطالب أو null لو مش موجود. */
export const getStudent = (id) => db.students().doc(id).get().then(one);
export const addStudent = (data) => db.students().add(data);
export const batchSetStudent = (batch, id, data) => batch.set(db.students().doc(id), data);
export const setStudent = (id, data) => db.students().doc(id).set(data);
export const updateStudent = (id, data) => db.students().doc(id).update(data);
export const deleteStudent = (id) => db.students().doc(id).delete();
export const batchUpdateStudent = (batch, id, data) => batch.update(db.students().doc(id), data);
export const batchDeleteStudent = (batch, id) => batch.delete(db.students().doc(id));

const lk = (email) => db.registrationLookup().doc(email);
/** فهرس التسجيل العام للإيميل أو null. */
export const getLookup = (email) => lk(email).get().then(one);
export const setLookup = (email, data) => lk(email).set(data);
export const updateLookup = (email, data) => lk(email).update(data);
export const batchUpdateLookup = (batch, email, data) => batch.update(lk(email), data);
export const batchSetLookup = (batch, email, data) => batch.set(lk(email), data);
export const batchDeleteLookup = (batch, email) => batch.delete(lk(email));

/* registrationMeta: البيانات الحساسة للفهرس (studentId/teacherIds) — مش مقروءة للعموم زي registrationLookup */
const mt = (email) => db.registrationMeta().doc(email);
export const getLookupMeta = (email) => mt(email).get().then(one);
export const updateLookupMeta = (email, data) => mt(email).update(data);
export const batchSetLookupMeta = (batch, email, data) => batch.set(mt(email), data);
export const batchDeleteLookupMeta = (batch, email) => batch.delete(mt(email));

/* phoneIndex/{phone}: رقم الموبايل → لاحقة الدخول الحالية (alias) + ملف الطالب (sid) + حساب Auth الحالي (uid).
   مقروء للعموم قبل تسجيل الدخول (صفحة الدخول بتحلّ الرقم لإيميل صناعي). مفيهوش بيانات شخصية. */
const px = (phone) => db.phoneIndex().doc(phone);
export const getPhoneIndex = (phone) => px(phone).get().then(one);
export const batchSetPhoneIndex = (batch, phone, data) => batch.set(px(phone), data);
export const batchUpdatePhoneIndex = (batch, phone, data) => batch.update(px(phone), data);

/* studentAuth/{uid}: ربط حساب Auth الحالي بملف الطالب الأصلي (sid) بعد تدوير الباسورد المؤقت.
   غياب المستند = الحساب أصلي (uid هو نفسه رقم الملف). disabled: الحساب اتلغى بعد تدوير. */
const sa = (uid) => db.studentAuth().doc(uid);
export const getStudentAuthMap = (uid) => sa(uid).get().then(one);
export const batchSetStudentAuth = (batch, uid, data) => batch.set(sa(uid), data);
export const batchDeletePhoneIndex = (batch, phone) => batch.delete(px(phone));
export const batchDeleteStudentAuth = (batch, uid) => batch.delete(sa(uid));
/** حذف كل مستندات collection الخاصة بطالب (على دفعات 400) وترجيع عددها. */
export async function wipeByStudent(col, studentId) {
  const snap = await db[col]().where("studentId", "==", studentId).get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = db.batch();
    snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  return snap.size;
}
/** شيل مدرس من قوائم كل طلابه (على دفعات 400) وترجيع عدد الطلاب. */
export async function detachTeacherFromStudents(teacherId) {
  const studs = await db.students().where("teacherIds", "array-contains", teacherId).get();
  for (let i = 0; i < studs.docs.length; i += 400) {
    const batch = db.batch();
    studs.docs.slice(i, i + 400).forEach((d) => batch.update(d.ref, { teacherIds: firebase.firestore.FieldValue.arrayRemove(teacherId) }));
    await batch.commit();
  }
  return studs.size;
}
