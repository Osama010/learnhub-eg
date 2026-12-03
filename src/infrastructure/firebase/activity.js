/* نتائج الكويزات والتقييمات وسجل النشاط (collections: quizAttempts, lessonRatings, activityLog) */
import { db } from "./db.js";
import { rows, plain } from "./mapping.js";
export const listAttemptsOfTeacher = (teacherId) => db.quizAttempts().where("teacherId", "==", teacherId).get().then(rows);
export const listRatingsOfTeacher = (teacherId) => db.lessonRatings().where("teacherId", "==", teacherId).get().then(rows);
export const listAttemptsOfStudent = (studentId) => db.quizAttempts().where("studentId", "==", studentId).get().then(rows);
export const listRatingsOfStudent = (studentId) => db.lessonRatings().where("studentId", "==", studentId).get().then(rows);
export const saveAttempt = (docId, data) => db.quizAttempts().doc(docId).set(data);
export const saveQuizStart = (docId, data) => db.quizStarts().doc(docId).set(data);
// تسليم محاولة + زيادة لوحة الشرف في دفعة ذرية واحدة (القواعد بتربط الزيادة بالمحاولة دي)
export const submitAttemptWithBoard = (attId, attData, boardId, boardData) => {
  const b = db.batch();
  b.set(db.quizAttempts().doc(attId), attData);
  b.set(db.quizBoard().doc(boardId), boardData);
  return b.commit();
};
export const saveRating = (studentId, lessonId, data) => db.lessonRatings().doc(studentId + "_" + lessonId).set(data);
export const listActivityOfTeacher = (teacherId) => db.activityLog().where("teacherId", "==", teacherId).get().then(plain);
export const listActivityOfTeachers = (teacherIds) => db.activityLog().where("teacherId", "in", teacherIds).get().then(plain);
export const addActivity = (data) => db.activityLog().add(data);
/** تسجيل يوم نشاط على ملف الطالب (نار ونسيان). */
export const markStudentActiveDay = (uid, upd) => db.students().doc(uid).update(upd);
