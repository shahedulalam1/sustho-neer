// fsops.purgeMemberDocs নকল Firestore দিয়ে: ক্রম, যাচাই-পাস, মাঝখানে ঢোকা নথি, ব্যর্থতা ও পুনরায়-চেষ্টা
import { purgeMemberDocs, SUBS } from "./fsops.mjs";
let fails = 0; const ok = (n, c, x = "") => { if (c) console.log("✓", n); else { fails++; console.log("✗", n, x); } };
function fake(opts = {}) {
  const data = new Map(); const log = []; let reads = 0;
  const F = {
    doc: (db, ...p) => ({ path: p.join("/") }), collection: (db, ...p) => ({ path: p.join("/") }),
    setDoc: async (r, d, o) => { log.push("set " + r.path); data.set(r.path, o && o.merge ? { ...(data.get(r.path) || {}), ...d } : d); },
    deleteDoc: async (r) => { log.push("del " + r.path); data.delete(r.path); },
    getDocs: async (c) => { reads++; if (opts.onRead) opts.onRead(c.path, reads, data); const pre = c.path + "/"; return { docs: [...data.keys()].filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes("/")).map((k) => ({ ref: { path: k } })) }; },
    writeBatch: () => { const ops = []; return { delete: (r) => ops.push(r.path), commit: async () => { if (opts.failBatch && opts.failBatch(ops)) throw new Error("ব্যাচ ব্যর্থ"); log.push("batch " + ops.length); ops.forEach((p) => data.delete(p)); } }; },
  };
  return { F, data, log, get reads() { return reads; } };
}
const seed = (d, id, n = 3) => { d.set("members/" + id, { name: "X", archived: true }); for (const s of SUBS) for (let i = 0; i < n; i++) d.set(`members/${id}/${s}/${i}`, { i }); d.set("members/other/medicines/1", { keep: true }); d.set("members/other", { name: "অন্য" }); };
// ১) স্বাভাবিক
let f = fake(); seed(f.data, "m1");
let r = await purgeMemberDocs(f.F, null, "m1");
ok("সব উপ-তথ্য ও সদস্য মোছা", ![...f.data.keys()].some((k) => k.startsWith("members/m1")), [...f.data.keys()].join());
ok("অন্য সদস্য অক্ষত", f.data.has("members/other") && f.data.has("members/other/medicines/1"));
ok("চিহ্ন আগে বসে, সদস্য মোছা সবার শেষে", f.log[0] === "set members/m1" && f.log[f.log.length - 1] === "del members/m1");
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
f = fake(); f.data.set("members/m5", {}); for (let i = 0; i < 950; i++) f.data.set(`members/m5/readings/${i}`, {});
await purgeMemberDocs(f.F, null, "m5");
ok("৯৫০ নথি: ব্যাচ ৪০০+৪০০+১৫০", f.log.filter((x) => x.startsWith("batch")).join() === "batch 400,batch 400,batch 150", f.log.join());
ok("সব ৬টি উপ-তালিকা পড়া হয় (তালিকা পূর্ণ)", SUBS.join() === "medicines,readings,visits,visitImages,vaccines,periods");
// ৬) অসম্পূর্ণ সদস্যের জন্য UI গার্ড (ডেমো স্টোর) — সদস্য deleting হলে আর্কাইভ তালিকায়, যোগ-ফর্ম বন্ধ
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস"); process.exit(fails ? 1 : 0);
