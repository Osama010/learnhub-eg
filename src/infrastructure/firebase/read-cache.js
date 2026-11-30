/* كاش قراءة قصير (٤٥ ثانية) لـ get() على الاستعلامات والمستندات: التنقل بين شاشات الطالب/المدرس
   كان بيقرا نفس الداتا (حوالي ٢٨ مستند في ٩-١٣ استعلام) في كل شاشة. أي كتابة من الجهاز ده
   بتمسح الكاش كله، فالمستخدم دايمًا يشوف تعديلاته. الـ collections المتغيّرة بسرعة مستثناة. */
const TTL = 45000;
const SKIP = /"segments":\["(liveClasses|broadcasts|userState|quizBoard)"|\|d:(liveClasses|broadcasts|userState|quizBoard)\//;
export function installReadCache(F) {
  if (!F || !F.Query || !F.DocumentReference || F.__readCache) return;
  F.__readCache = true;
  const store = new Map();
  const stats = F.__readStats = { hit: 0, miss: 0 };
  const clear = () => store.clear();
  const uid = () => { try { const u = firebase.auth().currentUser; return u ? u.uid : "-"; } catch (_) { return "-"; } };
  const keyOf = (x, isDoc) => {
    try {
      if (isDoc) return uid() + "|d:" + x.path;
      const q = x._delegate && x._delegate._query;
      if (!q) return null;
      return uid() + "|q:" + JSON.stringify(q, (kk, v) => (typeof v === "function" ? undefined : v));
    } catch (_) { return null; }
  };
  const wrapGet = (proto, isDoc) => {
    const orig = proto.get;
    proto.get = function (...args) {
      const opts = args[0];
      const k = (opts && opts.source) ? null : keyOf(this, isDoc);
      if (!k || SKIP.test(k)) return orig.apply(this, args);
      const hit = store.get(k);
      if (hit && Date.now() - hit.t < TTL) { stats.hit++; return hit.p; }
      stats.miss++;
      const p = orig.apply(this, args);
      store.set(k, { t: Date.now(), p });
      p.catch(() => { if (store.get(k) && store.get(k).p === p) store.delete(k); });
      return p;
    };
  };
  wrapGet(F.Query.prototype, false);
  wrapGet(F.DocumentReference.prototype, true);
  const wrapWrite = (proto, names) => names.forEach((n) => {
    const orig = proto && proto[n]; if (typeof orig !== "function") return;
    proto[n] = function (...a) { clear(); const r = orig.apply(this, a); try { if (r && r.then) r.then(clear, clear); } catch (_) {} return r; };
  });
  wrapWrite(F.DocumentReference.prototype, ["set", "update", "delete"]);
  wrapWrite(F.CollectionReference && F.CollectionReference.prototype, ["add"]);
  wrapWrite(F.WriteBatch && F.WriteBatch.prototype, ["commit"]);
  const fs = F.Firestore && F.Firestore.prototype;
  wrapWrite(fs, ["runTransaction"]);
}
