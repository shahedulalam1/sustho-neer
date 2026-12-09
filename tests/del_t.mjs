// fsops.purgeMemberDocs নকল Firestore দিয়ে: ক্রম, যাচাই-পাস, মাঝখানে ঢোকা নথি, ব্যর্থতা ও পুনরায়-চেষ্টা
import { purgeMemberDocs, SUBS } from "./fsops.mjs";
let fails = 0; const ok = (n, c, x = "") => { if (c) console.log("✓", n); else { fails++; console.log("✗", n, x); } };
function fake(opts = {}) {
  const data = new Map(); const log = []; let reads = 0; const heldUpdates = [];
  const snapOf = (path, lim) => { const pre = path + "/"; let ks = [...data.keys()].filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes("/")); if (lim) ks = ks.slice(0, lim); return { docs: ks.map((k) => ({ ref: { path: k } })) }; };
  const F = {
    doc: (db, ...p) => ({ path: p.join("/") }), collection: (db, ...p) => ({ path: p.join("/") }),
    query: (c, ...q) => ({ path: c.path, lim: (q.find((x) => x && x.lim) || {}).lim }), limit: (n) => ({ lim: n }),
    setDoc: async (r, d, o) => { log.push("set " + r.path); data.set(r.path, o && o.merge ? { ...(data.get(r.path) || {}), ...d } : d); },
    updateDoc: (r, d) => {
      const run = () => { if (!data.has(r.path)) { const e = new Error("NOT_FOUND"); e.code = "not-found"; throw e; } log.push("update " + r.path); data.set(r.path, { ...data.get(r.path), ...d }); };
      if (opts.holdFirstUpdate && !heldUpdates.length && !opts._held) { opts._held = true; return new Promise((res, rej) => heldUpdates.push(() => { try { run(); res(); } catch (e) { rej(e); } })); }
      return new Promise((res, rej) => { try { run(); res(); } catch (e) { rej(e); } }); },
    deleteDoc: async (r) => { log.push("del " + r.path); if (opts.deleteIgnored) return; data.delete(r.path); },
    getDocFromServer: async (r) => { if (opts.offline) { const e = new Error("offline"); e.code = "unavailable"; throw e; } return { exists: () => data.has(r.path), data: () => data.get(r.path) }; },
    getDocsFromServer: async (q) => { reads++; if (opts.offline) { const e = new Error("offline"); e.code = "unavailable"; throw e; } if (opts.onRead) opts.onRead(q.path, reads, data); const sn = snapOf(q.path, q.lim); if (opts.evilRefs) sn.docs.push({ ref: { path: "members/OTHER/readings/zz" } }); return sn; },
    writeBatch: () => { const ops = []; return { delete: (r) => ops.push(r.path), commit: () => {
      if (opts.failBatch && opts.failBatch(ops)) return Promise.reject(new Error("ব্যাচ ব্যর্থ"));
      const apply = () => { log.push("batch " + ops.length); ops.forEach((p) => data.delete(p)); };
      if (opts.hangBatch && opts.hangBatch(ops)) return new Promise((res, rej) => { (opts.held = opts.held || []).push({ apply: () => { apply(); res(); }, reject: () => rej(new Error("দেরিতে ব্যর্থ")) }); });
      apply(); return Promise.resolve(); } }; },
  };
  return { F, data, log, heldUpdates, opts, get reads() { return reads; } };
}
const seed = (d, id, n = 3) => { d.set("members/" + id, { name: "X", archived: true }); for (const s of SUBS) for (let i = 0; i < n; i++) d.set(`members/${id}/${s}/${i}`, { i }); d.set("members/other/medicines/1", { keep: true }); d.set("members/other", { name: "অন্য" }); };
// ১) স্বাভাবিক
let f = fake(); seed(f.data, "m1");
let r = await purgeMemberDocs(f.F, null, "m1");
ok("সব উপ-তথ্য ও সদস্য মোছা", ![...f.data.keys()].some((k) => k.startsWith("members/m1")), [...f.data.keys()].join());
ok("অন্য সদস্য অক্ষত", f.data.has("members/other") && f.data.has("members/other/medicines/1"));
ok("চিহ্ন আগে বসে, সদস্য মোছা সবার শেষে", f.log[0] === "update members/m1" && f.log[f.log.length - 1] === "del members/m1");
ok("যাচাই-পাস হয় (২ পাস: মোছা + ফাঁকা)", r.passes === 2);
// ২) মোছার মাঝখানে নতুন নথি ঢোকে (প্রথম পাসের পরে) → যাচাইয়ে ধরা পড়ে, মোছা হয়
f = fake({ onRead: (p, n, d) => { if (n === SUBS.length) d.set("members/m2/readings/late", { late: true }); } }); seed(f.data, "m2");
r = await purgeMemberDocs(f.F, null, "m2");
ok("মাঝে ঢোকা নথিও মোছা হয়", !f.data.has("members/m2/readings/late") && !f.data.has("members/m2"), [...f.data.keys()].join());
ok("তাই তিন পাস লাগে", r.passes === 3, r.passes);
// ৩) ক্রমাগত নথি ঢুকতে থাকলে: সদস্য মোছা হয় না, চিহ্ন থাকে, incomplete
let k = 0; f = fake({ onRead: (p, n, d) => { if (p.endsWith("/vaccines")) d.set("members/m3/vaccines/z" + k++, {}); } }); seed(f.data, "m3");
let e = null; try { await purgeMemberDocs(f.F, null, "m3", { maxPasses: 4 }); } catch (x) { e = x; }
ok("ফাঁকা না হলে incomplete ত্রুটি", !!e && e.incomplete === true);
ok("সদস্য থাকে ও deleting চিহ্ন আছে", f.data.has("members/m3") && f.data.get("members/m3").deleting === true && f.data.get("members/m3").name === "X");
// ৪) ব্যাচ ব্যর্থ → সদস্য থাকে; পরে আবার চেষ্টায় সফল
let fail = true; f = fake({ failBatch: () => fail }); seed(f.data, "m4");
e = null; try { await purgeMemberDocs(f.F, null, "m4"); } catch (x) { e = x; }
ok("ব্যাচ ব্যর্থ হলে সদস্য থাকে (আবার চেষ্টা সম্ভব)", !!e && f.data.has("members/m4") && f.data.get("members/m4").deleting === true);
fail = false; await purgeMemberDocs(f.F, null, "m4");
ok("আবার চেষ্টায় সব মোছে", ![...f.data.keys()].some((x) => x.startsWith("members/m4")));
// ৫) বড় তালিকা: ৪০০-র বেশি ব্যাচে ভাগ হয়
f = fake(); f.data.set("members/m5", { archived: true }); for (let i = 0; i < 950; i++) f.data.set(`members/m5/readings/${i}`, {});
await purgeMemberDocs(f.F, null, "m5");
ok("৯৫০ নথি: ব্যাচ ৪০০+৪০০+১৫০", f.log.filter((x) => x.startsWith("batch")).join() === "batch 400,batch 400,batch 150", f.log.join());
ok("সব ৬টি উপ-তালিকা পড়া হয় (তালিকা পূর্ণ)", SUBS.join() === "medicines,readings,visits,visitImages,vaccines,periods");
// ৬) অসম্পূর্ণ সদস্যের জন্য UI গার্ড (ডেমো স্টোর) — সদস্য deleting হলে আর্কাইভ তালিকায়, যোগ-ফর্ম বন্ধ
// ===== নতুন: সার্ভার-পড়া, টাইমআউট, বাতিল, সংঘর্ষ, গার্ড, বড় তালিকা =====
let unhandled = 0; process.on("unhandledRejection", () => { unhandled++; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const keysOf = (d, id) => [...d.keys()].filter((k) => k === "members/" + id || k.startsWith("members/" + id + "/"));
const code = async (p) => { try { await p; return "ok"; } catch (e) { return e.code || (e.incomplete ? "incomplete" : "err"); } };
// ক) আইডি-গার্ড: কোনো F-কল ছাড়াই থামে, প্রতিবেশী অক্ষত
for (const bad of ["", "E/readings/0/x", undefined, "../x", "a b", null]) {
  f = fake(); seed(f.data, "E"); const b = f.data.size;
  ok("খারাপ আইডি প্রত্যাখ্যাত: " + JSON.stringify(bad), (await code(purgeMemberDocs(f.F, null, bad))) === "bad-id" && f.data.size === b && f.log.length === 0 && f.reads === 0);
}
// খ) প্রতিবেশী: A মুছলে AB ও একই নামের অন্যজন অক্ষত
f = fake(); seed(f.data, "A"); seed(f.data, "AB"); seed(f.data, "A-1");
await purgeMemberDocs(f.F, null, "A", { expectName: "X" });
ok("A মুছলে AB ও A-1 অক্ষত", keysOf(f.data, "A").length === 0 && keysOf(f.data, "AB").length === 19 && keysOf(f.data, "A-1").length === 19, keysOf(f.data, "AB").length);
// গ) নাম না মেলা / আর্কাইভ না থাকা: কিছু লেখা হয় না
f = fake(); seed(f.data, "N"); const bN = f.data.size;
ok("নাম না মিললে কিছু লেখা হয় না", (await code(purgeMemberDocs(f.F, null, "N", { expectName: "অন্য" }))) === "name-mismatch" && f.log.length === 0 && f.data.size === bN);
f = fake(); seed(f.data, "N2"); f.data.set("members/N2", { name: "X", archived: false });
ok("আর্কাইভে না থাকলে প্রত্যাখ্যাত, কিছু লেখা হয় না", (await code(purgeMemberDocs(f.F, null, "N2"))) === "not-archived" && f.log.length === 0);
// ঘ) অফলাইন: সার্ভার-পড়া দ্রুত ব্যর্থ, কিছু লেখা হয় না
f = fake({ offline: true }); seed(f.data, "O"); const bO = f.data.size;
ok("অফলাইনে 'offline', কিছু লেখা/মোছা হয়নি", (await code(purgeMemberDocs(f.F, null, "O"))) === "offline" && f.log.length === 0 && f.data.size === bO);
// ঙ) সদস্য নেই, এতিম আছে: এতিম মোছে, স্টাব তৈরি হয় না
f = fake(); for (let i = 0; i < 3; i++) f.data.set("members/G/medicines/" + i, {});
await purgeMemberDocs(f.F, null, "G");
ok("সদস্য ছাড়া এতিম মোছা, সদস্য-নথি/স্টাব তৈরি হয়নি", keysOf(f.data, "G").length === 0 && !f.log.some((x) => x.startsWith("set ") || x === "update members/G"), f.log.join());
// চ) টাইমআউট: ঝুলন্ত কমিট → timeout; পরে কোনো নতুন F-কল নয়, ফিরলেও না, unhandled নয়
f = fake({ hangBatch: () => true }); seed(f.data, "T");
const t0 = Date.now(); const c1 = await code(purgeMemberDocs(f.F, null, "T", { deadlineMs: 60 }));
ok("ঝুলন্ত কমিটে timeout, দ্রুত ফেরা", c1 === "timeout" && Date.now() - t0 < 1000, c1);
ok("timeout-এ সদস্য নথি আছে (deleting চিহ্নসহ)", f.data.get("members/T") && f.data.get("members/T").deleting === true);
const logAt = f.log.length, readsAt = f.reads;
f.opts.held.forEach((h) => h.apply()); await sleep(80);
ok("timeout-এর পর পুরোনো ব্যাচ সফল হলেও পুরোনো চেইন নতুন কিছু ছোড়ে না (সদস্য মোছেনি)", f.reads === readsAt && f.log.filter((x) => x.startsWith("del ")).length === 0 && f.data.has("members/T"), f.log.slice(logAt).join());
// ছ) ঝুলন্ত কমিট পরে reject → unhandled নয়
f = fake({ hangBatch: () => true }); seed(f.data, "T2"); await code(purgeMemberDocs(f.F, null, "T2", { deadlineMs: 40 }));
f.opts.held.forEach((h) => h.reject()); await sleep(50);
ok("দেরিতে reject-এ unhandledRejection নেই", unhandled === 0, unhandled);
// জ) লক: চলাকালে busy; timeout-এর পর নতুন attempt অনুমোদিত ও সম্পন্ন; পুরোনো ব্যাচ পরে প্রয়োগ হলে ক্ষতি নেই
f = fake({ hangBatch: (ops) => !f.opts._once && (f.opts._once = true) }); seed(f.data, "L");
const pA = purgeMemberDocs(f.F, null, "L", { deadlineMs: 80 }); await sleep(10);
ok("চলাকালে দ্বিতীয় চেষ্টা 'busy'", (await code(purgeMemberDocs(f.F, null, "L"))) === "busy");
ok("প্রথম চেষ্টা timeout", (await code(pA)) === "timeout");
const r2 = await purgeMemberDocs(f.F, null, "L", { deadlineMs: 500 });
ok("timeout-এর পর নতুন চেষ্টা সম্পন্ন (সদস্য ও উপ-তথ্য নেই)", r2.ok === true && keysOf(f.data, "L").length === 0);
const readsL = f.reads, logL = f.log.length; (f.opts.held || []).forEach((h) => h.apply()); await sleep(60);
ok("পরে পুরোনো ব্যাচ প্রয়োগ হলেও স্টাব/নতুন নথি নেই, পুরোনো চেইন নতুন কল করে না", keysOf(f.data, "L").length === 0 && f.reads === readsL, keysOf(f.data, "L").join());
// ঝ) পুরোনো চিহ্ন (updateDoc) সদস্য মোছার পরে এলে: NOT_FOUND, স্টাব নয়
f = fake({ holdFirstUpdate: true }); seed(f.data, "U");
const pU = code(purgeMemberDocs(f.F, null, "U", { deadlineMs: 50 })); ok("চিহ্ন ঝুলে → timeout", (await pU) === "timeout");
await purgeMemberDocs(f.F, null, "U", { deadlineMs: 500 });
ok("দ্বিতীয় চেষ্টায় মোছা সম্পন্ন", keysOf(f.data, "U").length === 0);
f.heldUpdates.forEach((h) => h()); await sleep(20);
ok("দেরিতে আসা পুরোনো চিহ্ন নথি তৈরি করে না (স্টাব নেই), unhandled নয়", keysOf(f.data, "U").length === 0 && unhandled === 0);
// ঞ) মোছার পর সার্ভারে সদস্য থেকে গেলে 'unconfirmed', সফল নয়
f = fake({ deleteIgnored: true }); seed(f.data, "V");
ok("শেষ মোছা কার্যকর না হলে 'unconfirmed'", (await code(purgeMemberDocs(f.F, null, "V"))) === "unconfirmed");
// ট) বড় তালিকা: ২০৫০ নথি, একাধিক উপ-তালিকায় >৫০০, বড়-নথির উপ-তালিকা ছোট পৃষ্ঠায়
f = fake(); f.data.set("members/W", { name: "X", archived: true });
for (let i = 0; i < 2050; i++) f.data.set(`members/W/readings/${i}`, {}); for (let i = 0; i < 700; i++) f.data.set(`members/W/medicines/${i}`, {}); for (let i = 0; i < 25; i++) f.data.set(`members/W/visitImages/${i}`, {});
await purgeMemberDocs(f.F, null, "W");
const bs = f.log.filter((x) => x.startsWith("batch ")).map((x) => +x.slice(6));
ok("২০৫০+৭০০+২৫ নথি সব মোছা, ব্যাচ ≤ ৪০০", keysOf(f.data, "W").length === 0 && bs.every((n) => n <= 400) && bs.reduce((a, b) => a + b, 0) === 2775, bs.join());
ok("visitImages ১০-১০টির পৃষ্ঠায় (১০,১০,৫)", bs.filter((n) => n === 10).length >= 2 && bs.includes(5));
// ঠ) পৃষ্ঠা-সীমা: মোছা কার্যকর না হলে অনন্ত লুপ নয়
f = fake(); seed(f.data, "P", 3); const origDel = f.F.writeBatch; f.F.writeBatch = () => ({ delete() {}, commit: async () => {} });
ok("মোছা কার্যকর না হলে পৃষ্ঠা-সীমায় 'incomplete'", (await code(purgeMemberDocs(f.F, null, "P", { maxPages: 30 }))) === "incomplete" && f.data.has("members/P"));
// ড) ভুল পথের ref এলে কিছু মোছে না
f = fake({ evilRefs: true }); seed(f.data, "Q"); f.data.set("members/OTHER/readings/zz", { keep: true });
ok("অন্য সদস্যের পথ এলে 'bad-path', অন্যজন অক্ষত", (await code(purgeMemberDocs(f.F, null, "Q"))) === "bad-path" && f.data.has("members/OTHER/readings/zz"));
await sleep(50);
ok("পুরো স্যুটে unhandledRejection ০", unhandled === 0, unhandled);
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস"); process.exit(fails ? 1 : 0);
