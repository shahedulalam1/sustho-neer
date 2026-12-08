// সহজ অফলাইন ক্যাশ: অ্যাপের ফাইলগুলো একবার লোড হলে ইন্টারনেট ছাড়াও খুলবে।
const CACHE = "sustho-neer-v24";
const FILES = ["./", "index.html", "styles.css", "app.js", "store.js", "reminders.js", "health.js", "childcare.js", "pregnancy.js", "costs.js", "crop.js", "periods.js", "firebase-config.js", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.png", "manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  // আগে নেটওয়ার্ক, না পেলে ক্যাশ
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match("index.html")))
  );
});
