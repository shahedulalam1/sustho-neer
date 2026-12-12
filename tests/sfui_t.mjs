// syncui.js + savefeedback.js (P2-b): ✔ শুধু synced-এ, রিডিংয়ের দুই ধাপ আলাদা, চিপ/ব্যানার, চিহ্ন ("1" ছাড়া কিছু নেই), অসমাপ্ত ধাপের retry
import { createFeedback, createMarker } from "./savefeedback.mjs";
import { PENDING_MSG, STEP_READING, STEP_LATEST, savedText, submitErrorText, lateFailText, syncBarHtml, approxBytes } from "./syncui.mjs";

let fails = 0, unhandled = 0;
process.on("unhandledRejection", () => { unhandled++; });
const ok = (name, cond, extra = "") => { if (cond) console.log("✓", name); else { fails++; console.log("✗", name, extra); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MS = 30;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const bn = (n) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);
const deferred = () => { let res, rej; const p = new Promise((a, b) => { res = a; rej = b; }); p.catch(() => {}); return { p, res, rej }; };
const store = () => { const m = {}; return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };
const mk = (st = store()) => {
  const marker = createMarker(st);
  const log = { synced: [], late: [], snaps: [] };
  const fb = createFeedback({ ms: MS, onChange: (snap, list) => { marker.sync(snap); log.snaps.push({ snap, list }); log.last = { snap, list }; }, onSynced: (v) => log.synced.push(v), onLateFail: (v) => log.late.push(v) });
  return { fb, marker, st, log };
};
const html = (log) => syncBarHtml(log.last.snap, log.last.list, { esc, bn });
const readingSteps = (a, b) => [{ name: STEP_READING, run: a, idempotent: true }, { name: STEP_LATEST, run: b, idempotent: true }];

// ১) ✔ শুধু synced-এ
ok("synced → ✔ বার্তা", savedText("synced").includes("✔"));
ok("pending → ✔ নেই, ফোনে-রাখা বার্তা", !savedText("pending").includes("✔") && savedText("pending") === PENDING_MSG);
ok("PENDING_MSG-এ 'সেভ হয়েছে' নেই", !PENDING_MSG.includes("সেভ হয়েছে"));

// ২) রিডিং: ধাপ১ সফল, ধাপ২ তাড়াতাড়ি ব্যর্থ → ✔ নয়, আলাদা বার্তা, লেজার ফাঁকা, চিহ্ন নেই
{ const { fb, st, log } = mk(); let n1 = 0, n2 = 0;
  let err; try { await fb.submit("রিডিং", readingSteps(async () => { n1++; }, async () => { n2++; throw new Error("প্রোফাইল ব্যর্থ"); }), { path: "r1" }); } catch (e) { err = e; }
  const msg = submitErrorText(err);
  ok("ধাপ২ ব্যর্থ: submit ছোড়ে", !!err);
  ok("ধাপ২ ব্যর্থ: বার্তায় 'রিডিং সেভ হয়েছে, কিন্তু প্রোফাইলের সর্বশেষ মান হালনাগাদ হয়নি'", msg.includes(`${STEP_READING} সেভ হয়েছে, কিন্তু ${STEP_LATEST} হয়নি`), msg);
  ok("ধাপ২ ব্যর্থ: বার্তায় ✔ নেই", !msg.includes("✔"));
  ok("ধাপ২ ব্যর্থ: লেজার ফাঁকা, চিহ্ন নেই", log.last.snap.unresolved === 0 && !("sn_unsynced" in st.m));
  // ফর্মে আবার চাপলে: একই ধাপ আবার, ধাপ১ idempotent (এখানে শুধু গণনা)
  await fb.submit("রিডিং", readingSteps(async () => { n1++; }, async () => { n2++; }), { path: "r1" });
  ok("আবার সাবমিটে দুই ধাপই চলে (একই আইডিতে লেখা, নতুন আইডি নয়)", n1 === 2 && n2 === 2); }
// ৩) ধাপ১ সফল না হলে ধাপ২ কখনো চলে না
{ const { fb } = mk(); let n2 = 0; let err;
  try { await fb.submit("রিডিং", readingSteps(async () => { throw new Error("১ ব্যর্থ"); }, async () => { n2++; }), { path: "r2" }); } catch (e) { err = e; }
  ok("ধাপ১ ব্যর্থ: ধাপ২ চলেনি", n2 === 0 && !!err);
  ok("ধাপ১ ব্যর্থ: সাধারণ বার্তা (আংশিক নয়)", submitErrorText(err).startsWith("সেভ করা যায়নি") && !submitErrorText(err).includes("সেভ হয়েছে")); }
// ৪) অফলাইন: ধাপ১ ঝুলে → Pending; ধাপ২ ধাপ১-এর পরে; চিহ্ন "1"; ফিরলে synced, চিহ্ন মোছা
{ const { fb, st, log } = mk(); const d1 = deferred(); let n2 = 0;
  const r = await fb.submit("রিডিং", readingSteps(() => d1.p, async () => { n2++; }), { path: "r3" });
  ok("ঝুলে: state pending", r.state === "pending");
  ok("ঝুলে: ধাপ২ এখনো চলেনি", n2 === 0);
  ok("ঝুলে: চিহ্ন বসেছে, মান ঠিক \"1\"", st.m.sn_unsynced === "1" && Object.keys(st.m).join() === "sn_unsynced");
  const h = html(log);
  ok("ঝুলে: চিপে ⏳ ও ১টি, ✔ নেই", h.includes("⏳") && h.includes("১টি সিঙ্ক বাকি") && !h.includes("✔"), h);
  d1.res(); await sleep(15);
  ok("ফিরলে: ধাপ২ চলল, সিঙ্ক হলো", n2 === 1 && log.synced.length === 1 && log.last.snap.unresolved === 0);
  ok("ফিরলে: চিহ্ন মোছা, চিপ ফাঁকা", !("sn_unsynced" in st.m) && html(log) === ""); }
// ৫) ধাপ১ সফল, ধাপ২ ঝুলে (Pending), পরে ধাপ২ ব্যর্থ → late-failed; বার্তা আংশিক; retry শুধু ধাপ২
{ const { fb, st, log } = mk(); const d2 = deferred(); let n1 = 0, n2 = 0, mode = "hang";
  const r = await fb.submit("রিডিং", readingSteps(async () => { n1++; }, () => { n2++; return mode === "hang" ? d2.p : Promise.resolve(); }), { path: "r4" });
  ok("ধাপ২ ঝুলে: pending", r.state === "pending");
  d2.rej(new Error("দেরিতে ব্যর্থ")); await sleep(15);
  const v = log.last.list[0];
  ok("late-failed, আংশিক বার্তা, ✔ নেই", v.state === "late-failed" && lateFailText(v) === `${STEP_READING} সেভ হয়েছে, কিন্তু ${STEP_LATEST} হয়নি।` && !lateFailText(v).includes("✔"), JSON.stringify(v));
  ok("ব্যানার: আবার-চেষ্টা ও বাদ-দিন বাটন, ✔ নেই", html(log).includes('data-act="sync-retry"') && html(log).includes('data-act="sync-discard"') && !html(log).includes("✔"));
  ok("চিহ্ন থেকে যায় (ব্যর্থ অমীমাংসিত)", st.m.sn_unsynced === "1");
  mode = "ok"; const rr = await fb.retry(v.id);
  ok("retry: শুধু ধাপ২ আবার চলল, ধাপ১ নয়", rr.state === "synced" && n1 === 1 && n2 === 2);
  ok("retry-র পর লেজার ফাঁকা, চিহ্ন মোছা", log.last.snap.unresolved === 0 && !("sn_unsynced" in st.m)); }
// ৬) দুইটি লেখা একসঙ্গে: A pending, B synced; B-র বার্তা A-র ফল বদলায় না
{ const { fb, log } = mk(); const dA = deferred();
  const pA = fb.submit("ওষুধ", () => dA.p, { path: "A" });
  const rB = await fb.submit("টিকা", async () => {}, { path: "B" });
  const rA = await pA;
  ok("B synced, A pending: আলাদা ফল", rB.state === "synced" && rA.state === "pending");
  ok("B-র টোস্ট ✔, A-র টোস্ট ✔ নয়", savedText(rB.state).includes("✔") && !savedText(rA.state).includes("✔"));
  ok("চিপে ঠিক ১টি বাকি", log.last.snap.pending === 1 && html(log).includes("১টি সিঙ্ক বাকি"));
  dA.res(); await sleep(15); }
// ৭) আগের সেশনের চিহ্ন (carried): এই সেশনের লেজার ফাঁকা হলেও মোছে না; releaseCarried-এর পর মোছে
{ const st = store(); st.setItem("sn_unsynced", "1"); const { fb, marker } = mk(st);
  ok("carried শনাক্ত", marker.isCarried() === true);
  await fb.submit("টিকা", async () => {}, { path: "C" });
  ok("এই সেশনের সফল সেভে carried চিহ্ন মোছেনি", st.m.sn_unsynced === "1");
  marker.releaseCarried(); marker.sync({ unresolved: 0, pending: 0, failed: 0, running: 0 });
  ok("releaseCarried-এর পর মোছা যায়", !("sn_unsynced" in st.m)); }
// ৮) স্টোরেজ ভাঙা হলেও ভাঙে না
{ const bad = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); }, removeItem() { throw new Error("x"); } };
  const { fb } = mk(bad); const d = deferred();
  let threw = false; try { const p = fb.submit("X", () => d.p, { path: "S" }); await p; d.res(); await sleep(10); } catch (e) { threw = true; }
  ok("স্টোরেজ ব্যর্থ হলেও সেভ-প্রবাহ ভাঙে না", !threw); }
