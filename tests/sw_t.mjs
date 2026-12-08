// sw.js নকল পরিবেশে চালিয়ে নীতি যাচাই (REPO_ROOT থেকে আসল sw.js পড়ে)
import fs from "fs"; import vm from "vm";
const src = fs.readFileSync((process.env.REPO_ROOT || "..") + "/sw.js", "utf8");
let fails = 0; const ok = (n, c, x = "") => { if (c) console.log("✓", n); else { fails++; console.log("✗", n, x); } };
class Resp { constructor(status, body, type = "basic") { this.status = status; this.ok = status >= 200 && status < 300; this.body = body; this.type = type; this.bodyUsed = false; this.clones = 0; }
  clone() { if (this.bodyUsed) throw new TypeError("body used"); this.clones++; return new Resp(this.status, this.body, this.type); }
  static error() { const r = new Resp(0, "", "error"); r.isError = true; return r; } }
class Req { constructor(url, o = {}) { this.url = url.startsWith("http") ? url : "https://x.test/" + url; this.cache = o.cache; this.method = "GET"; } }
function run(netFn, preloaded = {}, oldKeys = []) {
  const store = new Map(Object.entries(preloaded)); const deleted = []; let added = null; const puts = [];
  const caches = {
    open: async () => ({ put: async (req, res) => { puts.push(req.url); store.set(req.url, res); }, addAll: async (a) => { added = a; } }),
    match: async (req) => store.get(typeof req === "string" ? "https://x.test/" + req : req.url),
    keys: async () => oldKeys, delete: async (k) => { deleted.push(k); } };
  const handlers = {};
  const ctx = { self: { addEventListener: (n, f) => (handlers[n] = f), clients: { claim() {} }, skipWaiting() {} }, caches, location: { origin: "https://x.test" }, URL, fetch: netFn, Promise, Request: Req, Response: Resp };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  return { store, puts, deleted, get added() { return added; }, handlers,
    async fetch(url, mode = "no-cors") {
      let p, waits = [], syncWait = false;
      handlers.fetch({ request: Object.assign(new Req(url), { mode }), respondWith: (x) => (p = x), waitUntil: (x) => { waits.push(x); } });
      syncWait = waits.length > 0; // respondWith के बाद नहीं: handler ফিরতেই জমা পড়েছে কি (নেটওয়ার্ক আসার আগে)
      const r = await p; r.bodyUsed = true; await Promise.all(waits); await new Promise((s) => setTimeout(s, 5)); return Object.assign(r, { waited: waits.length }); } };
}
const offline = async () => { throw new TypeError("offline"); };
const CUR = src.match(/const CACHE = "([^"]+)"/)[1]; // বর্তমান ক্যাশের নাম sw.js থেকেই
let sw, r;
// ক) ৫xx: ক্যাশে ভালো কপি থাকলে সেটি, ক্যাশ অপরিবর্তিত
sw = run(async () => new Resp(500, "ERR"), { "https://x.test/app.js": new Resp(200, "GOOD") });
r = await sw.fetch("https://x.test/app.js");
ok("৫০০ এলে ক্যাশের ভালো কপি দেয়", r.body === "GOOD"); ok("৫০০ ক্যাশে লেখে না", sw.puts.length === 0 && sw.store.get("https://x.test/app.js").body === "GOOD");
sw = run(async () => new Resp(503, "DOWN")); r = await sw.fetch("https://x.test/app.js");
ok("৫xx-এ ক্যাশ না থাকলে ৫xx-ই যায়, ক্যাশে নয়", r.status === 503 && sw.puts.length === 0);
// খ) ৪xx যেমন আছে, ক্যাশে নয়, পুরোনো ভালো কপি বহাল
sw = run(async () => new Resp(404, "NF"), { "https://x.test/old.js": new Resp(200, "KEEP") });
r = await sw.fetch("https://x.test/old.js");
ok("৪০৪ যেমন আছে তেমন যায়", r.status === 404 && r.body === "NF"); ok("৪০৪ ক্যাশে যায় না, পুরোনো কপি বহাল", sw.puts.length === 0 && sw.store.get("https://x.test/old.js").body === "KEEP");
// গ) ২০০ ক্যাশে যায়; waitUntil সঙ্গে সঙ্গে; clone বডি পড়ার আগে
const good = new Resp(200, "NEW"); sw = run(async () => good); r = await sw.fetch("https://x.test/app.js");
ok("২০০ ক্যাশে যায়", sw.puts.includes("https://x.test/app.js") && sw.store.get("https://x.test/app.js").body === "NEW");
ok("waitUntil নিবন্ধিত", r.waited === 1); ok("clone ঠিক একবার, বডি পড়ার আগে (ত্রুটি ছাড়া)", good.clones === 1);
// ঘ) opaque/cors ক্যাশে নয়
sw = run(async () => new Resp(200, "O", "opaque")); await sw.fetch("https://x.test/a"); ok("opaque ক্যাশে যায় না", sw.puts.length === 0);
// ঙ) অন্য origin/POST ধরে না
sw = run(async () => good); let hit = false; sw.handlers.fetch({ request: { method: "GET", url: "https://other.test/x" }, respondWith: () => (hit = true) }); ok("অন্য origin ধরে না", !hit);
// চ) অফলাইন
sw = run(offline, { "https://x.test/app.js": new Resp(200, "CACHED"), "https://x.test/index.html": new Resp(200, "<html>INDEX") });
ok("অফলাইনে ক্যাশে থাকা ফাইল", (await sw.fetch("https://x.test/app.js")).body === "CACHED");
ok("অফলাইনে পাতা খোলা → index.html", (await sw.fetch("https://x.test/some/page", "navigate")).body === "<html>INDEX");
r = await sw.fetch("https://x.test/crop.js");
ok("অফলাইনে ক্যাশে-নেই অন্য ফাইল → স্পষ্ট ব্যর্থতা, HTML নয়", r.isError === true && !String(r.body).includes("html"));
// ছ) install: cache:"reload"; activate: পুরোনো ক্যাশ মোছে
sw = run(async () => good, {}, ["sustho-neer-v1", CUR]);
await new Promise((res) => { sw.handlers.install({ waitUntil: (p) => p.then(res) }); });
ok("install-এ সব ফাইল cache:reload", sw.added && sw.added.length > 10 && sw.added.every((q) => q.cache === "reload"));
await new Promise((res) => { sw.handlers.activate({ waitUntil: (p) => p.then(res) }); });
ok("activate পুরোনো ক্যাশ মোছে, বর্তমানটি রাখে", sw.deleted.join() === "sustho-neer-v1");
ok("FILES-এ প্রতিটি ফাইল রিপোতে আছে", [...src.matchAll(/FILES = \[([^\]]*)\]/g)][0][1].split(",").map((x) => x.trim().replace(/"/g, "")).filter((f) => f && f !== "./").every((f) => fs.existsSync((process.env.REPO_ROOT || "..") + "/" + f)));
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস"); process.exit(fails ? 1 : 0);
