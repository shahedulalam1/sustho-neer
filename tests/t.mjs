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
const check = (name, html, mustHave=[], mustNot=["undefined","[object","NaN"]) => {
  const miss = mustHave.filter(s => !html.includes(s)); const bad = mustNot.filter(s => html.includes(s));
  if (miss.length || bad.length) { fails++; console.log("✗", name, miss.length?("নেই: "+miss.join(" | ")):"", bad.length?("খারাপ: "+bad.join(" | ")):""); }
  else console.log("✓", name);
};
check("ওয়েলকাম", await go(""), ["সুস্থ নীড়-এ স্বাগতম"]);
check("সদস্য তালিকা", await go("#members"), ["পরিবারের সদস্য", "আব্বু (নমুনা)"]);
check("প্রোফাইল (আব্বু)", await go("#member-d1"), ["ইমার্জেন্সি কার্ড", "চলমান ওষুধ", "অ্যামলোডিপিন", "সকাল ৮:০০", "#meds-d1"]);
check("প্রোফাইল (আম্মু, ওষুধ নেই)", await go("#member-d2"), ["কোনো ওষুধ লেখা নেই"]);
check("ওষুধের তালিকা (আব্বু)", await go("#meds-d1"), ["মেটফরমিন", "রাত ৯:০০", "খাবারের পরে", "চলমান", "রিমাইন্ডার", "#editmed-d1.dm1", "#addmed-d1"]);
check("ওষুধের তালিকা (ফাঁকা)", await go("#meds-d2"), ["এখন কোনো চলমান ওষুধ নেই", "#addmed-d2"]);
check("ওষুধ যোগের ফর্ম", await go("#addmed-d2"), ["নতুন ওষুধ", "কখন খাবেন", "সকাল", "দুপুর", "বিকাল", "রাত"]);
check("ওষুধ সম্পাদনা ফর্ম", await go("#editmed-d1.dm2"), ["ওষুধ বদলান", "মেটফরমিন"]);
check("সদস্য ফর্ম", await go("#add"), ["নতুন সদস্য"]);
check("অচেনা ওষুধ -> তালিকায় ফেরা", (await go("#editmed-d1.nope"), location.hash), ["#meds-d1"], []);

// ওষুধ যোগ করা (ফর্ম জমা)
await go("#addmed-d2");
globalThis.__form = { name:"নাপা", dose:"৫০০ মিগ্রা, ১টি", meal:"after", startDate:new Date().toISOString().slice(0,10), days:"3", note:"জ্বর হলে", "slot-morning":"on","time-morning":"07:30","slot-night":"on","time-night":"22:00" };
await els.get("medf").onsubmit({ preventDefault(){} }); await sleep(20);
let html = await go("#meds-d2");
check("নতুন ওষুধ তালিকায়", html, ["নাপা", "সকাল ৭:৩০", "রাত ১০:০০", "জ্বর হলে"]);
// সময় না বেছে জমা -> ভুল বার্তা
await go("#addmed-d2"); globalThis.__form = { name:"X", meal:"any" };
await els.get("medf").onsubmit({ preventDefault(){} });
check("সময় ছাড়া সেভ আটকায়", els.get("merr").textContent, ["অন্তত একটি সময়"], []);

// রিমাইন্ডার ডাউনলোড ও ওষুধ বন্ধ/চালু
const click = listeners["doc:click"];
const fake = (d) => ({ target: { closest: () => ({ dataset: d }) } });
globalThis.__clicked = false; await click(fake({ act:"ics-all", mem:"d1" }));
check("ics-all ডাউনলোড", String(globalThis.__clicked)+" "+globalThis.__dl, ["true oshudh-reminder.ics"], []);
globalThis.__clicked = false; await click(fake({ act:"ics-one", mem:"d2", id: (await (await import("./store.mjs")).listMedicines("d2"))[0].id })); 
check("ics-one ডাউনলোড", String(globalThis.__clicked), ["true"], []);
const st = await import("./store.mjs"); const nid = (await st.listMedicines("d2"))[0].id;
await click(fake({ act:"stop-med", mem:"d2", id:nid })); await sleep(20);
check("বন্ধ করা ওষুধ আলাদা অংশে", await go("#meds-d2"), ["বন্ধ বা শেষ হওয়া ওষুধ (১)", "আবার শুরু"]);
await click(fake({ act:"start-med", mem:"d2", id:nid })); await sleep(20);
check("আবার শুরু", await go("#meds-d2"), ["⏰ রিমাইন্ডার"], ["বন্ধ বা শেষ"]);

// শিশুর প্রোফাইল
const cid = await st.saveMember({ name:"শিশু", dob: new Date(Date.now()-200*86400000).toISOString().slice(0,10), bloodGroup:"A+" });
check("শিশুর প্রোফাইল", await go("#member-"+cid), ["#vax-", "পরের টিকা"], ["রক্তচাপ</div>"]);

