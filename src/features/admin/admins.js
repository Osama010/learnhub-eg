import { fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { esc } from "../../core/utils.js";
import { adminCache, adminLayout, adminLogAction, myAdminAccess } from "./shell.js";
import { alertDialog, confirmDialog, bailIfSignedOut, showToast  } from "../../shared/toast.js";
import { fmtTs } from "../../domain/format.js";
import { useCases } from "../../main/compose.js";
import { validateAdminPinChange } from "./admins.presenter.js";
import { LEVELS, LEVEL_KEYS, OWNER_ONLY, PERM_DEFS, buildAdminDoc, canDo, levelLabel, levelOf, validateSupervisorInput } from "../../domain/permissions.js";
import { openConfirmOverlay } from "../../shared/terms.js";

/* ---------- المشرفين وصلاحياتهم ----------
   الأدمن الأساسي: يضيف ويعدّل ويوقف ويحذف المشرفين ويحدد مستواهم وصلاحياتهم بالتفصيل
   ويغيّر الرقم السري لأي واحد فيهم. المشرف: يشوف القايمة قراءة فقط ويغيّر رقمه هو بس. */

function apcMsg(t, good) {
  const m = document.getElementById("apc-msg");
  if (m) { m.className = "msg " + (good ? "good" : "bad"); m.textContent = t; }
  if (t) showToast(t, good ? "good" : "bad");
}

export function adminAdmins() {
  if (bailIfSignedOut()) return; // رندر متأخر بعد الخروج يرجع للدخول
  const admins = adminCache.admins || [];
  const myEmail = ((fbUser && fbUser.email) || "").toLowerCase();
  const acc = myAdminAccess();
  const content = acc.isOwner
    ? T("admin.adminAdmins", { ADMIN_EMAIL, admins, esc, fmtTs, levelOf, levelLabel, myEmail })
    : T("admin.adminAdminsReadonly", { ADMIN_EMAIL, admins, esc, fmtTs, levelOf, levelLabel, myEmail });
  adminLayout(content, "admins");
  document.getElementById("apc-btn").onclick = () => adminChangePin(myEmail);
  if (!acc.isOwner) return;
  document.getElementById("an-open").onclick = () => adminSupervisorDialog(null);
  document.querySelectorAll("[data-admedit]").forEach((b) => b.onclick = () => adminSupervisorDialog(b.dataset.admedit));
  document.querySelectorAll("[data-admtoggle]").forEach((b) => b.onclick = () => adminToggleSupervisor(b.dataset.admtoggle));
  document.querySelectorAll("[data-admpin]").forEach((b) => b.onclick = () => adminSupervisorPinDialog(b.dataset.admpin));
  document.querySelectorAll("[data-admdel]").forEach((b) => b.onclick = () => adminDeleteAdmin(b.dataset.admdel));
}

/* نافذة إضافة/تعديل مشرف: الاسم والإيميل + كروت المستويات + مفاتيح الصلاحيات + قسم «للأدمن الأساسي فقط» المقفول */
function adminSupervisorDialog(email) {
  const editing = email ? (adminCache.admins || []).find((a) => a.id === email) : null;
  if (email && !editing) return;
  // حالة المفاتيح المعروضة: من المستند لو تعديل، وإلا افتراضيات مستوى «دعم»
  let curPerms = {};
  const applyLevel = (lvl) => { PERM_DEFS.forEach((d) => { curPerms[d.key] = LEVELS[lvl].perms.includes(d.key); }); };
  if (editing) {
    const lvl = levelOf(editing);
    applyLevel(lvl);
    PERM_DEFS.forEach((d) => { if (editing.perms && typeof editing.perms[d.key] === "boolean") curPerms[d.key] = editing.perms[d.key]; });
  } else applyLevel("support");
  const permOn = (k) => !!curPerms[k];
  const ov = openConfirmOverlay(T("admin.supervisorDialog", { LEVELS, LEVEL_KEYS, OWNER_ONLY, PERM_DEFS, editing, esc, levelOf, permOn }));
  // اختيار مستوى بيرجّع المفاتيح لافتراضياته (تقدر تعدّلها بعدها)، وبيظهّر حدود الكارت المختار
  const syncCards = () => {
    const sel = (ov.querySelector('input[name="sv-level"]:checked') || {}).value;
    ov.querySelectorAll(".sv-level").forEach((c) => { c.style.border = c.dataset.level === sel ? "2px solid var(--primary)" : ""; });
    const isOwnerSel = sel === "owner";
    const w = ov.querySelector("#sv-ownerwarn"); if (w) w.style.display = isOwnerSel ? "" : "none";
    const lt = ov.querySelector("#sv-locked-title"); if (lt) lt.textContent = isOwnerSel ? "🔓 للمستوى «أساسي» — الأقسام دي بتتفتحله كلها" : "🔒 للأدمن الأساسي فقط (مش بتتاح لأي مشرف)";
    const lk = ov.querySelector("#sv-locked"); if (lk) lk.style.opacity = isOwnerSel ? "1" : ".75";
  };
  ov.querySelectorAll('input[name="sv-level"]').forEach((r) => r.onchange = () => {
    applyLevel(r.value);
    ov.querySelectorAll(".sv-perm").forEach((c) => { c.checked = !!curPerms[c.dataset.perm]; });
    syncCards();
  });
  ov.querySelectorAll(".sv-perm").forEach((c) => c.onchange = () => { curPerms[c.dataset.perm] = c.checked; });
  syncCards();
  ov.querySelector("#sv-cancel").onclick = () => ov.remove();
  ov.querySelector("#sv-save").onclick = async () => {
    const m = ov.querySelector("#sv-msg");
    const level = (ov.querySelector('input[name="sv-level"]:checked') || {}).value || "support";
    const inp = validateSupervisorInput(ov.querySelector("#sv-name").value, editing ? editing.id : ov.querySelector("#sv-email").value, level);
    if (inp.error) { m.className = "msg bad"; m.textContent = inp.error; return; }
    if (!editing && (adminCache.admins || []).some((a) => a.id === inp.email)) { m.className = "msg bad"; m.textContent = "الإيميل ده مسجل مشرف أصلاً."; return; }
    // مستوى «أساسي» = تحكم كامل: تأكيد صريح برسالة توضح الخطر قبل الحفظ
    if (inp.level === "owner" && !await confirmDialog(`منح «${inp.name}» (${inp.email}) صلاحية أدمن أساسي؟ هيكون عنده كل صلاحياتك: يضيف ويحذف مشرفين، يغيّر إعدادات المنصة والمدفوعات، ويحذف مدرسين نهائيًا. تقدر توقفه أو تحذفه في أي وقت — حسابك الأساسي محمي وميتحذفش أبدًا.`)) return;
    const btn = ov.querySelector("#sv-save");
    btn.disabled = true;
    m.className = "msg"; m.textContent = "بنحفظ...";
    try {
      const doc = buildAdminDoc({ name: inp.name, email: inp.email, level: inp.level, perms: curPerms, addedBy: (fbUser && fbUser.email) || "", active: editing ? editing.active !== false : true });
      if (editing) {
        await useCases.updateAdmin(editing.id, { name: doc.name, level: doc.level, perms: doc.perms, active: doc.active });
        adminLogAction("تعديل صلاحيات مشرف", "admin", editing.id, doc.name, `المستوى: ${levelLabel(doc.level)}`);
      } else {
        await useCases.createAdmin(inp.email, doc);
        adminLogAction("إضافة مشرف", "admin", inp.email, doc.name, `المستوى: ${levelLabel(doc.level)}`);
      }
      ov.remove();
      showToast(editing ? "اتحفظت صلاحيات " + doc.name + " ✅" : "اتضاف المشرف " + doc.name + " ✅ — أول ما يدخل هيختار رقمه السري بنفسه", "good");
      const idx = (adminCache.admins || []).findIndex((a) => a.id === inp.email);
      if (idx >= 0) adminCache.admins[idx] = { ...adminCache.admins[idx], ...doc };
      else adminCache.admins.push({ id: inp.email, ...doc, addedAt: null });
      adminAdmins();
    } catch (e) {
      btn.disabled = false;
      m.className = "msg bad"; m.textContent = "حصلت مشكلة: " + (e.message || e);
    }
  };
}

/* إيقاف مشرف مؤقتًا أو رجوعه: الموقوف بيتحول لشاشة «اتوقف حسابك» والقواعد بتقفل بياناته */
async function adminToggleSupervisor(email) {
  const a = (adminCache.admins || []).find((x) => x.id === email);
  if (!a) return;
  const off = a.active === false;
  if (!off && !await confirmDialog(`إيقاف المشرف "${a.name || email}" مؤقتًا؟ مش هيقدر يدخل اللوحة ولا يشوف أي بيانات لحد ما ترجّعه.`)) return;
  try {
    await useCases.updateAdmin(email, { active: off });
    adminLogAction(off ? "إلغاء إيقاف مشرف" : "إيقاف مشرف", "admin", email, a.name || "", "");
    a.active = off;
    showToast(off ? `رجع ${a.name || email} للوحة ✅` : `اتوقف ${a.name || email} مؤقتًا.`, "good");
    adminAdmins();
  } catch (e) { await alertDialog("حصلت مشكلة: " + (e.message || e)); }
}

/* نافذة تغيير الرقم السري لأي مشرف (للأدمن الأساسي) */
function adminSupervisorPinDialog(email) {
  const sv = (adminCache.admins || []).find((a) => a.id === email);
  if (!sv) return;
  const ov = openConfirmOverlay(T("admin.supervisorPinDialog", { esc, sv }));
  ov.querySelector("#svp-cancel").onclick = () => ov.remove();
  ov.querySelector("#svp-save").onclick = async () => {
    const m = ov.querySelector("#svp-msg");
    const p1 = ov.querySelector("#svp-pin1").value.trim();
    const p2 = ov.querySelector("#svp-pin2").value.trim();
    const pinErr = validateAdminPinChange(p1, p2);
    if (pinErr) { m.className = "msg bad"; m.textContent = pinErr; return; }
    const btn = ov.querySelector("#svp-save");
    btn.disabled = true;
    try {
      await useCases.changeAdminPin(email, p1);
      adminLogAction("تغيير رقم سري لمشرف", "admin", email, sv.name || "", "");
      ov.remove();
      showToast("اتغيّر الرقم السري لـ " + (sv.name || email) + " ✅ ابعتهوله بطريقة آمنة.", "good");
      adminAdmins();
    } catch (e) {
      btn.disabled = false;
      m.className = "msg bad"; m.textContent = "حصلت مشكلة: " + (e.message || e);
    }
  };
}

async function adminDeleteAdmin(email) {
  if (email === ADMIN_EMAIL) return;
  const a = (adminCache.admins || []).find((x) => x.id === email);
  if (!await confirmDialog(`متأكد إنك عايز تحذف المشرف ${(a && a.name) || email}؟ مش هيقدر يدخل اللوحة تاني.`)) return;
  try {
    await useCases.removeAdmin(email);
    adminLogAction("حذف مشرف", "admin", email, (a && a.name) || "", "");
    adminCache.admins = (adminCache.admins || []).filter((x) => x.id !== email);
    adminAdmins();
  } catch (e) {
    await alertDialog("حصلت مشكلة: " + (e.message || e));
  }
}

/* تغيير الرقم السري للمشرف الحالي نفسه (من كارت «رقمك السري») */
async function adminChangePin(myEmail) {
  const p1 = document.getElementById("apc-pin1").value.trim();
  const p2 = document.getElementById("apc-pin2").value.trim();
  const pinErr = validateAdminPinChange(p1, p2);
  if (pinErr) return apcMsg(pinErr);
  const btn = document.getElementById("apc-btn");
  btn.disabled = true;
  try {
    await useCases.changeAdminPin(myEmail, p1);
    document.getElementById("apc-pin1").value = "";
    document.getElementById("apc-pin2").value = "";
    apcMsg("اتغيّر الرقم السري. هتستخدمه من أول مرة دخول جاية.", true);
  } catch (e) {
    apcMsg("حصلت مشكلة: " + (e.message || e));
  }
  btn.disabled = false;
}
