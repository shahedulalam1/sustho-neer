// savefeedback.js: অবস্থা-রূপান্তর, একসঙ্গে অনেক লেখা, লেজার-সীমা, retry, ধাপ, unhandled rejection
import { createFeedback } from "./savefeedback.mjs";
let fails = 0; const ok = (n, c, x = "") => { if (c) console.log("✓", n); else { fails++; console.log("✗", n, x); } };
let unhandled = 0; process.on("unhandledRejection", () => { unhandled++; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const defer = () => { let res, rej; const p = new Promise((a, b) => { res = a; rej = b; }); return { p, res, rej }; };
const MS = 25;
const mk = (o = {}) => { const ev = { syn: [], late: [], chg: 0 }; const f = createFeedback({ ms: MS, onSynced: (e) => ev.syn.push(e), onLateFail: (e) => ev.late.push(e), onChange: () => ev.chg++, ...o }); return { f, ev }; };
const rej = async (p) => { try { await p; return null; } catch (e) { return e; } };

// ১) দ্রুত সফল
{ const { f } = mk(); const r = await f.submit("ওষুধ", async () => {}); ok("দ্রুত সফল → synced, লেজার ফাঁকা", r.state === "synced" && f.snapshot().unresolved === 0); }
// ২) দ্রুত ব্যর্থ: ত্রুটি, লেজারে নেই (ফর্ম খোলা, ড্রাফট একই)
{ const { f } = mk(); const e = await rej(f.submit("ওষুধ", async () => { throw new Error("boom"); })); ok("দ্রুত ব্যর্থ → ত্রুটি, লেজারে নেই", e && e.message === "boom" && f.snapshot().unresolved === 0); }
// ৩) ঝুলে → pending → পরে সফল
{ const { f, ev } = mk(); const d = defer(); const r = await f.submit("রিডিং", () => d.p);
  ok("ঝুলে থাকলে pending", r.state === "pending" && f.snapshot().pending === 1);
  d.res(); await sleep(5);
  ok("পরে সফল → লেজার ফাঁকা, onSynced একবার", f.snapshot().unresolved === 0 && ev.syn.length === 1 && ev.syn[0].label === "রিডিং"); }
// ৪) ঝুলে → pending → পরে ব্যর্থ
{ const { f, ev } = mk(); const d = defer(); await f.submit("টিকা", () => d.p); d.rej(new Error("denied")); await sleep(5);
  ok("পরে ব্যর্থ → late-failed লেজারে থাকে, onLateFail লেবেলসহ", f.snapshot().failed === 1 && ev.late.length === 1 && ev.late[0].label === "টিকা" && f.snapshot().pending === 0); }
// ৫) একসঙ্গে অনেক লেখা: নিজস্ব ফলাফল, মিশে না যাওয়া
{ const { f, ev } = mk(); const dA = defer(), dB = defer(), dC = defer();
  const pA = f.submit("A", () => dA.p, { path: "m/1/a" }); const rB = await f.submit("B", async () => {}, { path: "m/1/b" }); const rA = await pA;
  ok("A pending, B synced, কেউ কারও অবস্থা পায় না", rA.state === "pending" && rB.state === "synced" && f.snapshot().pending === 1);
  const rC = await f.submit("C", () => dC.p, { path: "m/1/c" });
  ok("A ও C pending → গণনা ২", rC.state === "pending" && f.snapshot().pending === 2);
  dA.res(); await sleep(5);
  ok("A সিঙ্ক → গণনা ১, শুধু A-র onSynced", f.snapshot().pending === 1 && ev.syn.length === 1 && ev.syn[0].label === "A");
  dC.rej(new Error("x")); await sleep(5);
  ok("C দেরিতে ব্যর্থ → শুধু C-র সতর্কতা, pending ০, failed ১", ev.late.length === 1 && ev.late[0].label === "C" && f.snapshot().pending === 0 && f.snapshot().failed === 1);
  // একই লেবেল, আলাদা আইডি
  const d1 = defer(), d2 = defer(); await f.submit("একই", () => d1.p); await f.submit("একই", () => d2.p);
  d1.res(); await sleep(5); ok("একই লেবেলের দুটি লেখা আলাদা এন্ট্রি", f.list().filter((x) => x.label === "একই").length === 1); }
// ৬) লেজার-সীমা: ২১তম লেখা শুরুই হয় না; কোনো এন্ট্রি বাদ যায় না
{ const { f } = mk({ maxEntries: 20 }); const ds = []; for (let i = 0; i < 20; i++) { const d = defer(); ds.push(d); await f.submit("e" + i, () => d.p); }
  let ran = false; const e = await rej((async () => f.submit("২১", async () => { ran = true; }))());
  ok("২১তম প্রত্যাখ্যাত (ledger-full), run ডাকা হয়নি", e && e.userMsg && e.code === "ledger-full" && ran === false);
  ok("২০টি এন্ট্রি অক্ষত", f.snapshot().unresolved === 20);
  ds[0].rej(new Error("x")); await sleep(5);
  const e2 = await rej((async () => f.submit("২১খ", async () => { ran = true; }))());
  ok("late-failed ও সীমায় গোনা: জায়গা খালি হয় না", e2 && e2.code === "ledger-full" && f.snapshot().failed === 1);
  ok("discard শুধু late-failed-এ; pending-এ নয়", f.discard(f.list().find((x) => x.state === "pending").id) === false && f.discard(f.list().find((x) => x.state === "late-failed").id) === true && f.snapshot().unresolved === 19);
  const r = await f.submit("২১গ", async () => {}); ok("জায়গা হলে আবার চলে", r.state === "synced"); }
{ const { f } = mk({ maxBytes: 1000 }); const d = defer(); await f.submit("বড়", () => d.p, { bytes: 800 });
  const e = await rej((async () => f.submit("আরও", async () => {}, { bytes: 300 }))()); ok("আকার-সীমা ছাড়ালে প্রত্যাখ্যাত", e && e.code === "ledger-full");
  const r = await f.submit("ছোট", async () => {}, { bytes: 100 }); ok("সীমার মধ্যে চলে", r.state === "synced"); }
// ৭) retry: একই ড্রাফট-আইডিতে ১টি নথি; নকল স্টোর (path অনুযায়ী set)
{ const store = new Map(); const { f } = mk(); let failFirst = true; const d = defer();
  const draft = { id: "D1", createdAt: 111 };
  const write = () => new Promise((res, rej2) => { if (failFirst) { failFirst = false; d.p.then(() => rej2(new Error("server-no"))); } else { store.set("m/1/medicines/" + draft.id, { name: "X", createdAt: draft.createdAt }); res(); } });
  await f.submit("ওষুধ X", write, { path: "m/1/medicines/D1" }); d.res(); await sleep(5);
  const id = f.list()[0].id; ok("late-failed, retry সম্ভব", f.list()[0].canRetry === true);
  const rr = f.retry(id); const dup = await rej((async () => f.retry(id))()); ok("retry চলাকালে দ্বিতীয় retry প্রত্যাখ্যাত", dup && dup.code === "busy");
  const r = await rr; ok("retry সফল, লেজার ফাঁকা", r.state === "synced" && f.snapshot().unresolved === 0);
  ok("একই আইডি/createdAt-এ ঠিক ১টি নথি", store.size === 1 && store.get("m/1/medicines/D1").createdAt === 111);
  // একই ক্লোজার আবার চালালেও (পুনঃ-সাবমিট) একই নথি
  await f.submit("ওষুধ X আবার", write, { path: "m/1/medicines/D1" }); ok("পুনঃ-সাবমিটেও ১টি নথি", store.size === 1); }
// ৮) পুরোনো seq-এর retry নতুন লেখা overwrite করতে পারে না
{ const { f } = mk(); const d1 = defer(); await f.submit("সম্পাদনা-২", () => d1.p, { path: "m/1" }); d1.rej(new Error("x")); await sleep(5);
  const id1 = f.list()[0].id; ok("একমাত্র লেখা: retry সম্ভব", f.list()[0].canRetry === true);
  await f.submit("সম্পাদনা-৩", async () => {}, { path: "m/1" }); // নতুন, সফল
  ok("নতুন লেখার পর পুরোনোর retry নিষিদ্ধ", f.get(id1).canRetry === false);
  const e = await rej((async () => f.retry(id1))()); ok("retry() 'no-retry' দেয়", e && e.code === "no-retry"); }
// ৯) প্রথম ব্যর্থ, দ্বিতীয় সফল / প্রথম সফল, দ্বিতীয় ব্যর্থ
{ const { f } = mk(); const a = defer(), b = defer(); await f.submit("১", () => a.p, { path: "p" }); await f.submit("২", () => b.p, { path: "p" });
  b.res(); a.rej(new Error("x")); await sleep(5);
  const l = f.list(); ok("প্রথম ব্যর্থ + দ্বিতীয় সফল: প্রথম late-failed, retry নিষিদ্ধ", l.length === 1 && l[0].label === "১" && l[0].canRetry === false);
  const { f: g } = mk(); const c = defer(), d = defer(); await g.submit("১", () => c.p, { path: "q" }); await g.submit("২", () => d.p, { path: "q" });
  c.res(); d.rej(new Error("x")); await sleep(5);
  const l2 = g.list(); ok("প্রথম সফল + দ্বিতীয় ব্যর্থ: দ্বিতীয় late-failed, retry সম্ভব", l2.length === 1 && l2[0].label === "২" && l2[0].canRetry === true); }
// ১০) একাধিক ধাপ: সম্পন্ন ধাপ retry-তে আবার চলে না; অনিরাপদ ধাপে retry নেই
{ const { f } = mk(); let s1 = 0, s2 = 0, fail2 = true;
  const steps = [{ name: "রিডিং", run: async () => { s1++; } }, { name: "syncLatest", run: async () => { s2++; if (fail2) { fail2 = false; await sleep(MS + 15); throw new Error("x"); } } }];
  const r = await f.submit("রিডিং+সিঙ্ক", steps, { path: "m/1" }); await sleep(40);
  ok("ধাপ ১ সফল, ধাপ ২ ঝুলে/ব্যর্থ → late-failed", r.state === "pending" && f.snapshot().failed === 1 && s1 === 1 && s2 === 1);
  await f.retry(f.list()[0].id); ok("retry শুধু ধাপ ২ চালায় (ধাপ ১ আবার নয়)", s1 === 1 && s2 === 2 && f.snapshot().unresolved === 0); }
{ const { f } = mk(); let n = 0; const steps = [{ name: "অনিরাপদ", idempotent: false, run: async () => { n++; await sleep(MS + 15); throw new Error("x"); } }];
  await f.submit("অনিরাপদ", steps, { path: "z" }); await sleep(40);
  ok("অনিরাপদ (non-idempotent) ধাপে retry নিষিদ্ধ", f.list()[0].canRetry === false && ((await rej((async () => f.retry(f.list()[0].id))())) || {}).code === "no-retry" && n === 1); }
// ১১) retry ব্যর্থ হলে আবার late-failed, লেজারে থাকে
{ const { f } = mk(); let n = 0; await f.submit("x", async () => { n++; if (n === 1) await sleep(MS + 15); throw new Error("a"); }); await sleep(40);
  const e = await rej(f.retry(f.list()[0].id)); ok("retry দ্রুত ব্যর্থ → ত্রুটি, এন্ট্রি late-failed থাকে", e && f.snapshot().failed === 1); }
// ১২) সমস্ত পথে unhandledRejection নেই; ইভেন্ট-হ্যান্ডলারের ত্রুটি লেজার ভাঙে না
{ const { f } = mk({ onChange: () => { throw new Error("UI"); }, onSynced: () => { throw new Error("UI2"); } }); const d = defer(); const r = await f.submit("ui-ত্রুটি", () => d.p); d.res(); await sleep(5);
  ok("UI-হ্যান্ডলার ছুঁড়লেও লেজার ঠিক", r.state === "pending" && f.snapshot().unresolved === 0); }
await sleep(30);
ok("পুরো স্যুটে unhandledRejection ০", unhandled === 0, unhandled);
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস"); process.exit(fails ? 1 : 0);
