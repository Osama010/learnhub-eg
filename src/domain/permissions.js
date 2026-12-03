/* صلاحيات طاقم الإدارة (دومين صافي، من غير Firebase ولا DOM):
   الأدمن الأساسي (صاحب المنصة) ليه كل حاجة. المشرفين ليهم مستوى (دعم / محتوى / كامل)
   ومفاتيح صلاحيات بتتظبط لكل مشرف على حدة. المستوى بيحدد الوضع الافتراضي لكل مفتاح،
   والأدمن الأساسي يقدر يشغّل أو يطفي أي مفتاح منفردًا.
   القواعد (firestore.rules) بتخزّن الخريطة النهائية المحسوبة في مستند المشرف (perms)،
   فالمنطق ده لازم يفضل مطابق للي بيتكتب هناك. */

export const PERM_DEFS = [
  { key: "students_manage", ar: "إدارة الطلاب (قبول، إيقاف، تعديل، نقل جماعي)", en: "Manage students (approve, suspend, edit, bulk transfer)" },
  { key: "students_delete", ar: "حذف الطلاب نهائيًا", en: "Delete students permanently" },
  { key: "announce_manage", ar: "نشر وإيقاف الإعلان العام", en: "Publish and stop the broadcast announcement" },
  { key: "reports_view", ar: "عرض التقارير والتحليلات الكاملة", en: "View reports and full analytics" },
  { key: "log_view", ar: "عرض سجل النشاط", en: "View the activity log" },
  { key: "content_manage", ar: "إدارة المواد الدراسية والمكتبة العامة", en: "Manage subjects and the public library" },
  { key: "content_review", ar: "مراجعة محتوى المدرسين وتقييماتهم", en: "Review teacher content and ratings" },
  { key: "teachers_manage", ar: "تسجيل المدرسين وتعديلهم وإيقافهم وقبول طلباتهم", en: "Register, edit, suspend teachers and answer their signups" },
];

export const PERM_KEYS = PERM_DEFS.map((d) => d.key);

/* صلاحيات مقفولة للأدمن الأساسي بس — مبتظهرش كمفاتيح، مكتوبة كقسم مقفول في شاشة المشرفين */
export const OWNER_ONLY = [
  { key: "admins", ar: "إدارة المشرفين وصلاحياتهم وأرقامهم السرية", en: "Manage supervisors, their permissions and PINs" },
  { key: "settings", ar: "إعدادات المنصة والترم الحالي وأرقام الصفحة الرئيسية", en: "Platform settings, current term and landing numbers" },
  { key: "payments", ar: "المدفوعات وتجديد الاشتراكات وأكواد الخصم", en: "Payments, subscription renewals and promo codes" },
  { key: "teachers_delete", ar: "الحذف النهائي للمدرسين", en: "Permanently delete teachers" },
  { key: "backup", ar: "النسخة الاحتياطية الكاملة", en: "The full backup" },
];

export const LEVELS = {
  support: {
    ar: "دعم", en: "Support",
    descAr: "الطلاب (قبول وإيقاف وبحث)، الإعلانات، وعرض التقارير والسجل.",
    descEn: "Students (approve, suspend, search), announcements, and viewing reports and the log.",
    perms: ["students_manage", "announce_manage", "reports_view", "log_view"],
  },
  content: {
    ar: "محتوى", en: "Content",
    descAr: "كل صلاحيات الدعم + المواد الدراسية والمكتبة العامة + مراجعة محتوى المدرسين.",
    descEn: "Everything in Support + subjects, the public library, and reviewing teacher content.",
    perms: ["students_manage", "announce_manage", "reports_view", "log_view", "content_manage", "content_review"],
  },
  full: {
    ar: "كامل", en: "Full",
    descAr: "كل صلاحيات المحتوى + تسجيل المدرسين وتعديلهم وإيقافهم وحذف الطلاب.",
    descEn: "Everything in Content + registering, editing and suspending teachers, and deleting students.",
    perms: ["students_manage", "announce_manage", "reports_view", "log_view", "content_manage", "content_review", "students_delete", "teachers_manage"],
  },
  /* أساسي (owner): شريك بكل صلاحيات الأدمن الأساسي. قواعد Firestore بتتعامل معاه زي المالك (isOwner)،
     فالأقسام المقفولة في OWNER_ONLY بتتفتحله كلها. حساب المالك الأصلي محمي في القواعد: ميتحذفش ولا يتوقف ولا يتنزّل. */
  owner: {
    ar: "⭐ أساسي (owner)", en: "⭐ Owner",
    descAr: "كل صلاحيات الأدمن الأساسي من غير استثناء: المشرفين، الإعدادات، المدفوعات، الحذف النهائي للمدرسين، النسخة الاحتياطية، وشاشة الاستهلاك.",
    descEn: "All owner powers without exception: supervisors, settings, payments, permanent teacher deletion, backup, and the usage screen.",
    perms: PERM_KEYS,
  },
};

export const LEVEL_KEYS = Object.keys(LEVELS);

