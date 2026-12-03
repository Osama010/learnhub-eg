
import { openLoginModal } from "../auth/login.js";
import { supportWhatsAppUrl, waDirect } from "../../shared/site-config.js";
import { pwaCanPrompt, pwaIsIOS, pwaIsStandalone, pwaPrompt } from "../../shared/pwa.js";
import { setupChatbot } from "./chatbot.js";
import { T } from "../../core/templates.js";
import { app, esc } from "../../core/utils.js";
import { aboutGet, aboutPhotoHtml, aboutRich, loadAboutSettings, loadFooterSettings } from "../about/about.js";
import { loadStatsSettings, statsGet, t4kObserveReveal } from "./stats.js";
import { closing } from "../../shared/common.js";
import { themeCycle, themeIcon } from "../../shared/theme.js";
import { LANDING_FEATURES, readMoreLabel, splitParas, splitSkills } from "./landing.presenter.js";
import { LOGO_FULL_SVG } from "../../shared/topbar.js";
import { answerPuzzle, newPuzzleRun, pickPuzzles, puzzleCurrent, puzzleDone, timeGreeting } from "../../domain/puzzles.js";

/* ---------- صفحة الهبوط (الرابط الرئيسي لو مفيش جلسة) ---------- */
export async function renderLanding() {
  app.innerHTML = T("app.renderLanding");
  await Promise.all([loadAboutSettings(), loadFooterSettings(), loadStatsSettings()]);
  const a = aboutGet(), st = statsGet();
  const greeting = timeGreeting(new Date().getHours());
  app.innerHTML = T("app.renderLanding_2", { LOGO_FULL_SVG, a, aboutPhotoHtml, closing, esc, greeting, st, themeIcon, waUrl: safeWa() });
  setupWho();
  setupPuzzles();
  document.querySelectorAll("[data-themebtn]").forEach((b) => b.onclick = () => themeCycle());
  document.querySelectorAll("[data-goto]").forEach((el) => el.onclick = (ev) => {
    ev.preventDefault();
    const t = document.getElementById(el.dataset.goto);
    if (t && t.scrollIntoView) t.scrollIntoView({ behavior: "smooth", block: "start" });
    closeMobileMenu();
  });
  setupMobileMenu();
  const more = document.getElementById("lp-more");
  if (more) more.onclick = () => {
    const l = document.getElementById("lp-long");
    const open = l.style.display === "none";
    l.style.display = open ? "block" : "none";
    more.textContent = readMoreLabel(open);
  };
  setupLoginMenu();
  try { document.querySelectorAll("[data-wa]").forEach((a) => a.addEventListener("click", (ev) => waDirect(ev))); } catch (_) {}
  setupInstall();
  setupChatbot();
  window.scrollTo(0, 0);
  t4kObserveReveal(app);
}

/* ---------- «قولنا أنت مين؟»: كارت بيحدّد الزائر ويرشّحله أقرب خطوة ---------- */
const WHO_REVEALS = {
  s: ["🎓 تمام يا بطل! سجّل حسابك في دقيقة وهنشوفك يومك الدراسي بجد", "ابدأ كطالب", "student/"],
  p: ["👨‍👩‍👦 أهلاً بيك! لو المدرس بعّتلك لينك البوابة وكود الدخول على واتساب، ادخل عليها برقمك والكود وهتلاقي تقرير ابنك الكامل محدّث", "بوابة ولي الأمر", "#/ahal"],
  b: ["👀 اتفضّل! جرّب ألغاز اليوم تحت من غير تسجيل، وكمّل جولتك في الصفحة", "جرّب ألغاز اليوم", "#lnc-puzzles"],
};
function setupWho() {
  const grid = document.getElementById("lnc-who"), reveal = document.getElementById("lnc-whoreveal");
  if (!grid || !reveal) return;
  grid.querySelectorAll(".lnc-who").forEach((card) => {
    card.onclick = () => {
      grid.querySelectorAll(".lnc-who").forEach((c) => c.classList.remove("sel"));
      card.classList.add("sel");
      const [txt, cta, href] = WHO_REVEALS[card.dataset.who] || WHO_REVEALS.b;
      reveal.style.display = "";
      reveal.innerHTML = esc(txt) + ' <a href="' + href + '">' + esc(cta) + " 👇</a>";
      if (href.startsWith("#lnc")) reveal.querySelector("a").onclick = (ev) => { ev.preventDefault(); const t = document.getElementById("lnc-puzzles"); if (t) t.scrollIntoView({ behavior: "smooth" }); };
    };
  });
}

