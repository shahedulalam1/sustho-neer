// সেভের ফলাফল ট্র্যাক: "সিঙ্ক হয়েছে" / "ফোনে জমা আছে (pending)" / "ব্যর্থ"।
// Firestore-এর লেখার promise অফলাইনে ঝুলে থাকে (সার্ভার না জানানো পর্যন্ত resolve হয় না), তাই ms সময়ের মধ্যে
// সাড়া না এলে লেখাটি pending ধরে ব্যবহারকারীকে এগোতে দেওয়া হয়, আর promise পেছনে চলতে থাকে।
//
// প্রতিটি submit()-এর নিজস্ব ফলাফল ও লেজার-এন্ট্রি আছে; সবার-জন্য-এক কোনো ফ্ল্যাগ নেই।
// লেজারে শুধু অমীমাংসিত এন্ট্রি (pending / late-failed / retrying) থাকে। কোনো এন্ট্রি নীরবে বাদ যায় না:
// বের হয় শুধু synced হলে, ব্যবহারকারী discard() করলে, বা পেজ রিলোড হলে (তখন মেমরি যায়, SDK-র জমা লেখা নয়)।
// স্বাস্থ্য-তথ্য এখানে শুধু মেমরিতে থাকে, কোথাও সংরক্ষণ করা হয় না।
const noop = () => {};
const userErr = (code, msg) => { const e = new Error(msg); e.userMsg = true; e.code = code; return e; };

export function createFeedback({ ms = 4000, maxEntries = 20, maxBytes = 3 * 1024 * 1024, setT = setTimeout, clearT = clearTimeout, onChange = noop, onSynced = noop, onLateFail = noop } = {}) {
  const entries = new Map(); // id -> entry (অমীমাংসিত + চলমান)
  const latestSeq = new Map(); // path -> সর্বশেষ seq (সফল/ব্যর্থ সবার)
  let seqCounter = 0, idCounter = 0;

  const snapshot = () => {
    let pending = 0, failed = 0, running = 0;
    for (const e of entries.values()) { if (e.state === "pending") pending++; else if (e.state === "late-failed") failed++; else running++; }
    return { pending, failed, running, unresolved: entries.size };
  };
  const changed = () => { try { onChange(snapshot(), [...entries.values()].map(view)); } catch (e) { /* UI ত্রুটি যেন লেজার না ভাঙে */ } };
  const view = (e) => ({ id: e.id, seq: e.seq, label: e.label, path: e.path, state: e.state, canRetry: canRetry(e), error: e.error, steps: e.steps.map((s) => ({ name: s.name, done: s.done })) });

  const latest = (e) => !e.path || latestSeq.get(e.path) === e.seq;
  const stepsOk = (e) => e.steps.filter((s) => !s.done).every((s) => s.idempotent !== false);
  const canRetry = (e) => e.state === "late-failed" && latest(e) && stepsOk(e);

  // ধাপগুলো পরপর চলে; সম্পন্ন ধাপ retry-তে আর চলে না।
  // ব্যর্থ ধাপের নাম ও সম্পন্ন ধাপগুলোর নাম ত্রুটির গায়ে বসে, যাতে "প্রথম অংশ সেভ হয়েছে, দ্বিতীয় হয়নি" আলাদা দেখানো যায়।
  const tag = (er, e, s) => {
    if (er && typeof er === "object") { try { er.failedStep = s.name; er.doneSteps = e.steps.filter((x) => x.done).map((x) => x.name); } catch (x) { /* frozen */ } }
  };
  const runSteps = (e) => {
    return (async () => {
      for (const s of e.steps) {
        if (s.done) continue;
        try { await s.run(); } catch (er) { tag(er, e, s); throw er; }
        s.done = true;
      }
    })();
  };

  function start(e, isRetry) {
    return new Promise((resolve, reject) => {
      let decided = false;
      const timer = setT(() => { decided = true; e.state = "pending"; changed(); resolve({ id: e.id, state: "pending" }); }, ms);
      let p;
      try { p = runSteps(e); } catch (er) { p = Promise.reject(er); }
      p.then(
        () => {
          if (!decided) { clearT(timer); entries.delete(e.id); changed(); resolve({ id: e.id, state: "synced" }); }
          else { entries.delete(e.id); changed(); try { onSynced(view(e)); } catch (x) { /* ignore */ } }
        },
        (err) => {
          e.error = err;
          if (!decided) {
            clearT(timer);
            if (isRetry) { e.state = "late-failed"; } else entries.delete(e.id); // প্রথমবার: ফর্ম খোলা, ড্রাফট একই; লেজারে নয়
            changed(); reject(err);
          } else {
            e.state = "late-failed"; changed(); try { onLateFail(view(e)); } catch (x) { /* ignore */ }
          }
        },
      );
    });
  }

  // run: ফাংশন, বা [{name, run, idempotent}] ধাপের তালিকা। path: যে নথিতে লেখা হচ্ছে। bytes: আনুমানিক আকার।
  function submit(label, run, { path = null, bytes = 0 } = {}) {
    let used = 0; for (const x of entries.values()) used += x.bytes;
    if (entries.size >= maxEntries) throw userErr("ledger-full", `সিঙ্ক বাকি আছে এমন ${maxEntries}টি পরিবর্তন জমেছে। ইন্টারনেট ঠিক হয়ে সিঙ্ক শেষ হলে আবার সেভ করুন।`);
    if (used + bytes > maxBytes) throw userErr("ledger-full", "সিঙ্ক বাকি পরিবর্তনের মোট আকার সীমা ছাড়িয়েছে। সিঙ্ক শেষ হলে আবার সেভ করুন।");
    const steps = (Array.isArray(run) ? run : [{ name: "", run }]).map((s) => ({ name: s.name || "", run: s.run, idempotent: s.idempotent, done: false }));
    const e = { id: ++idCounter, seq: ++seqCounter, label, path, bytes, steps, state: "running", error: null };
    if (path) latestSeq.set(path, e.seq);
    entries.set(e.id, e);
    changed();
    return start(e, false);
  }

  // শুধু late-failed, সর্বশেষ seq, ও ইডেম্পোটেন্ট ধাপের ক্ষেত্রে। একই ক্লোজার, একই আইডি/তথ্য।
  function retry(id) {
    const e = entries.get(id);
    if (!e) throw userErr("no-entry", "এই এন্ট্রি আর নেই");
    if (e.state === "retrying") throw userErr("busy", "আবার চেষ্টা চলছে");
    if (!canRetry(e)) throw userErr("no-retry", "এটি নিরাপদে আবার চালানো যায় না। রেকর্ড খুলে দেখুন।");
    e.state = "retrying"; e.error = null; changed();
    return start(e, true);
  }
  function discard(id) {
    const e = entries.get(id);
    if (!e || e.state !== "late-failed") return false;
    entries.delete(id); changed(); return true;
  }
  return { submit, retry, discard, snapshot, list: () => [...entries.values()].map(view), get: (id) => (entries.has(id) ? view(entries.get(id)) : null) };
}

