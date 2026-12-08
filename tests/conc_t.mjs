// আজকের তারিখ ৫ ডিসেম্বর ২০২৬-এ বাঁধা, যাতে পরীক্ষা দিন বদলালেও একই থাকে
const RealDate = Date; const T0 = RealDate.now(); const BASE = new RealDate(2026, 11, 5, 12, 0, 0).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(BASE + (RealDate.now() - T0)); } static now() { return BASE + (RealDate.now() - T0); } };
// ---- ব্রাউজারের নকল ----
const ls = {}; globalThis.localStorage = { getItem:k=>ls[k]??null, setItem:(k,v)=>{ls[k]=v}, removeItem:k=>{delete ls[k]} };
const els = new Map(); let appEl = { innerHTML: "" };
const mkEl = (id) => { const e = { id, innerHTML:"", value:"", style:{}, classList:{toggle(){}}, addEventListener(){}, files:[], dataset:{},
  elements: new Proxy({}, { get: (_, k) => ({ value:"", addEventListener(){} }) }) }; els.set(id, e); return e; };
const listeners = {};
globalThis.document = {
  getElementById: (id) => id === "app" ? appEl : id === "toast" ? { classList:{add(){},remove(){}}, textContent:"" } : (els.get(id) || mkEl(id)),
  addEventListener: (t, f) => { listeners["doc:"+t] = f; },
  createElement: () => ({ click(){ globalThis.__clicked = true; }, remove(){}, set href(v){ this._h=v; }, set download(v){ globalThis.__dl = v; } }),
  body: { appendChild(){}, classList: { toggle(){} } },
};
globalThis.window = { addEventListener: (t, f) => { listeners["win:"+t] = f; } };
globalThis.location = { hash: "", protocol: "file:" };
globalThis.history = { length: 1, back(){} };
Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
globalThis.confirm = () => true;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
globalThis.FormData = class { constructor(){ this.m = globalThis.__form || {}; } get(k){ return this.m[k] ?? (k.startsWith("slot-")?null:""); } };

await import("./app.mjs"); await sleep(50);
const render = listeners["win:hashchange"];
const go = async (h) => { location.hash = h; for (const e of els.values()) e.disabled = false; await render(); return appEl.innerHTML; };
let fails = 0;
const ok = (name, cond, extra = "") => { if (cond) console.log("✓", name); else { fails++; console.log("✗", name, extra); } };
const st = await import("./store.mjs");
const { startPregnancy } = await import("./periods.mjs");
const J = JSON.stringify;
const mk = async (id) => { await st.saveMember({ id, pregnancy: undefined }); };
const today = "2026-12-05";
const base = { edd: "2027-07-01", lmp: "2026-09-24", cycle: 28, irregular: false, delivered: null, done: [] };
const setP = async (id, p) => { await st.saveMember({ id, pregnancy: p }); };