/* ---------- ألغاز اليوم: 3 ألغاز ورا بعض من غير تسجيل ---------- */
function setupPuzzles() {
  const root = document.getElementById("pz-root");
  if (!root) return;
  let run = newPuzzleRun(pickPuzzles(3));
  const render = (lastVerdict) => {
    if (puzzleDone(run)) {
      root.innerHTML = '<div class="pz-win"><span class="pz-clap">👏</span><span class="pz-clap">👏</span><h3>بطل! حليت التلاتة 🎉</h3><p>ده جزء من اللي بيستناك جوه: نقاط حقيقية وأوسمة ولوحة شرف على كل تقدّم.</p><a class="lnc-btn" href="student/">سجّل عشان تكسب نقاط حقيقية 🏅</a></div>';
      return;
    }
    const p = puzzleCurrent(run);
    const dots = run.list.map((_, i) => '<i class="' + (i < run.i ? "on" : "") + '"></i>').join("");
    const opts = p.o.map((o, i) => {
      const cls = run.wrong.includes(i) ? " dim" : "";
      return '<button type="button" class="pz-o' + cls + '" data-pz="' + i + '">' + esc(String(o)) + "</button>";
    }).join("");
    const msg = lastVerdict === "no"
      ? '<div class="pz-msg no">مش دي… جرّب تاني، إنت قربت 💪</div>'
      : '<div class="pz-msg hint">دوس على إجابة وشوف نتيجتك فوراً… وصح تفتحلك اللغز اللي بعده 👆</div>';
    root.innerHTML = '<div class="pz-dots">' + dots + '</div><div class="pz"><span class="pz-tag">لغز ' + (run.i + 1) + " من " + run.list.length + '</span><div class="pz-q">' + esc(p.q) + '</div><div class="pz-opts">' + opts + "</div>" + msg + "</div>";
    root.querySelectorAll("[data-pz]").forEach((b) => {
      b.onclick = () => {
        const choice = Number(b.dataset.pz);
        const p2 = puzzleCurrent(run);
        if (!p2) return;
        const r = answerPuzzle(run, choice);
        if (r.verdict === "ok" || r.verdict === "win") {
          // فرحة صغيرة قبل الانتقال للغز اللي بعده / كارت الفوز
          b.classList.add("ok");
          const msgEl = root.querySelector(".pz-msg");
          if (msgEl) { msgEl.className = "pz-msg"; msgEl.textContent = "صح عليك! 🎉 " + (p2.f || ""); }
          run = r.run;
          setTimeout(() => render(), 900);
        } else if (r.verdict === "no") {
          b.classList.add("no");
          run = r.run;
          setTimeout(() => render("no"), 420);
        }
      };
    });
  };
  render();
}

/* ---------- قايمة البرجر في الموبايل: نفس لينكات الهيدر اللي بتتخبّى ---------- */
function closeMobileMenu() {
  const m = document.getElementById("lp-mmenu"), b = document.getElementById("lp-burger");
  if (m) m.classList.remove("open");
  if (b) b.setAttribute("aria-expanded", "false");
}
function setupMobileMenu() {
  try {
    const b = document.getElementById("lp-burger"), m = document.getElementById("lp-mmenu");
    if (!b || !m) return;
    b.onclick = (ev) => {
      ev.stopPropagation();
      const open = !m.classList.contains("open");
      m.classList.toggle("open", open);
      b.setAttribute("aria-expanded", open ? "true" : "false");
    };
    document.addEventListener("click", (ev) => {
      if (!m.classList.contains("open")) return;
      if (ev.target.closest && (ev.target.closest("#lp-mmenu") || ev.target.closest("#lp-burger"))) return;
      closeMobileMenu();
    });
  } catch (_) {}
}

/* ---------- الفيديو التعريفي ----------
   بيتحمّل عند الضغط بس (preload=none): صفحة الهبوط بتفتح خفيفة من غير 1.5 ميجا فيديو،
   وأول ضغطة على الفيديو بتشغّله بالصوت (إيماءة مستخدم فالمتصفح بيسمح). زرار الصوت بيكتم/يشغّل.
   لو ملف الفيديو مش موجود بيظهر مكانه كارت بسيط. */