// ডিভাইসে "অমীমাংসিত সেভ আছে" এই একটি বুলিয়ান-চিহ্ন। মান সবসময় "1"; কোনো নাম, মান বা আইডি নেই।
// carried: অ্যাপ খোলার সময়ই চিহ্ন থাকলে আগের সেশনের জমা লেখা থাকতে পারে। এই সেশনের লেজার ফাঁকা হলেও তখন চিহ্ন মোছা হয় না
// (শুরুর যাচাই P2-d-তে releaseCarried() ডাকবে)।
export function createMarker(storage, key = "sn_unsynced") {
  const get = () => { try { return storage.getItem(key) === "1"; } catch (e) { return false; } };
  const put = () => { try { storage.setItem(key, "1"); } catch (e) { /* ignore */ } };
  const del = () => { try { storage.removeItem(key); } catch (e) { /* ignore */ } };
  let carried = get();
  return {
    isSet: get,
    isCarried: () => carried,
    releaseCarried: () => { carried = false; },
    // snapshot অনুযায়ী: কিছু অমীমাংসিত না থাকলে মোছে (carried না হলে); pending/ব্যর্থ থাকলে বসায়; নইলে যেমন আছে তেমন
    sync(snap) {
      if (snap.unresolved === 0) { if (!carried) del(); }
      else if (snap.pending + snap.failed > 0) put();
    },
  };
}

// অ্যাপের একটি সাধারণ অবস্থা (P2-b-তে অ্যাপ নিজের createFeedback() বানায়)
export const feedback = createFeedback();
