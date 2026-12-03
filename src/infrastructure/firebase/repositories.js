/* تنفيذ البورتس بـ Firebase (Firestore). بيستخدم دوال الوصول للبيانات الموجودة جنبه. */
import { newBatch } from "./batch.js";
import { updateStudent, getStudent, setStudent, deleteStudent, addStudent, batchDeleteLookup, batchDeleteLookupMeta, batchDeletePhoneIndex, batchDeleteStudentAuth, batchSetLookup, batchSetLookupMeta, batchSetPhoneIndex, batchSetStudent, batchSetStudentAuth, batchUpdatePhoneIndex, batchDeleteStudent, batchUpdateLookup, batchUpdateStudent, detachTeacherFromStudents, getLookup, getLookupMeta, getPhoneIndex, setLookup, updateLookup, updateLookupMeta, wipeByStudent } from "./students.js";
import { isTeacherEmailRegistered, batchDeleteTeacher, batchSetTeacher, batchUpdateTeacher, wipeByTeacher } from "./teachers.js";
import { saveAttempt, saveQuizStart } from "./activity.js";
import { getAdmin, setAdmin, setSettings, newPaymentRef } from "./queries.js";
import { addAdmin, removeAdmin, getAdminPin, setAdminPinDoc, clearLegacyAdminPin, updateAdmin } from "./admins.js";
import { addCoreSubjects, addSubject, deleteSubject, updateSubject } from "./subjects.js";
import { deleteLibraryItem, saveLibraryItem } from "./library.js";
import { clearBroadcast, publishBroadcast, setCurrentTerm } from "./settings.js";
import { createAuthUser, createManagedAuthUser, createManagedAuthUserWithPassword, deleteManagedAuthUser, sendPasswordReset } from "./auth.js";
import { batchSetRequestStatus } from "./requests.js";

const TEACHER_COLLECTIONS = ["lessons", "quizzes", "exams", "announcements", "questionBank", "studentNotes", "quizAttempts", "lessonRatings"];

