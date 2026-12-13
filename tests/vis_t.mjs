// ভিজিট (P2-c): আকার-হিসাব (UTF-8), সীমা, ছবি ছাড়া/সহ, একটি পারমাণবিক ব্যাচ, স্থির আইডি, নিরাপদ retry
import { docBytes, valueBytes, planVisit, commitVisit, DOC_LIMIT } from "./fsops.mjs";
import { createFeedback } from "./savefeedback.mjs";

let fails = 0, unhandled = 0;
process.on("unhandledRejection", () => { unhandled++; });
const ok = (name, cond, extra = "") => { if (cond) console.log("✓", name); else { fails++; console.log("✗", name, extra); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const deferred = () => { let res, rej; const p = new Promise((a, b) => { res = a; rej = b; }); p.catch(() => {}); return { p, res, rej }; };

// নকল Firestore: ব্যাচ পারমাণবিক (update-এ নথি না থাকলে পুরো ব্যাচ ব্যর্থ), কলের গণনা, কমিট ঝোলানো যায়
const mkF = () => { const data = new Map(); const log = { batches: 0, ops: [], calls: 0, hold: null, failNext: null };
  const F = { data, log,
    doc: (db, ...p) => ({ path: p.join("/") }),
    deleteField: () => ({ __delete: true }),
    writeBatch: () => { log.calls++; const ops = [];
      return { set: (r, d) => { ops.push({ k: "set", path: r.path, d }); }, update: (r, d) => { ops.push({ k: "update", path: r.path, d }); }, delete: (r) => { ops.push({ k: "delete", path: r.path }); },
        commit: async () => { log.batches++; log.ops.push(ops);
          if (log.hold) await log.hold; if (log.failNext) { const e = log.failNext; log.failNext = null; throw e; }
          for (const o of ops) if (o.k === "update" && !data.has(o.path)) throw new Error("NOT_FOUND");
          for (const o of ops) { if (o.k === "set") data.set(o.path, o.d); else if (o.k === "delete") data.delete(o.path); else { const cur = { ...data.get(o.path) }; for (const [k, v] of Object.entries(o.d)) { if (v && v.__delete) delete cur[k]; else cur[k] = v; } data.set(o.path, cur); } } } }; } };
  return F; };
const V = { doctor: "ডা. রহমান", place: "ঢাকা", date: "2026-12-04", followUp: "", reason: "জ্বর", note: "বিশ্রাম", fee: 500, medCost: 0, testCost: 0 };
const img = (n) => "data:image/jpeg;base64," + "A".repeat(n);

// ১) আকার-হিসাব: UTF-8 বাইট ≠ দৈর্ঘ্য
{ ok("ASCII: বাইট = দৈর্ঘ্য + ১", valueBytes("abc") === 4);
  ok("বাংলা অক্ষর ৩ বাইট", valueBytes("ক") === 4 && valueBytes("কখ") === 7, String(valueBytes("কখ")));
  ok("ইমোজি ৪ বাইট", valueBytes("😀") === 5);
  ok(".length নয়, বাইট ধরা হয়", valueBytes("বাংলা") !== "বাংলা".length + 1);
  const p = ["members", "m1", "visitImages", "v1"];
  const expected = ("members".length + 1) + ("m1".length + 1) + ("visitImages".length + 1) + ("v1".length + 1) + 16 + ("images".length + 1) + ("x".length + 1) + 32;
  ok("নথির আকার: নাম + ফিল্ড-নাম + মান + ৩২ (ডকের সূত্র)", docBytes(p, { images: ["x"] }) === expected, `${docBytes(p, { images: ["x"] })} vs ${expected}`); }
// ২) সীমানা: ঠিক ৯০০,০০০ → পাস; ৯০০,০০১ → প্রত্যাখ্যাত; কিছু লেখার আগেই
{ const base = planVisit("m1", "v1", { ...V, images: [""] }, { create: true, createdAt: 1 });
  const n = DOC_LIMIT - base.images.bytes;
  const at = planVisit("m1", "v1", { ...V, images: ["A".repeat(n)] }, { create: true, createdAt: 1 });
  ok("ঠিক সীমায় (৯০০,০০০) পাস", at.images.bytes === DOC_LIMIT, String(at.images.bytes));
  let err; try { planVisit("m1", "v1", { ...V, images: ["A".repeat(n + 1)] }, { create: true, createdAt: 1 }); } catch (e) { err = e; }
  ok("৯০০,০০১ প্রত্যাখ্যাত, userMsg ও পরিষ্কার বার্তা", !!err && err.userMsg === true && err.code === "too-big" && err.message.includes("ছবি"), err && err.message);
  // বাংলা অক্ষরে .length সীমার নিচে কিন্তু বাইটে সীমার ওপরে
  const bn = "ক".repeat(Math.ceil((DOC_LIMIT - base.images.bytes) / 3) + 5);
  ok("বাংলা: দৈর্ঘ্য ৯০০,০০০-এর নিচে, তবু বাইটে সীমা ছাড়ালে প্রত্যাখ্যাত", bn.length < DOC_LIMIT && (() => { try { planVisit("m1", "v1", { ...V, images: [bn] }, { create: true, createdAt: 1 }); return false; } catch (e) { return e.code === "too-big"; } })());
  let e2; try { planVisit("m1", "v1", { ...V, note: "ক".repeat(DOC_LIMIT) }, { create: true, createdAt: 1 }); } catch (e) { e2 = e; }
  ok("নোট অতি বড় → লেখা-বিষয়ক বার্তা", !!e2 && e2.code === "too-big" && e2.message.includes("লেখা")); }
// ৩) ৩টি সর্বোচ্চ-বৈধ ছবি (ফর্মের সীমা: প্রতিটি ≤ ২০০KB ডিকোডেড ≈ ২৭০K base64)
{ const three = [img(270000), img(270000), img(270000)];
  const p = planVisit("m1", "v1", { ...V, images: three }, { create: true, createdAt: 1 });
  ok("৩টি বৈধ ছবি সীমার মধ্যে", p.images.bytes < DOC_LIMIT && p.images.bytes > 810000, String(p.images.bytes)); }
// ৪) গঠন: ছবি ছাড়া / ছবি-সহ; payload একই অবজেক্ট; কী-তালিকা
{ const none = planVisit("m1", "v2", { ...V, images: [] }, { create: true, createdAt: 5 });
  ok("ছবি ছাড়া: ছবির নথি নেই, imageCount ০, createdAt বসে", none.images === null && none.visit.payload.imageCount === 0 && none.visit.payload.createdAt === 5 && !("images" in none.visit.payload));
  const withI = planVisit("m1", "v3", { ...V, images: [img(10), img(20)] }, { create: true, createdAt: 5 });
  ok("ছবি-সহ: imageCount ২, ছবির নথিতে শুধু images", withI.visit.payload.imageCount === 2 && Object.keys(withI.images.payload).join() === "images");
  const F = mkF(); await commitVisit(F, "db", withI);
  const op = F.log.ops[0].find((o) => o.path === "members/m1/visitImages/v3");
  ok("লেখা payload ঠিক সেই একই অবজেক্ট (Object.is)", !!op && Object.is(op.d, withI.images.payload));
  ok("bytes ঠিক লেখা payload-এর হিসাব", withI.images.bytes === docBytes(withI.images.path, op.d) && withI.visit.bytes === docBytes(withI.visit.path, F.log.ops[0][0].d));
  ok("একটি ব্যাচে ঠিক ২টি লেখা (ভিজিট + ছবি)", F.log.batches === 1 && F.log.ops[0].length === 2);
  ok("ব্যাচে ভিজিট-নথির payload-এ createdAt ড্রাফট থেকে", F.data.get("members/m1/visits/v3").createdAt === 5); }
// ৫) পারমাণবিক: update-এ নথি না থাকলে ব্যাচ পুরো ব্যর্থ, ছবি লেখা হয় না
{ const F = mkF(); const plan = planVisit("m1", "ghost", { ...V, images: [img(5)] }, { create: false });
  let err; try { await commitVisit(F, "db", plan); } catch (e) { err = e; }
  ok("না-থাকা ভিজিট update → ব্যর্থ", !!err);
  ok("ব্যর্থ ব্যাচে ছবির নথিও লেখা হয়নি (পারমাণবিক)", !F.data.has("members/m1/visitImages/ghost") && !F.data.has("members/m1/visits/ghost")); }
// ৬) স্থির আইডিতে বারবার কমিট: একটিই নথি, ছবির নথিও একটি
{ const F = mkF(); const plan = planVisit("m1", "dup", { ...V, images: [img(9)] }, { create: true, createdAt: 7 });
  await commitVisit(F, "db", plan); await commitVisit(F, "db", plan); await commitVisit(F, "db", plan);
  const visits = [...F.data.keys()].filter((k) => k.startsWith("members/m1/visits/")), imgs = [...F.data.keys()].filter((k) => k.startsWith("members/m1/visitImages/"));
  ok("তিনবার কমিটেও ১টি ভিজিট ও ১টি ছবির নথি", visits.length === 1 && imgs.length === 1); }
// ৭) সম্পাদনা: images না দিলে ছবি অক্ষত; [] দিলে ছবির নথি মোছে; দিলে বদলায়; পুরোনো images ফিল্ড সরে
{ const F = mkF(); const c = planVisit("m1", "e1", { ...V, images: [img(4)] }, { create: true, createdAt: 3 }); await commitVisit(F, "db", c);
  F.data.set("members/m1/visits/e1", { ...F.data.get("members/m1/visits/e1"), images: ["legacy"] });
  const keep = planVisit("m1", "e1", { ...V, doctor: "নতুন" }, { create: false });
  ok("images না দিলে: ছবির নথিতে কোনো লেখা নেই, createdAt বদলায় না", keep.images === null && !("createdAt" in keep.visit.payload) && !keep.legacyDrop);
  await commitVisit(F, "db", keep);
  ok("সম্পাদনা: নাম বদলায়, ছবির নথি অক্ষত", F.data.get("members/m1/visits/e1").doctor === "নতুন" && F.data.has("members/m1/visitImages/e1"));
  const clear = planVisit("m1", "e1", { ...V, images: [] }, { create: false });
  await commitVisit(F, "db", clear);
  ok("images: [] → ছবির নথি মোছে, imageCount ০, পুরোনো images ফিল্ড সরে", !F.data.has("members/m1/visitImages/e1") && F.data.get("members/m1/visits/e1").imageCount === 0 && !("images" in F.data.get("members/m1/visits/e1"))); }
// ৮) আইডি-গার্ড
{ let e; try { planVisit("m1/../x", "v1", V, { create: true }); } catch (x) { e = x; }
  ok("খারাপ সদস্য-আইডি প্রত্যাখ্যাত", !!e && e.code === "bad-id");
  let e2; try { planVisit("m1", "a/b", V, { create: true }); } catch (x) { e2 = x; }
  ok("খারাপ ভিজিট-আইডি প্রত্যাখ্যাত", !!e2 && e2.code === "bad-id"); }
// ৯) retry: কমিট ঝুলে → Pending; দেরিতে ব্যর্থ → late-failed; retry একই পরিকল্পনা, ডুপ্লিকেট নয়
{ const F = mkF(); const fb = createFeedback({ ms: 30 }); const plan = planVisit("m1", "r1", { ...V, images: [img(8)] }, { create: true, createdAt: 9 });
  const hold = deferred(); F.log.hold = hold.p;
  const r = await fb.submit("ভিজিট", () => commitVisit(F, "db", plan), { path: "members/m1/visits/r1", bytes: plan.totalBytes });
  ok("ঝুলে → pending", r.state === "pending");
  F.log.failNext = new Error("rules"); F.log.hold = null; hold.res(); await sleep(20);
  const item = fb.list()[0];
  ok("দেরিতে ব্যর্থ → late-failed, retry সম্ভব", item.state === "late-failed" && item.canRetry === true && F.data.size === 0);
  const rr = await fb.retry(item.id);
  const visits = [...F.data.keys()].filter((k) => k.includes("/visits/")), imgs = [...F.data.keys()].filter((k) => k.includes("/visitImages/"));
  ok("retry সফল: ১টি ভিজিট ও ১টি ছবির নথি, ডুপ্লিকেট নয়", rr.state === "synced" && visits.length === 1 && imgs.length === 1);
  ok("retry-তে একই আইডি ও createdAt", F.data.get("members/m1/visits/r1").createdAt === 9); }
// ১০) ফর্মে দ্রুত ব্যর্থ হলে লেজারে কিছু নেই, একই পরিকল্পনা আবার (বাটন আবার চালু ধরে)
{ const F = mkF(); const fb = createFeedback({ ms: 50 }); const plan = planVisit("m1", "q1", { ...V, images: [] }, { create: true, createdAt: 2 });
  F.log.failNext = new Error("net"); let err; try { await fb.submit("ভিজিট", () => commitVisit(F, "db", plan), { path: "p" }); } catch (e) { err = e; }
  ok("দ্রুত ব্যর্থ: ছোড়ে, লেজার ফাঁকা", !!err && fb.snapshot().unresolved === 0);
  await fb.submit("ভিজিট", () => commitVisit(F, "db", plan), { path: "p" });
  ok("আবার সাবমিটে ১টিই নথি", [...F.data.keys()].filter((k) => k.includes("/visits/")).length === 1); }
// ১১) সীমা ছাড়ালে কোনো F-কলই নেই (লেখা শুরুর আগেই থামে)
{ const F = mkF(); let blocked = false;
  try { const plan = planVisit("m1", "big", { ...V, images: ["A".repeat(DOC_LIMIT + 10)] }, { create: true, createdAt: 1 }); await commitVisit(F, "db", plan); } catch (e) { blocked = e.code === "too-big"; }
  ok("সীমা ছাড়ালে writeBatch-ই ডাকা হয়নি", blocked && F.log.calls === 0); }
ok("unhandledRejection ০", (await sleep(30), unhandled === 0), String(unhandled));
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস");
process.exit(fails ? 1 : 0);
