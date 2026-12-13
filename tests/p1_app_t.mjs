// P-1 অ্যাপ-স্তর (ডেমো মোড): আগের ব্যর্থ ক্যাশ-মোছার বার্তা; ডেমোতে লগআউট কোনো কী মোছে না
// অ্যাপ-স্তর (ডেমো মোড): P2-b-র মোড়ানো সেভগুলোতে ✔ আসে ও আগের মতো চলে; ভিজিট ও পিরিয়ড লেখা মোড়ানো নয় (লেজার/চিপ/চিহ্ন ছোঁয় না)
const RealDate = Date; const T0 = RealDate.now(); const BASE = new RealDate(2026, 11, 5, 12, 0, 0).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(BASE + (RealDate.now() - T0)); } static now() { return BASE + (RealDate.now() - T0); } };
const ls = { sn_wipe_failed: "1", sn_test_key: "x", sn_sugar_unit: "mmol" }; globalThis.localStorage = { getItem:k=>ls[k]??null, setItem:(k,v)=>{ls[k]=v}, removeItem:k=>{delete ls[k]}, get length(){ return Object.keys(ls).length; }, key:(i)=>Object.keys(ls)[i] ?? null };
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

await import("./app.mjs"); await sleep(80);
const click = listeners["doc:click"];
let fails = 0;
const ok = (name, cond, extra = "") => { if (cond) console.log("✓", name); else { fails++; console.log("✗", name, extra); } };
const fake = (d) => ({ target: { closest: () => ({ dataset: d }) } });
const { CARRY_TEXT } = await import("./syncui.mjs");
const FORBIDDEN = /✔|সফল|সিঙ্ক হয়েছে|সেভ হয়েছে/;

ok("আগের ব্যর্থ মোছার বার্তা শুরুতে দেখায়", syncEl.innerHTML.includes(CARRY_TEXT.wipefail) && syncEl.hidden === false, syncEl.innerHTML);
ok("বার্তায় নিষিদ্ধ শব্দ নেই", !FORBIDDEN.test(syncEl.innerHTML));
ok("ফ্ল্যাগ একবার দেখানোর পর মোছা (বারবার নয়)", !("sn_wipe_failed" in ls));
ok("'ঠিক আছে' বাটন আছে", syncEl.innerHTML.includes('data-act="carry-dismiss"'));
await click(fake({ act: "carry-dismiss" }));
ok("'ঠিক আছে' চাপলে বার্তা চলে যায়", syncEl.innerHTML === "" && syncEl.hidden === true);
// ডেমো মোডে লগআউট: নমুনা তথ্য/কী মোছা হয় না, রিলোডও নয়
let reloaded = 0; globalThis.location.reload = () => { reloaded++; };
const before = JSON.stringify(ls);
await click(fake({ act: "logout" })); await sleep(40);
ok("ডেমোতে লগআউটে sn_ কী মোছে না", JSON.stringify(ls) === before, JSON.stringify(ls));
ok("ডেমোতে লগআউটে রিলোড নয়", reloaded === 0);
ok("unhandledRejection ০", (await sleep(20), unhandled === 0), String(unhandled));
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস");
process.exit(fails ? 1 : 0);