// ১) দুই ফোনের আলাদা টিক হারায় না (একই পুরোনো ছবি থেকে)
await setP("d4", { ...base });
await Promise.all([st.togglePregnancyDone("d4", "w12", true), st.togglePregnancyDone("d4", "w20", true)]);
ok("দুই আলাদা টিক দুটোই থাকে", J((await st.getMember("d4")).pregnancy.done.sort()) === J(["w12", "w20"]));
await st.togglePregnancyDone("d4", "w12", false);
ok("টিক তোলা যায়", J((await st.getMember("d4")).pregnancy.done) === J(["w20"]));
// ২) টিক: গর্ভাবস্থা নেই এমন সদস্যে খোসা তৈরি করে না (ডেমো)
await setP("d4", null); await st.togglePregnancyDone("d4", "w12", true);
ok("গর্ভাবস্থা না থাকলে টিক কিছু তৈরি করে না", (await st.getMember("d4")).pregnancy === null);
// ৩) প্রসবের তারিখ: done/edd অক্ষত, শুধু অনুমোদিত ঘর
await setP("d4", { ...base, done: ["w12"] });
await st.patchPregnancy("d4", { delivered: "2026-12-01" });
let g = (await st.getMember("d4")).pregnancy;
ok("delivered বসে, বাকি অক্ষত", g.delivered === "2026-12-01" && g.edd === base.edd && J(g.done) === J(["w12"]) && g.lmp === base.lmp);
let threw = null; try { await st.patchPregnancy("d4", { done: [] }); } catch (e) { threw = e; }
ok("অনুমোদিত নয় এমন ঘর (done) প্রত্যাখ্যাত", !!threw && J((await st.getMember("d4")).pregnancy.done) === J(["w12"]));
// ৪) গর্ভাবস্থা মুছে গেলে patch নতুন করে খোসা বানায় না
await setP("d4", null); threw = null; try { await st.patchPregnancy("d4", { delivered: "2026-12-01" }); } catch (e) { threw = e; }
ok("গর্ভাবস্থা না থাকলে patch ব্যর্থ, userMsg", !!threw && threw.userMsg === true && (await st.getMember("d4")).pregnancy === null);
// ৫) পুরোনো ছবি থেকে শুরু: অন্য ফোনে এর মধ্যে চালু হলে ব্যর্থ, কিছু মোছে না
const stale = await st.getMember("d4");           // এ ফোন দেখছে: গর্ভাবস্থা নেই
await setP("d4", { ...base, done: ["w12", "w20"] }); // ও ফোন চালু করল ও টিক দিল
threw = null; try { await st.beginPregnancy("d4", (fresh) => startPregnancy({ member: fresh, lmp: "2026-09-24", cycle: "", today, archiveOld: true })); } catch (e) { threw = e; }
g = (await st.getMember("d4")).pregnancy;
ok("সক্রিয় থাকলে শুরু প্রত্যাখ্যাত (userMsg)", !!threw && threw.userMsg === true);
ok("ও ফোনের টিক ও তথ্য অক্ষত", J(g.done) === J(["w12", "w20"]) && g.edd === base.edd && !(await st.getMember("d4")).pregnancyHistory);
ok("(নিয়ন্ত্রণ) পুরোনো ছবি নিজে চালু করা যেত", startPregnancy({ member: stale, lmp: "2026-09-24", cycle: "", today, archiveOld: false }).ok === true);
// ৬) প্রসব হয়ে যাওয়া পুরোনো গর্ভাবস্থা + archive → ইতিহাসে, নতুন চালু
await setP("d4", { ...base, delivered: "2026-12-01", done: ["w12"] });
await st.beginPregnancy("d4", (fresh) => startPregnancy({ member: fresh, lmp: "2026-09-24", cycle: "", today, archiveOld: true }));
let m4 = await st.getMember("d4");
ok("পুরোনোটি ইতিহাসে, নতুনটি চালু", m4.pregnancyHistory.length === 1 && m4.pregnancyHistory[0].delivered === "2026-12-01" && m4.pregnancy.delivered === null && J(m4.pregnancy.done) === "[]");
// ৭) done-সহ ভাঙা খোসা পুরোনো ধরা হয় না
ok("খোসা (শুধু done) থাকলে শুরু করা যায়", startPregnancy({ member: { pregnancy: { done: ["w12"] } }, lmp: "2026-09-24", cycle: "", today, archiveOld: false }).ok === true);
// ৮) সম্পাদনা: তাজা done রাখে (পুরোনো ছবির done নয়)
await setP("d4", { ...base, done: ["w12", "w20"] });
await st.beginPregnancy("d4", (fresh) => ({ ok: true, patch: { pregnancy: { ...(fresh.pregnancy || {}), edd: "2027-07-10", lmp: null, cycle: null, irregular: false, done: (fresh.pregnancy && fresh.pregnancy.done) || [] } } }));
g = (await st.getMember("d4")).pregnancy;
ok("তারিখ বদলায়, তাজা done থাকে", g.edd === "2027-07-10" && J(g.done) === J(["w12", "w20"]));
// ৯) গর্ভাবস্থা শেষ: ইতিহাসে সরে; আগের ইতিহাস অক্ষত; দ্বিতীয়বার করলে ব্যর্থ, কিছু হারায় না
await st.saveMember({ id: "d4", pregnancy: { ...base, done: ["w12"] }, pregnancyHistory: [{ edd: "2020-01-01", archivedAt: "2020-02-01" }] });
await st.endPregnancy("d4", today);
m4 = await st.getMember("d4");
ok("শেষ: সক্রিয় null, ইতিহাসে ২টি (পুরোনো অক্ষত)", m4.pregnancy === null && m4.pregnancyHistory.length === 2 && m4.pregnancyHistory[0].edd === "2020-01-01" && m4.pregnancyHistory[1].edd === base.edd && J(m4.pregnancyHistory[1].done) === J(["w12"]) && m4.pregnancyHistory[1].archivedAt === today);
threw = null; try { await st.endPregnancy("d4", today); } catch (e) { threw = e; }
ok("দ্বিতীয়বার শেষ করলে ব্যর্থ, ইতিহাস ২টিই", !!threw && threw.userMsg === true && (await st.getMember("d4")).pregnancyHistory.length === 2);
// ১০) ইতিহাস পাতায় দেখা যায় (শেষ করার পর)
{ await go("#preg-d4");
  const h = appEl.innerHTML;
  ok("শেষের পর পাতায় আগের গর্ভাবস্থার ইতিহাস", h.includes("আগের গর্ভাবস্থা (ইতিহাস)") && h.includes("প্রসবের সম্ভাব্য তারিখ") && h.includes("সাক্ষাৎ সম্পন্ন: ১টি") && h.includes("গর্ভাবস্থা শুরু করুন"), h.slice(0, 80));
  ok("পুরোনো ইতিহাসও দেখায় (২টি)", (h.match(/সাক্ষাৎ সম্পন্ন/g) || []).length === 2);
  await st.saveMember({ id: "d4", pregnancy: { ...base, done: [] }, pregnancyHistory: [] });
  ok("ইতিহাস খালি হলে কার্ড নেই", !(await go("#preg-d4")).includes("আগের গর্ভাবস্থা (ইতিহাস)"));
  await st.saveMember({ id: "d4", pregnancyHistory: [{ edd: "2020-01-01", archivedAt: "2020-02-01", done: [] }] });
  ok("সক্রিয় গর্ভাবস্থার পাতাতেও ইতিহাস দেখায়", (await go("#preg-d4")).includes("আগের গর্ভাবস্থা (ইতিহাস)")); }
// ১১) অসম্পূর্ণ মোছা (deleting) সদস্য: আর্কাইভ তালিকায়, ফর্ম বন্ধ, শুধু "মোছা শেষ করুন"
{ await st.saveMember({ id: "d3", archived: true, deleting: true });
  const pg = await go("#member-d3");
  ok("deleting সদস্যের পাতায় শুধু মোছা-শেষ বাটন", pg.includes("মোছা শেষ করুন") && !pg.includes("আর্কাইভ থেকে ফিরিয়ে আনুন") && !pg.includes("#edit-d3"));
  await go("#addmed-d3"); ok("deleting সদস্যে ওষুধ-যোগ বন্ধ", location.hash === "#members", location.hash);
  await go("#addrec-d3.weight"); ok("deleting সদস্যে রিডিং-যোগ বন্ধ", location.hash === "#members", location.hash);
  const list = await go("#members"); ok("সক্রিয় তালিকায় নেই", !list.includes("আমি (নমুনা)"));
  await st.saveMember({ id: "d3", archived: false, deleting: false }); }
// ১২) UI: সাক্ষাতের টিক বাটন ও প্রসব-সেভ আগের মতো কাজ করে (t.mjs এ আরও আছে)
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস");
process.exit(fails ? 1 : 0);
