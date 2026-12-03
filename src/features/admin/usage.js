import { fbUser } from "../../core/session.js";
import { T } from "../../core/templates.js";
import { esc } from "../../core/utils.js";
import { renderLogin } from "../auth/login.js";
import { adminCache, adminLayout } from "./shell.js";
import { bailIfSignedOut } from "../../shared/toast.js";
import { FREE_DAILY_READS, estimateDailyReads, meterToday, meterTop, usageLevel, usageMessage } from "../../domain/usage.js";

/* ---------- شاشة استهلاك فايربيس (#/admin/usage): تقدير استهلاك المنصة + عداد عمليات الجهاز ----------
   لصاحب المنصة بس (التاب مخفي عن المشرفين والراوت محمي في shell.js).
   صفر قراءات إضافية: التقدير من عدد الطلاب (محمّل أصلاً في adminCache)، والعداد من localStorage. */
export function renderAdminUsage() {
  if (bailIfSignedOut()) return;
  if (!fbUser) return renderLogin();
  const studentsCount = (adminCache.students || []).length;
  const est = estimateDailyReads(studentsCount);
  const st = usageLevel(est, FREE_DAILY_READS);
  const msg = usageMessage(st);
  let rec = { day: "", total: 0, calls: {} };
  try { rec = meterToday(localStorage); } catch (_) {}
  const meterRows = meterTop(rec, 10).map(([name, count]) => `<tr><td class="ltr" style="text-align:right;">${esc(name)}</td><td>${count}</td></tr>`).join("");
  const content = T("admin.renderUsage", { esc, est: est.toLocaleString("en"), studentsCount, meterRows, meterTotal: rec.total || 0, msg, st, barCls: "" });
  adminLayout(content, "usage");
}