/* التابات اللي ورا صلاحية. الباقي (نظرة عامة، المدرسين، الطلاب، المشرفين، حسابي) متاح لكل الطاقم. */
export const ADMIN_TAB_PERM = {
  analytics: "reports_view",
  subjects: "content_manage",
  library: "content_manage",
  reports: "reports_view",
  log: "log_view",
  transfer: "students_manage",
};

/* كل التابات بالترتيب مع الصلاحية المطلوبة لو فيه */
export const ADMIN_TABS = [
  { id: "analytics", hash: "#/admin/analytics", label: "التحليل 📊", perm: "reports_view" },
  { id: "stats", hash: "#/admin", label: "نظرة عامة", perm: "" },
  { id: "teachers", hash: "#/admin/teachers", label: "المدرسين", perm: "" },
  { id: "students", hash: "#/admin/students", label: "الطلاب", perm: "" },
  { id: "subjects", hash: "#/admin/subjects", label: "المواد الدراسية", perm: "content_manage" },
  { id: "library", hash: "#/admin/library", label: "المكتبة العامة", perm: "content_manage" },
  { id: "reports", hash: "#/admin/reports", label: "التقارير", perm: "reports_view" },
  { id: "log", hash: "#/admin/log", label: "السجل", perm: "log_view" },
  { id: "usage", hash: "#/admin/usage", label: "الاستهلاك 📈", perm: "", owner: true },
  { id: "admins", hash: "#/admin/admins", label: "المشرفين", perm: "" },
];

/* مستوى مشرف من مستنده. المشرفين القدامى (من غير level) كانوا بيعملوا كل حاجة، فبيتحسبوا «كامل»
   لحد ما الأدمن الأساسي يحدد مستواهم — ونفس الاستثناء موجود في قواعد Firestore. */
export function levelOf(doc) {
  const l = doc && doc.level;
  return LEVELS[l] ? l : "full";
}

export function levelLabel(level) {
  if (level === "owner") return "أساسي";
  return (LEVELS[level] || LEVELS.full).ar;
}

/* الصلاحيات الفعّالة: الأدمن الأساسي = كل شيء. المشرف = افتراضي مستواه مع أي تعديلات منفردة محفوظة في perms. */
export function resolveAdminAccess({ email, doc, ownerEmail }) {
  const em = (email || "").toLowerCase();
  const isOwner = !!em && em === (ownerEmail || "").toLowerCase();
  if (isOwner) {
    const perms = {};
    PERM_KEYS.forEach((k) => { perms[k] = true; });
    return { isOwner: true, isStaff: true, active: true, level: "owner", perms };
  }
  if (!doc) return { isOwner: false, isStaff: false, active: false, level: "", perms: {} };
  // شريك أساسي (co-owner): مستنده level=owner ونشط — زي المالك بالظبط، ومطابق لقاعدة isOwner في Firestore
  if (doc.level === "owner" && doc.active !== false) {
    const perms = {};
    PERM_KEYS.forEach((k) => { perms[k] = true; });
    return { isOwner: true, isStaff: true, active: true, level: "owner", perms };
  }
  const level = levelOf(doc);
  const perms = {};
  PERM_DEFS.forEach((d) => {
    const custom = doc.perms && typeof doc.perms[d.key] === "boolean" ? doc.perms[d.key] : null;
    perms[d.key] = custom != null ? custom : LEVELS[level].perms.includes(d.key);
  });
  return { isOwner: false, isStaff: true, active: doc.active !== false, level, perms };
}

export const canDo = (acc, key) => !!acc && (acc.isOwner || (acc.active !== false && acc.perms[key] === true));

/* التابات المسموحة لطاقم معين */
export function adminTabsFor(acc) {
  return ADMIN_TABS.filter((t) => (!t.owner || (acc && acc.isOwner)) && (!t.perm || canDo(acc, t.perm)));
}

/* بناء مستند مشرف للحفظ: المستوى + خريطة الصلاحيات النهائية (كل المفاتيح، true/false).
   الخريطة الكاملة هي اللي قواعد Firestore بتقراها، فبنحفظها محسوبة جاهزة. */
export function buildAdminDoc({ name, email, level, perms, addedBy, active }) {
  const lvl = LEVELS[level] ? level : "support";
  const resolved = {};
  PERM_DEFS.forEach((d) => {
    resolved[d.key] = perms && typeof perms[d.key] === "boolean" ? perms[d.key] : LEVELS[lvl].perms.includes(d.key);
  });
  return {
    name, email, level: lvl, perms: resolved,
    active: active !== false,
    ...(addedBy ? { addedBy } : {}),
  };
}

/* تحقق فورم مشرف: {error} أو {name, email, level} */
export function validateSupervisorInput(nameRaw, emailRaw, level) {
  const name = (nameRaw || "").trim();
  const email = (emailRaw || "").trim().toLowerCase();
  if (!name || !email || !email.includes("@")) return { error: "اكتب اسم المشرف وإيميله صح." };
  if (!LEVELS[level]) return { error: "اختار مستوى الصلاحية." };
  return { name, email, level };
}