// ---- ধাপ ৩: রেকর্ড ----
html = await go("#records-d1.bp");
check("রেকর্ড: রক্তচাপ", html, ["<svg", "১৩৪/৮৬", "একটু বেশি", "আগের মাপ (৬)", "#addrec-d1.bp", "AHA"]);
html = await go("#records-d1.sugar");
check("রেকর্ড: সুগার", html, ["<svg", "mmol/L", "খালি পেটে", "আগের মাপ (৫)"]);
check("রেকর্ড: ওজন ফাঁকা", await go("#records-d2.weight"), ["এখনো কোনো ওজনের মাপ লেখা নেই", "#addrec-d2.weight"], ["<svg"]);
check("শিশু: শুধু ওজন", await go("#records-"+cid+".bp"), ["নতুন ওজন যোগ", "উচ্চতা</button>"], ["রক্তচাপ</button>"]);
check("মাপ ফর্ম bp", await go("#addrec-d2.bp"), ["উপরের সংখ্যা", "নিচের সংখ্যা"]);
check("মাপ ফর্ম sugar", await go("#addrec-d2.sugar"), ["mg/dL", "কখন মেপেছেন"]);
const sub = async (type, form) => { await go("#addrec-d2."+type); globalThis.__form = form; await els.get("recf").onsubmit({ preventDefault(){} }); await sleep(20); return els.get("rerr").textContent; };
check("bp: উপরের<নিচের আটকায়", await sub("bp", {sys:"70",dia:"90"}), ["বড় হওয়ার কথা"], []);
check("সুগার: অসম্ভব সংখ্যা আটকায়", await sub("sugar", {value:"135",unit:"mmol",ctx:"fasting"}), ["ঠিক মনে হচ্ছে না"], []);
await sub("bp", {sys:"150",dia:"95",date:"2026-12-02",time:"08:00"});
html = await go("#member-d2");
check("সেভের পর প্রোফাইলে হালনাগাদ", html, ["১৫০/৯৫"]);
await sub("sugar", {value:"135",unit:"mgdl",ctx:"after",date:"2026-12-02"});
html = await go("#member-d2");
check("mg/dL একক প্রোফাইলে", html, ["১৩৫ mg/dL"]);
await sub("weight", {weightKg:"65.5",date:"2026-12-02"});
check("ওজন প্রোফাইলে", await go("#member-d2"), ["৬৫.৫ কেজি"]);
// মুছে ফেলা
const rl = (await st.listReadings("d2")).filter(r=>r.type==="bp");
await click(fake({ act:"del-rec", mem:"d2", id: rl[0].id, type:"bp" })); await sleep(20);
check("মুছলে প্রোফাইলে — মাপ লেখা নেই", await go("#member-d2"), ["মাপ লেখা নেই"], ["১৫০/৯৫"]);
// স্বাস্থ্য-মান
const h = await import("./health.mjs");
const eq=(n,a,b)=>{ if(a!==b){fails++;console.log("✗",n,a,b);} else console.log("✓",n); };
eq("bp 118/76", h.bpStatus(118,76).level, "ok"); eq("bp 125/78", h.bpStatus(125,78).level, "warn");
eq("bp 135/85", h.bpStatus(135,85).level, "warn"); eq("bp 140/85", h.bpStatus(140,85).level, "alert");
eq("bp 120/92", h.bpStatus(120,92).level, "alert"); eq("bp 85/55", h.bpStatus(85,55).label, "কম");
eq("sugar 5.5 fasting", h.sugarStatus(5.5,"mmol","fasting").level, "ok"); eq("sugar 6.5 fasting", h.sugarStatus(6.5,"mmol","fasting").level, "warn");
eq("sugar 7 fasting", h.sugarStatus(7,"mmol","fasting").level, "alert"); eq("sugar 9 after", h.sugarStatus(9,"mmol","after").level, "warn");
eq("sugar 126 mgdl fasting", h.sugarStatus(126,"mgdl","fasting").level, "alert"); eq("sugar 3.5", h.sugarStatus(3.5,"mmol","random").level, "alert");
const svg = h.chartSvg({series:[{cls:"l1",pts:[{y:5,level:"ok"},{y:5,level:"ok"}]}],labels:["a","b"]});
eq("সমান মানে গ্রাফ NaN নয়", svg.includes("NaN"), false);
eq("একটি বিন্দুর গ্রাফ NaN নয়", h.chartSvg({series:[{cls:"l1",pts:[{y:7}]}]}).includes("NaN"), false);

// ---- ধাপ ৪: চিকিৎসা ও ডাক্তার ----
html = await go("#visits-d1");
check("চিকিৎসা তালিকা", html, ["ডা. (নমুনা)", "#addvisit-d1", "#doctors", "#visit-d1.dv1"]);
check("চিকিৎসা ফাঁকা", await go("#visits-d3"), ["এখনো কোনো ডাক্তার দেখানোর তথ্য নেই"]);
check("চিকিৎসার বিবরণ", await go("#visit-d1.dv1"), ["নমুনা হাসপাতাল", "মুছুন", "google.com/maps"]);
check("অচেনা বিবরণ -> তালিকা", (await go("#visit-d1.nope"), location.hash), ["#visits-d1"], []);
check("ফর্ম", await go("#addvisit-d3"), ["ডাক্তারের নাম", "ছবি তুলুন", "সর্বোচ্চ ৩টি"]);
globalThis.__form = {doctor:"", place:""};
await els.get("vf").onsubmit({ preventDefault(){} });
check("নাম ছাড়া আটকায়", els.get("verr").textContent, ["ডাক্তারের নাম দিতে হবে"], []);
globalThis.__form = {doctor:"ডা. করিম", place:"মিরপুর ক্লিনিক", date:"2026-12-01", followUp:"2099-01-10", reason:"জ্বর", note:"বিশ্রাম"};
await els.get("vf").onsubmit({ preventDefault(){} }); await sleep(20);
html = await go("#visits-d3");
check("নতুন ভিজিট তালিকায় + পরের তারিখ", html, ["ডা. করিম", "মিরপুর ক্লিনিক", "পরের দেখানোর তারিখ", "জানুয়ারি"]);
html = await go("#doctors");
check("আমাদের ডাক্তার", html, ["ডা. করিম", "ডা. (নমুনা)", "১ বার দেখিয়েছেন", "নতুন ডাক্তার খুঁজুন", "বিভাগ", "মেডিসিন"]);
const vid = (await st.listVisits("d3"))[0].id;
await click(fake({ act:"del-visit", mem:"d3", id: vid })); await sleep(20);
check("মোছার পর ফাঁকা", await go("#visits-d3"), ["এখনো কোনো ডাক্তার"], ["ডা. করিম"]);
check("সদস্য তালিকায় ডাক্তার বাটন", await go("#members"), ["#doctors"]);
check("আম্মুর প্রোফাইলে চিকিৎসা ট্যাব", await go("#member-d2"), ["#visits-d2"], ["পরের ধাপে আসছে"]);

// ---- ধাপ ৪খ: শিশুর টিকা, বৃদ্ধি, যত্ন ----
const cdob = new Date(Date.now()-200*86400000).toISOString().slice(0,10);
html = await go("#vax-"+cid);
check("টিকার তালিকা", html, ["বিসিজি", "পেন্টাভ্যালেন্ট ১ম ডোজ", "৯ মাস", "টাইফয়েড", "দেরি হয়েছে", "আসছে", "#givevax-"+cid+".bcg", "সব চিহ্নিত করুন"]);
check("টিকা দেওয়ার ফর্ম", await go("#givevax-"+cid+".bcg"), ["কবে দেওয়া হয়েছে", "বিসিজি"]);
globalThis.__form = { date: "2026-06-20" };
await els.get("gvf").onsubmit({ preventDefault(){} }); await sleep(20);
check("দেওয়া চিহ্নিত", await go("#vax-"+cid), ["দেওয়া হয়েছে", "ভুল? মুছুন"]);
await click(fake({ act:"undo-vax", mem:cid, id:"bcg" })); await sleep(20);
check("মুছলে আবার বাকি", await go("#vax-"+cid), ["#givevax-"+cid+".bcg"]);
await click(fake({ act:"vax-all", mem:cid })); await sleep(20);
html = await go("#vax-"+cid);
check("সব চিহ্নিত (আনুমানিক)", html, ["আনুমানিক"], ["সব চিহ্নিত করুন"]);
await go("#addvax-"+cid); globalThis.__form = { name:"রোটা ১ম ডোজ", due:"2099-01-01", date:"" };
await els.get("avf").onsubmit({ preventDefault(){} }); await sleep(20);
check("অন্য টিকা", await go("#vax-"+cid), ["রোটা ১ম ডোজ", "অন্যান্য"]);
check("প্রোফাইলে পরের টিকা", await go("#member-"+cid), ["পরের টিকা", "#care-"+cid]);
check("যত্ন (৬ মাসের শিশু)", await go("#care-"+cid), ["৬ থেকে ৮ মাস", "খিচুড়ি", "২–৩ বার", "অন্য বয়সের নির্দেশনা"]);
check("শিশুর রেকর্ড: ওজন/উচ্চতা", await go("#records-"+cid+".height"), ["উচ্চতার মাপ লেখা নেই", "#addrec-"+cid+".height", "ওজন</button>"], ["রক্তচাপ</button>"]);
await go("#addrec-"+cid+".height"); globalThis.__form = { heightCm:"68.5", date:"2026-12-01" };
await els.get("recf").onsubmit({ preventDefault(){} }); await sleep(20);
check("উচ্চতা সেভ", await go("#records-"+cid+".height"), ["৬৮.৫ সেমি"]);
check("বড়দের ওজন/রক্তচাপ আগের মতো", await go("#records-d1.bp"), ["রক্তচাপ</button>", "সুগার</button>"], ["উচ্চতা</button>"]);
const cc = await import("./childcare.mjs");
const eq2=(n,a,b)=>{ if(a!==b){fails++;console.log("✗",n,a,b);} else console.log("✓",n); };
eq2("৬ সপ্তাহ = ৪২ দিন", cc.dueDate("2026-01-01",{w:6}), "2026-02-12");
eq2("৯ মাস", cc.dueDate("2026-01-31",{m:9}), "2026-10-31");
eq2("মাস শেষের দিন (৩১ জানু + ১ মাস নয়, ১৫ মাস)", cc.dueDate("2026-01-31",{m:15}), "2027-04-30");
eq2("সূচিতে ১৫টি টিকা", cc.SCHEDULE.length, 15);
eq2("careFor(0)", cc.careFor(0).key, "0-5"); eq2("careFor(12)", cc.careFor(12).key, "12-23"); eq2("careFor(100)", cc.careFor(100).key, "60-216");

