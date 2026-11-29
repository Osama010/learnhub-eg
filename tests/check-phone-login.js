/* اختبار دخول الطلاب بالموبايل (use cases على memory fakes + دوال الدومين + الـ presenters). */
const path = require("path"), assert = require("assert");
const root = path.resolve(__dirname, "..");
(async () => {
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };
  const rej = async (p, test, m) => { let e = null; try { await p; } catch (x) { e = x; } ok(e && test(e), m); };
  const D = await import(root + "/src/domain/student.js");
  const { createUseCases, DuplicatePhoneError, ExistingStudentError } = await import(root + "/src/application/usecases.js");
  const { memoryRepositories } = await import(root + "/src/infrastructure/memory/repositories.js");
  const { presentRegistration } = await import(root + "/src/features/auth/register.presenter.js");
  const { studentGateView } = await import(root + "/src/features/student/gate.presenter.js");
  const { roleFromRecords, authEventKind } = await import(root + "/src/domain/role.js");

  // ---- الدومين
  ok(D.phoneToAuthEmail("01012345678") === "01012345678@phone.elmestar.app" && D.phoneToAuthEmail("01012345678", 2) === "01012345678+2@phone.elmestar.app", "phone → email + rotation alias");
  ok(D.isPhoneAuthEmail("01012345678+12@phone.elmestar.app") && !D.isPhoneAuthEmail("a@x.com") && !D.isPhoneAuthEmail("0101@phone.elmestar.app") && !D.isPhoneAuthEmail("01012345678@phone.elmestar.app.evil.com"), "isPhoneAuthEmail strict");
  ok(D.loginInputToPhone("+201012345678") === "01012345678" && D.loginInputToPhone("a@x.com") === null && D.loginInputToPhone("123") === null, "loginInputToPhone");

  // ---- presenters
  const good = { name: "طالب جديد", phone: "01012345678", grade: "g", parentPhone: "01098765432", password: "secret1", password2: "secret1", teacherIds: ["t1"] };
  ok(presentRegistration(good).values.phone === "01012345678" && !("email" in presentRegistration(good).values) && !("pin" in presentRegistration(good).values), "signup has no email/PIN");
  for (const [over, why] of [[{ name: "" }, "name"], [{ name: "اب" }, "short name (<3)"], [{ phone: "123" }, "phone"], [{ grade: "" }, "grade"], [{ parentPhone: "" }, "parent"], [{ parentPhone: "01012345678" }, "same phone"], [{ password: "123", password2: "123" }, "short pw"], [{ password2: "x" }, "mismatch"], [{ teacherIds: [] }, "teacher"]]) ok(presentRegistration({ ...good, ...over }).error, "signup rejects " + why);
  ok(!presentRegistration({ ...good, name: "احمد" }).error, "signup accepts a 3-letter name (rules minimum)");
  ok(authEventKind(undefined, "u1") === "init" && authEventKind("u1", "u1") === "refresh" && authEventKind("u1", "u2") === "switch" && authEventKind("u1", null) === "switch", "authEventKind: init / token-refresh / sign-out-or-switch");
  ok(studentGateView({ role: "student", profile: { mustChangePassword: true, parentPhone: "0101" } }).view === "force-password", "gate: temp password forces change first");
  ok(studentGateView({ role: "student", profile: { mustChangePassword: false, parentPhone: "0101" } }).view === "dashboard" && studentGateView({ role: "blocked", profile: { status: "pending" } }).view === "blocked", "gate: normal + pending");
  ok(roleFromRecords({ uid: "newUid", student: { status: "approved", name: "x" }, studentId: "origSid" }).profile.id === "origSid", "role: rotated account profile id is the original student doc id");

  // ---- use cases
  let seq = 0; const temps = ["111111", "222222", "333333", "444444", "555555", "666666", "777777"];
  const { repos, db, log } = memoryRepositories();
  const uc = createUseCases({ ...repos, hashPin: async (t) => t, hashPinV2: async (p, s) => s + p, newSalt: () => "s", tempPass: () => temps[seq++] });

  // المدرس بيضيف
  const r1 = await uc.addStudentByTeacherPhone({ teacherId: "t1", name: "منى سعيد", phone: "01011112222", grade: "g", parentPhone: "01033334444" });
  ok(r1.tempPassword === "111111" && /^\d{6}$/.test(r1.tempPassword), "6-digit temp password returned");
  const s1 = db.students.get(r1.uid);
  ok(s1.status === "approved" && s1.mustChangePassword === true && s1.email === "01011112222@phone.elmestar.app" && s1.teacherIds[0] === "t1" && s1.addedBy === "t1" && s1.authLinked === true, "student doc: approved, must change password, synthetic email");
  ok(db.authUsers.get("01011112222@phone.elmestar.app") === "111111", "auth account created with the temp password");
  ok(!JSON.stringify([...db.students.values()]).includes("111111"), "temp password is never stored in Firestore data");
  ok(db.phoneIndex.get("01011112222").alias === "01011112222" && db.phoneIndex.get("01011112222").sid === r1.uid, "phoneIndex written");
  await rej(uc.addStudentByTeacherPhone({ teacherId: "t1", name: "منى", phone: "01011112222", grade: "g" }), (e) => e instanceof ExistingStudentError && e.mine, "duplicate phone rejected (mine)");
  await rej(uc.addStudentByTeacherPhone({ teacherId: "t2", name: "منى", phone: "01011112222", grade: "g" }), (e) => e instanceof ExistingStudentError && !e.mine, "duplicate phone rejected (other teacher)");
  ok(db.authUsers.size === 1, "no extra auth account for duplicates");

  // تسجيل الدخول: حل الرقم
  ok(await uc.resolveStudentLoginEmail("0101 111 2222") === "01011112222@phone.elmestar.app", "login: phone resolves to synthetic email");
  ok(await uc.resolveStudentLoginEmail("+201011112222") === "01011112222@phone.elmestar.app", "login: +20 format resolves");
  ok(await uc.resolveStudentLoginEmail(" Old@X.com ") === "old@x.com", "login: legacy email passes through lowercased");
  await rej(uc.resolveStudentLoginEmail("01099999999"), (e) => e.code === "phone-not-registered", "login: unknown phone");
  await rej(uc.resolveStudentLoginEmail("abc"), (e) => e.code === "invalid-login-input", "login: junk input");

  // الطالب يغيّر الباسورد
  await uc.clearMustChangePassword(r1.uid);
  ok(db.students.get(r1.uid).mustChangePassword === false, "forced change cleared after the student sets a password");

  // إعادة التوليد (تدوير)
  db.results.push({ studentId: r1.uid, kind: "attempt" });
  const rs1 = await uc.resetStudentTempPassword({ id: r1.uid, ...db.students.get(r1.uid) });
  ok(rs1.tempPassword === "222222" && db.authUsers.get("01011112222+1@phone.elmestar.app") === "222222", "reset: new account with new temp password on rotation alias");
  ok(db.students.get(r1.uid).mustChangePassword === true && db.studentAuth.get(rs1.uid).sid === r1.uid && db.studentAuth.get(r1.uid).disabled === true, "reset: new account mapped to SAME student doc, old account locked, must change again");
  ok(await uc.resolveStudentLoginEmail("01011112222") === "01011112222+1@phone.elmestar.app", "reset: login now resolves to the new account");
  ok(db.results.some((r) => r.studentId === r1.uid) && db.students.has(r1.uid) && db.students.size === 1, "reset: history and student doc untouched (no data loss)");
  const rs2 = await uc.resetStudentTempPassword({ id: r1.uid, ...db.students.get(r1.uid) });
  ok(await uc.resolveStudentLoginEmail("01011112222") === "01011112222+2@phone.elmestar.app" && db.studentAuth.get(rs1.uid).disabled === true && db.studentAuth.get(rs2.uid).sid === r1.uid, "reset twice: chain keeps working, every older account locked");
  await rej(uc.resetStudentTempPassword({ id: "x", email: "a@x.com", phone: "" }), (e) => /مش مسجل برقم/.test(e.message), "reset refuses a legacy email student");

  // التسجيل الذاتي
  const sid = await uc.registerStudentPhone({ uid: "selfUid", name: "سارة خالد", phone: "01055556666", grade: "g", parentPhone: "01077778888", teacherIds: ["t1"] });
  const s2 = db.students.get(sid);
  ok(s2.status === "pending" && s2.email === "01055556666@phone.elmestar.app" && !("pinHash" in s2) && !s2.mustChangePassword && db.phoneIndex.get("01055556666").sid === "selfUid", "self-signup: pending, no PIN, indexed, student's own password (no forced change)");
  await rej(uc.registerStudentPhone({ uid: "other", name: "س", phone: "01055556666", grade: "g", parentPhone: "0107", teacherIds: ["t1"] }), (e) => e instanceof DuplicatePhoneError, "self-signup: duplicate phone rejected");
  await rej(uc.registerStudentPhone({ uid: "other", name: "س", phone: "01011112222", grade: "g", parentPhone: "0107", teacherIds: ["t1"] }), (e) => e instanceof DuplicatePhoneError, "self-signup: phone already added by a teacher rejected");
  ok(!db.students.has("other"), "rejected signup wrote nothing");

  // الموافقة والرفض: من غير فهرس إيميل
  await uc.changeStudentStatus({ id: sid, ...db.students.get(sid) }, "approved");
  ok(db.students.get(sid).status === "approved" && db.lookups.size === 0, "approve phone student without touching the email lookup");
  await uc.changeStudentStatus({ id: sid, ...db.students.get(sid) }, "rejected");
  ok(db.students.get(sid).status === "rejected", "rejected status saved (gate keeps them locked out)");
  ok(studentGateView({ role: roleFromRecords({ uid: sid, student: db.students.get(sid) }).role, profile: db.students.get(sid) }).view === "blocked", "rejected student lands on the blocked screen");

  // الاستيراد: رقم → مسار الموبايل، إيميل بس → المسار القديم
  const imp = await uc.importStudents("t1", [
    { line: 2, name: "أحمد علي", email: "", grade: "g", phone: "01022223333", parentPhone: "" },
    { line: 3, name: "هبة حسن", email: "old@x.com", grade: "g", phone: "", parentPhone: "" },
    { line: 4, name: "منى تانية", email: "", grade: "g", phone: "01011112222", parentPhone: "" },
  ], { sleep: async () => {}, gapMs: 0 });
  ok(imp[0].status === "created" && imp[0].tempPassword === "444444" && imp[1].status === "created" && imp[1].emailSent === true && !imp[1].tempPassword && imp[2].status === "existing", "import: phone rows get temp passwords, email-only rows keep the legacy flow, duplicates reported");

  // كله-يا-كله: فشل الدفعة بعد إنشاء الحساب → الحساب اليتيم بيتمسح تلقائيًا
  db.failLink = true;
  await rej(uc.addStudentByTeacherPhone({ teacherId: "t1", name: "طالب حظه وحش", phone: "01099998888", grade: "g" }), (e) => e.code === "orphan" && e.cleaned === true, "batch failure after auth creation rejects with orphan+cleaned");
  ok(!db.authUsers.has("01099998888@phone.elmestar.app") && db.deleteCalls.includes("01099998888@phone.elmestar.app"), "orphan auth account deleted, nothing left behind");
  ok(![...db.students.values()].some((s) => s.phone === "01099998888") && !db.phoneIndex.has("01099998888"), "no partial student doc or index after the failed step");
  db.failLink = false;

  // كله-يا-كله: فشل التدوير بعد إنشاء الحساب الجديد → الحساب الجديد بيتمسح والقديم يفضل شغال
  db.failRotate = true;
  await rej(uc.resetStudentTempPassword({ id: r1.uid, ...db.students.get(r1.uid) }), (e) => e.code === "orphan" && e.cleaned === true, "rotation failure rejects with orphan+cleaned");
  ok(!db.authUsers.has("01011112222+3@phone.elmestar.app"), "failed-rotation account removed, phone stays on the current account");
  ok(await uc.resolveStudentLoginEmail("01011112222") === "01011112222+2@phone.elmestar.app", "login still resolves to the pre-reset account");
  db.failRotate = false;

  // الحذف
  await uc.deleteStudentEverywhere({ id: r1.uid, ...db.students.get(r1.uid) });
  ok(!db.students.has(r1.uid) && !db.phoneIndex.has("01011112222") && !db.studentAuth.has(rs1.uid) && !db.studentAuth.has(rs2.uid) && !db.studentAuth.has(r1.uid), "delete: student doc, phoneIndex and every studentAuth link removed");
  ok(await uc.resolveStudentLoginEmail("01011112222").then(() => false, (e) => e.code === "phone-not-registered"), "delete: the number can be registered again");
  console.log("phone-login: all pass (" + n + ")");
})().catch((e) => { console.log("phone-login FAIL", e.stack); process.exit(1); });