// ৯) HTML: ফাঁকা, escape, ✔ কখনো নেই
{ ok("কিছু নেই → ফাঁকা", syncBarHtml({ unresolved: 0, pending: 0, failed: 0, running: 0 }, [], { esc, bn }) === "");
  const h = syncBarHtml({ unresolved: 2, pending: 1, failed: 1, running: 0 }, [{ id: 7, label: "<b>X</b>", state: "late-failed", canRetry: false, steps: [{ name: "ক", done: false }] }], { esc, bn });
  ok("লেবেল escape হয়", !h.includes("<b>X</b>") && h.includes("&lt;b&gt;"));
  ok("retry অনিরাপদ হলে বাটন নেই, ব্যাখ্যা আছে", !h.includes('data-act="sync-retry"') && h.includes("নিরাপদে আবার চালানো যায় না"));
  ok("ব্যর্থ-চিপ, ✔ নেই", h.includes("⚠") && !h.includes("✔")); }
// ১০) userMsg অগ্রাধিকার, আকার
{ const e = new Error("লেজার ভরা"); e.userMsg = true; ok("userMsg বার্তা সরাসরি", submitErrorText(e) === "লেজার ভরা");
  ok("approxBytes: অবজেক্টের দৈর্ঘ্য, ভাঙা হলে ০", approxBytes({ a: "বাংলা" }) > 0 && approxBytes((() => { const o = {}; o.o = o; return o; })()) === 0); }
ok("unhandledRejection ০", (await sleep(30), unhandled === 0), String(unhandled));
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস");
process.exit(fails ? 1 : 0);
