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
const st = await import("./store.mjs");
const sub = (id, d) => { globalThis.__form = d; return els.get(id).onsubmit({ preventDefault(){} }); };
const twice = async (name, hash, formId, data, count) => {
  const before = await count();
  await go(hash);
  const p1 = sub(formId, data), p2 = sub(formId, data); // একই মুহূর্তে দুইবার (দ্রুত দুইবার চাপ)
  await Promise.all([p1, p2]); await sleep(30);
  const after = await count();
  console.log(`${after - before === 1 ? "একটি" : "ডুপ্লিকেট (" + (after - before) + "টি)"} — ${name}`);
};
const cid = (await st.saveMember({ name: "শিশু", gender: "নারী", dob: "2026-06-01" }));
await twice("নতুন ওষুধ (medf)", "#addmed-d2", "medf", { name: "টেস্ট ওষুধ", meal: "any", "slot-morning": "on", "time-morning": "08:00", days: "" }, async () => (await st.listMedicines("d2")).length);
await twice("নতুন রিডিং (recf, ওজন)", "#addrec-d2.weight", "recf", { weightKg: "60", date: "2026-12-01" }, async () => (await st.listReadings("d2")).length);
await twice("কাস্টম টিকা (avf)", "#addvax-" + cid, "avf", { name: "টেস্ট টিকা", due: "2099-01-01", date: "" }, async () => (await st.listVaccines(cid)).length);
await twice("নতুন সদস্য (mf)", "#add", "mf", { name: "দ্বৈত", dob: "1990-01-01", gender: "পুরুষ", bloodGroup: "A+", weightKg: "", bp: "unknown", diabetes: "unknown", sys: "", dia: "", sugar: "", allergies: "", pastIllness: "" }, async () => (await st.listMembers()).length);
// নিয়ন্ত্রণ: যেগুলোতে গার্ড আছে
const pc = await st.saveMember({ name: "পি", gender: "নারী", dob: "1995-01-01" });
await twice("মাসিকের তারিখ (prf, গার্ড আছে)", "#addperiod-" + pc, "prf", { start: "2026-11-01", end: "" }, async () => (await st.listPeriods(pc)).length);
{ const b = (await st.listVaccines(cid)).length; await go("#addvax-" + cid);
  const p1 = sub("avf", { name: "টিকা২", due: "2099-01-01", date: "" }); await sleep(5); const p2 = sub("avf", { name: "টিকা২", due: "2099-01-01", date: "" });
  await Promise.all([p1, p2]); await sleep(30);
  const a = (await st.listVaccines(cid)).length; console.log(`${a - b === 1 ? "একটি" : "ডুপ্লিকেট (" + (a - b) + "টি)"} — কাস্টম টিকা, দ্বিতীয় চাপ ৫ms পরে`); }
