/* اختبار صلاحيات الأدمن والمشرفين (v22). تشغيل: node tests/check-perms.js */
const assert = require("assert"), path = require("path"), fs = require("fs");
const root = path.resolve(__dirname, "..");
(async () => {
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };
  const P = await import(root + "/src/domain/permissions.js");
  const OWNER = "osamaasas0@gmail.com";
  const acc = (doc, email = "s@x.com") => P.resolveAdminAccess({ email, doc, ownerEmail: OWNER });
  // الأدمن الأساسي
  const o = acc(null, "OsamaAsas0@Gmail.com");
  ok(o.isOwner && P.PERM_KEYS.every((k) => P.canDo(o, k)) && P.adminTabsFor(o).length === P.ADMIN_TABS.length, "owner: كل حاجة");
  // مستوى دعم
  const sup = acc(P.buildAdminDoc({ name: "أ", email: "s@x.com", level: "support" }));
  ok(P.canDo(sup, "students_manage") && P.canDo(sup, "announce_manage") && P.canDo(sup, "reports_view") && P.canDo(sup, "log_view"), "support: الأساسيات");
  ok(!P.canDo(sup, "content_manage") && !P.canDo(sup, "content_review") && !P.canDo(sup, "teachers_manage") && !P.canDo(sup, "students_delete"), "support: ممنوع المحتوى والمدرسين والحذف");
  const supTabs = P.adminTabsFor(sup).map((t) => t.id);
  ok(supTabs.includes("teachers") && supTabs.includes("admins") && !supTabs.includes("subjects") && !supTabs.includes("library"), "كل المشرفين يشوفوا تاب المدرسين، والدعم مفيش مواد ومكتبة");
  // محتوى
  const con = acc(P.buildAdminDoc({ name: "ب", email: "c@x.com", level: "content" }));
  ok(P.canDo(con, "content_manage") && P.canDo(con, "content_review") && !P.canDo(con, "teachers_manage") && !P.canDo(con, "students_delete"), "content");
  // كامل
  const full = acc(P.buildAdminDoc({ name: "ج", email: "f@x.com", level: "full" }));
  ok(P.PERM_KEYS.every((k) => P.canDo(full, k)), "full: كل المفاتيح");
  ok(!P.canDo(full, "admins") && !P.canDo(full, "payments") && !P.canDo(full, "settings") && !P.canDo(full, "backup") && !P.canDo(full, "teachers_delete"), "full: الأشياء الخاصة بالأدمن الأساسي مش مفاتيح");
  ok(P.OWNER_ONLY.map((x) => x.key).sort().join() === "admins,backup,payments,settings,teachers_delete", "owner-only: القايمة");
  // تعديل مفتاح منفرد
  const custom = acc(P.buildAdminDoc({ name: "د", email: "d@x.com", level: "support", perms: { teachers_manage: true, log_view: false } }));
  ok(P.canDo(custom, "teachers_manage") && !P.canDo(custom, "log_view") && P.canDo(custom, "students_manage"), "toggle منفرد فوق المستوى");
  ok(P.buildAdminDoc({ name: "د", email: "d@x.com", level: "x" }).level === "support" && Object.keys(P.buildAdminDoc({ name: "د", email: "d@x.com", level: "full" }).perms).length === P.PERM_KEYS.length, "doc: مستوى غريب = دعم + كل المفاتيح محسوبة");
  // مشرف قديم من غير level
  const legacy = acc({ email: "l@x.com", name: "قديم" });
  ok(P.levelOf({}) === "full" && P.PERM_KEYS.every((k) => P.canDo(legacy, k)), "مشرف قديم = كامل (زي قواعد Firestore)");
  // موقوف / مش مسجل
  const off = acc({ ...P.buildAdminDoc({ name: "هـ", email: "h@x.com", level: "full" }), active: false });
  ok(!off.active && P.PERM_KEYS.every((k) => !P.canDo(off, k)), "موقوف: مفيش أي صلاحية");
  const none = acc(null);
  ok(!none.isStaff && !P.canDo(none, "students_manage") && !P.canDo(null, "students_manage"), "مش مشرف أصلًا");
  // التحقق
  // شريك أساسي (co-owner): مستوى owner من المستند = كل صلاحيات المالك، والموقوف مفيش حاجة
  const coDoc = P.buildAdminDoc({ name: "ش", email: "p@x.com", level: "owner" });
  const co = acc(coDoc, "p@x.com");
  ok(co.isOwner && co.level === "owner" && P.PERM_KEYS.every((k) => P.canDo(co, k)) && P.adminTabsFor(co).length === P.ADMIN_TABS.length, "co-owner: كل حاجة زي المالك");
  const coOff = acc({ ...coDoc, active: false }, "p@x.com");
  ok(!coOff.isOwner && P.PERM_KEYS.every((k) => !P.canDo(coOff, k)), "co-owner موقوف: مفيش صلاحيات");
  ok(coDoc.level === "owner" && P.levelOf(coDoc) === "owner" && P.levelLabel("owner") === "أساسي" && P.PERM_KEYS.every((k) => coDoc.perms[k] === true), "buildAdminDoc owner");
  ok(!P.validateSupervisorInput("ش", "p@x.com", "owner").error, "owner level يعدّي التحقق");
  ok(P.validateSupervisorInput("", "a@b.c", "full").error && P.validateSupervisorInput("س", "a@b.c", "zzz").error && P.validateSupervisorInput(" س ", " A@B.C ", "full").email === "a@b.c", "validateSupervisorInput");
  // حراسة التابات
  ok(P.ADMIN_TAB_PERM.reports === "reports_view" && P.ADMIN_TAB_PERM.log === "log_view" && P.ADMIN_TAB_PERM.subjects === "content_manage" && P.ADMIN_TAB_PERM.transfer === "students_manage", "ADMIN_TAB_PERM");

  // قواعد Firestore: نفس المنطق، ومفيش isAdmin قديمة، والملفين متطابقين
  const rules = fs.readFileSync(root + "/docs/firestore.rules", "utf8");
  ok(rules === fs.readFileSync(root + "/docs/firestore-rules.txt", "utf8"), "rules: firestore.rules = firestore-rules.txt");
  ok(!/isAdmin\(\)/.test(rules) && /function isOwner\(\)/.test(rules) && /function cap\(key\)/.test(rules) && /function isStaff\(\)/.test(rules), "rules: helpers");
  P.PERM_KEYS.forEach((k) => ok(rules.includes('cap("' + k + '")'), "rules بتستخدم المفتاح " + k));
  const block = (name) => { const i = rules.indexOf("match /" + name + "/{"); return rules.slice(i, rules.indexOf("\n    }\n", i)); };
  ok(/allow (read, write|read|get, list, create, update, delete): if isOwner\(\)/.test(block("subscriptionPayments")) && /isOwner\(\)/.test(block("promoCodes")), "rules: المدفوعات وأكواد الخصم للأدمن الأساسي");
  ok(/allow write: if isOwner\(\)/.test(block("settings")), "rules: الإعدادات للأدمن الأساسي");
  ok(/allow delete: if isOwner\(\)/.test(block("teachers")), "rules: حذف المدرس للأدمن الأساسي");
  ok(/allow create: if isOwner\(\)/.test(block("admins")) && /hasOnly\(\["pinHash"\]\)/.test(block("admins")), "rules: المشرفين للأدمن الأساسي + PIN ذاتي");
  ok(/!\("level" in staffDoc\(\)\)/.test(rules), "rules: المشرف القديم = كامل");
  ok(rules.includes('request.auth.token.email == "osamaasas0@gmail.com"'), "rules: إيميل الأدمن الأساسي");
  // الكلاينت: الواجهات بتخفي الأزرار المحظورة
  const rd = (f) => fs.readFileSync(root + "/src/features/admin/" + f, "utf8");
  ok(rd("teachers.html").includes("canManage") && rd("teachers.html").includes("isOwner ?") && rd("teachers.html").includes("canReview"), "UI المدرسين: إخفاء الأزرار");
  ok(rd("teacher-content.html").includes("canDelete ?") && rd("teacher-content.html").includes("canManage ?"), "UI الطلاب: إخفاء الأزرار");
  ok(rd("log.html").includes("isOwner ?") && rd("log.html").includes("canAnnounce"), "UI السجل/النظرة العامة");
  ok(rd("account.html").includes("isSuper ? `"), "UI حسابي: الإعدادات للأدمن الأساسي");
  ok((fs.existsSync(root + "/bundle/manifest.json") || /shell\.js/.test(fs.readFileSync(root + "/sw.js", "utf8"))) && (fs.existsSync(root + "/bundle/manifest.json") || fs.readFileSync(root + "/sw.js", "utf8").includes("src/domain/permissions.js")) && /elmoster-v\d+/.test(fs.readFileSync(root + "/sw.js", "utf8")), "sw: الملف الجديد + نسخة الكاش");

  // رندر القوالب فعليًا: كل قوالب الأدمن تتكمبايل، وأزرار المحظور بتختفي حسب الصلاحية
  const TP = await import(root + "/src/core/templates.js");
  for (const f of fs.readdirSync(root + "/src/features/admin").filter((x) => x.endsWith(".html"))) TP.parseTemplates(fs.readFileSync(root + "/src/features/admin/" + f, "utf8"));
  const tpl = fs.readFileSync(root + "/src/features/admin/teachers.html", "utf8");
  const names = [...tpl.matchAll(/^<!-- @@ (\S+) \|/gm)].map((m) => m[1]);
  ok(names.includes("admin.adminTeachers_2") && names.includes("admin.adminShowTeacher_4"), "قوالب المدرسين موجودة");
  const D = await import(root + "/src/domain/subscription.js");
  const t1 = { id: "t1", name: "مدرس", subject: "عربي", email: "t@x.com", stages: ["ابتدائي"], active: true };
  const base = { STAGES: ["ابتدائي"], SUB_TYPES: D.SUB_TYPES, editing: null, esc: (x) => String(x), students: [], subChip: () => "", subDateStr: D.subDateStr, subEndDefault: D.subEndDefault, subEndOf: D.subEndOf, subFmtDate: D.subFmtDate, subInfo: D.subInfo, subjectOptions: "", subjects: [], teacherStagesText: () => "", teachers: [t1] };
  const own = TP.T("admin.adminTeachers_2", { ...base, canManage: true, canReview: true, isOwner: true });
  const mgr = TP.T("admin.adminTeachers_2", { ...base, canManage: true, canReview: true, isOwner: false });
  const sp = TP.T("admin.adminTeachers_2", { ...base, canManage: false, canReview: false, isOwner: false });
  ok(own.includes('data-td="t1"') && own.includes('id="ta-add"') && own.includes('data-te="t1"') && own.includes('data-tc="t1"'), "رندر: الأدمن الأساسي شايف كل الأزرار");
  ok(!mgr.includes('data-td="t1"') && mgr.includes('data-te="t1"') && mgr.includes('id="ta-add"') && mgr.includes("disabled"), "رندر: مشرف كامل مفيش حذف نهائي واشتراكات متقفلة");
  ok(!sp.includes('data-td="t1"') && !sp.includes('data-te="t1"') && !sp.includes('data-tr="t1"') && !sp.includes('data-tg="t1"') && !sp.includes('id="ta-add"') && !sp.includes('data-tc="t1"') && sp.includes('data-tv="t1"'), "رندر: مشرف دعم يعرض ويتواصل بس");
  const stBase = { adminFilter: { teacher: "", status: "", q: "" }, all: [{ id: "s1" }], esc: (x) => String(x), statusChip: () => "", students: [{ id: "s1", name: "ط", email: "a@b.c", status: "approved", teacherIds: [], grade: "", phone: "01000000000" }], teachers: [], waLink: () => "#" };
  const sOwn = TP.T("admin.adminStudents", { ...stBase, canManage: true, canDelete: true, grqs: [] });
  const sSup = TP.T("admin.adminStudents", { ...stBase, canManage: false, canDelete: false, grqs: [] });
  ok(sOwn.includes('data-sd="s1"') && sOwn.includes('data-se="s1"') && sOwn.includes('data-ss="s1"') && sOwn.includes("st-transfer"), "رندر الطلاب: كل الأزرار");
  ok(!sSup.includes("data-sd=") && !sSup.includes("data-se=") && !sSup.includes("data-ss=") && !sSup.includes("st-transfer") && sSup.includes('data-sv="s1"'), "رندر الطلاب: مشرف بدون صلاحية مفيش أزرار تعديل");
  const lv = Object.fromEntries(Object.entries(P.LEVELS));
  const dlg = TP.T("admin.supervisorDialog", { LEVELS: lv, LEVEL_KEYS: P.LEVEL_KEYS, OWNER_ONLY: P.OWNER_ONLY, PERM_DEFS: P.PERM_DEFS, editing: null, esc: (x) => String(x), levelOf: P.levelOf, permOn: () => true });
  ok(dlg.includes('value="support"') && dlg.includes('value="content"') && dlg.includes('value="full"') && dlg.includes("للأدمن الأساسي فقط") && P.PERM_DEFS.every((d) => dlg.includes(d.key)), "رندر: دايلوج المشرف (3 مستويات + مفاتيح + قسم مقفول)");
  // إصلاحات الطالب (v22): الدرجة متقفولة بعد أول كتابة، الصف بطلب، والمرفوض متقفول
  ok(/allow update: if false;/.test(block("quizAttempts")) && block("quizAttempts").includes("score <= request.resource.data.total"), "rules: درجة المحاولة متقفولة وبسقف");
  ok(block("students").includes("request.resource.data.grade == resource.data.grade"), "rules: الطالب مش بيغيّر صفه بنفسه");
  ok(rules.includes('studentData().get("status", "approved") == "approved"') && !rules.includes('!= "suspended"'), "rules: approved بس (المرفوض متقفول)");
  ok(rules.includes("match /gradeRequests/{sid}") && block("gradeRequests").includes('fromGrade == studentData().grade') && block("gradeRequests").includes('"accepted", "rejected"'), "rules: gradeRequests");
  ok(block("quizBoard").includes("count == resource.data.count + 1") && block("quizBoard").includes("boardBoundTo(") && rules.includes("existsAfter(/databases/$(database)/documents/quizAttempts/") && rules.includes("!exists(/databases/$(database)/documents/quizAttempts/"), "rules: لوحة الشرف مربوطة بمحاولة جديدة في نفس الدفعة (بند 2)");
  const GR = await import(root + "/src/domain/grade-requests.js");
  ok(GR.validateGradeRequestChoice("", "x", ["x"]) && GR.validateGradeRequestChoice("أ", "أ", ["أ"]) && !GR.validateGradeRequestChoice("أ", "ب", ["أ", "ب"]), "validateGradeRequestChoice");
  const grDoc = GR.buildGradeRequestDoc({ studentId: "s1", studentName: " ط ", email: "A@B.C", fromGrade: "أ", toGrade: "ب", reason: "  سبب  ", teacherIds: ["t1"], now: 5 });
  ok(grDoc.status === "pending" && grDoc.email === "a@b.c" && grDoc.reason === "سبب" && grDoc.createdAt === 5, "buildGradeRequestDoc");
  ok(GR.gradeRequestState(null).kind === "none" && GR.gradeRequestState({ status: "pending" }).kind === "pending" && GR.gradeRequestState({ status: "rejected" }).kind === "rejected" && GR.gradeRequestState({ status: "accepted" }).kind === "none", "gradeRequestState");
  ok(rd("../student/teachers.html").includes("student.gradeReqCard") && rd("../student/teachers.html").includes("gr-open"), "UI الطالب: كارت طلب تغيير الصف");
  ok(rd("../teacher/dashboard.html").includes("data-grq-ok") && rd("teacher-content.html").includes("grqs.length"), "UI المدرس والأدمن: الرد على الطلبات");
  ok(fs.readFileSync(root + "/src/features/student/quiz-runner.js", "utf8").includes("retaken") && fs.readFileSync(root + "/src/features/student/quiz-runner.html", "utf8").includes("أول محاولة"), "UI النتيجة: إشعار أول محاولة");
  ok(/elmoster-v\d+/.test(fs.readFileSync(root + "/sw.js", "utf8")) && (fs.existsSync(root + "/bundle/manifest.json") || fs.readFileSync(root + "/sw.js", "utf8").includes("grade-requests.js")), "sw: v37 + الملف الجديد");
  console.log("perms:" + n + " passed");
})().catch((e) => { console.error("perms FAIL:", e.message); process.exit(1); });
