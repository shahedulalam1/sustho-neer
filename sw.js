// সহজ অফলাইন ক্যাশ: অ্যাপের ফাইলগুলো একবার লোড হলে ইন্টারনেট ছাড়াও খুলবে।
const CACHE = "sustho-neer-v31";
const FILES = ["./", "index.html", "styles.css", "app.js", "store.js", "fsops.js", "savefeedback.js", "syncui.js", "syncguard.js", "reminders.js", "health.js", "childcare.js", "pregnancy.js", "costs.js", "crop.js", "periods.js", "firebase-config.js", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.png", "manifest.webmanifest"];

self.addEventListener("install", (e) => {
  // cache:"reload" — ব্রাউজারের পুরোনো HTTP ক্যাশ নয়, সবসময় সার্ভার থেকে তাজা ফাইল
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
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
  // আগে নেটওয়ার্ক। শুধু ঠিকঠাক (২xx, নিজের সাইটের) সাড়া ক্যাশে যায়।
  // ৪xx যেমন আছে তেমন যায়, ক্যাশে নয়; ৫xx হলে ক্যাশে ভালো কপি থাকলে সেটি দেয়।
  // অফলাইনে: পাতা খোলার অনুরোধে index.html, বাকি সবকিছুতে স্পষ্ট ব্যর্থতা (HTML ভুল ফাইল সেজে যায় না)।
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === "basic") {
          const copy = res.clone(); // সঙ্গে সঙ্গে, বডি পড়ার আগে
          e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}));
          return res;
        }
        if (res.status >= 500) return caches.match(req).then((r) => r || res);
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || (req.mode === "navigate" ? caches.match("index.html") : Response.error())))
  );
});
