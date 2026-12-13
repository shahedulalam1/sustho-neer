// ডেটা স্তর: Firebase ঠিকঠাক বসানো থাকলে Firestore, নইলে ডেমো মোড (localStorage)।
import { firebaseConfig } from "./firebase-config.js";
import * as fsops from "./fsops.js";

export const isConfigured =
  !!firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("YOUR");

const FB = "https://www.gstatic.com/firebasejs/10.14.1/";
let fb = null; // { auth, db, ...functions }

// ---------- ডেমো মোড ----------
const KEY = "sn_members_v1";
const today = new Date();
const yearsAgo = (y, m = 0) =>
  new Date(today.getFullYear() - y, today.getMonth() - m, 15).toISOString().slice(0, 10);

function demoSeed() {
  const base = { archived: false, photo: "", allergies: "", pastIllness: "", createdAt: Date.now() };
  return [
    { ...base, id: "d1", name: "আব্বু (নমুনা)", dob: yearsAgo(62), gender: "পুরুষ", bloodGroup: "B+", weightKg: 72,
      bp: "high", diabetes: "yes", lastBP: { sys: 140, dia: 90, date: yearsAgo(0, 0) }, lastSugar: { value: 8.2, date: yearsAgo(0, 0) },
      allergies: "পেনিসিলিন", pastIllness: "২০১৯ সালে হার্টের পরীক্ষা" },
    { ...base, id: "d2", name: "আম্মু (নমুনা)", dob: yearsAgo(55), gender: "নারী", bloodGroup: "O+", weightKg: 64,
      bp: "normal", diabetes: "no", lastBP: { sys: 120, dia: 80, date: yearsAgo(0, 0) }, lastSugar: null },
    { ...base, id: "d3", name: "আমি (নমুনা)", dob: yearsAgo(32), gender: "পুরুষ", bloodGroup: "B+", weightKg: 70,
      bp: "normal", diabetes: "no", lastBP: null, lastSugar: null },
    { ...base, id: "d4", name: "ওয়াইফ (নমুনা)", dob: yearsAgo(28), gender: "নারী", bloodGroup: "A+", weightKg: 55,
      bp: "low", diabetes: "no", lastBP: { sys: 95, dia: 60, date: yearsAgo(0, 0) }, lastSugar: null },
  ];
}
const demoLoad = () => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  const s = demoSeed();
  demoSave(s);
  return s;
};
const demoSave = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} };

