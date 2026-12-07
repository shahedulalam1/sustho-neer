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
const sub = (id, d) => { globalThis.__form = d; return els.get(id).onsubmit({ preventDefault() {} }); };
const medData = { name: "টেস্ট ওষুধ", meal: "after", "slot-morning": "on", "time-morning": "08:00", days: "", dose: "", note: "", startDate: "2026-12-05" };
const recData = { date: "2026-12-05", time: "10:00", note: "", weightKg: "60" };
const vaxData = { name: "টেস্ট টিকা", due: "2099-01-01", date: "" };
const memData = { name: "দ্বৈত", dob: "1990-01-01", gender: "পুরুষ", bloodGroup: "A+", bp: "unknown", diabetes: "unknown", sys: "", dia: "", sugar: "", weightKg: "", allergies: "", pastIllness: "", bpdate: "", sugardate: "" };
const cnt = {
  med: async () => (await st.listMedicines("d2")).length,
  rec: async () => (await st.listReadings("d2")).length,
  mem: async () => (await st.listMembers()).length,
};
const cid = await st.saveMember({ name: "শিশু", gender: "নারী", dob: "2026-06-01" });
cnt.vax = async () => (await st.listVaccines(cid)).length;
const forms = [
  ["ওষুধ", "#addmed-d2", "medf", medData, cnt.med],
  ["রিডিং", "#addrec-d2.weight", "recf", recData, cnt.rec],
  ["কাস্টম টিকা", "#addvax-" + cid, "avf", vaxData, cnt.vax],
  ["সদস্য", "#add", "mf", memData, cnt.mem],
];

// ১) একই মুহূর্তে দুইবার সাবমিট → ঠিক একটি
for (const [name, hash, fid, data, count] of forms) {
  const b = await count(); await go(hash);
  await Promise.all([sub(fid, data), sub(fid, data)]); await sleep(30);
  ok(`একই মুহূর্তে দুই সাবমিট: ${name} +১`, (await count()) - b === 1, `পেলাম +${(await count()) - b}`);
}
// ২) দ্বিতীয় চাপ কিছু সময় পরে (প্রথমটি চলাকালে), কাস্টম টিকায় আইডি আলাদা হওয়ার পুরোনো ফাঁক
{ const b = await cnt.vax(); await go("#addvax-" + cid);
  const p1 = sub("avf", { ...vaxData, name: "টিকা২" }); await sleep(5); const p2 = sub("avf", { ...vaxData, name: "টিকা২" });
  await Promise.all([p1, p2]); await sleep(30);
  ok("কাস্টম টিকা: ৫ms পরের দ্বিতীয় চাপেও +১", (await cnt.vax()) - b === 1); }
// ৩) ব্যর্থতার পর পুনরায়-চেষ্টা: প্রথমবার সেভের পর ত্রুটি (টোস্টে ঘটনা), বাটন আবার চালু, আবার চাপলে ডুপ্লিকেট নয়
for (const [name, hash, fid, data, count, btnId] of [
  ["ওষুধ", "#addmed-d2", "medf", { ...medData, name: "পুনঃচেষ্টা ওষুধ" }, cnt.med, "medsave"],
  ["রিডিং", "#addrec-d2.weight", "recf", { ...recData, weightKg: "61" }, cnt.rec, "recsave"],
  ["সদস্য", "#add", "mf", { ...memData, name: "পুনঃচেষ্টা" }, cnt.mem, "mfsave"],
  ["কাস্টম টিকা", "#addvax-" + cid, "avf", { ...vaxData, name: "পুনঃচেষ্টা টিকা" }, cnt.vax, "avsave"],
]) {
  const b = await count(); await go(hash);
  const realLoc = globalThis.location; let boom = true;
  globalThis.location = { get hash() { return realLoc.hash; }, set hash(v) { if (boom) { boom = false; throw new Error("টেস্ট-ত্রুটি"); } realLoc.hash = v; }, protocol: "file:" };
  const quiet = console.error; console.error = () => {};
  await sub(fid, data); await sleep(20);
  globalThis.location = realLoc; console.error = quiet;
  ok(`ব্যর্থতার পর বাটন আবার চালু: ${name}`, els.get(btnId).disabled === false);
  await sub(fid, data); await sleep(20);
  ok(`পুনরায়-চেষ্টায় ডুপ্লিকেট নয়: ${name} +১`, (await count()) - b === 1, `পেলাম +${(await count()) - b}`);
}
// ৪) ভ্যালিডেশন-ত্রুটি বাটন লক করে না
await go("#addmed-d2"); await sub("medf", { ...medData, name: "" });
ok("ভ্যালিডেশন-ত্রুটিতে বাটন লক হয় না", els.get("medsave").disabled !== true);
await go("#add"); await sub("mf", { ...memData, name: "", });
ok("সদস্য ফর্ম: ফাঁকা নামে বাটন লক হয় না", els.get("mfsave").disabled !== true);
// ৫) ড্রাফট: একই ড্রাফটে বারবার লিখলেও একই নথি; আলাদা ড্রাফট আলাদা
{ const d1 = st.newDraft(), d2 = st.newDraft();
  ok("ড্রাফট আইডি অনন্য", d1.id !== d2.id && !!d1.id && typeof d1.createdAt === "number");
  const b = await cnt.med();
  await st.createMedicine("d2", d1, { name: "ড্রাফট", slots: [] }); await st.createMedicine("d2", d1, { name: "ড্রাফট", slots: [] });
  const list = await st.listMedicines("d2");
  ok("একই ড্রাফটে দুবার লিখলে একটি নথি", list.length - b === 1 && list.filter((x) => x.id === d1.id).length === 1);
  ok("createdAt ড্রাফট থেকে, বদলায় না", list.find((x) => x.id === d1.id).createdAt === d1.createdAt);
  ok("নতুন ওষুধ চালু (active) অবস্থায় তৈরি", list.find((x) => x.id === d1.id).active === true);
  const mb = (await st.listMembers()).length; await st.createMember(d2, { name: "ড্রাফট-সদস্য", dob: "1990-01-01" }); await st.createMember(d2, { name: "ড্রাফট-সদস্য", dob: "1990-01-01" });
  const ms = await st.listMembers();
  ok("সদস্য: একই ড্রাফটে একটিই", ms.length - mb === 1 && ms.filter((x) => x.id === d2.id).length === 1 && ms.find((x) => x.id === d2.id).archived === false); }
// ৬) সম্পাদনার পথ অপরিবর্তিত
{ await go("#editmed-d1.dm2"); const b = await st.listMedicines("d1");
  await sub("medf", { ...medData, name: "মেটফরমিন-সম্পাদিত" }); await sleep(20);
  const a = await st.listMedicines("d1");
  ok("ওষুধ সম্পাদনা: সংখ্যা একই, নাম বদলেছে", a.length === b.length && a.some((x) => x.name === "মেটফরমিন-সম্পাদিত")); }
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস");
process.exit(fails ? 1 : 0);
