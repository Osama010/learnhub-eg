/* طلبات الطالب لإضافة مدرس (collection: teacherRequests) */
import { db } from "./db.js";
import { rows } from "./mapping.js";
export const listPendingRequestsOfTeacher = (teacherId) => db.teacherRequests().where("teacherId", "==", teacherId).where("status", "==", "pending").get().then(rows);
export const listRequestsOfStudent = (studentId) => db.teacherRequests().where("studentId", "==", studentId).get().then(rows);
export const createTeacherRequest = (studentId, teacherId, data) => db.teacherRequests().doc(studentId + "_" + teacherId).set(data);
export const deleteTeacherRequest = (id) => db.teacherRequests().doc(id).delete();
export const batchSetRequestStatus = (batch, id, status) => batch.update(db.teacherRequests().doc(id), { status });

/* طلبات تغيير الصف (collection: gradeRequests) — مستند واحد باسم uid الطالب */
export const saveGradeRequest = (studentId, data) => db.gradeRequests().doc(studentId).set(data);
export const getGradeRequest = (studentId) => db.gradeRequests().doc(studentId).get().then((d) => (d.exists ? { id: d.id, ...d.data() } : null));
export const listGradeRequestsOfTeacher = (teacherId) => db.gradeRequests().where("teacherIds", "array-contains", teacherId).where("status", "==", "pending").get().then(rows);
export const listPendingGradeRequests = () => db.gradeRequests().where("status", "==", "pending").get().then(rows);
export const setGradeRequestStatus = (studentId, patch) => db.gradeRequests().doc(studentId).update(patch);
export const deleteGradeRequest = (studentId) => db.gradeRequests().doc(studentId).delete();
