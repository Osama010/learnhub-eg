/* خدمة الحضور (collections: attendance/{teacherId}/sessions و attendance/{teacherId}/log).
   الجلسة مستند واحد لكل (يوم + صف + مجموعة): الحفظ كله دفعة واحدة — مستند الجلسة
   + سجلات التصحيح — فمفيش حالة نص-محفوظة لو النت قطع في النص. */
import { db } from "./db.js";
import { rows } from "./mapping.js";

const sessionsCol = (teacherId) => db.attendance().doc(teacherId).collection("sessions");
const logCol = (teacherId) => db.attendance().doc(teacherId).collection("log");

/** جلسات الحضور في شهر واحد لمدرس (شهر واحد = استعلام واحد، ومفيش فهارس مركبة). */
export async function listAttendanceMonth(teacherId, ym) {
  const snap = await sessionsCol(teacherId).where("month", "==", ym).get();
  return rows(snap);
}

/** جلسات طالب واحد عند مدرسيه (استعلام لكل مدرس: الطالب مشترك في كام مدرس بس). */
export async function listAttendanceOfStudent(studentId, teacherIds) {
  const out = [];
  for (const tid of teacherIds || []) {
    try {
      const snap = await sessionsCol(tid).where("studentIds", "array-contains", studentId).get();
      rows(snap).forEach((r) => out.push(r));
    } catch (e) { console.warn("تعذر تحميل حضور الطالب عند مدرس", tid, e); }
  }
  return out;
}

/** حفظ جلسة الحضور: مستند الجلسة + سجلات التصحيح في دفعة واحدة (كلها بتتكتب أو مفيش حاجة بتتكتب). */
export async function saveAttendanceSession(teacherId, sessionId, data, corrections) {
  const batch = db.batch();
  const ts = firebase.firestore.FieldValue.serverTimestamp();
  batch.set(sessionsCol(teacherId).doc(sessionId), { ...data, savedAt: ts, updatedAt: ts });
  (corrections || []).forEach((c) => {
    batch.set(logCol(teacherId).doc(), { teacherId, at: ts, ...c });
  });
  await batch.commit();
}

/** آخر تعديلات الحضور بتاعة المدرس (سجل التصحيحات — قراءة واحدة صغيرة). */
export async function listAttendanceLog(teacherId, limit) {
  const snap = await logCol(teacherId).limit(Number(limit) || 40).get();
  return rows(snap).sort((a, b) => ((b.at && b.at.seconds) || 0) - ((a.at && a.at.seconds) || 0));
}
