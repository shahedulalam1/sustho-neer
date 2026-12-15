// অমীমাংসিত সেভের যাচাই (P2-d)। সবকিছু শুধু-পড়া: কোনো লেখা, ক্যাশ/সেশন বদল বা Firebase auth কল নেই।
// গুরুত্বপূর্ণ: waitForPendingWrites resolve হওয়া মানে লেখাগুলোর নিষ্পত্তি হয়েছে, গ্রহণ হয়েছে এমন নয় (প্রত্যাখ্যানও নিষ্পত্তি)।
// তাই এই ফাইলের ফলাফল কখনো "সেভ সফল" বোঝায় না: settled = "কিছু আটকে নেই", আর বার্তা অ্যাপ নিরপেক্ষ রাখে।

// wait: () => Promise (না থাকলে settled)। ফল: { first, final }
//   first : ms-এর মধ্যে "settled" | "error", নইলে "hung"
//   final : শেষ পর্যন্ত "settled" | "error" (কখনো reject করে না)
export function probe(wait, { ms = 1500, setT = setTimeout, clearT = clearTimeout } = {}) {
  let p;
  try { p = Promise.resolve(wait ? wait() : undefined); } catch (e) { p = Promise.reject(e); }
  const final = p.then(() => "settled", () => "error");
  const first = new Promise((resolve) => {
    const t = setT(() => resolve("hung"), ms);
    final.then((s) => { clearT(t); resolve(s); });
  });
  return { first, final };
}

// P-1-এর জন্যও: এই মুহূর্তে অমীমাংসিত কিছু আছে কিনা। unresolved = লেজারে কিছু আছে, অথবা Firestore settled নয় (ঝুলে/ত্রুটি/অজানা)।
export async function getSyncState({ ledger, marker, wait, ms = 1500, setT, clearT }) {
  const snap = ledger.snapshot();
  const { first } = probe(wait, { ms, setT, clearT });
  const firestore = await first;
  return {
    ledger: snap,
    marker: { set: marker.isSet(), carried: marker.isCarried() },
    firestore,
    unresolved: snap.unresolved > 0 || firestore !== "settled",
  };
}

// অ্যাপ খোলার সময়: আগের সেশনের চিহ্ন (carried) না থাকলে কিছু করে না।
// kind: "none" | "settled" | "hung" | "error"; hung হলে final দিয়ে শেষ ফল জানা যায়।
export async function startupCheck({ marker, wait, ms = 4000, setT, clearT }) {
  if (!marker.isCarried()) return { kind: "none", final: Promise.resolve("settled") };
  const { first, final } = probe(wait, { ms, setT, clearT });
  const kind = await first;
  return { kind, final };
}

// লগআউট-প্রবাহ। state(): getSyncState-এর ফল। অমীমাংসিত হলে signOut ডাকা হয় না, শুধু ঘর দেখায়।
// stay(): কেবল ঘর বন্ধ করে, আর কিছু না। force(): ব্যবহারকারী স্পষ্ট "তবুও লগআউট" বাছলে।
// afterSignOut (ঐচ্ছিক, P-1): কেবল "কিছু অমীমাংসিত নেই" পথে signOut-এর পরে চলে (স্থানীয় ক্যাশ মোছা)।
// force() পথে চলে না: জমা লেখা হারানো ক্যাশ থেকে যাওয়ার চেয়ে বেশি ক্ষতিকর।
export function createLogoutFlow({ state, showDialog, hideDialog, signOut, afterSignOut }) {
  let busy = false;
  return {
    async request() {
      if (busy) return "busy";
      busy = true;
      try {
        let st; try { st = await state(); } catch (e) { st = { unresolved: true }; }
        if (st.unresolved) { showDialog(); return "asked"; }
        await signOut();
        if (afterSignOut) await afterSignOut();
        return "done";
      } finally { busy = false; }
    },
    stay() { hideDialog(); return "stayed"; },
    async force() { hideDialog(); await signOut(); return "done"; },
  };
}

// ---------- লগআউটের পর এই ফোনের স্থানীয় তথ্য মোছা (P-1) ----------
// ক্রম: Firestore বন্ধ (terminate) → স্থায়ী ক্যাশ মোছা (জমা লেখাও যায়, তাই শুধু অমীমাংসিত না থাকলে ডাকা হয়) → sn_ কী মোছা → রিলোড।
// ক্যাশ মোছা ব্যর্থ হলে ভান করে না: ফ্ল্যাগ বসায় (পরের শুরুতে বার্তা)। Firestore বন্ধ করা না গেলে (terminate ব্যর্থ) কোনো কী মোছে না, রিলোডও করে না,
// শুধু ফ্ল্যাগ বসায় — ক্যাশ ও কী একসঙ্গে অক্ষত থাকে (অ্যাপ চালু থাকে)।
// ফল: { ok: true } বা { ok: false, step: "terminate" | "clear", error }। কখনো throw করে না।
export async function wipeLocalData({ terminate, clear, listKeys, removeKey, setFlag, reload, keep = ["sn_sugar_unit"] }) {
  let step = null, error = null;
  try { await terminate(); } catch (e) { step = "terminate"; error = e; }
  if (!step) { try { await clear(); } catch (e) { step = "clear"; error = e; } }
  if (step !== "terminate") { try { for (const k of listKeys()) if (typeof k === "string" && k.startsWith("sn_") && !keep.includes(k)) removeKey(k); } catch (e) { /* ignore */ } }
  if (step) { try { setFlag(); } catch (e) { /* ignore */ } }
  if (step !== "terminate") { try { reload(); } catch (e) { /* ignore */ } }
  return step ? { ok: false, step, error } : { ok: true };
}
