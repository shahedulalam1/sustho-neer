// আসল Chromium-এ রেন্ডার করা পাতার প্রতিটি লেখার রং ও পেছনের রঙের কনট্রাস্ট মাপে (হালকা ও গাঢ় দুই থিমে)।
// ব্যবহার: node tests/contrast_browser.cjs   (Playwright ও Chromium লাগে; না থাকলে স্কিপ)
const http = require("http"), fs = require("fs"), path = require("path");
let chromium; try { ({ chromium } = require("playwright")); } catch (e) { console.log("স্কিপ: playwright নেই"); process.exit(0); }
const ROOT = path.resolve(__dirname, "..");
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/json" };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader("content-type", mime[path.extname(f)] || "application/octet-stream"); r.end(fs.readFileSync(f)); });
const PAGES = ["#members", "#member-d1", "#member-d2", "#member-d4", "#meds-d1", "#addmed-d1", "#records-d1", "#add", "#preg-d4", "#period-d4", "#addperiod-d4", "#visits-d1", "#vaccines-d1"];
const measure = () => {
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] == null || isNaN(p[3]) ? 1 : p[3] }; };
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = (el) => { const chain = []; for (let e = el; e; e = e.parentElement) chain.push(e); let base = { r: 255, g: 255, b: 255, a: 1 }; const bodyBg = parse(getComputedStyle(document.body).backgroundColor); if (bodyBg && bodyBg.a > 0) base = { ...bodyBg, a: 1 };
    for (let i = chain.length - 1; i >= 0; i--) { const c = parse(getComputedStyle(chain[i]).backgroundColor); if (c && c.a > 0) base = over(c, base); } return base; };
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode; if (!t.textContent.trim()) continue; const el = t.parentElement; if (!el || seen.has(el)) continue; seen.add(el);
    const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue; const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    if (el.closest(".hidden, [hidden], #toast")) continue;
    let fg = parse(cs.color); if (!fg) continue; const bg = bgOf(el); fg = over({ ...fg, a: fg.a * (Number(cs.opacity) || 1) }, bg);
    const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const px = parseFloat(cs.fontSize), w = Number(cs.fontWeight) || 400, large = px >= 24 || (px >= 18.66 && w >= 700);
    const dis = el.closest("button:disabled, input:disabled"); if (dis) continue; // WCAG: অক্ষম নিয়ন্ত্রণ ছাড়
    out.push({ ratio, need: large ? 3 : 4.5, text: t.textContent.trim().slice(0, 30), cls: (el.className && el.className.toString().slice(0, 30)) || el.tagName, px: Math.round(px * 10) / 10, w });
  }
  return out;
};
(async () => {
  await new Promise((r) => srv.listen(0, r)); const base = "http://127.0.0.1:" + srv.address().port + "/";
  const browser = await chromium.launch(); let bad = 0, total = 0; const worst = {};
  for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width: 400, height: 900 } }); const page = await ctx.newPage();
    await page.route("**/*", (rt) => { const u = rt.request().url();
      if (u.endsWith("/firebase-config.js")) return rt.fulfill({ contentType: "text/javascript", body: 'export const firebaseConfig = { apiKey: "YOUR_KEY" };' }); // ডেমো মোড, আসল কনফিগ ছোঁয় না
      return u.startsWith(base) ? rt.continue() : rt.abort(); });
    await page.goto(base + "index.html"); await page.waitForTimeout(500);
    for (const h of PAGES) {
      await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(250);
      await page.evaluate(() => document.querySelectorAll('.err').forEach((e) => { if (!e.textContent) e.textContent = 'ত্রুটির বার্তা'; })); // লুকানো ত্রুটি-লেখাও মাপা হোক
      const rows = await page.evaluate(measure);
      for (const r of rows) { total++; if (r.ratio + 1e-9 < r.need) { bad++; const k = `${scheme} ${r.cls} ${r.px}px/${r.w}`; (worst[k] = worst[k] || []).push({ ...r, h }); } }
    }
    await ctx.close();
  }
  await browser.close(); srv.close();
  for (const [k, v] of Object.entries(worst)) { const m = v.reduce((a, b) => (a.ratio < b.ratio ? a : b)); console.log(`✗ ${k}: সর্বনিম্ন ${m.ratio.toFixed(2)} (চাই ${m.need}) "${m.text}" @${m.h} ×${v.length}`); }
  console.log(bad ? `\n${bad}/${total}টি লেখা ব্যর্থ` : `\nসব ${total}টি লেখা কনট্রাস্ট পাস`); process.exit(bad ? 1 : 0);
})();