export function firebaseRepositories() {
  return {
    students: {
      saveAttempt: (docId, data) => saveAttempt(docId, data),
      saveQuizStart: (docId, data) => saveQuizStart(docId, data),
      get: (id) => getStudent(id),
      update: (id, patch) => updateStudent(id, patch),
      setSuspendedFor: (id, teacherId, suspend) => updateStudent(id, {
        suspendedBy: suspend ? firebase.firestore.FieldValue.arrayUnion(teacherId) : firebase.firestore.FieldValue.arrayRemove(teacherId),
      }),
      async replaceProfile(newId, data, oldId) { await setStudent(newId, data); if (oldId) await deleteStudent(oldId); },
      /* طالب أضافه المدرس: مستند بنفس uid حساب Auth + فهرس التسجيل، في دفعة واحدة */
      async createLinked(uid, data, lookup, meta) {
        const batch = newBatch();
        batchSetStudent(batch, uid, { ...data, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
        batchSetLookup(batch, data.email, lookup);
        batchSetLookupMeta(batch, data.email, meta);
        await batch.commit();
      },
      register: async (data) => (await addStudent({ ...data, createdAt: firebase.firestore.FieldValue.serverTimestamp() })).id,
      async changeStatus(id, email, status) {
        const batch = newBatch();
        batchUpdateStudent(batch, id, { status });
        if (email) batchUpdateLookup(batch, email, { status });
        await batch.commit();
      },
      async changeGrade(ids, grade) {
        for (let i = 0; i < ids.length; i += 400) {
          const batch = newBatch();
          ids.slice(i, i + 400).forEach((id) => batchUpdateStudent(batch, id, { grade }));
          await batch.commit();
        }
      },
      async removeResultsOf(id) {
        const attCount = await wipeByStudent("quizAttempts", id);
        const rateCount = await wipeByStudent("lessonRatings", id);
        return { attCount, rateCount };
      },
      async removeWithIndex(id, email) {
        const batch = newBatch();
        batchDeleteStudent(batch, id);
        if (email) { batchDeleteLookup(batch, email); batchDeleteLookupMeta(batch, email); }
        await batch.commit();
      },
      detachTeacher: (teacherId) => detachTeacherFromStudents(teacherId),
      /* حذف طالب موبايل نهائيًا: ملفه + phoneIndex + كل روابط studentAuth (الحالية والمتقفلة)، في دفعة واحدة */
      async removePhoneEverywhere(sid, phone) {
        const idx = await getPhoneIndex(phone);
        const batch = newBatch();
        batchDeleteStudent(batch, sid);
        batchDeletePhoneIndex(batch, phone);
        if (idx) [idx.uid, ...(idx.prevUids || [])].forEach((u) => batchDeleteStudentAuth(batch, u));
        await batch.commit();
      },
      /* طالب موبايل أضافه المدرس: مستند الطالب + phoneIndex في دفعة واحدة (الـ uid هو رقم الملف الأصلي) */
      async createLinkedPhone(uid, data, phone) {
        const batch = newBatch();
        batchSetStudent(batch, uid, { ...data, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
        batchSetPhoneIndex(batch, phone, { alias: phone, sid: uid, uid, prevUids: [] });
        await batch.commit();
      },
      /* تسجيل ذاتي بالموبايل: مستند pending بنفس uid الحساب اللي اتعمل للتو + phoneIndex، في دفعة واحدة */
      async registerPhone(uid, data) {
        const batch = newBatch();
        batchSetStudent(batch, uid, { ...data, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
        batchSetPhoneIndex(batch, data.phone, { alias: data.phone, sid: uid, uid, prevUids: [] });
        await batch.commit();
      },
      /* باسورد مؤقت جديد: الحساب الجديد بيرتبط بنفس ملف الطالب، والحساب القديم بيتقفل، والملف وتاريخه مابيتغيروش */
      async rotateStudentAuth({ sid, phone, newUid, newAlias, prevUid }) {
        const batch = newBatch();
        batchSetStudentAuth(batch, newUid, { sid });
        batchSetStudentAuth(batch, prevUid, { sid, disabled: true });
        batchUpdatePhoneIndex(batch, phone, { alias: newAlias, uid: newUid, prevUids: firebase.firestore.FieldValue.arrayUnion(prevUid) });
        batchUpdateStudent(batch, sid, { mustChangePassword: true });
        await batch.commit();
      },
    },
    lookups: {
      getPhone: (phone) => getPhoneIndex(phone),
      get: (email) => getLookup(email),
      getMeta: (email) => getLookupMeta(email),
      create: (email, data, meta) => {
        const batch = newBatch();
        batchSetLookup(batch, email, data);
        batchSetLookupMeta(batch, email, meta);
        return batch.commit();
      },
      move: async (oldEmail, email, studentId, fallback) => {
        const oldLk = await getLookup(oldEmail);
        const oldMeta = await getLookupMeta(oldEmail);
        const batch = newBatch();
        batchSetLookup(batch, email, oldLk ? oldLk : { status: fallback.status });
        batchSetLookupMeta(batch, email, oldMeta ? { ...oldMeta, studentId } : { studentId, teacherIds: fallback.teacherIds || [] });
        batchDeleteLookup(batch, oldEmail);
        batchDeleteLookupMeta(batch, oldEmail);
        await batch.commit();
      },
      update: (email, patch) => updateLookup(email, patch),
      updateMeta: (email, patch) => updateLookupMeta(email, patch),
      addTeacher: async (email, teacherId) => {
        const union = { teacherIds: firebase.firestore.FieldValue.arrayUnion(teacherId) };
        try { await updateLookupMeta(email, union); }
        catch (_) { await updateLookup(email, union); } // فهرس قديم قبل التقسيم
      },
    },
    teachers: {
      isEmailRegistered: (email) => isTeacherEmailRegistered(email),
      async removeContentOf(teacherId) {
        const counts = {};
        for (const col of TEACHER_COLLECTIONS) counts[col] = await wipeByTeacher(col, teacherId);
        return counts;
      },
      async save({ mode, id, privateData, publicData, payment }) {
        const batch = newBatch();
        (mode === "create" ? batchSetTeacher : batchUpdateTeacher)(batch, id, privateData, publicData);
        if (payment) batch.set(newPaymentRef(), payment);
        await batch.commit();
      },
      async removeWithPublic(id) {
        const batch = newBatch();
        batchDeleteTeacher(batch, id);
        await batch.commit();
      },
    },
    subjects: {
      add: (d) => addSubject(d), update: (id, d) => updateSubject(id, d), remove: (id) => deleteSubject(id), addCore: (list) => addCoreSubjects(list),
    },
    library: { save: (id, data, by) => saveLibraryItem(id, data, by), remove: (id) => deleteLibraryItem(id) },
    settings: {
      setCurrentTerm: (t) => setCurrentTerm(t), publishBroadcast: (b) => publishBroadcast(b), clearBroadcast: () => clearBroadcast(),
      saveSection: (name, data) => setSettings(name, data, { merge: true }),
    },
    admins: {
      add: (email, name, by) => addAdmin(email, name, by),
      remove: (email) => removeAdmin(email),
      get: (email) => getAdmin(email),
      create: (email, data) => setAdmin(email, { ...data, addedAt: firebase.firestore.FieldValue.serverTimestamp() }),
      getPin: (email) => getAdminPin(email),
      setPin: (email, salt, pinHash) => setAdminPinDoc(email, salt, pinHash),
      clearLegacyPin: (email) => clearLegacyAdminPin(email),
      update: (email, patch) => updateAdmin(email, patch),
    },
    auth: {
      sendPasswordReset: (email) => sendPasswordReset(email),
      createManagedUser: (email) => createManagedAuthUser(email),
      createManagedUserWithPassword: (email, password) => createManagedAuthUserWithPassword(email, password),
      deleteManagedUser: (email, password) => deleteManagedAuthUser(email, password),
      async createUser(email, password) {
        const cred = await createAuthUser(email, password);
        return { uid: cred.user.uid, sendEmailVerification: () => cred.user.sendEmailVerification() };
      },
    },
    joinRequests: {
      async answer({ requestId, studentId, accept, teacherId }) {
        const batch = newBatch();
        if (accept) batchUpdateStudent(batch, studentId, { teacherIds: firebase.firestore.FieldValue.arrayUnion(teacherId) });
        batchSetRequestStatus(batch, requestId, accept ? "accepted" : "rejected");
        await batch.commit();
      },
    },
  };
}
