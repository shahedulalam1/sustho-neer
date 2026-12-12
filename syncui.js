// সেভ-ফিডব্যাকের ব্যবহারকারী-মুখী অংশ: বার্তা, চিপ/ব্যানারের HTML। DOM বা Firebase ছোঁয় না, তাই আলাদা পরীক্ষা করা যায়।
// নিয়ম: "সেভ হয়েছে ✔" শুধু সার্ভার সাড়া দিলে (state === "synced")। Pending, আংশিক বা ব্যর্থ অবস্থায় কখনো ✔ নয়।

export const PENDING_MSG = "ফোনে রাখা হয়েছে, ইন্টারনেট এলে সিঙ্ক হবে ⏳";
export const GENERIC_FAIL = "সেভ করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।";

// ধাপের নাম (ব্যবহারকারী দেখেন)
export const STEP_READING = "রিডিং";
export const STEP_LATEST = "প্রোফাইলের সর্বশেষ মান হালনাগাদ";

// লেজারের আনুমানিক আকার (বাইট); পড়তে না পারলে 0
export function approxBytes(o) { try { return JSON.stringify(o).length; } catch (e) { return 0; } }

// submit-এর ফলাফল অনুযায়ী টোস্ট: ✔ শুধু synced-এ
export function savedText(state, okText = "সেভ হয়েছে ✔") { return state === "synced" ? okText : PENDING_MSG; }

const joinNames = (a) => a.join(", ");

// প্রথমবার তাড়াতাড়ি ব্যর্থ হলে ফর্মে দেখানোর বার্তা। প্রথম ধাপ সফল, পরের ধাপ ব্যর্থ হলে আলাদা বার্তা (✔ ছাড়া)।
export function submitErrorText(er, fallback = GENERIC_FAIL) {
  if (er && er.userMsg) return er.message;
  if (er && Array.isArray(er.doneSteps) && er.doneSteps.length && er.failedStep) {
    return `${joinNames(er.doneSteps)} সেভ হয়েছে, কিন্তু ${er.failedStep} হয়নি। আবার “সেভ করুন” চাপলে আগের অংশ দুবার তৈরি হবে না।`;
  }
  return fallback;
}

// দেরিতে ব্যর্থ এন্ট্রির বার্তা (ব্যানারে)
export function lateFailText(v) {
  const done = (v.steps || []).filter((s) => s.done).map((s) => s.name);
  const left = (v.steps || []).filter((s) => !s.done).map((s) => s.name);
  if (done.length && left.length) return `${joinNames(done)} সেভ হয়েছে, কিন্তু ${joinNames(left)} হয়নি।`;
  return "সার্ভারে সেভ হয়নি।";
}

// ওপরের চিপ ও ব্যর্থ-ব্যানার। কিছু অমীমাংসিত না থাকলে ফাঁকা স্ট্রিং।
export function syncBarHtml(snap, list, { esc, bn }) {
  if (!snap || snap.unresolved === 0) return "";
  const parts = [];
  if (snap.failed > 0) parts.push(`⚠ ${bn(snap.failed)}টি সেভ ব্যর্থ`);
  if (snap.pending > 0) parts.push(`⏳ ${bn(snap.pending)}টি সিঙ্ক বাকি`);
  if (snap.running > 0) parts.push("সিঙ্ক হচ্ছে…");
  const cls = snap.failed > 0 ? "sync-chip bad" : "sync-chip";
  let h = `<div class="${cls}">${parts.join(" · ")}</div>`;
  if (snap.pending > 0 && snap.failed === 0) h += `<p class="sync-note">ফোনে রাখা আছে। ইন্টারনেট এলে নিজে সিঙ্ক হবে। তখন অ্যাপ খোলা রাখুন।</p>`;
  for (const v of list || []) {
    if (v.state !== "late-failed") continue;
    h += `<div class="sync-fail"><div>${esc(v.label)}: ${esc(lateFailText(v))}</div><div class="sync-btns">` +
      (v.canRetry ? `<button class="btn ghost" data-act="sync-retry" data-id="${esc(v.id)}">আবার চেষ্টা</button>` : `<span class="sync-note">এটি নিরাপদে আবার চালানো যায় না। তথ্য খুলে দেখে নিন।</span>`) +
      `<button class="btn ghost" data-act="sync-discard" data-id="${esc(v.id)}">বাদ দিন</button></div></div>`;
  }
  return h;
}
