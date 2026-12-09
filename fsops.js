// Firestore-এর বহু-ধাপের কাজ। F ও db প্যারামিটার হিসেবে আসে, তাই নকল Firestore দিয়ে পরীক্ষা করা যায়।
//
// সদস্য ও তার সব উপ-তালিকা মোছা — সেরা চেষ্টা (ক্লায়েন্ট থেকে একধাপে নিশ্চিত মোছা সম্ভব নয়):
//  ০) আইডি-গার্ড; সার্ভার থেকে সদস্য পড়ে (আর্কাইভ করা, নাম মেলে কিনা)। অফলাইনে এখানেই থামে, কিছু লেখা হয় না।
//  ১) updateDoc দিয়ে deleting চিহ্ন (নথি না থাকলে ব্যর্থ হয়, নতুন নথি/স্টাব তৈরি করে না)।
//  ২) প্রতিটি উপ-তালিকা সার্ভার থেকে পৃষ্ঠা-পৃষ্ঠা পড়ে ব্যাচে মোছা (প্রতি ব্যাচ ≤ ৪০০; সীমা ৫০০)।
//  ৩) পুরো ঝাড়ু আবার চালিয়ে যাচাই: কিছু পেলে আবার মোছা, ফাঁকা হলে তবেই এগোনো।
//  ৪) সদস্যের নথি মোছা; তারপর সার্ভার থেকে আবার পড়ে নিশ্চিত করা, নইলে "সম্পন্ন" নয়।
// প্রতিটি অপেক্ষার টাইমআউট আছে। টাইমআউট হলে এই চেষ্টা বাতিল হয় এবং আর কোনো নতুন লেখা ছোড়ে না
// (SDK-র জমা পুরোনো লেখা পরে প্রয়োগ হতে পারে; সব লেখা ইডেম্পোটেন্ট ও ক্রম-নিরপেক্ষ, তাই ক্ষতি নেই)।
export const SUBS = ["medicines", "readings", "visits", "visitImages", "vaccines", "periods"];
const BIG = new Set(["visitImages"]); // প্রতি নথি ≈ ৮০০ KB পর্যন্ত, তাই ছোট পৃষ্ঠা
const BATCH = 400;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const noop = () => {};
const inflight = new Map();

const fail = (code, msg) => { const e = new Error(msg); e.code = code; if (code === "incomplete") e.incomplete = true; return e; };

export async function purgeMemberDocs(F, db, id, opts = {}) {
  const { subs = SUBS, maxPasses = 5, deadlineMs = 15000, pageSize = BATCH, bigPageSize = 10, maxPages = 500, expectName } = opts;
  if (typeof id !== "string" || !ID_RE.test(id)) throw fail("bad-id", "সদস্যের আইডি ঠিক নয়");
  if (inflight.has(id)) throw fail("busy", "মোছা এখনো চলছে");
  const attempt = { cancelled: false };
  inflight.set(id, attempt);
  const check = () => { if (attempt.cancelled) throw fail("cancelled", "এই চেষ্টা বাতিল হয়েছে"); };
  // check() ও fn()-এর ডাক একই সিঙ্ক্রোনাস অংশে: মাঝে বাতিল ঢুকতে পারে না।
  const step = async (fn) => {
    check();
    let p;
    try { p = Promise.resolve(fn()); } catch (e) { p = Promise.reject(e); }
    p.then(noop, noop); // টাইমআউটের পর দেরিতে reject হলেও unhandled নয়
    let t;
    const dl = new Promise((_, rej) => { t = setTimeout(() => { attempt.cancelled = true; rej(fail("timeout", "সময় শেষ")); }, deadlineMs); });
    try {
      const r = await Promise.race([p, dl]);
      check();
      return r;
    } catch (e) {
      if (e && e.code === "unavailable") throw fail("offline", "ইন্টারনেট নেই");
      throw e;
    } finally { clearTimeout(t); }
  };
  const subPath = (sub) => `members/${id}/${sub}/`;
  const memRef = () => F.doc(db, "members", id);
  const readMember = () => step(() => F.getDocFromServer(memRef()));
  const readPage = (sub, n) => step(() => F.getDocsFromServer(F.query(F.collection(db, "members", id, sub), F.limit(n))));

  async function sweep() {
    let found = 0, pages = 0;
    for (const sub of subs) {
      const size = BIG.has(sub) ? bigPageSize : pageSize;
      for (;;) {
        if (++pages > maxPages) throw fail("incomplete", "পৃষ্ঠা-সীমা ছাড়িয়ে গেছে");
        const snap = await readPage(sub, size);
        const docs = snap.docs;
        if (!docs.length) break;
        found += docs.length;
        const pre = subPath(sub);
        // ভুল সদস্যের নথি মোছা ঠেকানো: প্রতিটি পথ ঠিক members/{id}/{উপ-তালিকা}/{নথি} হতে হবে
        for (const d of docs) {
          const p = d.ref && d.ref.path;
          if (typeof p !== "string" || !p.startsWith(pre) || p.slice(pre.length).includes("/") || p.length === pre.length) throw fail("bad-path", "অপ্রত্যাশিত পথ");
        }
        for (let i = 0; i < docs.length; i += BATCH) {
          const b = F.writeBatch(db);
          for (const d of docs.slice(i, i + BATCH)) b.delete(d.ref);
          await step(() => b.commit());
        }
        if (docs.length < size) break;
      }
    }
    return found;
  }

  try {
    // ০) সার্ভার থেকে সদস্য
    const ms = await readMember();
    const exists = ms.exists();
    const data = exists ? ms.data() : null;
    if (exists) {
      if (data.archived !== true && data.deleting !== true) throw fail("not-archived", "সদস্য আর্কাইভে নেই");
      if (expectName != null && String(data.name || "").trim() !== String(expectName).trim()) throw fail("name-mismatch", "নাম মেলেনি");
    }
    // ১) চিহ্ন (নথি না থাকলে NOT_FOUND, তৈরি করে না)
    let memberHere = exists;
    if (exists && data.deleting !== true) {
      try { await step(() => F.updateDoc(memRef(), { deleting: true })); }
      catch (e) { if (e && e.code === "not-found") memberHere = false; else throw e; }
    }
    // ২–৩) ঝাড়ু যতক্ষণ কিছু পাওয়া যায়; একটি ফাঁকা ঝাড়ুই যাচাই
    let clean = false, passes = 0;
    while (passes < maxPasses && !clean) { passes++; clean = (await sweep()) === 0; }
    if (!clean) throw fail("incomplete", "সব উপ-তথ্য মোছা যায়নি");
    // ৪) সদস্য মোছা, তারপর সার্ভার থেকে নিশ্চিত
    if (memberHere) await step(() => F.deleteDoc(memRef()));
    const after = await readMember();
    if (after.exists()) throw fail("unconfirmed", "মোছা নিশ্চিত হয়নি");
    for (const sub of subs) {
      const s = await readPage(sub, 1);
      if (s.docs.length) throw fail("incomplete", "মোছার পরেও কিছু তথ্য পাওয়া গেছে");
    }
    return { passes, ok: true };
  } finally {
    attempt.cancelled = true;
    inflight.delete(id);
  }
}
