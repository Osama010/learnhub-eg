/* ضغط الصورة في المتصفح قبل الرفع (توفير حصة Firebase المجانية): أقصى بُعد 1280px وجودة JPEG بتنزل لحد ما الحجم يدخل الحد. */
export const IMG_MAX_CHARS = 280000; // حجم نص base64 (~200KB صورة)
export async function compressImage(file, { max = 1280, limit = IMG_MAX_CHARS } = {}) {
  if (!file || !/^image\//.test(file.type || "")) throw new Error("الملف لازم يكون صورة.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("مقدرناش نفتح الصورة دي. جرّب صورة تانية.")); i.src = url; });
    let scale = Math.min(1, max / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    for (let attempt = 0; attempt < 6; attempt++) {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
      c.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.72, 0.6, 0.5]) {
        const d = c.toDataURL("image/jpeg", q);
        if (d.length <= limit) return d;
      }
      scale *= 0.75;
    }
    throw new Error("الصورة كبيرة قوي حتى بعد الضغط. صوّر من بعيد شوية أو بإضاءة أحسن.");
  } finally { URL.revokeObjectURL(url); }
}