const MKEY = "sn_meds_v1";
const demoMedsLoad = () => {
  try {
    const raw = localStorage.getItem(MKEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  const t = new Date();
  const start = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  const seed = {
    d1: [
      { id: "dm1", name: "অ্যামলোডিপিন (নমুনা)", dose: "৫ মিগ্রা, ১টি", meal: "any", startDate: start, days: null, note: "নমুনা তথ্য", active: true,
        slots: [{ key: "morning", time: "08:00" }], createdAt: Date.now() },
      { id: "dm2", name: "মেটফরমিন (নমুনা)", dose: "৫০০ মিগ্রা, ১টি", meal: "after", startDate: start, days: null, note: "নমুনা তথ্য", active: true,
        slots: [{ key: "morning", time: "08:00" }, { key: "night", time: "21:00" }], createdAt: Date.now() },
    ],
  };
  demoMedsSave(seed);
  return seed;
};
const demoMedsSave = (o) => { try { localStorage.setItem(MKEY, JSON.stringify(o)); } catch (e) {} };
let memMeds = null;

const RKEY = "sn_readings_v1";
const demoReadingsLoad = () => {
  try {
    const raw = localStorage.getItem(RKEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  const iso = (daysAgo) => {
    const d = new Date(); d.setDate(d.getDate() - daysAgo);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const bp = [[12, 150, 95], [9, 146, 92], [7, 142, 90], [5, 138, 88], [3, 140, 90], [1, 134, 86]];
  const su = [[11, 8.4, "fasting"], [8, 7.6, "fasting"], [6, 9.8, "after"], [4, 7.1, "fasting"], [2, 8.2, "fasting"]];
  const seed = { d1: [
    ...bp.map(([a, sys, dia], i) => ({ id: "db" + i, type: "bp", date: iso(a), time: "08:00", sys, dia, note: "", createdAt: i })),
    ...su.map(([a, value, ctx], i) => ({ id: "ds" + i, type: "sugar", date: iso(a), time: "07:30", value, unit: "mmol", ctx, note: "", createdAt: i })),
  ] };
  demoReadingsSave(seed);
  return seed;
};
const demoReadingsSave = (o) => { try { localStorage.setItem(RKEY, JSON.stringify(o)); } catch (e) {} };
let memReadings = null;

const XKEY = "sn_vax_v1";
const demoVaxLoad = () => { try { const raw = localStorage.getItem(XKEY); if (raw) return JSON.parse(raw); } catch (e) {} return {}; };
const demoVaxSave = (o) => { try { localStorage.setItem(XKEY, JSON.stringify(o)); } catch (e) {} };
let memVax = null;

const PKEY = "sn_periods_v1";
const demoPerLoad = () => { try { const raw = localStorage.getItem(PKEY); if (raw) return JSON.parse(raw); } catch (e) {} return {}; };
const demoPerSave = (o) => { try { localStorage.setItem(PKEY, JSON.stringify(o)); } catch (e) {} };
let memPer = null;

const VKEY = "sn_visits_v1";
const demoVisitsLoad = () => {
  try {
    const raw = localStorage.getItem(VKEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  const d = new Date(); d.setDate(d.getDate() - 20);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const seed = { d1: [{ id: "dv1", date: iso, doctor: "ডা. (নমুনা)", place: "নমুনা হাসপাতাল, ঢাকা", reason: "রক্তচাপ ও সুগারের নিয়মিত দেখানো",
    note: "নমুনা তথ্য। ওষুধ চালিয়ে যেতে বলেছেন।", followUp: "", images: [], createdAt: 1 }] };
  demoVisitsSave(seed);
  return seed;
};
const demoVisitsSave = (o) => { try { localStorage.setItem(VKEY, JSON.stringify(o)); } catch (e) {} };
let memVisits = null;

export function clearDemo() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(MKEY); localStorage.removeItem(RKEY); localStorage.removeItem(VKEY); localStorage.removeItem(XKEY); localStorage.removeItem(PKEY); } catch (e) {}
  mem = [];
  memMeds = {};
  memReadings = {};
  memVisits = {};
  memVax = {};
  memPer = {};
  demoPerSave({});
  demoVaxSave({});
  demoSave([]);
  demoMedsSave({});
  demoReadingsSave({});
  demoVisitsSave({});
}
let mem = null; // ডেমো ডেটার কপি

// ---------- শুরু ও লগইন ----------
export async function init(onAuth) {
  if (!isConfigured) {
    mem = demoLoad();
    memMeds = demoMedsLoad();
    memReadings = demoReadingsLoad();
    memVisits = demoVisitsLoad();
    memVax = demoVaxLoad();
    memPer = demoPerLoad();
    onAuth({ demo: true });
    return;
  }
  const [{ initializeApp }, A, F] = await Promise.all([
    import(FB + "firebase-app.js"),
    import(FB + "firebase-auth.js"),
    import(FB + "firebase-firestore.js"),
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache() });
  fb = { auth, db, A, F };
  A.onAuthStateChanged(auth, (u) => {
    onAuth({ user: u ? { email: u.email } : null });
  });
}

export async function loginGoogle() {
  const provider = new fb.A.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await fb.A.signInWithPopup(fb.auth, provider);
  } catch (e) {
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") {
      await fb.A.signInWithRedirect(fb.auth, provider);
    } else if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") {
      throw e;
    }
  }
}
export async function logout() { if (fb) await fb.A.signOut(fb.auth); }
// লগআউটের পর স্থানীয় ক্যাশ মোছার ধাপ (P-1)। আগে terminate, তারপর clear; ডেমো মোডে কিছু করে না।
// clear জমা লেখাও মুছে ফেলে, তাই কেবল অমীমাংসিত না থাকলে ডাকা হয় (app.js-এর গার্ড দেখুন)।
export async function terminateDb() { if (fb) await fb.F.terminate(fb.db); }
export async function clearLocalCache() { if (fb) await fb.F.clearIndexedDbPersistence(fb.db); }
// অমীমাংসিত লেখা নিষ্পত্তি হওয়া পর্যন্ত অপেক্ষা (শুধু-পড়া, কিছু লেখে না)। resolve মানে নিষ্পত্তি; গ্রহণ না প্রত্যাখ্যান তা জানায় না।
// ডেমো মোডে সঙ্গে সঙ্গে resolve; ব্যবহারকারী বদলালে reject করতে পারে।
export function waitForPendingWrites() { if (!fb) return Promise.resolve(); return fb.F.waitForPendingWrites(fb.db); }

// ---------- সদস্য ----------
export async function listMembers() {
  if (!fb) return [...mem];
  const snap = await fb.F.getDocs(fb.F.collection(fb.db, "members"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function getMember(id) {
  if (!fb) return mem.find((m) => m.id === id) || null;
  const d = await fb.F.getDoc(fb.F.doc(fb.db, "members", id));
  return d.exists() ? { id: d.id, ...d.data() } : null;
}
export async function saveMember(m) {
  const data = { ...m };
  delete data.id;
  if (!fb) {
    if (m.id) mem = mem.map((x) => (x.id === m.id ? { ...x, ...data } : x));
    else mem.push({ ...data, id: "m" + Date.now(), archived: false, createdAt: Date.now() });
    demoSave(mem);
    return m.id || mem[mem.length - 1].id;
  }
  if (m.id) {
    await fb.F.setDoc(fb.F.doc(fb.db, "members", m.id), data, { merge: true });
    return m.id;
  }
  const ref = await fb.F.addDoc(fb.F.collection(fb.db, "members"), {
    ...data, archived: false, createdAt: Date.now(),
  });
  return ref.id;
}
// ---------- গর্ভাবস্থা: একসঙ্গে দুই ফোনে লিখলে একটি অন্যটিকে মুছে না দেয় ----------
// fn(ताজা সদস্য) → { ok, patch } বা { ok:false, error }। Firestore-এ transaction-এর ভেতরে তাজা তথ্য পড়ে হিসাব হয়।
// transaction অফলাইনে চলে না: তখন ব্যর্থ হয় (চুপচাপ জমে থাকে না) এবং ব্যবহারকারী আবার চেষ্টা করেন।
const ruleErr = (msg) => { const e = new Error(msg); e.userMsg = true; return e; };
export async function beginPregnancy(id, fn) {
  if (!fb) {
    const cur = mem.find((x) => x.id === id);
    if (!cur) throw new Error("সদস্য পাওয়া যায়নি");
    const r = fn(structuredClone(cur));
    if (!r.ok) throw ruleErr(r.error);
    // Firestore-এর setDoc(merge:true)-এর মতো: ভেতরের map মিশে যায়, array বদলে যায়
    const isMap = (v) => v && typeof v === "object" && !Array.isArray(v);
    const mix = (a, b) => { const o = { ...a }; for (const k of Object.keys(b)) o[k] = isMap(b[k]) && isMap(a && a[k]) ? mix(a[k], b[k]) : b[k]; return o; };
    mem = mem.map((x) => (x.id === id ? mix(x, r.patch) : x));
    demoSave(mem);
    return r;
  }
  const ref = fb.F.doc(fb.db, "members", id);
  return fb.F.runTransaction(fb.db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("সদস্য পাওয়া যায়নি");
    const r = fn({ id, ...snap.data() });
    if (!r.ok) throw ruleErr(r.error);
    tx.set(ref, r.patch, { merge: true });
    return r;
  });
}
// শুধু অনুমোদিত ঘর বদলায়; done ও অন্য ঘর ছোঁয় না। গর্ভাবস্থা না থাকলে নতুন করে তৈরি করে না।
const PREG_FIELDS = ["edd", "lmp", "cycle", "irregular", "delivered"];
export async function patchPregnancy(id, fields) {
  const keys = Object.keys(fields);
  const bad = keys.find((k) => !PREG_FIELDS.includes(k));
  if (bad) throw new Error("অনুমোদিত নয়: " + bad);
  return beginPregnancy(id, (m) => {
    if (!m.pregnancy || !m.pregnancy.edd) return { ok: false, error: "গর্ভাবস্থার তথ্য আর নেই। পাতাটি নতুন করে খুলুন।" };
    return { ok: true, patch: { pregnancy: { ...fields } } };
  });
}
// গর্ভাবস্থা শেষ: মোছে না, pregnancyHistory-তে সরায় (একই transaction-এ), তারপর সক্রিয় ঘর খালি করে।
export async function endPregnancy(id, todayISO) {
  return beginPregnancy(id, (m) => {
    if (!m.pregnancy) return { ok: false, error: "গর্ভাবস্থার তথ্য আগেই সরানো হয়েছে।" };
    return { ok: true, patch: { pregnancy: null, pregnancyHistory: [...(m.pregnancyHistory || []), { ...m.pregnancy, archivedAt: todayISO }] } };
  });
}
// সাক্ষাতের টিক: want=true হলে যোগ, false হলে বাদ। arrayUnion/arrayRemove তাই দুই ফোনের আলাদা টিক হারায় না, অফলাইনেও জমে থাকে।
export async function togglePregnancyDone(id, itemId, want) {
  if (!fb) {
    mem = mem.map((x) => {
      if (x.id !== id || !x.pregnancy) return x;
      const set = new Set(x.pregnancy.done || []);
      if (want) set.add(itemId); else set.delete(itemId);
      return { ...x, pregnancy: { ...x.pregnancy, done: [...set] } };
    });
    demoSave(mem);
    return;
  }
  const { updateDoc, doc, arrayUnion, arrayRemove } = fb.F;
  await updateDoc(doc(fb.db, "members", id), { "pregnancy.done": want ? arrayUnion(itemId) : arrayRemove(itemId) });
}
// নতুন-তৈরির ফর্ম খোলার সময় একবার ডাকা হয়: স্থির আইডি ও createdAt।
// একই ড্রাফটে বারবার লিখলে একই নথি লেখা হয়, তাই দ্রুত দুবার চাপ বা পুনরায়-চেষ্টায় ডুপ্লিকেট হয় না।
export function newDraft() {
  const createdAt = Date.now();
  const id = fb
    ? fb.F.doc(fb.F.collection(fb.db, "members")).id
    : "n" + createdAt.toString(36) + Math.random().toString(36).slice(2, 8);
  return { id, createdAt };
}
const putById = (list, rec) => (list.some((x) => x.id === rec.id) ? list.map((x) => (x.id === rec.id ? rec : x)) : [...list, rec]);

// নতুন সদস্য: ড্রাফটের আইডিতে পুরো নথি লেখা (setDoc, মার্জ ছাড়া, কারণ আইডিটি আর কেউ জানে না)।
export async function createMember(draft, m) {
  const data = { ...m };
  delete data.id;
  const full = { ...data, archived: false, createdAt: draft.createdAt };
  if (!fb) {
    mem = putById(mem, { ...full, id: draft.id });
    demoSave(mem);
    return draft.id;
  }
  await fb.F.setDoc(fb.F.doc(fb.db, "members", draft.id), full);
  return draft.id;
}
export async function setArchived(id, archived) {
  if (!fb) {
    mem = mem.map((x) => (x.id === id ? { ...x, archived } : x));
    demoSave(mem);
    return;
  }
  await fb.F.setDoc(fb.F.doc(fb.db, "members", id), { archived }, { merge: true });
}

// সদস্য ও তার সব তথ্য স্থায়ীভাবে মোছা। বিস্তারিত নিয়ম fsops.js-এ (চিহ্ন → ব্যাচে মোছা → যাচাই → সবশেষে সদস্য)।
export async function deleteMemberForever(id, expectName) {
  if (!fb) {
    mem = mem.filter((x) => x.id !== id);
    demoSave(mem);
    for (const [o, save] of [[memMeds, demoMedsSave], [memReadings, demoReadingsSave], [memVisits, demoVisitsSave], [memVax, demoVaxSave], [memPer, demoPerSave]]) {
      if (o) { delete o[id]; save(o); }
    }
    return;
  }
  await fsops.purgeMemberDocs(fb.F, fb.db, id, { expectName });
}

// ---------- ওষুধ ----------
export async function listMedicines(memberId) {
  if (!fb) return [...(memMeds[memberId] || [])];
  const snap = await fb.F.getDocs(fb.F.collection(fb.db, "members", memberId, "medicines"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function getMedicine(memberId, medId) {
  if (!fb) return (memMeds[memberId] || []).find((x) => x.id === medId) || null;
  const d = await fb.F.getDoc(fb.F.doc(fb.db, "members", memberId, "medicines", medId));
  return d.exists() ? { id: d.id, ...d.data() } : null;
}
export async function saveMedicine(memberId, med) {
  const data = { ...med };
  delete data.id;
  if (!fb) {
    const list = memMeds[memberId] || (memMeds[memberId] = []);
    if (med.id) {
      memMeds[memberId] = list.map((x) => (x.id === med.id ? { ...x, ...data } : x));
      demoMedsSave(memMeds);
      return med.id;
    }
    const id = "dm" + Date.now();
    list.push({ ...data, id, active: true, createdAt: Date.now() });
    demoMedsSave(memMeds);
    return id;
  }
  const col = fb.F.collection(fb.db, "members", memberId, "medicines");
  if (med.id) {
    await fb.F.setDoc(fb.F.doc(col, med.id), data, { merge: true });
    return med.id;
  }
  const ref = await fb.F.addDoc(col, { ...data, active: true, createdAt: Date.now() });
  return ref.id;
}
export async function createMedicine(memberId, draft, med) {
  const data = { ...med };
  delete data.id;
  const full = { ...data, active: true, createdAt: draft.createdAt };
  if (!fb) {
    memMeds[memberId] = putById(memMeds[memberId] || [], { ...full, id: draft.id });
    demoMedsSave(memMeds);
    return draft.id;
  }
  await fb.F.setDoc(fb.F.doc(fb.db, "members", memberId, "medicines", draft.id), full);
  return draft.id;
}
export async function setMedicineActive(memberId, medId, active) {
  if (!fb) {
    memMeds[memberId] = (memMeds[memberId] || []).map((x) => (x.id === medId ? { ...x, active } : x));
    demoMedsSave(memMeds);
    return;
  }
  await fb.F.setDoc(fb.F.doc(fb.db, "members", memberId, "medicines", medId), { active }, { merge: true });
}

// ---------- মাপ (রক্তচাপ, সুগার, ওজন) ----------
export async function listReadings(memberId) {
  if (!fb) return [...(memReadings[memberId] || [])];
  const snap = await fb.F.getDocs(fb.F.collection(fb.db, "members", memberId, "readings"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function addReading(memberId, r) {
  const data = { ...r, createdAt: Date.now() };
  delete data.id;
  if (!fb) {
    const list = memReadings[memberId] || (memReadings[memberId] = []);
    const id = "r" + Date.now();
    list.push({ ...data, id });
    demoReadingsSave(memReadings);
    return id;
  }
  const ref = await fb.F.addDoc(fb.F.collection(fb.db, "members", memberId, "readings"), data);
  return ref.id;
}
export async function createReading(memberId, draft, r) {
  const data = { ...r, createdAt: draft.createdAt };
  delete data.id;
  if (!fb) {
    memReadings[memberId] = putById(memReadings[memberId] || [], { ...data, id: draft.id });
    demoReadingsSave(memReadings);
    return draft.id;
  }
  await fb.F.setDoc(fb.F.doc(fb.db, "members", memberId, "readings", draft.id), data);
  return draft.id;
}
export async function deleteReading(memberId, readingId) {
  if (!fb) {
    memReadings[memberId] = (memReadings[memberId] || []).filter((x) => x.id !== readingId);
    demoReadingsSave(memReadings);
    return;
  }
  await fb.F.deleteDoc(fb.F.doc(fb.db, "members", memberId, "readings", readingId));
}

// ---------- চিকিৎসার ইতিহাস (ডাক্তার দেখানো, প্রেসক্রিপশনের ছবি) ----------
export async function listVisits(memberId) {
  if (!fb) return [...(memVisits[memberId] || [])];
  const snap = await fb.F.getDocs(fb.F.collection(fb.db, "members", memberId, "visits"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function getVisit(memberId, visitId) {
  if (!fb) return (memVisits[memberId] || []).find((x) => x.id === visitId) || null;
  const d = await fb.F.getDoc(fb.F.doc(fb.db, "members", memberId, "visits", visitId));
  return d.exists() ? { id: d.id, ...d.data() } : null;
}
// ছবি আলাদা নথিতে (visitImages/{ভিজিটের আইডি}) থাকে, যাতে তালিকা ও খরচের হিসাব ভারী না হয়।
// ভিজিট ও ছবি একটি পারমাণবিক ব্যাচে (fsops.commitVisit); নতুন ভিজিট ফর্ম খোলার সময়ের ড্রাফট-আইডিতে, তাই আবার চেষ্টায় ডুপ্লিকেট হয় না।
// planVisit আকার যাচাই করে কোনো লেখা শুরুর আগেই (সীমা ছাড়ালে userMsg ত্রুটি)।
export function planVisit(memberId, visitId, v, opts) { return fsops.planVisit(memberId, visitId, v, opts); }
export async function writeVisit(memberId, plan) {
  if (!fb) {
    const list = memVisits[memberId] || (memVisits[memberId] = []);
    const data = { ...plan.visit.payload };
    const i = list.findIndex((x) => x.id === plan.visitId);
    if (plan.create) {
      const rec = { ...data, images: plan.demoImages || [], id: plan.visitId };
      if (i >= 0) list[i] = rec; else list.push(rec);
    } else {
      if (i < 0) throw new Error("not found");
      list[i] = { ...list[i], ...data, ...(plan.demoImages ? { images: plan.demoImages } : {}) };
    }
    demoVisitsSave(memVisits);
    return plan.visitId;
  }
  await fsops.commitVisit(fb.F, fb.db, plan);
  return plan.visitId;
}
export async function createVisit(memberId, draft, v) {
  return writeVisit(memberId, planVisit(memberId, draft.id, v, { create: true, createdAt: draft.createdAt }));
}
export const addVisit = (memberId, v) => createVisit(memberId, newDraft(), v);
// images না দিলে ছবি যেমন আছে তেমনই থাকে।
export async function updateVisit(memberId, visitId, v) {
  await writeVisit(memberId, planVisit(memberId, visitId, v, { create: false }));
}
export async function getVisitImages(memberId, visit) {
  if (visit.images && visit.images.length) return visit.images; // আগের পদ্ধতিতে রাখা ছবি
  if (!visit.imageCount || !fb) return [];
  const d = await fb.F.getDoc(fb.F.doc(fb.db, "members", memberId, "visitImages", visit.id));
  return d.exists() ? d.data().images || [] : [];
}
export async function deleteVisit(memberId, visitId) {
  if (!fb) {
    memVisits[memberId] = (memVisits[memberId] || []).filter((x) => x.id !== visitId);
    demoVisitsSave(memVisits);
    return;
  }
  await fb.F.deleteDoc(fb.F.doc(fb.db, "members", memberId, "visits", visitId));
  await fb.F.deleteDoc(fb.F.doc(fb.db, "members", memberId, "visitImages", visitId)).catch(() => {});
}

// ---------- শিশুর টিকা (members/{id}/vaccines, নথির নাম = টিকার কী) ----------
export async function listVaccines(memberId) {
  if (!fb) return (memVax[memberId] || []).map((x) => ({ ...x }));
  const snap = await fb.F.getDocs(fb.F.collection(fb.db, "members", memberId, "vaccines"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function setVaccine(memberId, key, data) {
  const clean = { ...data };
  delete clean.id;
  if (!fb) {
    const list = memVax[memberId] || (memVax[memberId] = []);
    const i = list.findIndex((x) => x.id === key);
    if (i >= 0) list[i] = { ...list[i], ...clean, id: key }; else list.push({ ...clean, id: key });
    demoVaxSave(memVax);
    return key;
  }
  await fb.F.setDoc(fb.F.doc(fb.db, "members", memberId, "vaccines", key), clean, { merge: true });
  return key;
}
export async function deleteVaccine(memberId, key) {
  if (!fb) {
    memVax[memberId] = (memVax[memberId] || []).filter((x) => x.id !== key);
    demoVaxSave(memVax);
    return;
  }
  await fb.F.deleteDoc(fb.F.doc(fb.db, "members", memberId, "vaccines", key));
}

// ---------- মাসিকের রেকর্ড (members/{id}/periods/{শুরুর তারিখ}) ----------
// নথির আইডি = শুরুর তারিখ, তাই একই তারিখ দুবার হতে পারে না। গর্ভাবস্থার ঘরে এগুলো কিছু লেখে না।
export async function listPeriods(memberId) {
  if (!fb) return [...(memPer[memberId] || [])];
  const snap = await fb.F.getDocs(fb.F.collection(fb.db, "members", memberId, "periods"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function periodExists(memberId, start) {
  if (!fb) return (memPer[memberId] || []).some((x) => x.id === start);
  return (await fb.F.getDoc(fb.F.doc(fb.db, "members", memberId, "periods", start))).exists();
}
async function putPeriod(memberId, rec) {
  const data = { start: rec.start, end: rec.end || null, updatedAt: Date.now() };
  if (!fb) {
    const list = memPer[memberId] || (memPer[memberId] = []);
    const i = list.findIndex((x) => x.id === rec.start);
    if (i >= 0) list[i] = { ...list[i], ...data, id: rec.start }; else list.push({ ...data, id: rec.start, createdAt: Date.now() });
    demoPerSave(memPer);
    return;
  }
  await fb.F.setDoc(fb.F.doc(fb.db, "members", memberId, "periods", rec.start), { ...data, createdAt: rec.createdAt || Date.now() }, { merge: true });
}
// নতুন রেকর্ড: একই শুরুর তারিখ থাকলে ব্যর্থ (কিছু লেখা হয় না)
export async function addPeriod(memberId, rec) {
  if (await periodExists(memberId, rec.start)) throw new Error("duplicate");
  await putPeriod(memberId, rec);
  return rec.start;
}
// বদল: শুরুর তারিখ বদলালে আগে নতুনটি লেখা হয়, তারপর পুরোনোটি মোছা হয় (মাঝপথে থেমে গেলে তথ্য হারায় না)
export async function updatePeriod(memberId, oldStart, rec) {
  if (rec.start !== oldStart) {
    if (await periodExists(memberId, rec.start)) throw new Error("duplicate");
    await putPeriod(memberId, rec);
    await deletePeriod(memberId, oldStart);
    return rec.start;
  }
  await putPeriod(memberId, rec);
  return oldStart;
}
export async function deletePeriod(memberId, start) {
  if (!fb) {
    memPer[memberId] = (memPer[memberId] || []).filter((x) => x.id !== start);
    demoPerSave(memPer);
    return;
  }
  await fb.F.deleteDoc(fb.F.doc(fb.db, "members", memberId, "periods", start));
}
