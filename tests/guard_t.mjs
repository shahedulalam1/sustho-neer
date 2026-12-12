// syncguard.js + syncui.js (P2-d): শুরুর যাচাই, লগআউট-গার্ড। শর্ত: resolve ≠ সফল; "থাকুন" কিছু বদলায় না; অমীমাংসিতে signOut শুধু "তবুও লগআউট"-এ।
import { createFeedback, createMarker } from "./savefeedback.mjs";
import { probe, getSyncState, startupCheck, createLogoutFlow } from "./syncguard.mjs";
import { CARRY_TEXT, LOGOUT_TEXT, carryBarHtml, logoutDialogHtml } from "./syncui.mjs";

let fails = 0, unhandled = 0;
process.on("unhandledRejection", () => { unhandled++; });
const ok = (name, cond, extra = "") => { if (cond) console.log("✓", name); else { fails++; console.log("✗", name, extra); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const deferred = () => { let res, rej; const p = new Promise((a, b) => { res = a; rej = b; }); p.catch(() => {}); return { p, res, rej }; };
// গণনাসহ স্টোরেজ: কতবার পড়া/লেখা/মোছা হলো দেখার জন্য
const store = (init = {}) => { const m = { ...init }; const n = { get: 0, set: 0, del: 0 };
  return { m, n, getItem: (k) => { n.get++; return k in m ? m[k] : null; }, setItem: (k, v) => { n.set++; m[k] = String(v); }, removeItem: (k) => { n.del++; delete m[k]; } }; };
const FORBIDDEN = /✔|সফল|সিঙ্ক হয়েছে|সেভ হয়েছে/;

// ১) probe
{ const a = probe(() => Promise.resolve(), { ms: 30 }); ok("probe: দ্রুত → settled", (await a.first) === "settled");
  const d = deferred(); const b = probe(() => d.p, { ms: 20 });
  ok("probe: ঝুলে → hung", (await b.first) === "hung"); d.res(); ok("probe: পরে final settled", (await b.final) === "settled");
  const e = probe(() => Promise.reject(new Error("x")), { ms: 30 }); ok("probe: reject → error", (await e.first) === "error" && (await e.final) === "error");
  const f = probe(() => { throw new Error("sync"); }, { ms: 30 }); ok("probe: সিঙ্ক throw → error", (await f.first) === "error");
  const g = probe(undefined, { ms: 30 }); ok("probe: wait নেই → settled", (await g.first) === "settled");
  const d2 = deferred(); const h = probe(() => d2.p, { ms: 15 }); await h.first; d2.rej(new Error("late")); ok("probe: ঝুলে থেকে পরে reject → final error", (await h.final) === "error"); }

// ২) getSyncState: শুধু-পড়া, unresolved সূত্র
const mkLedger = () => createFeedback({ ms: 20 });
{ const st = store(); const marker = createMarker(st); const base = { ...st.n };
  const ledger = mkLedger();
  const s1 = await getSyncState({ ledger, marker, wait: () => Promise.resolve(), ms: 30 });
  ok("কিছু নেই, settled → unresolved নয়", s1.unresolved === false && s1.firestore === "settled");
  ok("getSyncState কোনো লেখা/মোছা করে না", st.n.set === base.set && st.n.del === base.del, JSON.stringify(st.n));
  const d = deferred(); const rr = await ledger.submit("X", () => d.p, { path: "p" });
  const s2 = await getSyncState({ ledger, marker, wait: () => Promise.resolve(), ms: 30 });
  ok("লেজারে pending, Firestore settled → তবু unresolved", rr.state === "pending" && s2.unresolved === true);
  d.res(); await sleep(15);
  const hang = deferred();
  const s3 = await getSyncState({ ledger, marker, wait: () => hang.p, ms: 20 });
  ok("Firestore ঝুলে → unresolved", s3.firestore === "hung" && s3.unresolved === true);
  const s4 = await getSyncState({ ledger, marker, wait: () => Promise.reject(new Error("user")), ms: 30 });
  ok("Firestore reject → unresolved (অজানা)", s4.firestore === "error" && s4.unresolved === true);
  const s5 = await getSyncState({ ledger, marker, wait: undefined, ms: 30 });
  ok("ডেমো (wait নেই) → unresolved নয়", s5.unresolved === false); }
// ৩) চিহ্ন আছে, যাচাই settled → ব্লক নয় (কিছু আটকে নেই), কিন্তু যাচাই ঝুলে → ব্লক
{ const st = store({ sn_unsynced: "1" }); const marker = createMarker(st); const ledger = mkLedger();
  const a = await getSyncState({ ledger, marker, wait: () => Promise.resolve(), ms: 30 });
  ok("চিহ্ন আছে + settled → unresolved নয়, চিহ্ন অক্ষত", a.unresolved === false && a.marker.set === true && st.m.sn_unsynced === "1");
  const hg = deferred(); const b = await getSyncState({ ledger, marker, wait: () => hg.p, ms: 20 });
  ok("চিহ্ন আছে + ঝুলে → unresolved", b.unresolved === true); }

// ৪) শুরুর যাচাই
{ let calls = 0; const wait = () => { calls++; return Promise.resolve(); };
  const none = await startupCheck({ marker: createMarker(store()), wait, ms: 30 });
  ok("চিহ্ন নেই → কিছু করে না, wait ডাকে না", none.kind === "none" && calls === 0);
  const m1 = createMarker(store({ sn_unsynced: "1" }));
  ok("চিহ্ন আছে + দ্রুত resolve → settled", (await startupCheck({ marker: m1, wait, ms: 30 })).kind === "settled" && calls === 1);
  const hg = deferred(); const m2 = createMarker(store({ sn_unsynced: "1" }));
  const r2 = await startupCheck({ marker: m2, wait: () => hg.p, ms: 20 });
  ok("ঝুলে → hung", r2.kind === "hung"); hg.res(); ok("hung-এর পরে resolve → final settled", (await r2.final) === "settled");
  const m3 = createMarker(store({ sn_unsynced: "1" }));
  ok("reject → error", (await startupCheck({ marker: m3, wait: () => Promise.reject(new Error("u")), ms: 30 })).kind === "error"); }
// ৫) শর্ত ১: কোনো বার্তায় ✔/সফল/সিঙ্ক হয়েছে/সেভ হয়েছে নেই
{ for (const k of Object.keys(CARRY_TEXT)) ok(`বার্তা '${k}': নিষিদ্ধ শব্দ নেই`, !FORBIDDEN.test(CARRY_TEXT[k]) && !FORBIDDEN.test(carryBarHtml(k, { esc })), CARRY_TEXT[k]);
  ok("লগআউট-ঘরের বার্তায় নিষিদ্ধ শব্দ নেই", !FORBIDDEN.test(LOGOUT_TEXT) && !FORBIDDEN.test(logoutDialogHtml({ esc })));
  ok("hung-এ বাটন নেই; settled/unknown-এ 'ঠিক আছে'", !carryBarHtml("hung", { esc }).includes("button") && carryBarHtml("settled", { esc }).includes("carry-dismiss") && carryBarHtml("unknown", { esc }).includes("carry-dismiss"));
  ok("kind null/অচেনা → ফাঁকা", carryBarHtml(null, { esc }) === "" && carryBarHtml("x", { esc }) === ""); }
// ৬) ঘরের গঠন: backdrop ও box sibling; "থাকুন" ডিফল্ট, "তবুও লগআউট" আলাদা
{ const h = logoutDialogHtml({ esc });
  ok("backdrop-এ logout-stay, box তার ভেতরে নয় (sibling)", h.startsWith('<div class="dlg-back" data-act="logout-stay"></div><div class="dlg-box">'));
  ok("দুটি বাটন: থাকুন ও তবুও লগআউট", h.includes('data-act="logout-stay" id="dlgstay">থাকুন') && h.includes('data-act="logout-force">তবুও লগআউট')); }
// ৭) লগআউট-প্রবাহ
const mkFlow = (stateFn) => { const c = { signOut: 0, shown: 0, hidden: 0, state: 0 };
  const flow = createLogoutFlow({ state: async () => { c.state++; return stateFn(); }, showDialog: () => { c.shown++; }, hideDialog: () => { c.hidden++; }, signOut: async () => { c.signOut++; } });
  return { flow, c }; };
{ const { flow, c } = mkFlow(() => ({ unresolved: false }));
  ok("কিছু অমীমাংসিত নয় → সরাসরি লগআউট, ঘর নয়", (await flow.request()) === "done" && c.signOut === 1 && c.shown === 0); }
{ const { flow, c } = mkFlow(() => ({ unresolved: true }));
  const r = await flow.request();
  ok("অমীমাংসিত → signOut নয়, ঘর দেখায়", r === "asked" && c.signOut === 0 && c.shown === 1);
  await flow.request(); await flow.request();
  ok("বারবার চাপলেও signOut কখনো হয় না", c.signOut === 0 && c.shown === 3);
  const before = { ...c };
  ok("'থাকুন': শুধু ঘর বন্ধ", flow.stay() === "stayed" && c.hidden === before.hidden + 1);
  ok("'থাকুন': signOut/state কিছুই ডাকেনি", c.signOut === 0 && c.state === before.state);
  ok("'তবুও লগআউট': ঠিক একবার signOut", (await flow.force()) === "done" && c.signOut === 1 && c.hidden === before.hidden + 2); }
{ const { flow, c } = mkFlow(() => { throw new Error("যাচাই ভাঙল"); });
  ok("যাচাই নিজেই ব্যর্থ → ব্লক (signOut নয়)", (await flow.request()) === "asked" && c.signOut === 0); }
{ const d = deferred(); const c = { signOut: 0, state: 0 };
  const flow = createLogoutFlow({ state: async () => { c.state++; await d.p; return { unresolved: true }; }, showDialog() {}, hideDialog() {}, signOut: async () => { c.signOut++; } });
  const p1 = flow.request(); const p2 = flow.request(); d.res();
  ok("দ্রুত দুইবার চাপা: দ্বিতীয়টি busy, যাচাই একবার", (await p2) === "busy" && (await p1) === "asked" && c.state === 1 && c.signOut === 0); }
// ৮) "থাকুন"-এর সময় স্টোরেজ/চিহ্ন অক্ষত (ক্যাশ/সেশনের প্রতিনিধি): লেখা-মোছা-গণনা অপরিবর্তিত
{ const st = store({ sn_unsynced: "1" }); const marker = createMarker(st); const ledger = mkLedger(); const hg = deferred();
  let signOut = 0;
  const flow = createLogoutFlow({ state: () => getSyncState({ ledger, marker, wait: () => hg.p, ms: 20 }), showDialog() {}, hideDialog() {}, signOut: async () => { signOut++; } });
  const snapBefore = JSON.stringify(st.m); const nb = { set: st.n.set, del: st.n.del };
  await flow.request(); flow.stay();
  ok("'থাকুন': স্টোরেজে কোনো লেখা/মোছা নেই, চিহ্ন অক্ষত", st.n.set === nb.set && st.n.del === nb.del && JSON.stringify(st.m) === snapBefore);
  ok("'থাকুন': signOut হয়নি", signOut === 0); }
ok("unhandledRejection ০", (await sleep(30), unhandled === 0), String(unhandled));
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস");
process.exit(fails ? 1 : 0);
