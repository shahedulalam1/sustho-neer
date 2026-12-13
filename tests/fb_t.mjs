// অ্যাপ-স্তর (ডেমো মোড): P2-b-র মোড়ানো সেভগুলোতে ✔ আসে ও আগের মতো চলে; ভিজিট ও পিরিয়ড লেখা মোড়ানো নয় (লেজার/চিপ/চিহ্ন ছোঁয় না)
const RealDate = Date; const T0 = RealDate.now(); const BASE = new RealDate(2026, 11, 5, 12, 0, 0).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(BASE + (RealDate.now() - T0)); } static now() { return BASE + (RealDate.now() - T0); } };
const ls = {}; globalThis.localStorage = { getItem:k=>ls[k]??null, setItem:(k,v)=>{ls[k]=v}, removeItem:k=>{delete ls[k]} };
const els = new Map(); let appEl = { innerHTML: "" };
const toastEl = { classList:{add(){},remove(){}}, textContent:"" }; const syncEl = { innerHTML:"", hidden:true };
const toasts = []; Object.defineProperty(toastEl, "textContent", { get(){ return this._t || ""; }, set(v){ this._t = v; toasts.push(v); } });
const mkEl = (id) => { const e = { id, innerHTML:"", value:"", style:{}, classList:{toggle(){}}, addEventListener(){}, files:[], dataset:{},
  elements: new Proxy({}, { get: (_, k) => ({ value:"", addEventListener(){} }) }) }; els.set(id, e); return e; };
const listeners = {};
globalThis.document = {
  getElementById: (id) => id === "app" ? appEl : id === "toast" ? toastEl : id === "syncbar" ? syncEl : (els.get(id) || mkEl(id)),
  addEventListener: (t, f) => { listeners["doc:"+t] = f; },
  createElement: () => ({ click(){}, remove(){}, set href(v){}, set download(v){} }),
  body: { appendChild(){}, classList: { toggle(){} } },
};
globalThis.window = { addEventListener: (t, f) => { listeners["win:"+t] = f; } };
globalThis.location = { hash: "", protocol: "file:" };
globalThis.history = { length: 1, back(){} };
Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
globalThis.confirm = () => true;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
globalThis.FormData = class { constructor(){ this.m = globalThis.__form || {}; } get(k){ return this.m[k] ?? (k.startsWith("slot-")?null:""); } };
let unhandled = 0; process.on("unhandledRejection", () => { unhandled++; });

await import("./app.mjs"); await sleep(50);
const render = listeners["win:hashchange"]; const click = listeners["doc:click"];
const go = async (h) => { location.hash = h; for (const e of els.values()) e.disabled = false; await render(); return appEl.innerHTML; };
let fails = 0;
const ok = (name, cond, extra = "") => { if (cond) console.log("✓", name); else { fails++; console.log("✗", name, extra); } };
const st = await import("./store.mjs");
const sub = (id, d) => { globalThis.__form = d; toasts.length = 0; return els.get(id).onsubmit({ preventDefault() {} }); };
const fake = (d) => ({ target: { closest: () => ({ dataset: d }) } });
const clean = () => !("sn_unsynced" in ls) && syncEl.innerHTML === "" && syncEl.hidden === true;
const lastToast = () => toasts[toasts.length - 1] || "";

const medData = { name: "পি২বি ওষুধ", meal: "after", "slot-morning": "on", "time-morning": "08:00", days: "", dose: "", note: "", startDate: "2026-12-05" };
const recData = { date: "2026-12-05", time: "10:00", note: "", weightKg: "62" };
const memData = { name: "পি২বি সদস্য", dob: "1990-01-01", gender: "পুরুষ", bloodGroup: "A+", bp: "unknown", diabetes: "unknown", sys: "", dia: "", sugar: "", weightKg: "", allergies: "", pastIllness: "", bpdate: "", sugardate: "" };

