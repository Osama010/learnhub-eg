/* ملفات الواجب: صورة أو PDF. الطالب بيرفع، والمدرس والطالب بيعاينوا جوه الصفحة (من غير تحميل).
   الصورة في مستند homeworkImages، والـ PDF متقسّم على أجزاء في homeworkFileChunks (حد 2 ميجا). */
import { T } from "../core/templates.js";
import { esc } from "../core/utils.js";
import { getHomeworkFileChunk, getHomeworkImage } from "../main/data.js";
import { b64ToBytes } from "../domain/media.js";
import { HW_PDF_CHUNK_CHARS, HW_PDF_MAX_PARTS, validatePdfFile } from "../domain/homework.js";
import { compressImage } from "./image-compress.js";
import { loadPdfJs } from "./lesson-media.js";

const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " ميجا" : Math.max(1, Math.round(n / 1024)) + " ك.ب");

async function pdfToChunks(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = ""; const step = 0x8000;
  for (let i = 0; i < buf.length; i += step) bin += String.fromCharCode.apply(null, buf.subarray(i, i + step));
  const b64 = btoa(bin), out = [];
  for (let i = 0; i < b64.length; i += HW_PDF_CHUNK_CHARS) out.push(b64.slice(i, i + HW_PDF_CHUNK_CHARS));
  return { chunks: out, bytes: buf };
}

/** بيجهّز ملف الطالب: صورة (بتتضغط) أو PDF (بيتحقق منه ويتقسّم). بيرجع { kind, data } أو { kind, chunks, name, size, pages } أو يرمي رسالة عربي. */
export async function prepareHwFile(file) {
  if (!file) throw new Error("اختار ملف.");
  if (/^image\//.test(file.type || "")) return { kind: "image", data: await compressImage(file) };
  const head = new TextDecoder().decode(new Uint8Array(await file.slice(0, 5).arrayBuffer()));
  const bad = validatePdfFile({ name: file.name, type: file.type, size: file.size, head });
  if (bad) throw new Error(bad);
  const { chunks, bytes } = await pdfToChunks(file);
  if (chunks.length > HW_PDF_MAX_PARTS) throw new Error("الـ PDF كبير. أقصى حجم 2 ميجا.");
  let pages = 0;
  try {
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({ data: bytes.slice() }).promise; // بيرفض الملف التالف أو المحمي بباسورد
    pages = doc.numPages;
  } catch (e) { throw new Error(e && e.name === "PasswordException" ? "الـ PDF محمي بباسورد. شيل الحماية وارفعه تاني." : "مقدرناش نفتح الـ PDF ده. جرّب ملف تاني."); }
  return { kind: "pdf", chunks, name: file.name, size: file.size, pages };
}

export const hwFileSummary = (p) => p.kind === "pdf" ? `📄 ${esc(p.name)} · ${p.pages} صفحة · ${kb(p.size)}` : `🖼️ صورة بعد الضغط حوالي ${Math.round(p.data.length * 0.75 / 1024)} ك.ب`;

/** معاينة ملف تسليم جوه الصفحة. PDF بيترسم على canvas بـ pdf.js (من غير تنفيذ أي كود جوه الـ PDF ومن غير iframe). */
export async function mountHwFile(box, sub) {
  if (sub.fileDeleted) { box.innerHTML = T("app.hwFileGone"); return; }
  box.innerHTML = `<div class="spin">بنحمل الملف...</div>`;
  try {
    if (sub.fileKind === "pdf") {
      const n = sub.parts || 1;
      const parts = await Promise.all(Array.from({ length: n }, (_, i) => getHomeworkFileChunk(sub.id, i)));
      const bytes = b64ToBytes(parts.map((c) => { if (!c) throw new Error("الملف ناقص"); return c.data; }));
      const lib = await loadPdfJs();
      const pdf = await lib.getDocument({ data: bytes }).promise;
      box.innerHTML = `<div class="muted u-fs12px-m4px0">📄 ${esc(sub.fileName || "ملف.pdf")} · ${pdf.numPages} صفحة · ${kb(sub.fileSize || bytes.length)}</div><div class="hwpdf" style="display:flex;flex-direction:column;gap:10px;align-items:center"></div>`;
      const host = box.querySelector(".hwpdf");
      for (let k = 1; k <= pdf.numPages; k++) {
        const page = await pdf.getPage(k);
        const vp0 = page.getViewport({ scale: 1 });
        const w = Math.max(280, Math.min((box.clientWidth || 700) - 8, 900));
        const vp = page.getViewport({ scale: (w / vp0.width) * Math.min(window.devicePixelRatio || 1, 2) });
        const cv = document.createElement("canvas"); cv.width = vp.width; cv.height = vp.height;
        cv.style.cssText = "width:100%;max-width:" + w + "px;height:auto;border:1px solid var(--line);border-radius:8px;background:#fff";
        host.appendChild(cv);
        await page.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
      }
    } else {
      const im = await getHomeworkImage(sub.id);
      box.innerHTML = im && im.data ? `<img src="${im.data}" alt="الحل" style="max-width:100%;max-height:640px;object-fit:contain;border-radius:10px;border:1px solid var(--line)">` : `<p class="msg bad">الملف مش موجود.</p>`;
    }
  } catch (e) { box.innerHTML = `<p class="msg bad">مقدرناش نحمّل الملف: ${esc(e.message || e)}</p>`; }
}