// ---- ধাপ ৪গ: গর্ভাবস্থা ----
const iso0 = (n)=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");};
check("নারীর প্রোফাইলে গর্ভাবস্থা ট্যাব", await go("#member-d2"), ["#preg-d2"]);
check("পুরুষের প্রোফাইলে নেই", await go("#member-d1"), [], ["#preg-d1"]);
check("শুরুর ফর্ম", await go("#preg-d2"), ["গর্ভাবস্থা শুরু করুন", "শেষ মাসিকের প্রথম দিন"]);
globalThis.__form = { lmp: iso0(-400), edd: "" };
await els.get("pgf").onsubmit({ preventDefault(){} });
check("পুরোনো তারিখ আটকায়", els.get("perr").textContent, ["ঠিক মনে হচ্ছে না"], []);
globalThis.__form = { lmp: iso0(-100), edd: "" };
await els.get("pgf").onsubmit({ preventDefault(){} }); await sleep(20);
html = await go("#preg-d2");
check("গর্ভাবস্থার পাতা", html, ["১৪ সপ্তাহ ২ দিন", "২য় Trimester", "দিন অতিবাহিত", "সম্পন্ন", "মাস চলছে", "সম্ভাব্য প্রসবের তারিখ", "প্রসবের পর মাসিক", "মাসিক বন্ধের প্রথম দিন", "আনুমানিক", "খিঁচুনি", "প্রথম সাক্ষাৎ", "২০ সপ্তাহে", "৪০ সপ্তাহে", "WHO"]);
// নতুন: LMP+চক্র দিয়ে সেভ
await go("#editpreg-d2");
globalThis.__form = { lmp: "2026-09-24", cycle: "35", edd: "" };
await els.get("pgf").onsubmit({ preventDefault(){} }); await sleep(20);
const sp = (await st.getMember("d2")).pregnancy;
check("সেভ: LMP, চক্র, EDD, done টিকে থাকে", JSON.stringify([sp.lmp, sp.cycle, sp.edd, Array.isArray(sp.done)]), ['["2026-09-24",35,"2027-07-08",true]'], []);
html = await go("#preg-d2");
check("৩৫ দিনের চক্রে পাতা", html, ["আপনার দেওয়া", "৩৫ দিন", "২৯ অক্টোবর ২০২৬", "৩০ অক্টোবর ২০২৬", "পিছিয়ে"], ["আনুমানিক</span>"]);
globalThis.__form = { lmp: "2026-09-24", cycle: "99", edd: "" };
await go("#editpreg-d2"); await els.get("pgf").onsubmit({ preventDefault(){} });
check("চক্র ৯৯ আটকায়", els.get("perr").textContent, ["২১ থেকে ৪৫"], []);
globalThis.__form = { lmp: "", cycle: "", edd: "2027-07-01" };
await go("#editpreg-d2"); await els.get("pgf").onsubmit({ preventDefault(){} }); await sleep(20);
const sp2 = (await st.getMember("d2")).pregnancy;
check("ডাক্তারের EDD: lmp মুছে যায়", JSON.stringify([sp2.lmp, sp2.cycle, sp2.edd]), ['[null,null,"2027-07-01"]'], []);
html = await go("#preg-d2");
check("EDD-only: আসল LMP/মাসিকের তারিখ বানানো হয় না", html, ["আনুমানিক শুরু", "জানা নেই", "পাওয়া যায়নি", "আসল শেষ মাসিকের তারিখ নেই", "১০ সপ্তাহ ২ দিন"], ["২২ অক্টোবর", "২৩ অক্টোবর", "ধরে নেওয়া হয়েছে", "পরবর্তী মাসিকের সম্ভাব্য তারিখ"]);
// ২৯.৫ দিন: দশমিক সেভ ও প্রদর্শন
await go("#editpreg-d2");
globalThis.__form = { lmp: "2026-09-24", cycle: "29.5", edd: "" };
await els.get("pgf").onsubmit({ preventDefault(){} }); await sleep(20);
const sp3 = (await st.getMember("d2")).pregnancy;
check("২৯.৫ সেভ", JSON.stringify([sp3.lmp, sp3.cycle, sp3.edd]), ['["2026-09-24",29.5,"2027-07-03"]'], []);
html = await go("#preg-d2");
check("২৯.৫ পাতা: দিন ৭২, তারিখ ঠিক, চিহ্ন", html, ["১০ সপ্তাহ ২ দিন", "৭২ দিন অতিবাহিত", "২৪ সেপ্টেম্বর ২০২৬", "২৯.৫ দিন", "তারিখের হিসাবে ৩০ দিন ধরা", "আসার কথা ছিল ২৪ অক্টোবর ২০২৬", "২৫ অক্টোবর ২০২৬", "প্রসবের পর মাসিক", "আগস্ট ২০২৭ – অক্টোবর ২০২৭", "ডিসেম্বর ২০২৭ – এপ্রিল ২০২৮", "৩ জুলাই ২০২৭", "গর্ভাবস্থায় মাসিক হয় না", "২৫.৭% সম্পন্ন"]);
check("৩০ ও ২৯.৫-এ একই EDD", html, ["৩ জুলাই ২০২৭"], []);
globalThis.__form = { lmp: "2099-01-01", cycle: "", edd: "" };
await go("#editpreg-d2"); await els.get("pgf").onsubmit({ preventDefault(){} });
check("ভবিষ্যৎ LMP আটকায়", els.get("perr").textContent, ["আজকের পরে হতে পারে না"], []);
globalThis.__form = { lmp: "2026-09-24", cycle: "29.55", edd: "" };
await go("#editpreg-d2"); await els.get("pgf").onsubmit({ preventDefault(){} });
check("দশমিকের ২ ঘর আটকায়", els.get("perr").textContent, ["২১ থেকে ৪৫"], []);
globalThis.__form = { lmp: "2026-02-30", cycle: "", edd: "" };
await go("#editpreg-d2"); await els.get("pgf").onsubmit({ preventDefault(){} });
check("অবৈধ LMP আটকায়", els.get("perr").textContent, ["ঠিক নয়"], []);
globalThis.__form = { lmp: "2026-09-24", cycle: "28", edd: "" };
await go("#editpreg-d2"); await els.get("pgf").onsubmit({ preventDefault(){} }); await sleep(20);
html = await go("#preg-d2");
check("চক্র ২৮ দেওয়া: আনুমানিক চিহ্ন নেই", html, ["আসার কথা ছিল ২২ অক্টোবর ২০২৬", "২৩ অক্টোবর ২০২৬", "আপনার দেওয়া"], ["ধরে নেওয়া হয়েছে", "পিছিয়ে", "এগিয়ে"]);
// আসল ঘটনা: শুধু EDD-র রেকর্ডে এডিট ফর্মে EDD ভরা থাকে; তার ওপর LMP দিলে LMP-ই কাজ করতে হবে
await st.saveMember({ id:"d2", pregnancy:{ edd:"2027-07-01", lmp:null, cycle:null, done:["w12"] } });
html = await go("#editpreg-d2");
check("EDD-only রেকর্ডের এডিট ফর্মে EDD ভরা, LMP খালি", html, ['value="2027-07-01"', "শেষ মাসিকের ঘর খালি থাকলে"]);
globalThis.__form = { lmp: "2026-09-24", cycle: "", edd: "2027-07-01" };
await els.get("pgf").onsubmit({ preventDefault(){} }); await sleep(20);
const q1 = (await st.getMember("d2")).pregnancy;
check("EDD ভরা থাকলেও LMP সেভ হয়", JSON.stringify([q1.lmp, q1.edd, q1.done]), ['["2026-09-24","2027-07-01",["w12"]]'], []);
html = await go("#preg-d2");
check("LMP এখন দেখায়, মাসিকের তারিখ আসে", html, ["২৪ সেপ্টেম্বর ২০২৬", "আপনার দেওয়া", "আসার কথা ছিল ২২ অক্টোবর ২০২৬", "২৩ অক্টোবর ২০২৬"], ["জানা নেই"]);
globalThis.__form = { lmp: "2026-09-24", cycle: "30", edd: "2027-07-01" };
await go("#editpreg-d2"); await els.get("pgf").onsubmit({ preventDefault(){} }); await sleep(20);
const q2 = (await st.getMember("d2")).pregnancy;
check("ডাক্তারের তারিখ আলাদা হলে (নিশ্চিতকরণসহ) LMP-ভিত্তিক", JSON.stringify([q2.lmp, q2.cycle, q2.edd]), ['["2026-09-24",30,"2027-07-03"]'], []);
globalThis.confirm = () => false;
globalThis.__form = { lmp: "2026-09-24", cycle: "28", edd: "2027-07-03" };
await go("#editpreg-d2"); await els.get("pgf").onsubmit({ preventDefault(){} }); await sleep(20);
check("‘না’ বললে কিছু বদলায় না", JSON.stringify((await st.getMember("d2")).pregnancy.cycle), ["30"], []);
globalThis.confirm = () => true;
// ---- প্রসবের তারিখ ----
html = await go("#preg-d2");
check("প্রসব বাটন আছে", html, ["#delivered-d2", "প্রসব হয়েছে, তারিখ লিখে রাখুন"]);
html = await go("#delivered-d2");
check("প্রসবের ফর্ম", html, ["প্রসব কবে হয়েছে?", 'min="2026-09-24"', "সেভ করুন"], ["ভুল হয়েছে"]);
globalThis.__form = { delivered: "2099-01-01" };
await els.get("dlf").onsubmit({ preventDefault(){} });
check("ভবিষ্যৎ প্রসব আটকায়", els.get("dlerr").textContent, ["আজকের পরে"], []);
globalThis.__form = { delivered: "2026-01-01" };
await go("#delivered-d2"); await els.get("dlf").onsubmit({ preventDefault(){} });
check("শুরুর আগের তারিখ আটকায়", els.get("dlerr").textContent, ["আগে হতে পারে না"], []);
globalThis.__form = { delivered: "2026-12-01" };
await go("#delivered-d2"); await els.get("dlf").onsubmit({ preventDefault(){} }); await sleep(20);
const dq = (await st.getMember("d2")).pregnancy;
check("প্রসবের তারিখ সেভ, বাকি তথ্য অক্ষত", JSON.stringify([dq.delivered, dq.edd, dq.lmp, dq.done]), ['["2026-12-01","2027-07-03","2026-09-24",["w12"]]'], []);
html = await go("#preg-d2");
check("প্রসবের পর পাতা", html, ["👶 প্রসব হয়েছে", "১ ডিসেম্বর ২০২৬", "৪ দিন আগে", "প্রসবের আসল তারিখ", "জানুয়ারি ২০২৭ – মার্চ ২০২৭", "ইতিহাসে সরিয়ে রাখুন", "#delivered-d2"], ["#editpreg", "লক্ষণ দেখলেই"]);
check("প্রোফাইল কার্ডে প্রসব", await go("#member-d2"), ["👶 প্রসব হয়েছে", "৪ দিন আগে"]);
html = await go("#delivered-d2");
check("প্রসব ফর্মে আগের তারিখ ও মোছার বাটন", html, ['value="2026-12-01"', "ভুল হয়েছে, প্রসবের তারিখ মুছুন"]);
await st.saveMember({ id:"d2", pregnancy:{ ...(await st.getMember("d2")).pregnancy, delivered: null } });
check("তারিখ মুছলে আবার গর্ভাবস্থার পাতা", await go("#preg-d2"), ["লক্ষণ দেখলেই", "প্রসব হয়েছে, তারিখ লিখে রাখুন"], ["প্রসব হয়েছে</div>"]);
check("গর্ভাবস্থা নেই এমনে প্রসব পাতা -> preg", (await go("#delivered-d1"), location.hash), ["#preg-d1"], []);

