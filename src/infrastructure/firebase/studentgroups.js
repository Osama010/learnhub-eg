/* مجموعات المدرس (collection: studentGroups). المجموعة مستند واحد فيه الاسم والصف والمواعيد وأرقام الأعضاء،
   فتحميل مجموعات المدرس كله استعلام واحد، ومجموعات الطالب استعلام واحد (array-contains). */
import { db } from "./db.js";
import { rows } from "./mapping.js";

export const listTeacherGroups = (teacherId) => db.studentGroups().where("teacherId", "==", teacherId).get().then(rows);
export const listGroupsOfStudent = (studentId) => db.studentGroups().where("studentIds", "array-contains", studentId).get().then(rows);
export const addGroup = (fields) => db.studentGroups().add({ ...fields, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
export const updateGroup = (id, patch) => db.studentGroups().doc(id).update({ ...patch, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
/* عضوية الطالب (groupMembers): مستند واحد لكل (مدرس، طالب) id = teacherId_studentId، فالطالب مينفعش يبقى في أكتر من مجموعة
   عند نفس المدرس. القواعد بتعتمد عليه في وصول الطالب لواجبات المجموعة. بيتكتب دايمًا في نفس الدفعة مع المجموعة. */
const memberId = (teacherId, studentId) => teacherId + "_" + studentId;

/* تغيير أعضاء مجموعة في كتابة واحدة: المجموعة + مستندات العضوية + المجموعات التانية اللي اتنقل منها طلاب */
export async function saveGroupMembers({ teacherId, groupId, studentIds, removed, patches }) {
  const b = db.batch(); const ts = firebase.firestore.FieldValue.serverTimestamp();
  b.update(db.studentGroups().doc(groupId), { studentIds, updatedAt: ts });
  studentIds.forEach((sid) => b.set(db.groupMembers().doc(memberId(teacherId, sid)), { teacherId, studentId: sid, groupId }));
  removed.forEach((sid) => b.delete(db.groupMembers().doc(memberId(teacherId, sid))));
  (patches || []).forEach((p) => b.update(db.studentGroups().doc(p.id), { studentIds: p.studentIds, updatedAt: ts }));
  await b.commit();
}

/* حذف مجموعة وعضوياتها في كتابة واحدة */
export async function deleteGroup(g) {
  const b = db.batch();
  (g.studentIds || []).forEach((sid) => b.delete(db.groupMembers().doc(memberId(g.teacherId, sid))));
  b.delete(db.studentGroups().doc(g.id));
  await b.commit();
}

/* استيراد دفعة مجموعات في كتابة واحدة (مع عضوياتها): كلها أو ولا واحدة */
export async function addGroupsBatch(list) {
  const b = db.batch(); const ts = firebase.firestore.FieldValue.serverTimestamp();
  list.forEach((g) => {
    const ref = db.studentGroups().doc();
    b.set(ref, { ...g, createdAt: ts });
    (g.studentIds || []).forEach((sid) => b.set(db.groupMembers().doc(memberId(g.teacherId, sid)), { teacherId: g.teacherId, studentId: sid, groupId: ref.id }));
  });
  await b.commit();
}

/* كل جلسات الحضور لمدرس (للاستيراد مرة واحدة بس، بيتنادى بزرار صريح) */
export const listAllAttendanceSessions = (teacherId) => db.attendance().doc(teacherId).collection("sessions").get().then(rows);
