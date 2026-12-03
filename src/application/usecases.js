/* طبقة الـ Use Cases (Application): قواعد سير العمل. بتعتمد على الدومين والبورتس بس، ومبتعرفش Firebase ولا DOM.
   كل شيء بيتحقن من برّه (composition root) عن طريق createUseCases. */
import { PORTS, assertPort } from "./ports.js";
import { importErrorReason, isStopError } from "../domain/student-import.js";
import { aliasToAuthEmail, isPhoneAuthEmail, normalizeEgPhone, phoneToAuthEmail } from "../domain/student.js";

export class DuplicateEmailError extends Error {}
/** رقم الموبايل مسجل قبل كده (تسجيل ذاتي أو إضافة مدرس) */
export class DuplicatePhoneError extends Error {}
/** الإيميل ليه حساب/طلب قبل كده: mine=بالفعل عند نفس المدرس، status=حالة الفهرس */
export class ExistingStudentError extends Error { constructor(email, info) { super(email); this.mine = !!(info && info.mine); this.status = (info && info.status) || ""; } }

const lower = (e) => String(e || "").toLowerCase();

export function createUseCases({ students, lookups, teachers, joinRequests, auth, admins, subjects, library, settings, baseAdminEmail = "", hashPin, hashPinV2, newSalt, tempPass }) {
  // مولّد الباسورد المؤقت (6 أرقام عشوائية): بيتحقن من الـ composition root، والافتراضي كافي للاختبارات
  const genTempPass = tempPass || (() => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)));
  assertPort("StudentRepository", students);
  assertPort("RegistrationIndexRepository", lookups);
  assertPort("TeacherRepository", teachers);
  assertPort("JoinRequestRepository", joinRequests);
  assertPort("AuthGateway", auth);
  assertPort("AdminRepository", admins);
  assertPort("SubjectRepository", subjects);
  assertPort("LibraryRepository", library);
  assertPort("SettingsRepository", settings);

  /** بعد ربط حساب الطالب: نمسح الرقم السري من الفهرس العام ونعلّم الحساب مربوط في الميتا. محاولة غير حرجة: مبترميش. */
  async function clearLookupPin(email, newUid) {
    try {
      const em = lower(email);
      const lk = await lookups.get(em);
      if (!lk) return;
      const m = await lookups.getMeta(em).catch(() => null);
      if (m) {
        if (lk.pinHash) await lookups.update(em, { pinHash: "" });
        await lookups.updateMeta(em, { authLinked: true, ...(newUid ? { studentId: newUid } : {}) });
      } else if (lk.pinHash) {
        await lookups.update(em, { pinHash: "", authLinked: true }); // فهرس قديم قبل التقسيم
      }
    } catch (e) { console.warn("تعذر تنضيف فهرس التسجيل بعد الربط", e); }
  }

  return {
    /** تسجيل طالب جديد: بيرفض الإيميل المكرر، وبيحفظ الرقم السري مهشّر، والطلب بيبدأ pending. */
    async registerStudent({ name, email, grade, phone, parentPhone, pin, teacherIds }) {
      if (await lookups.get(email)) throw new DuplicateEmailError(email);
      const salt = newSalt();
      const pinHash = await hashPinV2(pin, salt);
      const id = await students.register({ name, email, grade, phone, parentPhone, pinHash, teacherIds, status: "pending" });
      // الفهرس العام فيه بس اللي محتاجه فحص الـ PIN قبل الدخول؛ studentId/teacherIds في registrationMeta (مش عامة)
      await lookups.create(email, { pinHash, salt, status: "pending" }, { studentId: id, teacherIds });
      return id;
    },

    /** المدرس بيضيف طالب: حساب Auth بباسورد عشوائي + إيميل "اختار باسوردك" + ملف الطالب مربوط بالمدرس (approved).
        بيرمي ExistingStudentError لو الإيميل ليه فهرس تسجيل قبل كده، أو خطأ Firebase (مثلاً auth/email-already-in-use). */
    async addStudentByTeacher({ teacherId, name, email, grade, phone, parentPhone }) {
      const em = lower(email);
      const lk = await lookups.get(em);
      if (lk) {
        const meta0 = await lookups.getMeta(em).catch(() => null);
        const tids = (meta0 && meta0.teacherIds) || lk.teacherIds || [];
        throw new ExistingStudentError(em, { mine: tids.includes(teacherId), status: lk.status });
      }
      const { uid, emailSent } = await auth.createManagedUser(em);
      const data = { name, email: em, grade, phone: phone || "", parentPhone: parentPhone || "", teacherIds: [teacherId], status: "approved", authLinked: true, addedBy: teacherId };
      const lookup = { status: "approved" };
      const meta = { studentId: uid, teacherIds: [teacherId], authLinked: true, addedBy: teacherId };
      let lastErr = null;
      for (let i = 0; i < 3; i++) {
        try { await students.createLinked(uid, data, lookup, meta); lastErr = null; break; } catch (e) { lastErr = e; }
      }
      if (lastErr) {
        /* حساب الدخول بباسورد عشوائي محدش يعرفه، فمش ممكن ينضّف نفسه: لازم يتمسح من لوحة Firebase */
        const e = new Error("الحساب اتعمل في Firebase بس حفظ ملف الطالب فشل: " + (lastErr.message || lastErr) + ". امسح الحساب من لوحة Authentication قبل ما تحاول تاني.");
        e.code = "orphan"; e.uid = uid; e.cleaned = false; throw e;
      }
      return { uid, emailSent };
    },

    /* ---------- تسجيل الدخول بالموبايل (الطلاب) ---------- */

    /** حلّ خانة الدخول للطالب: لو رقم موبايل بيرجّع إيميل الدخول الصناعي الحالي (بعد التدوير لو فيه)، ولو إيميل بيرجّعه موحّدًا.
        بيرمي بكود phone-not-registered لو الرقم مش مسجل، أو invalid-login-input لو مش موبايل ولا إيميل. */
    async resolveStudentLoginEmail(input) {
      const s = String(input || "").trim();
      if (s.includes("@")) return lower(s);
      const phone = normalizeEgPhone(s);
      if (!phone) { const e = new Error("اكتب رقم موبايل صح (11 رقم يبدأ بـ 01) أو إيميل."); e.code = "invalid-login-input"; throw e; }
      const idx = await lookups.getPhone(phone);
      if (!idx) { const e = new Error("الرقم ده مش مسجل عندنا. لو جديد سجّل حسابك، ولو المدرس ضافك اسأله عن الباسورد المؤقت."); e.code = "phone-not-registered"; throw e; }
      return aliasToAuthEmail(idx.alias);
    },

    /** تسجيل ذاتي بالموبايل: حساب الـ Auth اتعمل قبلها (uid جاهز والطالب داخل بالفعل)، وبنكتب ملفه pending + فهرس الموبايل في دفعة واحدة.
        بيرمي DuplicatePhoneError لو الرقم مسجل قبل كده. */
    async registerStudentPhone({ uid, name, phone, grade, parentPhone, teacherIds }) {
      if (await lookups.getPhone(phone)) throw new DuplicatePhoneError(phone);
      await students.registerPhone(uid, { name, email: phoneToAuthEmail(phone), grade, phone, parentPhone, teacherIds, status: "pending", authLinked: true });
      return uid;
    },

    /** المدرس بيضيف طالب برقم موبايله: حساب Auth بباسورد مؤقت 6 أرقام (بيشوفه المدرس مرة واحدة) + ملف approved + فهرس الموبايل.
        الطالب لازم يغيّر الباسورد عند أول دخول (mustChangePassword). بيرمي ExistingStudentError لو الرقم مسجل. */
    async addStudentByTeacherPhone({ teacherId, name, phone, grade, parentPhone }) {
      const idx = await lookups.getPhone(phone);
      if (idx) {
        const st = idx.sid ? await students.get(idx.sid).catch(() => null) : null;
        const tids = (st && st.teacherIds) || [];
        throw new ExistingStudentError(phone, { mine: tids.includes(teacherId), status: (st && st.status) || "" });
      }
      const tempPassword = genTempPass();
      const email = phoneToAuthEmail(phone);
      const { uid } = await auth.createManagedUserWithPassword(email, tempPassword);
      const data = { name, email, grade, phone, parentPhone: parentPhone || "", teacherIds: [teacherId], status: "approved", authLinked: true, mustChangePassword: true, addedBy: teacherId };
      let lastErr = null;
      for (let i = 0; i < 3; i++) {
        try { await students.createLinkedPhone(uid, data, phone); lastErr = null; break; } catch (e) { lastErr = e; }
      }
      if (lastErr) {
        /* كله-يا-كله: ملف الطالب ماتحفظش، فبنمسح حساب الدخول اللي اتعمل عشان الرقم يرجع نظيف لإعادة المحاولة */
        const cleaned = await auth.deleteManagedUser(email, tempPassword).catch(() => false);
        const e = new Error(cleaned
          ? "حفظ ملف الطالب فشل بعد ما اتعمل حساب الدخول، فمسحناه تلقائيًا. جرّب تضيفه تاني."
          : "الحساب اتعمل في Firebase بس حفظ ملف الطالب فشل: " + (lastErr.message || lastErr));
        e.code = "orphan"; e.uid = uid; e.cleaned = cleaned; throw e;
      }
      return { uid, tempPassword };
    },

    /** باسورد مؤقت جديد لطالب موبايل: حساب Auth جديد بلاحقة تدوير (+1 و+2...)، والحساب القديم بيتقفل فورًا،
        وملف الطالب وتاريخه ونتايجه مابيتغيروش (الربط بيتحول للحساب الجديد). بيرجّع {uid, tempPassword}. */
    async resetStudentTempPassword(student) {
      if (!student || !student.phone || !isPhoneAuthEmail(student.email)) throw new Error("الطالب ده مش مسجل برقم موبايل.");
      const idx = await lookups.getPhone(student.phone);
      if (!idx || idx.sid !== student.id) throw new Error("فهرس الموبايل مش مربوط بالطالب ده.");
      const alias = student.phone + "+" + ((idx.prevUids || []).length + 1);
      const tempPassword = genTempPass();
      const newEmail = aliasToAuthEmail(alias);
      const { uid } = await auth.createManagedUserWithPassword(newEmail, tempPassword);
      try {
        await students.rotateStudentAuth({ sid: student.id, phone: student.phone, newUid: uid, newAlias: alias, prevUid: idx.uid });
      } catch (e) {
        /* كله-يا-كله: التدوير فشل، فبنمسح الحساب الجديد اللي اتعمل عشان الريسيت يفضل زي ما كان */
        const cleaned = await auth.deleteManagedUser(newEmail, tempPassword).catch(() => false);
        const err = new Error(cleaned
          ? "الباسورد الجديد ماتحفظش، فمسحنا الحساب المؤقت تلقائيًا والحساب القديم لسه شغال. جرّب تاني."
          : ("تغيير الباسورد فشل: " + (e.message || e)));
        err.code = "orphan"; err.uid = uid; err.cleaned = cleaned; throw err;
      }
      return { uid, tempPassword };
    },

    /** الطالب غيّر باسورده المؤقت: إلغاء علامة التغيير الإجباري من ملفه. */
    async clearMustChangePassword(studentId) {
      await students.update(studentId, { mustChangePassword: false });
    },

    /** إضافة قايمة طلاب (صفوف جاهزة من prepareImport) واحد ورا التاني بفاصل، مع إيقاف عند حد Firebase.
        opts: {onProgress(i, total, result), shouldStop(), sleep(ms), gapMs}. بيرجّع نتيجة لكل صف: created / existing / failed / skipped. */
    async importStudents(teacherId, rows, opts = {}) {
      const { onProgress, shouldStop, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), gapMs = 1100 } = opts;
      const results = [];
      let halted = "";
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        let res;
        if (halted) res = { ...row, status: "skipped", reason: halted };
        else if (shouldStop && shouldStop()) { halted = "اتوقفت قبل ما يوصل له الدور. ارفع الصفوف دي تاني"; res = { ...row, status: "skipped", reason: halted }; }
        else {
          try {
            if (!row.phone) {
              const r = await this.addStudentByTeacher({ teacherId, ...row });
              res = { ...row, status: "created", uid: r.uid, emailSent: r.emailSent, reason: r.emailSent ? "اتضاف واتبعتله إيميل اختيار الباسورد" : "اتضاف بس إيميل الباسورد ماوصلش. دوس إعادة إرسال" };
            } else {
              const r = await this.addStudentByTeacherPhone({ teacherId, ...row });
              res = { ...row, status: "created", uid: r.uid, tempPassword: r.tempPassword, reason: "اتضاف — الباسورد المؤقت في العمود ده، ابعته للطالب" };
            }
          } catch (e) {
            if (e instanceof ExistingStudentError) {
              res = { ...row, status: "existing", reason: e.mine ? (e.status === "pending" ? "طلب تسجيله عندك في الطلبات الجديدة. اقبله من صفحة طلابي" : "موجود بالفعل في طلابك") : "مسجل على المنصة مع مدرس تاني. ابعتله لينك دعوتك يضيفك بنفسه" };
            } else if (e && e.code === "auth/email-already-in-use") {
              res = { ...row, status: "existing", reason: "الإيميل ده مستخدم في حساب تاني على المنصة. لو طالب قديم ابعتله لينك دعوتك" };
            } else {
              res = { ...row, status: "failed", reason: importErrorReason(e) };
              if (isStopError(e)) halted = "اتوقفت بسبب حد Firebase أو الإنترنت. استنى شوية وارفع الصفوف دي تاني";
            }
          }
        }
        results.push(res);
        if (onProgress) { try { onProgress(i + 1, rows.length, res); } catch (_) {} }
        if (!halted && i + 1 < rows.length && res.status === "created") await sleep(gapMs);
      }
      return results;
    },

    /** تغيير حالة طالب (قبول/إيقاف/رجوع...) مع فهرس تسجيله لو عنده إيميل حقيقي (طلاب الموبايل مالهمش فهرس إيميل). */
    async changeStudentStatus(student, status) {
      const em = student.email && !isPhoneAuthEmail(student.email) ? lower(student.email) : null;
      await students.changeStatus(student.id, em, status);
    },

    clearLookupPin,

    /** أول دخول بالرقم السري: نتأكد من الفهرس العام والرقم، نعمل حساب Auth بالباسورد، ونبعت لينك التفعيل.
        ملف الطالب مش بيتكتب هنا: القواعد بتشترط إيميل مفعّل، فالملف بيتنقل تلقائياً عند أول تسجيل دخول بعد التفعيل (relinkStudent).
        كده حساب الطالب مبيلغيش بيانات المنصة أبداً قبل ما يثبت ملكية الإيميل. */
    async completeFirstLogin(email, pin, newPass) {
      const em = lower(email);
      const l = await lookups.get(em);
      if (!l) throw new Error("الإيميل ده مش مسجل. سجّل حسابك الأول.");
      if (l.status !== "approved") throw new Error(l.status === "rejected" ? "طلبك اترفض، كلّم مدرسك." : "المدرس لسه ما وافق على طلبك.");
      const hash = l.salt ? await hashPinV2(pin, l.salt) : await hashPin((l.saltEmail || em) + ":" + pin); // فولباك للفهارس القديمة
      if (hash !== l.pinHash) throw new Error("الرقم السري غلط.");
      const user = await auth.createUser(em, newPass);
      // لو الإرسال فشل مش بنوقف إنشاء الحساب — يقدر يطلب لينك تاني (إعادة الضبط بتفعّل الإيميل برضه)
      try { await user.sendEmailVerification(); } catch (_) {}
      return user;
    },

    /** حالة الرقم السري للمشرف: {doc, hasPin}. doc هو مستند adminPins (الجديد) أو مستند admins القديم لو لسه فيه pinHash متنقلش. بيرمي لو القراءة فشلت. */
    async loadAdminPinState(email) {
      const em = lower(email);
      const pinDoc = await admins.getPin(em);
      if (pinDoc) return { doc: pinDoc, hasPin: true };
      const doc = await admins.get(em);
      return { doc, hasPin: !!(doc && doc.pinHash) };
    },

    /** هل الرقم السري المكتوب مطابق لرقم المشرف؟ v2 (ملح + لفات) أو الهاش القديم كفولباك أثناء الترحيل. */
    async verifyAdminPin(email, doc, pin) {
      if (!doc || !doc.pinHash) return false;
      if (doc.salt) return (await hashPinV2(pin, doc.salt)) === doc.pinHash;
      return (await hashPin(lower(email) + ":" + pin)) === doc.pinHash; // legacy: بيترحّل لـ v2 بعد أول فتح ناجح
    },

    /** حفظ رقم سري جديد للمشرف (v2 دايماً). profileExists=false يعني لسه مفيش مستند admins فيتعمل الأول. */
    async setAdminPin(email, profileExists, pin) {
      const em = lower(email);
      const salt = newSalt();
      const pinHash = await hashPinV2(pin, salt);
      if (!profileExists) await admins.create(em, { email: em, name: em === baseAdminEmail ? "الأدمن الأساسي" : "مشرف", addedBy: "النظام" });
      await admins.setPin(em, salt, pinHash);
      try { await admins.clearLegacyPin(em); } catch (_) {}
    },

    // ---- إدارة المنصة (أدمن): المواد، المكتبة، الإعدادات، المشرفين
    addSubject: (d) => subjects.add(d),
    updateSubject: (id, d) => subjects.update(id, d),
    deleteSubject: (id) => subjects.remove(id),
    addCoreSubjects: (list) => subjects.addCore(list),
    saveLibraryItem: (id, data, createdBy) => library.save(id, data, createdBy),
    deleteLibraryItem: (id) => library.remove(id),
    setCurrentTerm: (t) => settings.setCurrentTerm(t),
    publishBroadcast: (b) => settings.publishBroadcast(b),
    clearBroadcast: () => settings.clearBroadcast(),
    saveSettingsSection: (name, data) => settings.saveSection(name, data),
    addAdmin: (email, name, addedBy) => admins.add(lower(email), name, addedBy),
    removeAdmin: (email) => admins.remove(lower(email)),
    /** حفظ مشرف جديد بمستواه وصلاحياته (مستند كامل من غير الرقم السري). */
    createAdmin: (email, doc) => admins.create(lower(email), doc),
    /** تعديل بيانات مشرف موجود (مستوى/صلاحيات/اسم/إيقاف). */
    updateAdmin: (email, patch) => admins.update(lower(email), patch),
    /** تغيير الرقم السري لمشرف موجود (v2 + مسح أي هاش قديم). */
    async changeAdminPin(email, pin) {
      const em = lower(email);
      const salt = newSalt();
      await admins.setPin(em, salt, await hashPinV2(pin, salt));
      try { await admins.clearLegacyPin(em); } catch (_) {}
    },

    /** تعديل بيانات طالب من الأدمن. لو الحساب مش مربوط واتغير الإيميل بينتقل فهرس التسجيل للإيميل الجديد. */
    async editStudent(id, current, { name, grade, phone, parentPhone, email }, linked) {
      const oldEmail = String(current.email || "").toLowerCase();
      const newData = { name, grade, phone, parentPhone };
      if (!linked) newData.email = email;
      await students.update(id, newData);
      if (!linked && email !== oldEmail) await lookups.move(oldEmail, email, id, { status: current.status || "pending", teacherIds: current.teacherIds || [] });
    },

    /** تغيير صف طالب واحد. */
    async changeStudentGrade(studentId, grade) { await students.update(studentId, { grade }); },

    /** إيقاف طالب عن محتوى مدرس بعينه (من غير ما يتأثر باقي مدرسيه) أو رجوعه. */
    async suspendStudentForTeacher(studentId, teacherId, suspend) { await students.setSuspendedFor(studentId, teacherId, suspend); },

    /** إيميل إعادة ضبط الباسورد. */
    async sendPasswordReset(email) { await auth.sendPasswordReset(email); },

    /** حفظ رقم ولي الأمر في ملف الطالب. */
    async saveParentPhone(studentId, phone) { await students.update(studentId, { parentPhone: phone }); },

    /** ربط ذاتي لحساب طالب موجود في Auth لكن ملفه مش بنفس الـ uid. بيرجّع {ok:true} أو {ok:false, stage:"R0..R6"} */
    async relinkStudent(email, user) {
      const fail = (stage) => ({ ok: false, stage });
      try {
        const em = lower(email);
        if (!em || !user || !user.uid) return fail("R0");
        const l = await lookups.get(em);
        if (!l) return fail("R1");
        // الميتا (studentId/teacherIds) في registrationMeta؛ فولباك للحقول القديمة جوه الفهرس قبل التقسيم
        const m = (await lookups.getMeta(em).catch(() => null)) || {};
        const studentId = m.studentId || l.studentId;
        const lTids = m.teacherIds || l.teacherIds || [];
        if (l.status !== "approved" || !studentId || studentId === user.uid) return fail("R2");
        let d;
        try { d = await students.get(studentId); } catch (_) { return fail("R3"); }
        if (!d) return fail("R3");
        if (lower(d.email) !== em) return fail("R4");
        // القواعد بتشترط إن المدرسين في المستند الجديد يطابقوا الفهرس بالظبط
        const dT = (d.teacherIds || []).slice().sort().join("\u0001");
        const lT = lTids.slice().sort().join("\u0001");
        if (dT !== lT) return fail("R6");
        await students.replaceProfile(user.uid, { ...d, email: em, status: "approved", teacherIds: d.teacherIds || [], pinHash: "", authLinked: true }, studentId);
        await clearLookupPin(em, user.uid);
        return { ok: true };
      } catch (e) { return { ok: false, stage: "R5", code: (e && e.code) || "" }; }
    },

    /** مدرس بإيميل معين مسجّل عندنا؟ */
    isTeacherEmailRegistered(email) { return teachers.isEmailRegistered(lower(email)); },

    /** نقل مجموعة طلاب لصف تاني. */
    async transferStudents(studentIds, grade) {
      await students.changeGrade(studentIds, grade);
    },

    /** قبول/رفض طلب طالب عاوز يضيف مدرس. القبول بيحدّث فهرس الطالب كمان (فشله مش بيوقف القبول). */
    async answerJoinRequest(request, accept, teacherId) {
      await joinRequests.answer({ requestId: request.id, studentId: request.studentId, accept, teacherId });
      if (accept && request.email) {
        try { await lookups.addTeacher(lower(request.email), teacherId); } catch (_) {}
      }
    },

    /** حذف طالب نهائيًا مع كل بياناته. طالب الموبايل: بيتشال معاه phoneIndex وروابط studentAuth. */
    async deleteStudentEverywhere(student) {
      const id = student.id || student;
      const counts = await students.removeResultsOf(id);
      if (isPhoneAuthEmail(student.email) && student.phone) await students.removePhoneEverywhere(id, student.phone);
      else await students.removeWithIndex(id, lower(student.email) || null);
      return counts;
    },

    /** حفظ محاولة الطالب (كويز أو امتحان). */
    async submitAttempt(docId, data) { await students.saveAttempt(docId, data); },

    /** تسجيل بدء محاولة (بتوقيت السيرفر) — القواعد بتقيسه لحد أدنى لزمن الحل. */
    async saveQuizStart(docId, data) { await students.saveQuizStart(docId, data); },

    /** إضافة مدرس جديد (بعد إنشاء حسابه): الملف الخاص + العامة + أول دفعة لو اشتراكه مش مجاني، في دفعة واحدة. */
    async addTeacher(id, privateData, publicData, payment) { await teachers.save({ mode: "create", id, privateData, publicData, payment: payment || null }); },

    /** تعديل بيانات مدرس (الخاص + العام) مع تسجيل دفعة لو الاشتراك اتجدد. */
    async updateTeacher(id, privateData, publicData, payment) { await teachers.save({ mode: "update", id, privateData, publicData, payment: payment || null }); },

    /** تسجيل دفعة واشتراك جديد لمدرس. */
    async recordTeacherPayment(id, subData, payment) { await teachers.save({ mode: "update", id, privateData: subData, publicData: { subType: subData.subType, subEnd: subData.subEnd }, payment }); },

    /** إيقاف مدرس مؤقتًا أو إرجاعه. */
    async setTeacherActive(id, active) { await teachers.save({ mode: "update", id, privateData: { active }, publicData: { active }, payment: null }); },

    /** حذف مدرس من كل حتة (محتواه ونتايج طلابه وقوائم طلابه وملفه ونسخته العامة). */
    async deleteTeacherEverywhere(teacher) {
      const id = teacher.id || teacher;
      const counts = await teachers.removeContentOf(id);
      counts.students = await students.detachTeacher(id);
      await teachers.removeWithPublic(id);
      return counts;
    },
  };
}
