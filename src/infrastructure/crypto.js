/* تهشير الأرقام السرية (SHA-256) بـ Web Crypto. */
export async function sha256Hex(t) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* تهشير أقوى للأرقام السرية: ملح عشوائي لكل مستخدم + 50 ألف لفة SHA-256.
   الهاش القديم (sha256("إيميل:رقم")) كان بيتكسر offline في ثوانٍ لأنه 6 أرقام بس؛
   ده بيخلي التخمين أبطأ ~50 ألف مرة. الملح بيتخزن جنب الهاش (مش سر). */
const PIN_ITERATIONS = 50000;
export function newSaltHex() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}
/* باسورد مؤقت للطالب (6 أرقام عشوائية): المدرس بيولّده ويديّه للطالب، والطالب لازم يغيّره عند أول دخول. */
export function tempPassword6() {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return String(100000 + (b[0] % 900000));
}
export async function pinHashV2(pin, saltHex) {
  let data = new TextEncoder().encode(saltHex + ":" + pin);
  for (let i = 0; i < PIN_ITERATIONS; i++) data = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(data)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
