/* عداد عمليات فايربيس على الجهاز (localStorage بس — صفر قراءات/كتابات إضافية). أي فشل بيتسكت. */
import { meterBump, meterToday } from "../domain/usage.js";
const KEY = "t4kUsageMeter";
export function meterHit(name) {
  try {
    const rec = meterBump(meterToday(localStorage), name);
    localStorage.setItem(KEY, JSON.stringify(rec));
  } catch (_) {}
}