export function setupIntroVideo() {
  const box = document.getElementById("lp-video"), v = document.getElementById("lp-vid");
  if (!box || !v) return;
  const btn = document.getElementById("lp-snd"), hint = document.getElementById("lp-vhint");
  const ico = document.getElementById("lp-sndico"), txt = document.getElementById("lp-sndtxt");
  const paint = () => {
    const on = !v.muted;
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    ico.textContent = on ? "🔊" : "🔇";
    txt.textContent = on ? "كتم الصوت" : "تشغيل الصوت";
    box.classList.toggle("sound-on", on);
    if (!v.paused && hint) hint.style.display = "none";
  };
  const startPlay = (withSound) => {
    try {
      v.muted = !withSound; v.volume = 1;
      const p = v.play();
      if (p && p.then) p.then(paint).catch(() => { v.muted = true; paint(); v.play().catch(() => {}); });
      else paint();
    } catch (_) { paint(); }
  };
  const fallback = () => { box.classList.add("no-video"); };
  const src = v.querySelector("source");
  if (src) src.addEventListener("error", fallback);
  v.addEventListener("error", fallback);
  btn.onclick = (ev) => {
    ev.stopPropagation();
    if (v.paused) { startPlay(true); return; }
    if (v.muted) { v.muted = false; v.volume = 1; } else v.muted = true;
    paint();
  };
  v.onclick = () => { if (v.paused) startPlay(true); else { v.pause(); if (hint) hint.style.display = ""; } };
  v.addEventListener("volumechange", paint);
  v.addEventListener("play", paint);
  paint();
}

/* ---------- قايمة "دخول" في الهيدر: طالب أو مدرس ----------
   لو الجافاسكريبت وقع لأي سبب، الزرار نفسه لسه لينك عادي لصفحة الدخول. */
export function setupLoginMenu() {
  try {
    document.querySelectorAll("[data-login]").forEach((a) => a.addEventListener("click", (ev) => {
      ev.preventDefault();
      const dd = document.querySelector(".lp-dd");
      if (dd) dd.classList.remove("open");
      openLoginModal(a.dataset.login);
    }));
    const btn = document.getElementById("lp-login");
    const dd = btn && btn.closest(".lp-dd");
    if (!btn || !dd) return;
    const set = (open) => { dd.classList.toggle("open", open); btn.setAttribute("aria-expanded", open ? "true" : "false"); };
    btn.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); set(!dd.classList.contains("open")); };
    const closeIf = (ev) => {
      if (!document.body.contains(dd)) { document.removeEventListener("click", closeIf); document.removeEventListener("keydown", onKey); return; }
      if (!dd.contains(ev.target)) set(false);
    };
    const onKey = (ev) => { if (ev.key === "Escape") set(false); };
    document.addEventListener("click", closeIf);
    document.addEventListener("keydown", onKey);
  } catch (e) { console.warn("قايمة الدخول مش شغالة", e); }
}

function safeWa() { try { return supportWhatsAppUrl(); } catch (_) { return ""; } }

/* ---------- زرار تثبيت المنصة على الموبايل ----------
   أندرويد/كروم: بيفتح نافذة التثبيت الأصلية. آيفون ومتصفحات تانية: بنظهر خطوات بسيطة. لو المنصة مثبتة بالفعل الزرار بيختفي. */
export function setupInstall() {
  try {
    const btn = document.getElementById("lp-install");
    if (!btn) return;
    if (pwaIsStandalone()) { const box = btn.closest(".lp-install"); if (box) box.style.display = "none"; return; }
    btn.onclick = async () => {
      try {
        if (pwaCanPrompt()) { await pwaPrompt(); return; }
        const steps = pwaIsIOS()
          ? "افتح الموقع في Safari، اضغط زرار المشاركة (المربع اللي فيه سهم لفوق)، ثم اختار «إضافة إلى الشاشة الرئيسية»."
          : "من قايمة المتصفح (النقط التلاتة ⋮) اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».";
        const ov = document.createElement("div");
        ov.className = "overlay lgm";
        ov.innerHTML = '<div class="card lgm-card"><button type="button" class="lgm-x" aria-label="إغلاق">✕</button><div class="lgm-title">📲 تثبيت المنصة</div><p style="line-height:1.9;margin:0;">' + steps + '</p></div>';
        ov.onclick = (e) => { if (e.target === ov || e.target.classList.contains("lgm-x")) ov.remove(); };
        document.body.appendChild(ov);
      } catch (e) { console.warn("التثبيت مش متاح", e); }
    };
  } catch (e) { console.warn("زرار التثبيت مش شغال", e); }
}

/* ---------- تابات "ابدأ مع المستر": طالب / مدرس ---------- */
export function setupStartTabs() {
  try {
    const tabs = Array.from(document.querySelectorAll(".mg-tab"));
    const show = (k) => {
      tabs.forEach((b) => { const on = b.dataset.st === k; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
      document.querySelectorAll(".mg-panel").forEach((p) => p.classList.toggle("on", p.dataset.sp === k));
    };
    tabs.forEach((b) => b.addEventListener("click", () => show(b.dataset.st)));
  } catch (e) { console.warn("تابات البداية مش شغالة", e); }
}