// ================= মাসিক ট্র্যাকার =================
const mpId = await st.saveMember({ name: "রুবি", gender: "নারী", dob: "1998-05-10" });
const maleId = (await st.listMembers()).find((x) => x.gender === "পুরুষ")?.id;
const pregSnap = async () => JSON.stringify((await st.getMember(mpId)).pregnancy ?? null);
const subm = async (formId, data) => { globalThis.__form = data; await els.get(formId).onsubmit({ preventDefault(){} }); await sleep(20); };
html = await go("#period-" + mpId);
check("মাসিক ট্যাব আছে (প্রাপ্তবয়স্ক নারী)", await go("#member-" + mpId), ["মাসিক", "#period-" + mpId]);
check("শূন্য অবস্থা", html, ["এখনো কোনো মাসিকের তারিখ লেখা নেই", "মাসিক শুরুর তারিখ যোগ করুন"]);
if (maleId) check("পুরুষে মাসিক ট্যাব নেই", await go("#member-" + maleId), [], ['#period-' + maleId]);
if (maleId) check("পুরুষের জন্য পাতা খুললে ফেরত", (await go("#period-" + maleId), location.hash), ["#members"], []);
for (const d of ["2026-07-27", "2026-08-26", "2026-09-24"]) { await go("#addperiod-" + mpId); await subm("prf", { start: d, end: "" }); }
check("তিনটি রেকর্ড সেভ", String((await st.listPeriods(mpId)).length), ["3"], []);
await go("#addperiod-" + mpId); await subm("prf", { start: "2026-08-26", end: "" });
check("ডুপ্লিকেট আটকায়", els.get("prerr").textContent, ["আগেই একটি রেকর্ড আছে"], []);
check("ডুপ্লিকেটে সংখ্যা একই", String((await st.listPeriods(mpId)).length), ["3"], []);
await go("#addperiod-" + mpId); await subm("prf", { start: "2026-10-30", end: "2026-10-28" });
check("শেষ < শুরু আটকায়", els.get("prerr").textContent, ["শুরুর আগে হতে পারে না"], []);
await go("#addperiod-" + mpId); await subm("prf", { start: "2027-01-01", end: "" });
check("ভবিষ্যৎ তারিখ আটকায়", els.get("prerr").textContent, ["আজকের পরে"], []);
html = await go("#period-" + mpId);
check("পূর্বাভাস ও তিন ধরনের চক্র", html, ["২৪ অক্টোবর ২০২৬", "৩০ দিনের চক্র ধরে", "সর্বশেষ চক্র (স্বয়ংক্রিয়)", "২৯ দিন", "গড় চক্র", "২৯.৫ দিন", "পূর্বাভাসে ৩০ দিন", "নিজে ঠিক করা চক্র", "দেওয়া নেই", "২টি চক্রের গড়", "আনুমানিক"]);
check("মিসড-পিরিয়ড সতর্কতা, পরীক্ষার তিন বাটন", html, ["মাসিক হওয়ার কথা ছিল", "মাসিক দেরি হওয়া মানেই গর্ভধারণ নয়", "পজিটিভ", "নেগেটিভ", "পরীক্ষা করা হয়নি", 'data-act="ptest"'], ["গর্ভাবস্থা শুরু করুন"]);
check("মিসড হলেও গর্ভাবস্থা নেই", await pregSnap(), ["null"], []);
// ম্যানুয়াল
await go("#period-" + mpId); await subm("pmf", { manual: "28" });
html = await go("#period-" + mpId);
check("ম্যানুয়াল চক্র: পূর্বাভাস বদলায়, ইতিহাস নয়", html, ["২২ অক্টোবর ২০২৬", "আপনার দেওয়া চক্র", "২৮ দিন", "গড় চক্র", "২৯.৫ দিন", "পুরোনো রেকর্ড অপরিবর্তিত"]);
await go("#period-" + mpId); await subm("pmf", { manual: "5" });
check("ম্যানুয়াল ৫ আটকায়", els.get("pmerr").textContent, ["২১ থেকে ৪৫"], []);
check("ম্যানুয়াল সরালে গড়ে ফেরে", (await (async () => { await go("#period-" + mpId); await els.get("pmclear").onclick(); await sleep(20); return await go("#period-" + mpId); })()), ["২৪ অক্টোবর ২০২৬", "২টি চক্রের গড়"], ["আপনার দেওয়া চক্র"]);
// এডিট/মোছা
await go("#editperiod-" + mpId + ".2026-09-24"); await subm("prf", { start: "2026-09-24", end: "2026-09-29" });
check("এডিট: শেষ তারিখ যোগ", JSON.stringify((await st.listPeriods(mpId)).find((x) => x.id === "2026-09-24").end), ['"2026-09-29"'], []);
await go("#editperiod-" + mpId + ".2026-09-24"); await subm("prf", { start: "2026-08-26", end: "" });
check("এডিটে অন্য রেকর্ডের তারিখে নেওয়া আটকায়", els.get("prerr").textContent, ["আগেই একটি রেকর্ড"], []);
check("আটকালে কিছু হারায়নি", String((await st.listPeriods(mpId)).length), ["3"], []);
await go("#addperiod-" + mpId); await subm("prf", { start: "2026-06-28", end: "" });
await go("#editperiod-" + mpId + ".2026-06-28"); await subm("prf", { start: "2026-06-29", end: "" });
check("শুরুর তারিখ বদলালে পুরোনোটি যায়, নতুনটি আসে", JSON.stringify((await st.listPeriods(mpId)).map((x) => x.id).sort()), ['["2026-06-29","2026-07-27","2026-08-26","2026-09-24"]'], []);
globalThis.confirm = () => false;
await click(fake({ act: "del-period", mem: mpId, start: "2026-06-29" })); await sleep(20);
check("মোছায় ‘না’: থাকে", String((await st.listPeriods(mpId)).length), ["4"], []);
globalThis.confirm = () => true;
await click(fake({ act: "del-period", mem: mpId, start: "2026-06-29" })); await sleep(20);
check("মোছায় ‘হ্যাঁ’: যায়, বাকি অক্ষত", JSON.stringify((await st.listPeriods(mpId)).map((x) => x.id).sort()), ['["2026-07-27","2026-08-26","2026-09-24"]'], []);
check("ইতিহাস তালিকা", await go("#period-" + mpId), ["<b>২৪ সেপ্টেম্বর ২০২৬</b> – ২৯ সেপ্টেম্বর ২০২৬", "২৯ দিন", "ইতিহাস"]);
// পরীক্ষার অবস্থা
const ptest = async (stt) => { await click(fake({ act: "ptest", mem: mpId, st: stt, for: "2026-09-24" })); await sleep(20); };
await ptest("negative");
check("নেগেটিভ: গর্ভাবস্থা হয় না, সতর্কতা শান্ত", [await pregSnap(), (await st.getMember(mpId)).periodSettings.test.status], ["null", "negative"], []);
check("নেগেটিভের পর পাতা", await go("#period-" + mpId), ["লেখা আছে: <b>নেগেটিভ</b>"], ["⚠ মাসিক হওয়ার কথা ছিল", "গর্ভাবস্থা শুরু করুন (নিশ্চিত"]);
await ptest("untested");
check("পরীক্ষা হয়নি: গর্ভাবস্থা হয় না, পরে বদলানো যায়", [await pregSnap(), (await st.getMember(mpId)).periodSettings.test.status], ["null", "untested"], []);
check("নেগেটিভ/পরীক্ষা হয়নি অবস্থায় শুরু পাতা ঢোকা যায় না", (await go("#startpreg-" + mpId), location.hash), ["#period-" + mpId], []);
await ptest("positive");
check("পজিটিভ লেখা মানেই গর্ভাবস্থা চালু নয়", await pregSnap(), ["null"], []);
html = await go("#period-" + mpId);
check("পজিটিভের পর নিশ্চিতকরণের বাটন", html, ["লেখা আছে: <b>পজিটিভ</b>", "গর্ভাবস্থা শুরু করুন (নিশ্চিত করতে হবে)", "#startpreg-" + mpId]);
// নিশ্চিতকরণ
html = await go("#startpreg-" + mpId);
check("নিশ্চিতকরণ ফর্ম: LMP আগে থেকে ভরা, গড় চক্র", html, ['value="2026-09-24"', 'value="29.5"', "আমি নিশ্চিত করছি"], ["আগের গর্ভাবস্থার তথ্য ইতিহাসে"]);
await subm("spf", { lmp: "2026-09-24", cycle: "29.5" });
check("টিক ছাড়া চালু হয় না", [els.get("sperr").textContent, await pregSnap()], ["নিশ্চিত করার ঘরে টিক দিন।", "null"], []);
globalThis.confirm = () => false;
await go("#startpreg-" + mpId); await subm("spf", { lmp: "2026-09-24", cycle: "29.5", confirm: "on" });
check("ডায়ালগে ‘না’ বললে চালু হয় না", await pregSnap(), ["null"], []);
await go("#startpreg-" + mpId); await subm("spf", { lmp: "2026-12-06", cycle: "", confirm: "on" });
check("ভবিষ্যৎ LMP আটকায়", [els.get("sperr").textContent, await pregSnap()], ["শেষ মাসিকের তারিখ আজকের পরে হতে পারে না।", "null"], []);
globalThis.confirm = () => true;
await go("#startpreg-" + mpId); await subm("spf", { lmp: "2026-09-24", cycle: "29.5", confirm: "on" });
const gp = (await st.getMember(mpId)).pregnancy;
check("নিশ্চিত করলে গর্ভাবস্থা চালু, নিশ্চিত LMP ব্যবহার", JSON.stringify([gp.lmp, gp.cycle, gp.edd, gp.done, gp.delivered ?? null]), ['["2026-09-24",29.5,"2027-07-03",[],null]'], []);
check("গর্ভাবস্থার পাতা সঠিক (১০ সপ্তাহ ২ দিন)", await go("#preg-" + mpId), ["১০ সপ্তাহ ২ দিন", "৭২ দিন অতিবাহিত", "৩ জুলাই ২০২৭", "আপনার দেওয়া"]);
// চালু অবস্থায় বিরতি
html = await go("#period-" + mpId);
check("সক্রিয় গর্ভাবস্থা: পূর্বাভাস/সতর্কতা বন্ধ, ইতিহাস আছে", html, ["গর্ভাবস্থা চলছে", "পূর্বাভাস ও মিসড-পিরিয়ড সতর্কতা বন্ধ", "ইতিহাস", "২৪ সেপ্টেম্বর ২০২৬"], ["⚠ মাসিক হওয়ার কথা ছিল", "পরবর্তী মাসিকের আনুমানিক তারিখ", "ptest"]);
const before = await pregSnap();
await go("#addperiod-" + mpId); await subm("prf", { start: "2026-11-01", end: "" });
check("চলাকালে পরের তারিখ যোগ আটকায়", [els.get("prerr").textContent.includes("গর্ভাবস্থা চলছে"), String((await st.listPeriods(mpId)).length)], [true, "3"], []);
await go("#addperiod-" + mpId); await subm("prf", { start: "2026-05-30", end: "" });
await go("#editperiod-" + mpId + ".2026-08-26"); await subm("prf", { start: "2026-08-27", end: "2026-08-31" });
await click(fake({ act: "del-period", mem: mpId, start: "2026-05-30" })); await sleep(20);
check("মাসিকের রেকর্ড যোগ/এডিট/মোছায় গর্ভাবস্থার ঘর (LMP, EDD, সব) অপরিবর্তিত", await pregSnap(), [before], []);
check("মাসিকের সেটিংসে LMP/EDD বদলায়নি", (await st.getMember(mpId)).pregnancy.lmp + (await st.getMember(mpId)).pregnancy.edd, ["2026-09-242027-07-03"], []);
// ইতিমধ্যে গর্ভাবস্থা থাকলে ডুপ্লিকেট নয়
check("সক্রিয় থাকলে শুরু পাতা -> গর্ভাবস্থার পাতা", (await go("#startpreg-" + mpId), location.hash), ["#preg-" + mpId], []);
// প্রসবের পর
await st.saveMember({ id: mpId, pregnancy: { ...(await st.getMember(mpId)).pregnancy, delivered: "2026-12-01" } });
html = await go("#period-" + mpId);
check("প্রসবের পর: নিজে থেকে চক্র শুরু নয়", html, ["প্রসব হয়েছে (১ ডিসেম্বর ২০২৬)", "আসল মাসিক শুরু হলে", "নিজে থেকে কিছু শুরু হয় না"], ["পরবর্তী মাসিকের আনুমানিক তারিখ", "⚠"]);
await go("#addperiod-" + mpId); await subm("prf", { start: "2026-11-20", end: "" });
check("প্রসবের আগের তারিখ আটকায়", els.get("prerr").textContent, ["প্রসবের তারিখের আগের"], []);
await go("#addperiod-" + mpId); await subm("prf", { start: "2026-12-03", end: "" });
html = await go("#period-" + mpId);
check("আসল মাসিক লিখলে ট্র্যাকার আবার চালু, গর্ভাবস্থার ব্যবধান গড়ে নেই", html, ["পরবর্তী মাসিকের আনুমানিক তারিখ", "গর্ভাবস্থার ব্যবধান, গড়ে ধরা হয়নি"]);
check("গর্ভাবস্থা ও প্রসবের তথ্য অক্ষত", JSON.stringify(((m) => [m.lmp, m.edd, m.delivered, m.done])((await st.getMember(mpId)).pregnancy)), ['["2026-09-24","2027-07-03","2026-12-01",[]]'], []);
// আগের গর্ভাবস্থা থাকলে নতুন শুরু: ইতিহাসে সরানো
await st.saveMember({ id: mpId, periodSettings: { ...(await st.getMember(mpId)).periodSettings, test: { for: "2026-12-03", status: "positive", at: "2026-12-05" } } });
html = await go("#startpreg-" + mpId);
check("আগের প্রসব: ইতিহাসে সরানোর টিক দেখায়", html, ["আগের গর্ভাবস্থার তথ্য ইতিহাসে সরিয়ে রাখুন"]);
await subm("spf", { lmp: "2026-12-03", cycle: "", confirm: "on" });
check("সম্মতি ছাড়া আগের তথ্য ঢাকা পড়ে না", [els.get("sperr").textContent.includes("সম্মতি দিন"), (await st.getMember(mpId)).pregnancy.delivered], [true, "2026-12-01"], []);
await go("#startpreg-" + mpId); await subm("spf", { lmp: "2026-12-03", cycle: "", confirm: "on", archive: "on" });
const mm = await st.getMember(mpId);
check("সম্মতিতে নতুন গর্ভাবস্থা, পুরোনোটি ইতিহাসে অক্ষত", JSON.stringify([mm.pregnancy.lmp, mm.pregnancy.delivered ?? null, mm.pregnancyHistory.length, mm.pregnancyHistory[0].lmp, mm.pregnancyHistory[0].delivered]), ['["2026-12-03",null,1,"2026-09-24","2026-12-01"]'], []);
// ===== সদস্য স্থায়ীভাবে মোছা =====
const rid = await st.saveMember({ name: "মুছব", gender: "নারী", dob: "1990-01-01" });
await st.addPeriod(rid, { start: "2026-10-01", end: "" });
const keepBefore = (await st.listMembers()).length;
check("আর্কাইভ ছাড়া মোছার বাটন নেই", await go("#member-" + rid), [], ["del-member"]);
await st.setArchived(rid, true);
check("আর্কাইভ করলে মোছার বাটন আসে", await go("#member-" + rid), ['data-act="del-member"']);
globalThis.confirm = () => true; globalThis.prompt = () => "ভুল নাম";
await click(fake({ act: "del-member", id: rid })); await sleep(20);
check("ভুল নামে মোছে না", String((await st.listMembers()).length), [String(keepBefore)], []);
globalThis.prompt = () => null;
await click(fake({ act: "del-member", id: rid })); await sleep(20);
check("বাতিলে মোছে না", String((await st.listMembers()).length), [String(keepBefore)], []);
globalThis.confirm = () => false; globalThis.prompt = () => "মুছব";
await click(fake({ act: "del-member", id: rid })); await sleep(20);
check("প্রথম নিশ্চিতকরণে ‘না’ হলে মোছে না", String((await st.listMembers()).length), [String(keepBefore)], []);
const otherBefore = JSON.stringify((await st.listMembers()).filter((x) => x.id !== rid));
globalThis.confirm = () => true;
await click(fake({ act: "del-member", id: rid })); await sleep(20);
check("সঠিক নামে সদস্য ও তার মাসিকের রেকর্ড যায়", [String((await st.listMembers()).length), String((await st.listPeriods(rid)).length)], [String(keepBefore - 1), "0"], []);
check("অন্য সদস্য অক্ষত", JSON.stringify((await st.listMembers()).filter((x) => x.id !== rid)), [otherBefore], []);
const act1 = await st.saveMember({ name: "সক্রিয়", gender: "নারী", dob: "1990-01-01" });
globalThis.prompt = () => "সক্রিয়";
await click(fake({ act: "del-member", id: act1 })); await sleep(20);
check("আর্কাইভ না করা সদস্য মোছা যায় না", (await st.listMembers()).some((x) => x.id === act1) ? "আছে" : "নেই", ["আছে"], []);
// রিগ্রেশন: অন্য সদস্য অক্ষত
check("সদস্য তালিকা ঠিক", await go("#members"), ["রুবি", "আম্মু"]);
check("প্রোফাইল কার্ড একই সপ্তাহ", await go("#member-d2"), ["১০ সপ্তাহ ২ দিন"]);
globalThis.__form = { lmp: "", cycle: "", edd: "2027-07-01" };
await go("#editpreg-d2"); await els.get("pgf").onsubmit({ preventDefault(){} }); await sleep(20);
check("ভাঙা তথ্যে ক্র্যাশ নয়", await (async()=>{ await st.saveMember({ id:"d2", pregnancy:{ edd:"xx" } }); const h = await go("#preg-d2"); return h; })(), ["গর্ভাবস্থা শুরু করুন"]);
check("ভাঙা তথ্যে প্রোফাইল ঠিক", await go("#member-d2"), ["আম্মু"]);
await st.saveMember({ id:"d2", pregnancy:{ edd:"2027-07-01", done:[] } });
check("তারিখ প্রদর্শন একটি নির্দিষ্ট তারিখ ঠিক", await go("#preg-d2"), ["১ জুলাই ২০২৭"]);
check("এডিট ফর্মে LMP খালি, EDD ভরা", await go("#editpreg-d2"), ['value="2027-07-01"']);
globalThis.__form = { lmp: iso0(-100), edd: "" };
await go("#editpreg-d2"); await els.get("pgf").onsubmit({ preventDefault(){} }); await sleep(20);
check("প্রোফাইলে কার্ড", await go("#member-d2"), ["🤰 গর্ভাবস্থা", "১৪ সপ্তাহ"]);
await click(fake({ act:"anc-toggle", mem:"d2", id:"w12" })); await sleep(20);
check("সাক্ষাৎ টিক", await go("#preg-d2"), ["✔ হয়েছে"]);
check("তারিখ বদলের ফর্ম", await go("#editpreg-d2"), ["তারিখ বদলান"]);
await click(fake({ act:"preg-end", mem:"d2" })); await sleep(20);
check("শেষ করলে কার্ড নেই", await go("#member-d2"), [], ["🤰 গর্ভাবস্থা"]);
{ const q = await st.getMember("d2");
  check("শেষ করলে ইতিহাসে সরে, সক্রিয় ঘর খালি", JSON.stringify([q.pregnancy, (q.pregnancyHistory || []).length, q.pregnancyHistory && q.pregnancyHistory[0].done, !!(q.pregnancyHistory && q.pregnancyHistory[0].edd), q.pregnancyHistory && q.pregnancyHistory[0].archivedAt]), ['[null,1,["w12"],true,"2026-12-05"]'], []); }
