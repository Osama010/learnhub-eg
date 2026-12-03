/* هاش SHA-256 hex من نص (Web Crypto — من غير مكتبات). بيستخدمه فهرس بوابة ولي الأمر: المفتاح = هاش(رقم:كود). */
export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text == null ? "" : text)));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
