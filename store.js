// ডেটা স্তর: Firebase ঠিকঠাক বসানো থাকলে Firestore, নইলে ডেমো মোড (localStorage)।
import { firebaseConfig } from "./firebase-config.js";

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

export function clearDemo() {
  try { localStorage.removeItem(KEY); } catch (e) {}
  mem = [];
  demoSave([]);
}
let mem = null; // ডেমো ডেটার কপি

// ---------- শুরু ও লগইন ----------
export async function init(onAuth) {
  if (!isConfigured) {
    mem = demoLoad();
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
export async function setArchived(id, archived) {
  if (!fb) {
    mem = mem.map((x) => (x.id === id ? { ...x, archived } : x));
    demoSave(mem);
    return;
  }
  await fb.F.setDoc(fb.F.doc(fb.db, "members", id), { archived }, { merge: true });
}