const pp = await import("./pregnancy.mjs");
const e3=(n,a,b)=>{ if(a!==b){fails++;console.log("✗",n,a,b);} else console.log("✓",n); };
e3("EDD = LMP+280", pp.eddFromLmp("2026-01-01"), "2026-10-08");
e3("৪০ সপ্তাহ, ০ দিন", pp.progress("2026-10-08","2026-10-08").weeks, 40);
e3("তৃতীয় ত্রৈমাসিক ২৮ সপ্তাহ", pp.progress("2026-10-08","2026-07-16").trimester, 3);
e3("২৭ সপ্তাহ ২য়", pp.progress("2026-10-08","2026-07-09").trimester, 2);
e3("ANC ৮টি", pp.ANC.length, 8);

check("জন্মতারিখ ফর্ম: দিন-মাস-বছর", await go("#add"), ['id="dd"', 'id="dm"', 'id="dy"', "জানুয়ারি", "ডিসেম্বর", 'name="dob"']);
check("সম্পাদনা: আগের তারিখ বসে", await go("#edit-d1"), ["selected"], []);
globalThis.__form = { name:"পরীক্ষা", dob:"1990-03-07", gender:"নারী", bloodGroup:"A+", bp:"unknown", diabetes:"unknown" };
await go("#add"); await els.get("mf").onsubmit({ preventDefault(){} }); await sleep(20);
const nm = (await st.listMembers()).find(x=>x.name==="পরীক্ষা");
check("তারিখ ঠিকঠাক সেভ", String(nm && nm.dob), ["1990-03-07"], []);
check("প্রোফাইলে জন্মতারিখ", await go("#member-"+nm.id), ["৭ মার্চ ১৯৯০"]);

