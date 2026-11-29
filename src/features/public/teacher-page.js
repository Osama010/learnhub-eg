import { app, esc } from "../../core/utils.js";
import { publicPageModel } from "../../domain/teacher-page.js";
import { listApprovedReviews, getTeacherPublic } from "../../main/data.js";
import { reviewSummary, starsText } from "../../domain/reviews.js";
import { closing } from "../../shared/common.js";
import { themeCycle, themeIcon } from "../../shared/theme.js";
import { LOGO_FULL_SVG } from "../../shared/topbar.js";

/* ---------- صفحة المدرس العامة (#/t/ID) ولينك الدعوة (#/join/ID) ---------- مفتوحة من غير تسجيل دخول. */
/* صفحة "مش متاحة": نفس هوية باقي المنصة (لوجو + زرار الوضع) وطريق رجوع واضح، بدل كارت عاري في نص الشاشة */
function unavailableHtml() {
  return '<div class="loginwrap">'
    + '<button type="button" class="themebtn u-posifixed-top14px-left14px-zind60" data-themebtn title="الوضع: تلقائي ← نهاري ← ليلي">' + themeIcon() + '</button>'
    + '<div class="hero">' + LOGO_FULL_SVG + '</div>'
    + '<div class="card center u-mw520px-m14pxauto0"><h2>الصفحة دي مش متاحة</h2><p class="muted">ممكن المدرس لسه ما فعّلهاش.</p>'
    + '<div class="btnrow u-justcenter-mt12px"><a class="btn" href="#/">الصفحة الرئيسية</a></div></div>'
    + closing() + '</div>';
}
function bindUnavailableTheme() {
  try { document.querySelectorAll("[data-themebtn]").forEach((b) => b.onclick = () => themeCycle()); } catch (_) {}
}
export function pageHtml(m) {
  const stat = (n, l) => '<div><b style="display:block;font-size:24px;color:var(--primary-dark);">' + n + '</b><span class="muted u-fs125px">' + l + "</span></div>";
  return '<div style="max-width:560px;margin:0 auto;padding:16px;">'
    + '<div class="card center u-p28px">' + (m.avatar ? '<img src="' + esc(m.avatar) + '" alt="" style="width:110px;height:110px;border-radius:50%;object-fit:cover;border:3px solid var(--primary-soft);">' : '<div style="width:110px;height:110px;border-radius:50%;background:var(--primary);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:44px;font-weight:800;">' + esc((m.name || "؟").trim().charAt(0)) + "</div>")
    + '<h1 style="font-size:24px;margin:10px 0 2px;">' + esc(m.name) + "</h1>"
    + '<div class="muted">' + esc(m.subject) + (m.stages.length ? " · " + esc(m.stages.join("، ")) : "") + "</div>"
    + (m.bio ? '<p style="margin:12px 0 0;line-height:1.8;">' + esc(m.bio) + "</p>" : "") + "</div>"
    + '<div class="card" style="display:grid;grid-template-columns:repeat(3,1fr);text-align:center;gap:8px;">' + stat(m.stats.students, "طالب") + stat(m.stats.lessons, "درس") + stat(m.stats.quizzes, "كويز") + "</div>"
    + '<div class="card center"><a class="btn" href="#/join/' + encodeURIComponent(m.id) + '">سجّل عند ' + esc(m.name) + '</a><div class="muted u-fs125px" style="margin-top:8px;">عندك حساب؟ <a href="#/login">دخول</a></div></div>'
    + "</div>";
}
export function reviewsHtml(list) {
  const sm = reviewSummary(list);
  if (!sm.count) return "";
  return '<div class="card"><h2 class="u-fs18px-mt0">⭐ تقييمات الطلاب</h2><div style="font-size:22px;color:#f59e0b;direction:ltr;text-align:right;">' + starsText(sm.avg) + ' <span class="muted u-fs125px" style="direction:rtl;">' + sm.avg + " من 5 · " + sm.count + " تقييم</span></div>"
    + list.filter((r) => r.text).slice(0, 10).map((r) => '<div style="border-top:1px solid var(--line);padding:8px 0;"><b>' + esc(r.studentName || "طالب") + '</b> <span style="color:#f59e0b;">' + starsText(r.stars) + "</span><div>" + esc(r.text) + "</div></div>").join("") + "</div>";
}
export async function renderTeacherPage(id) {
  app.innerHTML = '<div class="spin">بنحمّل الصفحة...</div>';
  try {
    const m = publicPageModel(await getTeacherPublic(id));
    if (!m) { app.innerHTML = unavailableHtml(); bindUnavailableTheme(); return; }
    app.innerHTML = pageHtml(m) + '<div id="tp-reviews"></div>' + closing();
    listApprovedReviews(id).then((l) => { const h = document.getElementById("tp-reviews"); if (h) h.innerHTML = reviewsHtml(l); }).catch(() => {});
    try { document.title = m.name + " | المستر"; } catch (_) {}
  } catch (e) { app.innerHTML = '<div class="loginwrap"><div class="card center u-mw520px-m60pxauto"><p class="msg bad">معرفتش أفتح الصفحة. جرّب تاني.</p><div class="btnrow u-justcenter-mt12px"><a class="btn ghost" href="#/">الصفحة الرئيسية</a></div></div>' + closing() + '</div>'; }
  window.scrollTo(0, 0);
}
/** لينك الدعوة: بيختار المدرس مسبقًا في التسجيل (نفس آلية كارت المدرس في الهبوط). */
export function renderJoin(id, go) {
  try { localStorage.setItem("t4kPreTeacher", String(id)); } catch (_) {}
  go("#/register");
}
