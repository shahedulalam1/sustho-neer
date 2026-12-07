// sw.js (d24e7df) را মক পরিবেশে চালিয়ে আচরণ দেখা
import fs from "fs"; import vm from "vm";
const src = fs.readFileSync((process.env.REPO_ROOT || ".") + "/sw.js", "utf8");
function run(label, netFn, preloaded = {}) {
  const store = new Map(Object.entries(preloaded));
  const caches = { open: async () => ({ put: async (req, res) => { store.set(req.url, res); }, addAll: async () => {} }),
    match: async (req) => store.get(typeof req === "string" ? "https://x.test/" + req : req.url), keys: async () => [], delete: async () => {} };
  const handlers = {};
  const ctx = { self: { addEventListener: (n, f) => (handlers[n] = f), clients: { claim() {} }, skipWaiting() {} }, caches, location: { origin: "https://x.test" }, URL, fetch: netFn, Promise };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  return { store, async fetch(url) { let p; handlers.fetch({ request: { method: "GET", url }, respondWith: (x) => (p = x) }); const r = await p; await new Promise((s) => setTimeout(s, 10)); return r; } };
}
const mk = (status, body) => ({ status, ok: status >= 200 && status < 300, body, clone() { return this; } });
// 1) 500 সাড়া ক্যাশে যায় কি
let net = async () => mk(500, "ERR");
let sw = run("500", net, { "https://x.test/app.js": mk(200, "GOOD-OLD") });
let r = await sw.fetch("https://x.test/app.js");
console.log("1) অনলাইনে 500 এলে ক্যাশে এখন:", sw.store.get("https://x.test/app.js").body, "(ভালো পুরোনো কপি ছিল GOOD-OLD)");
// 2) তারপর অফলাইন
net = async () => { throw new TypeError("offline"); };
sw = run("off", net, sw.store.size ? Object.fromEntries(sw.store) : {});
// নতুন sw উদাহরণে একই store দিয়ে
const kept = Object.fromEntries(sw.store);
r = await sw.fetch("https://x.test/app.js");
console.log("2) অফলাইনে app.js চাইলে:", r.body, r.status);
// 3) 404 ক্যাশ
net = async () => mk(404, "NOT FOUND");
sw = run("404", net);
await sw.fetch("https://x.test/missing.js");
console.log("3) 404 ক্যাশে গেছে:", sw.store.has("https://x.test/missing.js"), sw.store.get("https://x.test/missing.js")?.status);
// 4) অফলাইনে অচেনা ফাইলে index.html ফেরত
net = async () => { throw new TypeError("offline"); };
sw = run("fb", net, { "index.html": mk(200, "<html>INDEX</html>") });
sw.store.set("https://x.test/index.html", mk(200, "<html>INDEX</html>"));
const origMatch = sw; 
r = await sw.fetch("https://x.test/crop.js");
console.log("4) অফলাইনে ক্যাশে-না-থাকা crop.js চাইলে:", r?.body ?? r);