// ---- খরচের হিসাব ----
const C = await import("./costs.mjs");
check("money গ্রুপিং", [C.money(0), C.money(1234), C.money(123456), C.money(1234567)].join("|"), ["০|১,২৩৪|১,২৩,৪৫৬|১২,৩৪,৫৬৭"], []);
check("মোট হিসাব", String(C.visitTotal({fee:500,medCost:"300",testCost:-5})), ["800"], []);
check("সময় ফিল্টার", [C.inPeriod("2026-12-01","month","2026-12-05"), C.inPeriod("2026-10-01","m3","2026-12-05"), C.inPeriod("2026-08-01","m3","2026-12-05"), C.inPeriod("2025-12-31","year","2026-12-05")].join(), ["true,true,false,false"], []);
check("ফর্মে খরচের ঘর", await go("#addvisit-d3"), ["ডাক্তারের ভিজিট", "ওষুধ কেনা হয়েছে", "পরীক্ষার খরচ", 'id="vtot"'], []);
globalThis.__form = {doctor:"ডা. রহিম", place:"সিটি ক্লিনিক", date:"2026-12-03", fee:"800", medCost:"1250", testCost:"450"};
await els.get("vf").onsubmit({ preventDefault(){} }); await sleep(20);
els.get("vsave").disabled=false;
globalThis.__form = {doctor:"ডা. রহিম", place:"সিটি ক্লিনিক", date:"2026-11-20", fee:"800", medCost:"", testCost:""};
await els.get("vf").onsubmit({ preventDefault(){} }); await sleep(20);
const sv = (await st.listVisits("d3")).find(x=>x.date==="2026-12-03");
check("খরচ সেভ হয়েছে", JSON.stringify([sv.fee, sv.medCost, sv.testCost, sv.imageCount]), ["[800,1250,450,0]"], []);
check("তালিকায় ৳ চিপ", await go("#visits-d3"), ["৳ ২,৫০০", "#costs"]);
check("বিবরণে খরচ কার্ড", await go("#visit-d3."+sv.id), ["💰 খরচ", "ডাক্তারের ভিজিট", "৳ ১,২৫০", "৳ ২,৫০০"]);
html = await go("#costs");
check("খরচের পাতা", html, ["খরচের হিসাব", "মোট খরচ", "৳ ৩,৩০০", "ডা. রহিম · সিটি ক্লিনিক", "২ বার", "ডিসেম্বর ২০২৬", "নভেম্বর ২০২৬", "#visit-d3."+sv.id, "০ টাকা ধরা"]);
check("সদস্য বাটনে খরচ", await go("#members"), ["#costs"]);