// ১) মোড়ানো সেভ: ডেমো মোডে সঙ্গে সঙ্গে synced → ✔; ডেটা লেখা; চিপ/চিহ্ন ফাঁকা
{ const b = (await st.listMedicines("d2")).length; await go("#addmed-d2"); await sub("medf", medData); await sleep(20);
  ok("ওষুধ: ✔ টোস্ট", lastToast().includes("সেভ হয়েছে ✔"), lastToast());
  ok("ওষুধ: +১, তালিকায় ফেরা", (await st.listMedicines("d2")).length - b === 1 && location.hash === "#meds-d2");
  ok("ওষুধ: চিপ ফাঁকা, চিহ্ন নেই", clean()); }
{ const b = (await st.listReadings("d2")).length; await go("#addrec-d2.weight"); await sub("recf", recData); await sleep(20);
  ok("রিডিং: ✔ টোস্ট", lastToast().includes("সেভ হয়েছে ✔"), lastToast());
  ok("রিডিং: +১ ও দুই ধাপ সম্পন্ন (প্রোফাইলের ওজন হালনাগাদ)", (await st.listReadings("d2")).length - b === 1 && (await st.getMember("d2")).weightKg === 62, String((await st.getMember("d2")).weightKg));
  ok("রিডিং: চিপ ফাঁকা, চিহ্ন নেই", clean()); }
{ const b = (await st.listMembers()).length; await go("#add"); await sub("mf", memData); await sleep(20);
  ok("সদস্য: ✔ টোস্ট ও +১", lastToast().includes("সেভ হয়েছে ✔") && (await st.listMembers()).length - b === 1);
  ok("সদস্য: নতুন সদস্যের প্রোফাইলে যাওয়া", location.hash.startsWith("#member-") && location.hash.length > 9, location.hash);
  const newM = (await st.listMembers()).find((x) => x.name === "পি২বি সদস্য");
  await go("#edit-" + newM.id); await sub("mf", { ...memData, name: "পি২বি সদস্য-২" }); await sleep(20);
  ok("সদস্য সম্পাদনা: ✔ ও নাম বদল", lastToast().includes("সেভ হয়েছে ✔") && (await st.getMember(newM.id)).name === "পি২বি সদস্য-২");
  ok("সদস্য: চিপ ফাঁকা, চিহ্ন নেই", clean()); }
{ const cid = await st.saveMember({ name: "শিশু২", gender: "নারী", dob: "2026-06-01" });
  const b = (await st.listVaccines(cid)).length; await go("#addvax-" + cid); await sub("avf", { name: "পি২বি টিকা", due: "2099-01-01", date: "" }); await sleep(20);
  ok("কাস্টম টিকা: ✔ ও +১", lastToast().includes("সেভ হয়েছে ✔") && (await st.listVaccines(cid)).length - b === 1);
  // টিকা-দেওয়া ফর্ম
  const key = (await st.listVaccines(cid))[0].id; await go("#givevax-" + cid + "." + key); 
  ok("টিকা-দেওয়া ফর্ম আছে", !!(els.get("gvf") && els.get("gvf").onsubmit));
  await sub("gvf", { date: "2026-12-04" }); await sleep(20); ok("টিকা-দেওয়া: ✔", lastToast().includes("সেভ হয়েছে ✔"), lastToast());
  ok("টিকা: চিপ ফাঁকা, চিহ্ন নেই", clean()); }
// ২) আর্কাইভ ও ফেরানো (ক্লিক): pending-বার্তা নয়, আগের শব্দ
{ const aid = await st.saveMember({ name: "আর্কাইভ-পরীক্ষা", gender: "পুরুষ", dob: "1980-01-01" }); toasts.length = 0;
  await click(fake({ act: "archive", id: aid })); await sleep(20);
  ok("আর্কাইভ: 'আর্কাইভ হয়েছে' টোস্ট, লেখা হয়েছে", lastToast() === "আর্কাইভ হয়েছে" && (await st.getMember(aid)).archived === true, lastToast());
  await click(fake({ act: "unarchive", id: aid })); await sleep(20);
  ok("ফেরানো: 'ফিরিয়ে আনা হয়েছে', লেখা হয়েছে", lastToast() === "ফিরিয়ে আনা হয়েছে" && (await st.getMember(aid)).archived === false, lastToast()); }
// ৩) ভিজিট (P2-c থেকে মোড়ানো; ডেমোতে সঙ্গে সঙ্গে synced) ও পিরিয়ড (মোড়ানো নয়): ডেমোতে যেমন চলত তেমন চলে, আর ধারাবাহিকভাবে চিপ/চিহ্ন/সিঙ্ক-ব্যানার ছোঁয় না
{ const vb = (await st.listVisits("d1")).length; const sb0 = syncEl.innerHTML;
  await go("#addvisit-d1");
  const vf = els.get("vf");
  ok("ভিজিট ফর্ম আছে", !!(vf && vf.onsubmit));
  toasts.length = 0; globalThis.__form = { date: "2026-12-04", doctor: "ডা. পরীক্ষা", place: "", reason: "চেক", note: "", fee: "", medCost: "", testCost: "" }; await vf.onsubmit({ preventDefault() {} }); await sleep(30);
  ok("ভিজিট: লেখা হয় (+১) ও ✔ টোস্ট", (await st.listVisits("d1")).length - vb === 1 && lastToast().includes("সেভ হয়েছে ✔"), lastToast());
  ok("ভিজিট: synced হলে সিঙ্ক-ব্যানার/চিহ্ন ফাঁকা", clean() && syncEl.innerHTML === sb0); }
{ const pb = (await st.listPeriods("d2")).length; await go("#addperiod-d2");
  const pm = els.get("prf");
  ok("পিরিয়ড ফর্ম আছে", !!(pm && pm.onsubmit));
  globalThis.__form = { start: "2026-11-10", end: "2026-11-14", note: "", flow: "" }; await pm.onsubmit({ preventDefault() {} }); await sleep(30);
  ok("পিরিয়ড: সিঙ্ক-ব্যানার/চিহ্ন ছোঁয়া হয়নি", clean());
  ok("পিরিয়ড: addPeriod আগের মতো সরাসরি চলে (+১)", (await st.listPeriods("d2")).length - pb === 1, String((await st.listPeriods("d2")).length - pb)); }
// ৪) sync-retry/discard অচেনা আইডিতে ভাঙে না
const qe = console.error; console.error = () => {};
await click(fake({ act: "sync-discard", id: "999" })); await click(fake({ act: "sync-retry", id: "999" })); await sleep(10); console.error = qe;
ok("অচেনা আইডিতে retry/discard ভাঙে না (বার্তা আসে)", lastToast().length > 0 && clean(), lastToast());
ok("unhandledRejection ০", unhandled === 0, String(unhandled));
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস");
process.exit(fails ? 1 : 0);
