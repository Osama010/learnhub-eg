import { route } from "./router.js";
import { T } from "./templates.js";
import { app } from "./utils.js";
import { clearAdminPinSession } from "../features/auth/admin-pin.js";
import { loadAppSettings } from "../shared/terms.js";
import { authEventKind, roleFromRecords } from "../domain/role.js";
import { getAdmin, getStudent, getStudentAuthMap, getTeacher, onAuthChange, openSession, signOutUser } from "../main/data.js";

/* ---------- المصادقة والأدوار ----------
   الأدوار: admin (الأدمن - صاحب المنصة) | teacher (مدرس سجله الأدمن) | student (طالب)
   الطالب: يسجل بياناته من غير باسورد → المدرس يوافق → أول دخول بإيميله + رقمه السري
   ويختار باسورده بنفسه → بعدها دخول عادي إيميل + باسورد. */


/* بوابات الأدوار: كل فولدر (student/ teacher/ admin/) بيحدد T4K_PORTAL و T4K_BASE (مسار الجذر).
   في الجذر الاتنين فاضيين: صفحة الهبوط + دخول عام زي الأول. */
export const PORTAL = (typeof window !== "undefined" && window.T4K_PORTAL) || "";
export const BASE = (typeof window !== "undefined" && window.T4K_BASE) || "";
export const PORTAL_INFO = {
  student: { icon: "🎓", title: "بوابة الطلاب", sub: "سجّل دخولك لدروسك واختباراتك" },
  teacher: { icon: "📚", title: "بوابة المدرسين", sub: "سجّل دخولك لطلابك وتقاريرك" },
  admin: { icon: "🛠️", title: "لوحة الإدارة", sub: "دخول إدارة المنصة" },
};

export let fbUser = null;
export let fbReady = false;
export let fbRole = null;      // admin | teacher | student | null
export let fbProfile = null;   // بيانات المدرس أو الطالب

export function initFirebase() {
  openSession(FIREBASE_CONFIG);
  // مراقب الإقلاع: لو فضلنا على شاشة التحميل أكتر من 12 ثانية (نت ضعيف/قراءة معلّقة من فايربيز)،
  // نعرض رسالة وزرار إعادة بدل اللف اللانهائي. بيتعطّل أول ما الإقلاع يكمّل طبيعي.
  let settled = false;
  const watchdog = setTimeout(() => {
    if (settled || !document.querySelector || !document.querySelector(".spin")) return;
    app.innerHTML = T("app.renderBootRetry");
    const b = document.getElementById("boot-retry");
    if (b) b.onclick = () => location.reload();
  }, 12000);
  if (watchdog && watchdog.unref) watchdog.unref(); // Node tests: ماتمسكش الـ event loop
  let lastUid; // undefined = لسه مفيش إشعار اتستلم
  onAuthChange(async (u) => {
    const kind = authEventKind(lastUid, u ? u.uid : null);
    lastUid = u ? u.uid : null;
    fbReady = true;
    fbUser = u;
    // تجديد التوكن لنفس المستخدم (منها لما يرجع من تبويب تاني): ممنوع إعادة تقييم/رندر — كانت بتمسح الفورم المفتوح
    if (kind === "refresh") return;
    fbRole = null;
    fbProfile = null;
    if (u) { await Promise.all([resolveRole(u), loadAppSettings()]); }
    settled = true;
    route();
  });
}

export async function resolveRole(u) {
  try {
    const isBaseAdmin = u.email === ADMIN_EMAIL;
    let adminDoc = null, teacher = null, student = null, studentDocId = u.uid;
    if (!isBaseAdmin) {
      /* قراءات الدور متوازية بدل متسلسلة: أول ظهور للصفحة بيوفّر 2-3 رحلات شبكة كاملة على النت الضعيف.
         الأولوية لسه زي ما هي (أدمن > مدرس > طالب) لأن roleFromRecords بترتّبهم. */
      [adminDoc, teacher, student] = await Promise.all([
        getAdmin((u.email || "").toLowerCase()).catch(() => null),
        getTeacher(u.uid).catch(() => null),
        getStudent(u.uid).catch(() => null),
      ]);
      // طالب موبايل بحساب متدوّر (باسورد مؤقت جديد): الحساب الحالي مربوط بملفه الأصلي في studentAuth
      if (!adminDoc && !teacher && !student) {
        try {
          const map = await getStudentAuthMap(u.uid);
          if (map && map.sid && map.disabled !== true) { student = await getStudent(map.sid); studentDocId = map.sid; }
        } catch (_) {}
      }
    }
    const r = roleFromRecords({ uid: u.uid, isBaseAdmin, adminDoc, teacher, student, studentId: studentDocId });
    fbRole = r.role;
    if (r.profile) fbProfile = r.profile;
  } catch (e) {
    console.warn("فشل تحديد الدور", e);
    fbRole = "unknown";
  }
}

export function signOut() {
  clearAdminPinSession();
  // نفضّي الجلسة محلياً قبل ما نطلب الخروج من فايربيز: أي إعادة رندر متأخرة لصفحة
  // محمية (زي بوابة الأدمن) هتشوف إن مفيش جلسة فترجع لصفحة الدخول بهدوء، بدل ما
  // تضرب قراءة فايرستور وهي مش مسجلة فتظهر رسالة صلاحيات لحظة الخروج
  fbUser = null;
  fbRole = null;
  fbProfile = null;
  if (location.hash !== "#/login") location.hash = "#/login";
  signOutUser();
}

export function authErrAr(e) {
  const c = (e && e.code) || "";
  if (c.includes("user-not-found") || c.includes("wrong-password") || c.includes("invalid-credential")) return "الإيميل أو الباسورد غلط.";
  if (c.includes("email-already-in-use")) return "الإيميل ده متسجل قبل كده.";
  if (c.includes("invalid-email")) return "الإيميل مش مكتوب صح.";
  if (c.includes("weak-password")) return "الباسورد ضعيف، خليه 6 حروف أو أرقام على الأقل.";
  if (c.includes("too-many-requests")) return "محاولات كتير، استنى شوية وجرّب تاني.";
  if (c.includes("network")) return "مشكلة في النت، اتأكد من الاتصال وجرّب تاني.";
  return "حصلت مشكلة، جرّب تاني.";
}

export function set_fbRole(v) { return (fbRole = v); }

/** رقم ملف الطالب الثابت في Firestore: لطلبة الموبايل بعد تدوير الحساب بيكون مختلف عن uid الحساب الحالي.
    أي كتابة/قراءة مرتبطة بالطالب (محاولات، تقييمات، مشاهدات...) لازم تستخدمه عشان التاريخ ميفصلش مع التدوير. */
export function fbStudentId() { return (fbProfile && fbProfile.id) || (fbUser && fbUser.uid) || ""; }