// ---- ভিজিট এডিট ----
html = await go("#visit-d3."+sv.id);
check("বিবরণে সম্পাদনা বাটন", html, ["#editvisit-d3."+sv.id]);
html = await go("#editvisit-d3."+sv.id);
check("এডিট ফর্মে আগের তথ্য", html, ["তথ্য ঠিক করুন", 'value="ডা. রহিম"', 'value="সিটি ক্লিনিক"', 'value="2026-12-03"', 'value="1250"', 'value="450"', "বদলগুলো সেভ করুন"]);
globalThis.__form = {doctor:"ডা. রহিম খান", place:"সিটি ক্লিনিক", date:"2026-12-03", fee:"900", medCost:"1250", testCost:"0", reason:"জ্বর"};
await els.get("vf").onsubmit({ preventDefault(){} }); await sleep(20);
const sv2 = await st.getVisit("d3", sv.id);
check("এডিট সেভ", JSON.stringify([sv2.doctor, sv2.fee, sv2.testCost, sv2.reason, sv2.createdAt === sv.createdAt]), ['["ডা. রহিম খান",900,0,"জ্বর",true]'], []);
check("সংখ্যা ২ বার নয়", String((await st.listVisits("d3")).length), ["2"], []);
check("অচেনা এডিট -> তালিকা", (await go("#editvisit-d3.nope"), location.hash), ["#visits-d3"], []);

