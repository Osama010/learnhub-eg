/* الواجبات (homework) وتسليمات الطلاب (homeworkSubmissions) وصورها (homeworkImages).
   الصورة في مستند منفصل عشان قوائم التسليمات تفضل خفيفة (الصورة بتتقرا بس لما حد يفتحها). منفصل عن الدرجات. */
import { db } from "./db.js";
import { rows, one } from "./mapping.js";

const byNewest = (a, b) => (b.createdAt && a.createdAt ? b.createdAt.seconds - a.createdAt.seconds : 0);

/* واجبات المدرس: واجبات الصف (homework) + واجبات المجموعات (groupHomework). واجب المجموعة في collection منفصل
   عشان قواعد Firestore تقدر تمنع غير أعضاء المجموعة من قراءته (مستند لكل مجموعة). */
export const listTeacherHomework = (teacherId) => Promise.all([
  db.homework().where("teacherId", "==", teacherId).get().then(rows),
  db.groupHomework().where("teacherId", "==", teacherId).get().then(rows),
]).then(([a, b]) => a.concat(b).sort(byNewest));
/* واجبات مجموعة واحدة (للطالب العضو): استعلام واحد بالمدرس والمجموعة */
export const listGroupHomework = (teacherId, groupId) => db.groupHomework().where("teacherId", "==", teacherId).where("groupId", "==", groupId).get().then(rows);
export async function addGroupHomeworkBatch(list) {
  const b = db.batch(); const ts = firebase.firestore.FieldValue.serverTimestamp();
  list.forEach((h) => b.set(db.groupHomework().doc(), { ...h, createdAt: ts }));
  await b.commit();
}
export const addHomework = (fields) => db.homework().add({ ...fields, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
export const listHomeworkSubsOfTeacher = (teacherId) => db.homeworkSubmissions().where("teacherId", "==", teacherId).get().then(rows);
export const listHomeworkSubsOfStudent = (studentId) => db.homeworkSubmissions().where("studentId", "==", studentId).get().then(rows);
export const getHomeworkImage = (id) => db.homeworkImages().doc(id).get().then(one);

const refsOf = (sub) => { const n = Math.max(sub.maxParts || 0, sub.parts || 0); return { image: sub.hadImage === true || !sub.fileKind, chunks: Array.from({ length: n }, (_, i) => sub.id + "_" + i) }; };
const queueFileDeletes = (b, sub) => { const r = refsOf(sub); if (r.image) b.delete(db.homeworkImages().doc(sub.id)); r.chunks.forEach((c) => b.delete(db.homeworkFileChunks().doc(c))); };

/* حذف الواجب بكل تسليماته وملفاتها (صور وأجزاء PDF) في دفعات (500 عملية كحد أقصى للدفعة) */
export async function deleteHomework(hwId, teacherId, isGroup) {
  const snap = await db.homeworkSubmissions().where("teacherId", "==", teacherId).where("hwId", "==", hwId).get();
  const subs = rows(snap);
  const ops = [];
  subs.forEach((s) => { ops.push((b) => b.delete(db.homeworkSubmissions().doc(s.id))); ops.push((b) => queueFileDeletes(b, s)); });
  ops.push((b) => b.delete((isGroup ? db.groupHomework() : db.homework()).doc(hwId)));
  // الواجب نفسه في آخر دفعة: لو حاجة فشلت قبله، الواجب يفضل موجود ونقدر نكرر
  for (let i = 0; i < ops.length; i += 100) { const b = db.batch(); ops.slice(i, i + 100).forEach((f) => f(b)); await b.commit(); }
}

/* تسليم الطالب: التسليم والملف في دفعة واحدة، يا الاتنين يتكتبوا يا ولا واحد.
   file = نص صورة (data URL) أو { chunks: [base64...] } لملف PDF متقسّم */
export async function submitHomework(id, sub, file) {
  const b = db.batch();
  b.set(db.homeworkSubmissions().doc(id), { ...sub, submittedAt: firebase.firestore.FieldValue.serverTimestamp() });
  if (typeof file === "string") b.set(db.homeworkImages().doc(id), { hwId: sub.hwId, teacherId: sub.teacherId, studentId: sub.studentId, data: file });
  else file.chunks.forEach((data, i) => b.set(db.homeworkFileChunks().doc(id + "_" + i), { hwId: sub.hwId, teacherId: sub.teacherId, studentId: sub.studentId, i, data }));
  await b.commit();
}
export const getHomeworkFileChunk = (id, i) => db.homeworkFileChunks().doc(id + "_" + i).get().then(one);

/* مسح الملفات القديمة (بعد 30 يوم) من غير مسح التسليم: بيعلّم التسليم fileDeleted عشان يبان إن الطالب سلّم */
export async function deleteHomeworkFiles(subs) {
  for (let i = 0; i < subs.length; i += 40) {
    const b = db.batch(); const ts = firebase.firestore.FieldValue.serverTimestamp();
    subs.slice(i, i + 40).forEach((s) => { queueFileDeletes(b, s); b.update(db.homeworkSubmissions().doc(s.id), { fileDeleted: true, fileDeletedAt: ts }); });
    await b.commit();
  }
}

export const gradeHomework = (id, { grade, maxGrade, feedback }) => db.homeworkSubmissions().doc(id).update({
  status: "graded", grade: Number(grade), maxGrade: Number(maxGrade), feedback: String(feedback || "").trim(),
  gradedAt: firebase.firestore.FieldValue.serverTimestamp(),
});