// ---- ডাক্তারের নাম মেলানো ----
check("normName", [C.normName("ডাঃ সাদিয়া"), C.normName("ডা. সাদিয়া"), C.normName(" Dr. Sadia "), C.normName("ডালিয়া")].join("|"), ["সাদিয়া|সাদিয়া|sadia|ডালিয়া"], []);
check("similarGroups", JSON.stringify(C.similarGroups(["ডাঃ সাদিয়া","ডা. সাদিয়া","ডা. সাদিয়া","ডালিয়া","ডা. রহিম"]).map(g=>g.variants.map(v=>v.name+v.n))), ['[["ডা. সাদিয়া2","ডাঃ সাদিয়া1"]]'], []);
for (const [i,nm] of ["ডাঃ সাদিয়া","ডা. সাদিয়া","সাদিয়া"].entries()) {
  await go("#addvisit-d3"); globalThis.__form = {doctor:nm, place:"এশিয়া", date:"2026-12-0"+(i+1)};
  await els.get("vf").onsubmit({ preventDefault(){} }); await sleep(20);
}
html = await go("#doctors");
check("মেলানোর পরামর্শ", html, ["একই ডাক্তার হতে পারে", "নামে এক করুন", "না, এরা আলাদা", 'data-act="merge-doc"'], []);
const mclick = async (data) => { await click(fake(data)); await sleep(30); };
await mclick({ act:"merge-doc", g:"0", v:"1" });
const names = (await st.listVisits("d3")).map(x=>x.doctor).filter(n=>n.includes("সাদিয়া"));
check("এক করা হয়েছে (পছন্দের নামে)", JSON.stringify(names.sort()), ['"ডা. সাদিয়া","ডা. সাদিয়া","ডা. সাদিয়া"'], []);
check("পরামর্শ আর নেই", await go("#doctors"), [], ["একই ডাক্তার হতে পারে"]);

// ---- ক্রপ ----
const K = await import("./crop.mjs");
const base = { w: 1200, h: 800, F: 300, zoom: 1, ox: 0, oy: 0 };
let r0 = K.cropRect(base);
check("ক্রপ: zoom১ এ ছোট দিক পুরো", [Math.round(r0.size), Math.round(r0.sx), Math.round(r0.sy)].join(), ["800,200,0"], []);
let r3 = K.cropRect({ ...base, zoom: 4 });
check("ক্রপ: zoom৪ এ ১/৪ অংশ", String(Math.round(r3.size)), ["200"], []);
const cl = K.clampOffset({ ...base, zoom: 1 }, 999, 999);
check("ক্রপ: ফাঁকা থাকে না", [Math.round(cl.ox), Math.round(cl.oy)].join(), ["75,0"], []);
let rr = K.cropRect({ ...base, ox: cl.ox, oy: 0 });
check("ক্রপ: সরালে সীমার ভেতরে", [Math.round(rr.sx), Math.round(rr.sx + rr.size)].join(), ["0,800"], []);

check("হোমে আজকের তারিখ ও টিপ", await go(""), ["আজকের তারিখ", "আজকের টিপ", "#tips"]);
check("টিপস পাতা", await go("#tips"), ["স্বাস্থ্য টিপস", "সব টিপস", "হাত ধোয়া"]);
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস");
process.exit(fails ? 1 : 0);
