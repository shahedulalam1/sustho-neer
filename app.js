import * as store from "./store.js";
import { SLOTS, MEALS, timeText, remainingDays, todayISO, buildIcs } from "./reminders.js";
import { eddFromLmp, lmpFromEdd, pregInfo, validCycle, isDate, eddFromLmpCycle, ancRows, DANGER, DANGER_NOTE, BASICS } from "./pregnancy.js";
import { visitTotal, visitFee, visitMed, visitTest, PERIODS, inPeriod, money, summarize, normName, similarGroups } from "./costs.js";
import { predict, validatePeriod, startPregnancy, pregState, sortPeriods, TEST_LABEL, REGULAR_RANGE } from "./periods.js";
import { MAX_ZOOM, baseScale, clampOffset, cropRect } from "./crop.js";
import { SCHEDULE, WHEN_ORDER, buildVaxList, nextVax, careFor, CARE } from "./childcare.js";
import { createFeedback, createMarker } from "./savefeedback.js";
import { PENDING_MSG, STEP_READING, STEP_LATEST, approxBytes, savedText, submitErrorText, lateFailText, syncBarHtml, carryBarHtml, logoutDialogHtml } from "./syncui.js";
import { getSyncState, startupCheck, createLogoutFlow, wipeLocalData } from "./syncguard.js";
import { UNIT_LABEL, SUGAR_CTX, bpStatus, sugarStatus, sortAsc, readingText, readingStatus, chartSvg } from "./health.js";

const $app = document.getElementById("app");
const $toast = document.getElementById("toast");
let session = { demo: false, user: null, ready: false };

// ---------- ছোট সহায়ক ----------
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const bn = (n) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);
const BLOODS = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];
const BP_LABEL = { normal: "স্বাভাবিক", high: "উচ্চ রক্তচাপ আছে", low: "নিম্ন রক্তচাপ আছে", unknown: "জানা নেই" };
const DIA_LABEL = { no: "নেই", yes: "আছে", unknown: "জানা নেই" };

function toast(msg) {
  $toast.textContent = msg;
  $toast.classList.add("show");
  setTimeout(() => $toast.classList.remove("show"), 2200);
}

// ---------- সেভের অবস্থা: Synced / Pending / Syncing / Failed ----------
// saveWith শুধু নিচের তালিকার লেখায় ব্যবহার হয়: সদস্য/ওষুধ/রিডিং/টিকা/ভিজিট, গর্ভাবস্থার patch/টিক, আর্কাইভ।
// পিরিয়ড (addPeriod/updatePeriod/savePeriodSettings/পরীক্ষার ফল), transaction ও মোছা-কল এর বাইরে।
const $sync = document.getElementById("syncbar");
const marker = createMarker({ getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v), removeItem: (k) => localStorage.removeItem(k) }, "sn_unsynced");
let syncInfo = { snap: { pending: 0, failed: 0, running: 0, unresolved: 0 }, list: [] };
let carryKind = null; // আগের সেশনের অমীমাংসিত সেভের সতর্কতা: null | "hung" | "settled" | "unknown"
function renderSync() {
  if (!$sync) return;
  const h = carryBarHtml(carryKind, { esc }) + syncBarHtml(syncInfo.snap, syncInfo.list, { esc, bn });
  $sync.innerHTML = h;
  $sync.hidden = !h;
}
const feedback = createFeedback({
  onChange: (snap, list) => { marker.sync(snap); syncInfo = { snap, list }; renderSync(); },
  onSynced: (v) => toast(`${v.label}: সিঙ্ক হয়েছে ✔`),
  onLateFail: (v) => toast(`${v.label}: ${lateFailText(v)}`),
});
// অ্যাপ খোলার যাচাই (একবার)। waitForPendingWrites-এর resolve কখনো "সফল" বলে দেখানো হয় না, শুধু নিরপেক্ষ বার্তা।
let startupChecked = false;
async function runStartupCheck() {
  const r = await startupCheck({ marker, wait: store.waitForPendingWrites });
  if (r.kind === "none") return;
  const finish = (k) => {
    carryKind = k;
    if (k === "settled") { marker.releaseCarried(); marker.sync(feedback.snapshot()); }
    renderSync();
  };
  if (r.kind === "hung") { carryKind = "hung"; renderSync(); const f = await r.final; finish(f === "settled" ? "settled" : "unknown"); }
  else finish(r.kind === "settled" ? "settled" : "unknown");
}

// লগআউট-গার্ড: অমীমাংসিত থাকলে "তবুও লগআউট" ছাড়া signOut হয় না। "থাকুন" শুধু ঘর বন্ধ করে।
const $dlg = document.getElementById("dlg");
const logoutFlow = createLogoutFlow({
  state: () => getSyncState({ ledger: feedback, marker, wait: store.waitForPendingWrites }),
  showDialog: () => { if (!$dlg) return; $dlg.innerHTML = logoutDialogHtml({ esc }); $dlg.hidden = false; try { document.getElementById("dlgstay").focus(); } catch (e) { /* ignore */ } },
  hideDialog: () => { if (!$dlg) return; $dlg.hidden = true; $dlg.innerHTML = ""; },
  signOut: () => store.logout(),
  // P-1: কিছু অমীমাংসিত না থাকলে লগআউটের পর এই ফোনের ক্যাশ ও sn_ কী মোছা। ডেমো মোডে নমুনা তথ্য মোছা হয় না।
  afterSignOut: async () => {
    if (session.demo) return;
    const r = await wipeLocalData({
      terminate: () => store.terminateDb(), clear: () => store.clearLocalCache(),
      listKeys: () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)),
      removeKey: (k) => localStorage.removeItem(k),
      setFlag: () => localStorage.setItem("sn_wipe_failed", "1"),
      reload: () => location.reload(),
    });
    if (!r.ok && r.step === "terminate") toast("ক্যাশ মোছা যায়নি");
  },
});
// আগের লগআউটে ক্যাশ মোছা ব্যর্থ হয়ে থাকলে এখন জানানো (একবার)
try { if (localStorage.getItem("sn_wipe_failed") === "1") { localStorage.removeItem("sn_wipe_failed"); carryKind = "wipefail"; renderSync(); } } catch (e) { /* ignore */ }

// run: ফাংশন, বা ধাপের তালিকা [{name, run, idempotent}]। ফল: { state: "synced" | "pending" }; তাড়াতাড়ি ব্যর্থ হলে throw।
const saveWith = (label, run, { path = null, payload = null, bytes = null } = {}) => feedback.submit(label, run, { path, bytes: bytes ?? (payload ? approxBytes(payload) : 0) });

function ageParts(dob) {
  if (!dob) return null;
  const b = new Date(dob), n = new Date();
  if (isNaN(b)) return null;
  let months = (n.getFullYear() - b.getFullYear()) * 12 + (n.getMonth() - b.getMonth());
  if (n.getDate() < b.getDate()) months--;
  months = Math.max(0, months);
  return { years: Math.floor(months / 12), months: months % 12, total: months };
}
function ageText(dob) {
  const a = ageParts(dob);
  if (!a) return "বয়স জানা নেই";
  if (a.years === 0) return `${bn(a.months)} মাস`;
  if (a.years < 3 && a.months) return `${bn(a.years)} বছর ${bn(a.months)} মাস`;
  return `${bn(a.years)} বছর`;
}
const isChild = (dob) => { const a = ageParts(dob); return !!a && a.years < 18; };

const MONTHS = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
function dateBn(iso) {
  if (!iso) return "";
  const mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  const d = mt ? new Date(Number(mt[1]), Number(mt[2]) - 1, Number(mt[3])) : new Date(iso);
  if (isNaN(d) || (mt && (d.getMonth() + 1 !== Number(mt[2]) || d.getDate() !== Number(mt[3])))) return "";
  const months = MONTHS;
  return `${bn(d.getDate())} ${months[d.getMonth()]} ${bn(d.getFullYear())}`;
}

const monthYear = (iso) => { const m = /^(\d{4})-(\d{2})/.exec(String(iso)); return m ? `${MONTHS[Number(m[2]) - 1]} ${bn(m[1])}` : ""; };
const WEEKDAYS = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"];
function todayText(d = new Date()) {
  return `${WEEKDAYS[d.getDay()]}, ${bn(d.getDate())} ${MONTHS[d.getMonth()]} ${bn(d.getFullYear())}`;
}
// সাধারণ স্বাস্থ্য-পরামর্শ (WHO-র সাধারণ নির্দেশনা ও সর্বজনবিদিত অভ্যাস)। ডাক্তারের পরামর্শের বিকল্প নয়।
const TIPS = [
  { t: "হাত ধোয়া", d: "খাওয়ার আগে এবং টয়লেটের পরে সাবান দিয়ে হাত ধুন।" },
  { t: "ফল ও সবজি", d: "প্রতিদিন ফল ও সবজি খান। WHO দিনে অন্তত ৪০০ গ্রাম ফল-সবজি খেতে বলে।" },
  { t: "লবণ কম", d: "দিনে ৫ গ্রামের (প্রায় এক চা-চামচ) কম লবণ খান (WHO)। উচ্চ রক্তচাপ থাকলে ডাক্তারের কথা মানুন।" },
  { t: "হাঁটা ও ব্যায়াম", d: "প্রাপ্তবয়স্করা সপ্তাহে অন্তত ১৫০ মিনিট মাঝারি ব্যায়াম করুন, যেমন দ্রুত হাঁটা (WHO)।" },
  { t: "রক্তচাপ মাপা", d: "ঘরে রক্তচাপ মাপলে একই সময়ে মাপুন, “রেকর্ড” ট্যাবে লিখে রাখুন, ডাক্তারের কাছে গেলে দেখান।" },
  { t: "ওষুধের কোর্স", d: "ডাক্তার না বললে ওষুধ বন্ধ করবেন না, আর কোর্স শেষ না করে নিজে ছাড়বেন না।" },
  { t: "প্রেসক্রিপশন রাখুন", d: "প্রেসক্রিপশনের ছবি তুলে “চিকিৎসা” ট্যাবে রাখুন, ডাক্তারকে দেখানোর সময় কাজে লাগবে।" },
  { t: "চিনিযুক্ত পানীয় কম", d: "কোমল পানীয় ও বেশি চিনির শরবত কম খান, সাদা পানি বেশি খান।" },
  { t: "নিরাপদ পানি", d: "বিশুদ্ধ ও নিরাপদ পানি পান করুন, খাবার ঢেকে রাখুন।" },
  { t: "ঘুম", d: "প্রতিদিন প্রায় একই সময়ে ঘুমান ও উঠুন। প্রাপ্তবয়স্কদের সাধারণত ৭–৯ ঘণ্টা ঘুম দরকার।" },
  { t: "শিশুর টিকা", d: "শিশুর সরকারি টিকা-কার্ড মিলিয়ে নিন, কোনো টিকা বাদ পড়লে স্বাস্থ্যকর্মীকে জানান।" },
  { t: "তামাক থেকে দূরে", d: "ধূমপান, জর্দা ও অন্য তামাক এড়িয়ে চলুন।" },
  { t: "জ্বর না কমলে", d: "জ্বর কয়েক দিনেও না কমলে বা বাড়লে নিজে ওষুধ না খেয়ে ডাক্তার দেখান।" },
  { t: "জরুরি লক্ষণ", d: "বুকে চাপ বা ব্যথা, হঠাৎ শ্বাসকষ্ট, মুখ বেঁকে যাওয়া, কথা জড়িয়ে যাওয়া বা এক পাশ অবশ হলে দেরি না করে হাসপাতালে যান।" },
];
const dayNo = (d = new Date()) => Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
const tipOfDay = (d = new Date()) => TIPS[dayNo(d) % TIPS.length];

function avatar(m, size = "") {
  const colors = ["c1", "c2", "c3", "c4"];
  const c = colors[(m.name || "").length % 4];
  const inner = m.photo ? `<img alt="${esc(m.name || "সদস্যের ছবি")}" src="${esc(m.photo)}">` : esc((m.name || "?").trim().charAt(0));
  return `<div class="av ${size} ${c}" aria-hidden="true">${inner}</div>`;
}

// ছবি ছোট করা (প্রায় ১০-৩০ KB, প্রোফাইল ছবির জন্য)
function resizePhoto(file, max = 256) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("ছবি খোলা যায়নি")); };
    img.src = url;
  });
}

// ছবি কেটে (ক্রপ করে) ছোট বর্গ ছবি বানানো: আঙুলে সরান, স্লাইডার বা দুই আঙুলে বড় করুন
function cropPhoto(file, out = 256) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("ছবি খোলা যায়নি")); };
    img.onload = () => {
      const w = img.naturalWidth, h = img.naturalHeight;
      const F = Math.min(320, Math.floor(Math.min(window.innerWidth, 400) - 40));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      let zoom = 1, ox = 0, oy = 0;
      const ov = document.createElement("div");
      ov.className = "crop-ov";
      ov.setAttribute("role", "dialog");
      ov.setAttribute("aria-modal", "true");
      ov.setAttribute("aria-label", "ছবি কেটে ঠিক করুন");
      ov.innerHTML = `<div class="crop-box">
        <h3>ছবি কেটে ঠিক করুন</h3>
        <p class="sub">আঙুল দিয়ে ছবি সরান। নিচের স্লাইডার বা দুই আঙুলে বড় করে শুধু মুখটা বৃত্তের ভেতরে আনুন।</p>
        <div class="crop-stage" style="width:${F}px;height:${F}px"><canvas width="${Math.round(F * dpr)}" height="${Math.round(F * dpr)}" style="width:${F}px;height:${F}px" aria-label="ছবির প্রিভিউ"></canvas><div class="crop-ring"></div></div>
        <label class="crop-zoom">ছোট<input type="range" min="1" max="${MAX_ZOOM}" step="0.01" value="1" aria-label="ছবি বড় করুন">বড়</label>
        <div class="crop-actions"><button type="button" class="btn ghost" data-c="cancel">বাতিল</button><button type="button" class="btn" data-c="ok">ঠিক আছে</button></div>
      </div>`;
      document.body.appendChild(ov);
      const cv = ov.querySelector("canvas"), ctx = cv.getContext("2d");
      const rng = ov.querySelector("input[type=range]");
      const draw = () => {
        ({ ox, oy } = clampOffset({ w, h, F, zoom }, ox, oy));
        const r = cropRect({ w, h, F, zoom, ox, oy });
        ctx.fillStyle = "#000"; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(img, r.sx, r.sy, r.size, r.size, 0, 0, cv.width, cv.height);
      };
      const setZoom = (z) => { zoom = Math.min(MAX_ZOOM, Math.max(1, z)); rng.value = zoom; draw(); };
      const pts = new Map(); let pinch = 0;
      cv.style.touchAction = "none";
      cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; };
      cv.onpointermove = (e) => {
        if (!pts.has(e.pointerId)) return;
        const prev = pts.get(e.pointerId);
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (pts.size === 1) { ox += e.clientX - prev[0]; oy += e.clientY - prev[1]; draw(); }
        else if (pts.size === 2) {
          const [a, b] = [...pts.values()];
          const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          if (pinch) setZoom(zoom * (d / pinch));
          pinch = d;
        }
      };
      const up = (e) => { pts.delete(e.pointerId); pinch = 0; };
      cv.onpointerup = up; cv.onpointercancel = up;
      cv.onwheel = (e) => { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.08 : 0.92)); };
      rng.oninput = () => setZoom(Number(rng.value));
      const done = (val) => { document.removeEventListener("keydown", onKey); ov.remove(); URL.revokeObjectURL(url); resolve(val); };
      const onKey = (e) => { if (e.key === "Escape") done(null); };
      document.addEventListener("keydown", onKey);
      ov.querySelector('[data-c="cancel"]').onclick = () => done(null);
      ov.querySelector('[data-c="ok"]').onclick = () => {
        const r = cropRect({ w, h, F, zoom, ox, oy });
        const c = document.createElement("canvas");
        c.width = c.height = out;
        c.getContext("2d").drawImage(img, r.sx, r.sy, r.size, r.size, 0, 0, out, out);
        done(c.toDataURL("image/jpeg", 0.85));
      };
      draw();
      ov.querySelector('[data-c="ok"]').focus();
    };
    img.src = url;
  });
}

// ---------- রাউটার ----------
// একই জায়গায় থাকলে hashchange আসে না, তাই নিজেই আবার আঁকি
const go = (h) => { if (location.hash === h) render(); else location.hash = h; };
window.addEventListener("hashchange", render);

function updateNav(page, show) {
  const nav = document.getElementById("nav");
  if (!nav) return;
  nav.classList.toggle("hidden", !show);
  document.body.classList.toggle("has-nav", !!show);
  if (!show) return;
  const cur = page === "" ? "home" : page === "tips" ? "tips" : "members";
  nav.innerHTML = [["home", "#", "🏠", "হোম"], ["members", "#members", "👨‍👩‍👧", "ফ্যামিলি মেম্বার"], ["tips", "#tips", "💡", "টিপস"]]
    .map(([k, to, ic, lb]) => `<button class="${k === cur ? "on" : ""}" data-go="${to}" ${k === cur ? 'aria-current="page"' : ""}><span class="ic" aria-hidden="true">${ic}</span><span>${lb}</span></button>`).join("");
}

async function render() {
  if (!session.ready) { $app.innerHTML = `<div class="loading">লোড হচ্ছে…</div>`; return; }
  const h = location.hash.slice(1);
  const i = h.indexOf("-");
  const page = i < 0 ? h : h.slice(0, i);
  const id = i < 0 ? "" : h.slice(i + 1);
  const authed = session.demo || !!session.user;
  updateNav(page, authed && !["add", "edit", "addmed", "editmed", "addrec", "addvisit", "editvisit", "givevax", "addvax", "editpreg", "delivered", "addperiod", "editperiod", "startpreg"].includes(page));
  if (!authed) return viewLogin();
  try {
    // মোছা চলছে বা অসম্পূর্ণ এমন সদস্যের নিচে নতুন তথ্য যোগ বা বদল বন্ধ
    if (id && ["edit", "addmed", "editmed", "addrec", "addvisit", "editvisit", "givevax", "addvax", "addperiod", "editperiod", "startpreg", "editpreg", "delivered"].includes(page)) {
      const gm = await store.getMember(id.split(".")[0]);
      if (gm && gm.deleting) return go("#members");
    }
    if (!page) return viewWelcome();
    if (page === "tips") return viewTips();
    if (page === "members") return await viewMembers();
    if (page === "member") return await viewProfile(id);
    if (page === "add") return viewForm(null);
    if (page === "edit") return viewForm(await store.getMember(id));
    if (page === "meds") return await viewMeds(id);
    if (page === "addmed") return await viewMedForm(id, "");
    if (page === "records") { const [rid, type] = id.split("."); return await viewRecords(rid, type); }
    if (page === "addrec") { const [rid, type] = id.split("."); return await viewRecForm(rid, type); }
    if (page === "preg") return await viewPreg(id, false);
    if (page === "editpreg") return await viewPreg(id, true);
    if (page === "delivered") return await viewDelivered(id);
    if (page === "period") return await viewPeriod(id);
    if (page === "addperiod") return await viewPeriodForm(id);
    if (page === "editperiod") { const [mid, ps] = id.split("."); return await viewPeriodForm(mid, ps); }
    if (page === "startpreg") return await viewStartPreg(id);
    if (page === "vax") return await viewVax(id);
    if (page === "givevax") { const [mid, key] = id.split("."); return await viewGiveVax(mid, key); }
    if (page === "addvax") return await viewAddVax(id);
    if (page === "care") return await viewCare(id);
    if (page === "visits") return await viewVisits(id);
    if (page === "addvisit") return await viewVisitForm(id);
    if (page === "editvisit") { const [mid, vid] = id.split("."); return await viewVisitForm(mid, vid); }
    if (page === "visit") { const [mid, vid] = id.split("."); return await viewVisit(mid, vid); }
    if (page === "doctors") return await viewDoctors();
    if (page === "costs") return await viewCosts();
    if (page === "editmed") { const [mid, medId] = id.split("."); return await viewMedForm(mid, medId); }
    go("#");
  } catch (e) {
    console.error(e);
    if (e && e.code === "permission-denied") {
      $app.innerHTML = `<div class="card"><p class="err">এই ইমেইলের প্রবেশাধিকার নেই।</p><button class="btn block" data-act="logout">লগ আউট</button></div>`;
      return;
    }
    $app.innerHTML = `<div class="card"><p class="err">কিছু একটা সমস্যা হয়েছে। ইন্টারনেট দেখে আবার চেষ্টা করুন।</p><button class="btn block" onclick="location.hash=''">হোমে ফিরুন</button></div>`;
  }
}

function demoBanner() {
  if (!session.demo) return "";
  return `<div class="banner">ডেমো মোড: তথ্য শুধু এই ফোনে থাকছে। <button data-act="clear-demo">নমুনা তথ্য মুছুন</button></div>`;
}

// ---------- লগইন ----------
function viewLogin() {
  $app.innerHTML = `
    <div class="welcome">
      <img class="logo" src="icon-192.png" alt="সুস্থ নীড় লোগো">
      <h1>সুস্থ নীড়</h1>
      <p class="tagline">পরিবারের স্বাস্থ্য তথ্য, এক জায়গায়</p>
      <div class="feature-list">
        <div class="feature-item">💊 ওষুধের হিসাব ও রিমাইন্ডার</div>
        <div class="feature-item">📈 রক্তচাপ ও সুগার রেকর্ড</div>
        <div class="feature-item">💉 টিকা ও শিশুর যত্ন</div>
        <div class="feature-item">🩺 ডাক্তার ও খরচের হিসাব</div>
      </div>
      <p class="login-note">শুধু পরিবারের জন্য। নিজের Google অ্যাকাউন্ট দিয়ে প্রবেশ করুন।</p>
      <button class="btn big google" id="gbtn">Google দিয়ে প্রবেশ করুন</button>
      <p class="trust-note">আপনার তথ্য শুধু আপনার পরিবার দেখতে পারবে</p>
      <div class="err" id="lerr"></div>
    </div>`;
  document.getElementById("gbtn").onclick = async () => {
    try { await store.loginGoogle(); }
    catch (err) { document.getElementById("lerr").textContent = "প্রবেশ করা যায়নি। আবার চেষ্টা করুন।"; }
  };
}

// ---------- ওয়েলকাম ----------
async function viewWelcome() {
  let members = [];
  try { members = (await store.listMembers()).filter((m) => !m.archived && !m.deleting); } catch (e) {}
  const faces = members.slice(0, 5).map((m) => avatar(m)).join("");
  $app.innerHTML = `
    <div class="welcome">
      <div class="today" aria-label="আজকের তারিখ">📅 ${todayText()}</div>
      <img class="logo" src="icon-192.png" alt="সুস্থ নীড় লোগো">
      <h1>সুস্থ নীড়-এ স্বাগতম</h1>
      <p>পরিবারের সবার সুস্থতার তথ্য, এক জায়গায়, যত্নে।</p>
      ${faces ? `<div class="avatars">${faces}</div>` : ""}
      <button class="btn big" data-go="#members">প্রবেশ করুন →</button>
      <div class="card tipcard"><div class="sub">আজকের টিপ</div><div class="med-name">💡 ${esc(tipOfDay().t)}</div><div>${esc(tipOfDay().d)}</div>
        <button class="link-btn" data-go="#tips">সব টিপস দেখুন →</button></div>
      ${session.demo ? `<div class="banner" style="max-width:22rem">ডেমো মোড: নমুনা তথ্য দেখানো হচ্ছে</div>` : ""}
      ${!session.demo ? `<button class="link-btn" data-act="logout">লগ আউট</button>` : ""}
    </div>`;
}

// ---------- টিপস ----------
function viewTips() {
  const today = tipOfDay();
  $app.innerHTML = `
    <div class="topbar"><h2>স্বাস্থ্য টিপস</h2></div>
    <div class="today inline">📅 ${todayText()}</div>
    <div class="card" style="background:var(--brand-soft)"><div class="sub">আজকের টিপ</div>
      <div class="med-name">💡 ${esc(today.t)}</div><div>${esc(today.d)}</div></div>
    <h3 class="sec">সব টিপস</h3>
    <div class="card">${TIPS.map((x) => `<div class="row" style="display:block"><div class="med-name">${esc(x.t)}</div><div class="sub">${esc(x.d)}</div></div>`).join("")}</div>
    <p class="note-text">এগুলো সাধারণ পরামর্শ, ডাক্তারের পরামর্শের বিকল্প নয়। নিজের বা পরিবারের কারও অসুখ থাকলে ডাক্তারের কথাই আগে মানুন।</p>`;
}

// ---------- সদস্য তালিকা ----------
let showArchived = false;
async function viewMembers() {
  const all = await store.listMembers();
  const list = all.filter((m) => !!(m.archived || m.deleting) === showArchived)
    .sort((a, b) => (new Date(a.dob) - new Date(b.dob)));
  const archivedCount = all.filter((m) => m.archived || m.deleting).length;
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-go="#" aria-label="ফিরে যান">←</button>
      <h2>${showArchived ? "আর্কাইভ করা সদস্য" : "পরিবারের সদস্য"}</h2>
    </div>
    ${demoBanner()}
    ${all.length > 6 ? `<input class="search" id="q" type="search" placeholder="নাম দিয়ে খুঁজুন">` : ""}
    <div id="list">${list.map(memberCard).join("") || `<div class="soon">কেউ নেই</div>`}</div>
    ${showArchived ? "" : `<button class="btn peach block add-btn" data-go="#add">➕ নতুন সদস্য যোগ করুন</button>
    <button class="btn ghost block" data-go="#doctors" style="margin-bottom:12px">🩺 ডাক্তার খুঁজুন ও আমাদের ডাক্তার</button>
    <button class="btn ghost block" data-go="#costs" style="margin-bottom:12px">💰 ডাক্তার ও ওষুধের খরচের হিসাব</button>`}
    ${archivedCount || showArchived
      ? `<div class="center"><button class="link-btn" data-act="toggle-archived">${showArchived ? "← সদস্য তালিকায় ফিরুন" : `আর্কাইভ করা সদস্য দেখুন (${bn(archivedCount)})`}</button></div>` : ""}`;
  const q = document.getElementById("q");
  if (q) q.oninput = () => {
    const t = q.value.trim().toLowerCase();
    document.getElementById("list").innerHTML =
      list.filter((m) => (m.name || "").toLowerCase().includes(t)).map(memberCard).join("") || `<div class="soon">কিছু পাওয়া যায়নি</div>`;
  };
}
function memberCard(m) {
  return `<button class="member" data-go="#member-${esc(m.id)}">
    ${avatar(m)}
    <div class="info">
      <div class="name">${esc(m.name)}</div>
      <div class="sub">${ageText(m.dob)}${m.gender ? " · " + esc(m.gender) : ""}</div>
    </div>
    ${m.bloodGroup && m.bloodGroup !== "unknown" ? `<span class="chip">${esc(m.bloodGroup)}</span>` : `<span class="chip soft">রক্ত ?</span>`}
  </button>`;
}

// ---------- প্রোফাইলের উপরের অংশ (সব ট্যাবে এক) ----------
function profileTop(m, active) {
  const child = isChild(m.dob);
  const tab = (key, label, to) => to
    ? `<button class="tab ${active === key ? "active" : ""}" data-go="${to}">${label}</button>`
    : `<button class="tab off" data-act="soon">${label}</button>`;
  return `
    <div class="topbar">
      <button class="icon-btn" data-go="#members" aria-label="ফিরে যান">←</button>
      <h2>প্রোফাইল</h2>
      ${m.deleting ? "" : `<button class="icon-btn" data-go="#edit-${esc(m.id)}" aria-label="তথ্য বদলান">✎</button>`}
    </div>
    ${m.archived ? `<div class="banner">এই সদস্য আর্কাইভ করা আছে</div>` : ""}
    <div class="card hero">
      ${avatar(m, "lg")}
      <div>
        <h1>${esc(m.name)}</h1>
        <div class="sub">${ageText(m.dob)}${m.gender ? " · " + esc(m.gender) : ""}</div>
        <div class="sub">${m.weightKg ? "ওজন " + bn(m.weightKg) + " কেজি" : ""}</div>
      </div>
    </div>
    <div class="tabs" role="tablist">
      ${tab("summary", "সারসংক্ষেপ", `#member-${esc(m.id)}`)}
      ${tab("meds", "ওষুধ", `#meds-${esc(m.id)}`)}
      ${tab("records", "রেকর্ড", `#records-${esc(m.id)}.${child ? "weight" : "bp"}`)}
      ${child ? tab("vax", "টিকা", `#vax-${esc(m.id)}`) : ""}
      ${child ? tab("care", "যত্ন", `#care-${esc(m.id)}`) : ""}
      ${!child && m.gender === "নারী" ? tab("period", "মাসিক", `#period-${esc(m.id)}`) : ""}
      ${!child && m.gender === "নারী" ? tab("preg", "গর্ভাবস্থা", `#preg-${esc(m.id)}`) : ""}
      ${tab("visits", "চিকিৎসা", `#visits-${esc(m.id)}`)}
    </div>`;
}

// ---------- প্রোফাইল ----------
async function viewProfile(id) {
  const m = await store.getMember(id);
  if (!m) return go("#members");
  const child = isChild(m.dob);
  const bpClass = m.bp === "high" ? "alert" : m.bp === "low" ? "warn" : m.bp === "normal" ? "ok" : "";
  const diaClass = m.diabetes === "yes" ? "alert" : m.diabetes === "no" ? "ok" : "";
  const lastBP = m.lastBP && m.lastBP.sys ? `${bn(m.lastBP.sys)}/${bn(m.lastBP.dia)}` : "—";
  const sugarUnit = UNIT_LABEL[(m.lastSugar && m.lastSugar.unit) || "mmol"];
  const lastSugar = m.lastSugar && m.lastSugar.value ? bn(m.lastSugar.value) : "—";
  const bg = m.bloodGroup && m.bloodGroup !== "unknown" ? esc(m.bloodGroup) : "?";
  let vaxRows = [];
  if (child) { try { vaxRows = buildVaxList(m.dob, await store.listVaccines(m.id), todayISO()); } catch (e) {} }
  let meds = [];
  try {
    const today = todayISO();
    meds = (await store.listMedicines(m.id)).filter((x) => x.active !== false && remainingDays(x, today) !== 0);
  } catch (e) {}

  $app.innerHTML = `
    ${profileTop(m, "summary")}

    <div class="card emergency">
      <h3>🚨 ইমার্জেন্সি কার্ড</h3>
      <div class="two" style="align-items:center">
        <div><div class="sub" style="color:var(--muted)">রক্তের গ্রুপ</div><div class="bg-big">${bg}</div></div>
        <div>
          ${m.bp === "high" ? `<div>⚠ উচ্চ রক্তচাপ</div>` : ""}
          ${m.bp === "low" ? `<div>⚠ নিম্ন রক্তচাপ</div>` : ""}
          ${m.diabetes === "yes" ? `<div>⚠ ডায়াবেটিস</div>` : ""}
          ${m.allergies ? `<div>⚠ অ্যালার্জি: ${esc(m.allergies)}</div>` : ""}
          ${m.bp !== "high" && m.bp !== "low" && m.diabetes !== "yes" && !m.allergies ? `<div class="sub" style="color:var(--muted)">কোনো বিশেষ সতর্কতা লেখা নেই</div>` : ""}
        </div>
      </div>
    </div>

    ${child ? "" : `
    <div class="grid2" style="margin-bottom:14px">
      <div class="stat ${bpClass}">
        <div class="lbl">রক্তচাপ</div>
        <div class="val">${lastBP}</div>
        <div class="meta">${m.lastBP && m.lastBP.date ? dateBn(m.lastBP.date) : "মাপ লেখা নেই"}</div>
        <div class="meta"><b>${BP_LABEL[m.bp] || BP_LABEL.unknown}</b></div>
      </div>
      <div class="stat ${diaClass}">
        <div class="lbl">ডায়াবেটিস</div>
        <div class="val">${DIA_LABEL[m.diabetes] || DIA_LABEL.unknown}</div>
        <div class="meta">${m.lastSugar && m.lastSugar.value ? "শেষ সুগার " + lastSugar + " " + sugarUnit : "সুগারের মাপ লেখা নেই"}</div>
        <div class="meta">${m.lastSugar && m.lastSugar.date ? dateBn(m.lastSugar.date) : ""}</div>
      </div>
    </div>`}

    ${m.pregnancy && m.pregnancy.edd ? pregCard(m) : ""}
    <div class="card">
      <h3 class="sec">💊 চলমান ওষুধ</h3>
      ${meds.length
        ? meds.slice(0, 4).map((x) => `<div class="row"><span class="k">${esc(x.name)}</span><span class="v">${(x.slots || []).map(timeText).map(esc).join(", ")}</span></div>`).join("")
        : `<div class="sub">কোনো ওষুধ লেখা নেই</div>`}
      <button class="link-btn" data-go="#meds-${esc(m.id)}">${meds.length > 4 ? `সব ওষুধ দেখুন (${bn(meds.length)}) →` : "ওষুধ দেখুন ও যোগ করুন →"}</button>
    </div>

    <div class="card">
      <div class="row"><span class="k">জন্মতারিখ</span><span class="v">${m.dob ? dateBn(m.dob) : "—"}</span></div>
      <div class="row"><span class="k">অ্যালার্জি</span><span class="v">${esc(m.allergies) || "—"}</span></div>
      <div class="row"><span class="k">আগের অসুখ/অপারেশন</span><span class="v">${esc(m.pastIllness) || "—"}</span></div>
    </div>

    ${child ? nextVaxCard(m, vaxRows) : ""}

    <div class="actions">
      ${m.deleting ? "" : `<button class="btn ghost block" data-go="#edit-${esc(m.id)}">✎ তথ্য বদলান</button>`}
      ${m.deleting
        ? `<div class="hint" style="margin-bottom:8px">⚠️ মোছার কাজ অসম্পূর্ণ আছে। ইন্টারনেট ঠিক থাকলে নিচের বাটনে আবার চেষ্টা করুন।</div><button class="btn danger block" data-act="del-member" data-id="${esc(m.id)}">মোছা শেষ করুন (ফেরানো যাবে না)</button>`
        : m.archived
        ? `<button class="btn ghost block" data-act="unarchive" data-id="${esc(m.id)}">আর্কাইভ থেকে ফিরিয়ে আনুন</button>`
          + `<button class="btn danger block" data-act="del-member" data-id="${esc(m.id)}" style="margin-top:8px">স্থায়ীভাবে মুছুন (ফেরানো যাবে না)</button>`
        : `<button class="btn danger block" data-act="archive" data-id="${esc(m.id)}">আর্কাইভ করুন</button>`}
    </div>`;
}

// ---------- ওষুধের তালিকা ----------
function medCard(memId, x, finished) {
  const left = remainingDays(x);
  const leftText = x.days ? (left === 0 ? "কোর্স শেষ" : `আরও ${bn(left)} দিন`) : "চলমান";
  const stopped = x.active === false;
  return `<div class="card med ${finished ? "stopped" : ""}">
    <div class="med-head">
      <div class="med-name">${esc(x.name)}</div>
      <span class="chip soft">${stopped ? "বন্ধ" : leftText}</span>
    </div>
    ${x.dose ? `<div class="sub">${esc(x.dose)}</div>` : ""}
    <div class="slots">${(x.slots || []).map((s) => `<span class="chip soft">${esc(timeText(s))}</span>`).join("")}</div>
    <div class="sub">${esc(MEALS[x.meal] || MEALS.any)}${x.note ? " · " + esc(x.note) : ""}</div>
    <div class="med-actions">
      <button class="btn ghost" data-go="#editmed-${esc(memId)}.${esc(x.id)}">✎ বদলান</button>
      ${finished
        ? `<button class="btn ghost" data-act="start-med" data-mem="${esc(memId)}" data-id="${esc(x.id)}">↻ আবার শুরু</button>`
        : `<button class="btn ghost" data-act="ics-one" data-mem="${esc(memId)}" data-id="${esc(x.id)}">⏰ রিমাইন্ডার</button>
           <button class="btn danger" data-act="stop-med" data-mem="${esc(memId)}" data-id="${esc(x.id)}">বন্ধ করুন</button>`}
    </div>
  </div>`;
}

async function viewMeds(id) {
  const m = await store.getMember(id);
  if (!m) return go("#members");
  const all = await store.listMedicines(id);
  const today = todayISO();
  const done = (x) => x.active === false || remainingDays(x, today) === 0;
  const first = (x) => (x.slots && x.slots[0] && x.slots[0].time) || "";
  const cur = all.filter((x) => !done(x)).sort((a, b) => first(a).localeCompare(first(b)));
  const old = all.filter(done);
  $app.innerHTML = `
    ${profileTop(m, "meds")}
    ${demoBanner()}
    ${cur.length ? cur.map((x) => medCard(id, x, false)).join("") : `<div class="card soon">এখন কোনো চলমান ওষুধ নেই</div>`}
    <button class="btn peach block add-btn" data-go="#addmed-${esc(id)}">➕ নতুন ওষুধ যোগ করুন</button>
    ${cur.length ? `<button class="btn ghost block" data-act="ics-all" data-mem="${esc(id)}">⏰ সব ওষুধের রিমাইন্ডার ক্যালেন্ডারে যোগ করুন</button>
      <p class="note-text">বাটনে চাপলে একটি ক্যালেন্ডার ফাইল নামবে। ফাইলটি খুলে ফোনের ক্যালেন্ডারে যোগ করুন, তাহলে সময়মতো অ্যালার্ম বাজবে। যেসব ওষুধের দিন লেখা নেই, তাদের জন্য ${bn(90)} দিনের রিমাইন্ডার বসে। ওষুধ বদলালে ক্যালেন্ডার থেকে পুরোনো রিমাইন্ডার মুছে নতুন ফাইল যোগ করুন।</p>` : ""}
    ${old.length ? `<details class="old"><summary>বন্ধ বা শেষ হওয়া ওষুধ (${bn(old.length)})</summary>${old.map((x) => medCard(id, x, true)).join("")}</details>` : ""}
    <p class="note-text">প্রেসক্রিপশন দেখে লিখুন। এই তালিকা ডাক্তারের পরামর্শের বিকল্প নয়।</p>`;
}

// ---------- ওষুধ যোগ / সম্পাদনা ----------
async function viewMedForm(memberId, medId) {
  const m = await store.getMember(memberId);
  if (!m) return go("#members");
  const med = medId ? await store.getMedicine(memberId, medId) : null;
  if (medId && !med) return go("#meds-" + memberId);
  const draft = med ? null : store.newDraft(); // নতুন ওষুধ: স্থির আইডি, ফর্ম খোলার সময় একবার
  const x = med || { name: "", dose: "", meal: "after", startDate: todayISO(), days: null, note: "", slots: [{ key: "morning", time: "08:00" }] };
  const slotOf = (k) => (x.slots || []).find((s) => s.key === k);
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-act="back" aria-label="ফিরে যান">←</button>
      <h2>${med ? "ওষুধ বদলান" : "নতুন ওষুধ"}</h2>
    </div>
    <p class="note-text" style="margin-top:0">${esc(m.name)}-এর জন্য</p>
    <form id="medf">
      <div class="field"><label for="mname">ওষুধের নাম *</label><input type="text" id="mname" name="name" value="${esc(x.name)}" required></div>
      <div class="field"><label for="mdose">মাত্রা <span class="hint">(যেমন ৫০০ মিগ্রা, ১টি)</span></label><input type="text" id="mdose" name="dose" value="${esc(x.dose)}"></div>

      <fieldset>
        <legend>কখন খাবেন *</legend>
        ${SLOTS.map((s) => {
          const cur = slotOf(s.key);
          return `<div class="slotrow">
            <label><input type="checkbox" name="slot-${s.key}" ${cur ? "checked" : ""}> ${s.label}</label>
            <input type="time" name="time-${s.key}" value="${esc(cur ? cur.time : s.time)}" aria-label="${s.label}ের সময়">
          </div>`;
        }).join("")}
      </fieldset>

      <div class="field"><label for="mmeal">খাবারের সাথে</label>
        <select id="mmeal" name="meal">${Object.entries(MEALS).map(([k, v]) => `<option value="${k}" ${x.meal === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div class="two">
        <div class="field"><label for="mstart">শুরুর তারিখ</label><input type="date" id="mstart" name="startDate" value="${esc(x.startDate || todayISO())}"></div>
        <div class="field"><label for="mdays">কতদিন <span class="hint">(ফাঁকা = চলমান)</span></label><input type="number" id="mdays" name="days" min="1" max="365" inputmode="numeric" value="${esc(x.days ?? "")}"></div>
      </div>
      <div class="field"><label for="mnote">নোট <span class="hint">(কেন খাচ্ছেন, ডাক্তারের নির্দেশ)</span></label><input type="text" id="mnote" name="note" value="${esc(x.note)}"></div>

      <div class="err" id="merr"></div>
      <button class="btn block" type="submit" id="medsave">সেভ করুন</button>
    </form>`;

  const form = document.getElementById("medf");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const slots = SLOTS.filter((s) => f.get("slot-" + s.key)).map((s) => ({ key: s.key, time: f.get("time-" + s.key) || s.time }));
    const name = String(f.get("name")).trim();
    const days = f.get("days") === "" ? null : Math.floor(Number(f.get("days")));
    const err = document.getElementById("merr");
    if (!name) { err.textContent = "ওষুধের নাম দিতে হবে।"; return; }
    if (!slots.length) { err.textContent = "অন্তত একটি সময় বেছে নিন।"; return; }
    if (days !== null && !(days > 0)) { err.textContent = "দিনের সংখ্যা ঠিক নয়।"; return; }
    const data = {
      id: med ? med.id : undefined,
      name, slots, days,
      dose: String(f.get("dose")).trim(),
      meal: f.get("meal"),
      startDate: f.get("startDate") || todayISO(),
      note: String(f.get("note")).trim(),
    };
    const btn = document.getElementById("medsave");
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      const res = await saveWith("ওষুধ", () => (med ? store.saveMedicine(memberId, data) : store.createMedicine(memberId, draft, data)),
        { path: `members/${memberId}/medicines/${med ? med.id : draft.id}`, payload: data });
      toast(savedText(res.state));
      go("#meds-" + memberId);
    } catch (er) {
      console.error(er);
      btn.disabled = false;
      err.textContent = submitErrorText(er);
    }
  };
}

// ---------- রেকর্ড (রক্তচাপ, সুগার, ওজন) ----------
const REC_TYPES = { bp: "রক্তচাপ", sugar: "সুগার", weight: "ওজন", height: "উচ্চতা" };
const REC_OF = { bp: "রক্তচাপের", sugar: "সুগারের", weight: "ওজনের", height: "উচ্চতার" };
const typesFor = (child) => (child ? ["weight", "height"] : ["bp", "sugar", "weight"]);
const shortDate = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : `${bn(d.getDate())}/${bn(d.getMonth() + 1)}`; };
const goodType = (t, child) => (typesFor(child).includes(t) ? t : typesFor(child)[0]);

// সবচেয়ে নতুন মাপ অনুযায়ী সদস্যের প্রোফাইল-সারসংক্ষেপ হালনাগাদ
async function syncLatest(memberId, type) {
  const list = sortAsc((await store.listReadings(memberId)).filter((r) => r.type === type));
  const last = list[list.length - 1];
  if (type === "bp") await store.saveMember({ id: memberId, lastBP: last ? { sys: last.sys, dia: last.dia, date: last.date } : null });
  if (type === "sugar") await store.saveMember({ id: memberId, lastSugar: last ? { value: last.value, unit: last.unit || "mmol", date: last.date } : null });
  if (type === "weight" && last) await store.saveMember({ id: memberId, weightKg: last.weightKg });
  if (type === "height" && last) await store.saveMember({ id: memberId, heightCm: last.heightCm });
}

async function viewRecords(id, typeIn) {
  const m = await store.getMember(id);
  if (!m) return go("#members");
  const child = isChild(m.dob);
  const type = goodType(typeIn, child);
  const all = sortAsc((await store.listReadings(id)).filter((r) => r.type === type));
  const last = all[all.length - 1];
  const recent = all.slice(-30);
  const lastSt = last ? readingStatus(last) : null;

  let chart = "";
  if (recent.length >= 2) {
    const labels = [shortDate(recent[0].date), shortDate(recent[recent.length - 1].date)];
    if (type === "bp") {
      chart = chartSvg({ aria: "রক্তচাপের গ্রাফ", labels, series: [
        { cls: "l1", pts: recent.map((r) => ({ y: r.sys, level: bpStatus(r.sys, r.dia).level })) },
        { cls: "l2", pts: recent.map((r) => ({ y: r.dia, level: bpStatus(r.sys, r.dia).level })) },
      ] });
    } else if (type === "sugar") {
      // গ্রাফে সব সুগার mmol/L-এ
      chart = chartSvg({ aria: "সুগারের গ্রাফ (mmol/L)", labels, series: [
        { cls: "l1", pts: recent.map((r) => ({ y: Math.round((r.unit === "mgdl" ? r.value / 18 : r.value) * 10) / 10, level: readingStatus(r).level })) },
      ] });
    } else {
      const key = type === "height" ? "heightCm" : "weightKg";
      chart = chartSvg({ aria: REC_OF[type] + " গ্রাফ", labels, series: [{ cls: "l1", pts: recent.map((r) => ({ y: r[key] })) }] });
    }
  }
  const legend = type === "bp" ? `<div class="legend"><span class="k1">উপরের (সিস্টোলিক)</span><span class="k2">নিচের (ডায়াস্টোলিক)</span></div>`
    : type === "sugar" ? `<div class="legend"><span class="k1">গ্রাফ mmol/L-এ দেখানো</span></div>` : "";

  const extra = (r) => type === "sugar" ? SUGAR_CTX[r.ctx] || "" : "";
  const rows = [...all].reverse().map((r) => {
    const st = readingStatus(r);
    return `<div class="rec">
      <div class="rec-main">
        <div class="rec-val">${readingText(r)} ${st ? `<span class="chip ${st.level}">${esc(st.label)}</span>` : ""}</div>
        <div class="sub">${dateBn(r.date)}${r.time ? " · " + bn(r.time) : ""}${extra(r) ? " · " + esc(extra(r)) : ""}${r.note ? " · " + esc(r.note) : ""}</div>
      </div>
      <button class="icon-btn" data-act="del-rec" data-mem="${esc(id)}" data-id="${esc(r.id)}" data-type="${type}" aria-label="মুছুন">🗑</button>
    </div>`;
  }).join("");

  const seg = `<div class="seg">${typesFor(child).map((k) =>
    `<button class="${k === type ? "on" : ""}" data-go="#records-${esc(id)}.${k}">${REC_TYPES[k]}</button>`).join("")}</div>`;

  $app.innerHTML = `
    ${profileTop(m, "records")}
    ${demoBanner()}
    ${seg}
    <div class="card">
      ${last ? `
        <div class="sub">শেষ মাপ · ${dateBn(last.date)}</div>
        <div class="rec-big">${readingText(last)}</div>
        ${lastSt ? `<span class="chip ${lastSt.level}">${esc(lastSt.label)}</span>` : ""}` :
        `<div class="soon" style="padding:12px 0">এখনো কোনো ${REC_OF[type]} মাপ লেখা নেই</div>`}
      ${chart ? `<div class="chart-wrap">${chart}</div>${legend}` : last ? `<p class="note-text">গ্রাফ দেখতে অন্তত দুটি মাপ লাগবে।</p>` : ""}
    </div>
    <button class="btn peach block add-btn" data-go="#addrec-${esc(id)}.${type}">➕ নতুন ${REC_TYPES[type]} যোগ করুন</button>
    ${rows ? `<h3 class="sec">আগের মাপ (${bn(all.length)})</h3><div class="card">${rows}</div>` : ""}
    ${type === "bp" || type === "sugar" ? `<p class="note-text">রঙের সংকেত সাধারণ মান ধরে দেওয়া (রক্তচাপ: AHA, সুগার: NHS)। ডাক্তারের দেওয়া লক্ষ্যমাত্রা আলাদা হতে পারে, সেটাই মানুন। এটি চিকিৎসার বিকল্প নয়।</p>` : ""}`;
}

async function viewRecForm(id, typeIn) {
  const m = await store.getMember(id);
  if (!m) return go("#members");
  const type = goodType(typeIn, isChild(m.dob));
  const draft = store.newDraft(); // স্থির আইডি, ফর্ম খোলার সময় একবার
  let unitPref = "mmol";
  try { unitPref = localStorage.getItem("sn_sugar_unit") || "mmol"; } catch (e) {}
  const now = new Date();
  const timeNow = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const fields = type === "bp" ? `
      <div class="two">
        <div class="field"><label for="sys">উপরের সংখ্যা *</label><input type="number" id="sys" name="sys" inputmode="numeric" min="40" max="300" required></div>
        <div class="field"><label for="dia">নিচের সংখ্যা *</label><input type="number" id="dia" name="dia" inputmode="numeric" min="20" max="200" required></div>
      </div>`
    : type === "sugar" ? `
      <div class="two">
        <div class="field"><label for="val">সুগার *</label><input type="number" id="val" name="value" step="0.1" inputmode="decimal" min="0.5" max="1000" required></div>
        <div class="field"><label for="unit">একক</label>
          <select id="unit" name="unit"><option value="mmol" ${unitPref === "mmol" ? "selected" : ""}>mmol/L</option><option value="mgdl" ${unitPref === "mgdl" ? "selected" : ""}>mg/dL</option></select></div>
      </div>
      <p class="note-text" style="margin-top:-6px">যন্ত্রে সংখ্যা ৫–১০ এর মতো হলে mmol/L, ৯০–২০০ এর মতো হলে mg/dL।</p>
      <div class="field"><label for="ctx">কখন মেপেছেন</label>
        <select id="ctx" name="ctx">${Object.entries(SUGAR_CTX).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>`
    : type === "height" ? `<div class="field"><label for="cm">উচ্চতা বা দৈর্ঘ্য (সেমি) *</label><input type="number" id="cm" name="heightCm" step="0.1" inputmode="decimal" min="20" max="220" required></div>`
    : `<div class="field"><label for="kg">ওজন (কেজি) *</label><input type="number" id="kg" name="weightKg" step="0.1" inputmode="decimal" min="0.5" max="300" required></div>`;
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-act="back" aria-label="ফিরে যান">←</button>
      <h2>নতুন ${REC_TYPES[type]}</h2>
    </div>
    <p class="note-text" style="margin-top:0">${esc(m.name)}-এর জন্য</p>
    <form id="recf">
      ${fields}
      <div class="two">
        <div class="field"><label for="rd">তারিখ</label><input type="date" id="rd" name="date" value="${todayISO()}" max="${todayISO()}"></div>
        <div class="field"><label for="rt">সময়</label><input type="time" id="rt" name="time" value="${timeNow}"></div>
      </div>
      <div class="field"><label for="rn">নোট <span class="hint">(ঐচ্ছিক)</span></label><input type="text" id="rn" name="note"></div>
      <div class="err" id="rerr"></div>
      <button class="btn block" type="submit" id="recsave">সেভ করুন</button>
    </form>`;
  const form = document.getElementById("recf");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const err = document.getElementById("rerr");
    const r = { type, date: f.get("date") || todayISO(), time: f.get("time") || "", note: String(f.get("note") || "").trim() };
    if (type === "bp") {
      r.sys = Math.round(Number(f.get("sys"))); r.dia = Math.round(Number(f.get("dia")));
      if (!(r.sys >= 40 && r.sys <= 300 && r.dia >= 20 && r.dia <= 200)) { err.textContent = "সংখ্যা ঠিক মনে হচ্ছে না, আবার দেখুন।"; return; }
      if (r.sys <= r.dia) { err.textContent = "উপরের সংখ্যা নিচের সংখ্যার চেয়ে বড় হওয়ার কথা। আবার দেখুন।"; return; }
    } else if (type === "sugar") {
      r.value = Number(f.get("value")); r.unit = f.get("unit") === "mgdl" ? "mgdl" : "mmol"; r.ctx = f.get("ctx") || "random";
      const [lo, hi] = r.unit === "mgdl" ? [20, 1000] : [1.1, 55];
      if (!(r.value >= lo && r.value <= hi)) { err.textContent = `সুগারের সংখ্যা ঠিক মনে হচ্ছে না (${UNIT_LABEL[r.unit]} এককে ${bn(lo)}–${bn(hi)})। এককটি দেখুন।`; return; }
      try { localStorage.setItem("sn_sugar_unit", r.unit); } catch (er) {}
    } else if (type === "height") {
      r.heightCm = Number(f.get("heightCm"));
      if (!(r.heightCm >= 20 && r.heightCm <= 220)) { err.textContent = "উচ্চতা ঠিক মনে হচ্ছে না।"; return; }
    } else {
      r.weightKg = Number(f.get("weightKg"));
      if (!(r.weightKg >= 0.5 && r.weightKg <= 300)) { err.textContent = "ওজন ঠিক মনে হচ্ছে না।"; return; }
    }
    const btn = document.getElementById("recsave");
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      const res = await saveWith("রিডিং", [
        { name: STEP_READING, run: () => store.createReading(id, draft, r), idempotent: true },
        { name: STEP_LATEST, run: () => syncLatest(id, type), idempotent: true },
      ], { path: `members/${id}/readings/${draft.id}`, payload: r });
      toast(savedText(res.state));
      go(`#records-${id}.${type}`);
    } catch (er) {
      console.error(er);
      btn.disabled = false;
      err.textContent = submitErrorText(er);
    }
  };
}

// ---------- গর্ভাবস্থা ----------
function pregCard(m) {
  const p = pregInfo(m.pregnancy, todayISO());
  if (!p) return "";
  return `<div class="card"><h3 class="sec">🤰 গর্ভাবস্থা</h3>
    <div class="rec-val">${p.delivered ? `👶 প্রসব হয়েছে · ${dateBn(p.delivered)}` : p.notStarted ? "শুরু হয়নি" : `${bn(p.weeks)} সপ্তাহ ${bn(p.rem)} দিন · ${bn(p.trimester)}য় ত্রৈমাসিক`}</div>
    ${p.delivered ? `<div class="sub">${bn(p.sinceBirth)} দিন আগে</div>` : `<div class="sub">প্রসবের সম্ভাব্য তারিখ ${dateBn(m.pregnancy.edd)}</div>`}
    <button class="link-btn" data-go="#preg-${esc(m.id)}">বিস্তারিত দেখুন →</button></div>`;
}


// ---------- মাসিক ট্র্যাকার ----------
// গর্ভাবস্থার তথ্য (pregnancy) এখানে শুধু পড়া হয়। মাসিকের রেকর্ড ও periodSettings আলাদা জায়গায় থাকে।
const FLAG_TXT = { irregular: "অনিয়মিত", gap: "বড় ফাঁক, গড়ে ধরা হয়নি", pregnancy: "গর্ভাবস্থার ব্যবধান, গড়ে ধরা হয়নি" };
async function loadPeriodData(id) {
  const m = await store.getMember(id);
  if (!m || m.gender !== "নারী" || isChild(m.dob)) return null;
  const records = await store.listPeriods(id);
  const today = todayISO();
  const settings = m.periodSettings || {};
  return { m, records, today, settings, P: predict({ records, settings, pregnancy: m.pregnancy, today }) };
}
async function savePeriodSettings(m, patch) {
  await store.saveMember({ id: m.id, periodSettings: { ...(m.periodSettings || {}), ...patch } });
}

async function viewPeriod(id) {
  const d = await loadPeriodData(id);
  if (!d) return go("#members");
  const { m, records, today, settings, P } = d;
  const ps = P.ps;
  const sorted = sortPeriods(records);
  const cyc = new Map(P.cycles.map((c) => [c.to, c]));
  let top = "";
  if (P.state === "paused") {
    top = `<div class="card" style="border:2px solid var(--brand)"><div class="med-name">🤰 গর্ভাবস্থা চলছে</div>
      <div class="sub">মাসিকের পূর্বাভাস ও মিসড-পিরিয়ড সতর্কতা বন্ধ আছে। আগের ইতিহাস নিচে আছে, চাইলে গর্ভাবস্থা শুরুর আগের রেকর্ড যোগ বা ঠিক করতে পারেন।</div>
      <button class="link-btn" data-go="#preg-${esc(id)}">গর্ভাবস্থার পাতা →</button></div>`;
  } else if (P.state === "empty") {
    top = `<div class="card soon">এখনো কোনো মাসিকের তারিখ লেখা নেই। প্রতিবার মাসিক শুরুর প্রথম দিনটি লিখে রাখলে অ্যাপ চক্র ও পরের তারিখ আন্দাজ করে দেবে।</div>`;
  } else if (P.state === "postpartum") {
    top = `<div class="card" style="border:2px solid var(--brand)"><div class="med-name">👶 প্রসব হয়েছে (${dateBn(P.delivered)})</div>
      <div class="sub">প্রসবের পর আসল মাসিক শুরু হলে তার প্রথম দিনের তারিখ লিখুন। তখনই ট্র্যাকার আবার চালু হবে। অনুমানে নিজে থেকে কিছু শুরু হয় না।</div></div>`;
  } else if (P.state === "insufficient") {
    top = `<div class="card soon"><b>পূর্বাভাসের জন্য তথ্য যথেষ্ট নয়।</b> সর্বশেষ মাসিক ${dateBn(P.last.start)}। চক্র বের করতে কমপক্ষে দুটি মাসিকের শুরুর তারিখ লাগে। চাইলে নিচে নিজে চক্রের দিন লিখে দিতে পারেন।</div>`;
  } else {
    const srcTxt = P.source === "manual" ? "আপনার দেওয়া চক্র" : P.source === "avg" ? `আগের ${bn(P.stats.n)}টি চক্রের গড়` : "মাত্র ১টি চক্রের হিসাব, কম নির্ভরযোগ্য";
    top = `<div class="card">
      <div class="sub">সর্বশেষ মাসিক শুরু · ${dateBn(P.last.start)}</div>
      <div class="sub">পরবর্তী মাসিকের আনুমানিক তারিখ</div>
      <div class="rec-big">${dateBn(P.expected)}</div>
      <div class="chips">
        <span class="chip ${P.passed ? "warn" : "ok"}">${P.passed ? `${bn(-P.daysLeft)} দিন পেরিয়েছে` : P.daysLeft === 0 ? "আজই" : `আর ${bn(P.daysLeft)} দিন`}</span>
        <span class="chip soft">${bn(P.cycleUsed)} দিনের চক্র ধরে</span>
      </div>
      <div class="hint">হিসাবের ভিত্তি: ${srcTxt}। এটি আনুমানিক তারিখ, নিশ্চিত নয়।${P.irregular ? " আপনার কিছু চক্র অনিয়মিত, তাই পূর্বাভাস আরও কম নির্ভরযোগ্য।" : ""}</div>
    </div>`;
  }
  // মিসড-পিরিয়ড সতর্কতা ও পরীক্ষার অবস্থা
  let alert = "";
  if (P.state === "ok" && P.missed) {
    const T = P.test;
    const btn = (k) => `<button class="btn ${T && T.status === k ? "" : "ghost"} block" style="margin-top:8px" data-act="ptest" data-mem="${esc(id)}" data-st="${k}" data-for="${esc(P.last.start)}">${TEST_LABEL[k]}</button>`;
    alert = `<div class="card" style="border:2px solid var(--amber, #c98a00)">
      <div class="med-name">${T ? "মাসিক হয়নি · পরীক্ষার অবস্থা" : "⚠ মাসিক হওয়ার কথা ছিল"}</div>
      <div class="sub">${dateBn(P.expected)} মাসিক হওয়ার কথা ছিল, কিন্তু নতুন রেকর্ড নেই। মাসিক দেরি হওয়া মানেই গর্ভধারণ নয়, নানা কারণে দেরি হতে পারে।${T ? "" : " গর্ভাবস্থা পরীক্ষা করা হয়ে থাকলে ফল জানান:"}</div>
      ${btn("positive")}${btn("negative")}${btn("untested")}
      ${T ? `<div class="hint">লেখা আছে: <b>${TEST_LABEL[T.status]}</b>${T.at ? " · " + dateBn(T.at) : ""}। বদলাতে চাইলে অন্য বাটন চাপুন।</div>` : ""}
      ${T && T.status === "positive" ? (ps.state === "active" ? `<div class="hint">গর্ভাবস্থার তথ্য আগেই চালু আছে।</div>` : `<button class="btn block" style="margin-top:10px" data-go="#startpreg-${esc(id)}">🤰 গর্ভাবস্থা শুরু করুন (নিশ্চিত করতে হবে)</button>`) : ""}
      ${T && T.status !== "positive" ? `<div class="hint">নতুন মাসিক শুরু হলে তারিখ লিখে রাখুন; এই সতর্কতা আর আসবে না।</div>` : ""}
    </div>`;
  }
  // তিন ধরনের চক্র আলাদা করে
  const man = P.manual;
  const cycBox = P.state === "paused" || P.state === "empty" ? "" : `
    <h3 class="sec">চক্রের হিসাব</h3>
    <div class="grid2">
      <div class="stat"><div class="lbl">সর্বশেষ চক্র (স্বয়ংক্রিয়)</div><div class="val sm">${P.latestCycle ? bn(P.latestCycle.len) + " দিন" : "—"}</div><div class="meta">${P.latestCycle ? dateBn(P.latestCycle.from) + " → " + dateBn(P.latestCycle.to) : "দুটি রেকর্ড লাগবে"}</div></div>
      <div class="stat"><div class="lbl">গড় চক্র</div><div class="val sm">${P.stats ? bn(P.stats.avg) + " দিন" : "—"}</div><div class="meta">${P.stats ? `${bn(P.stats.n)}টি চক্র থেকে · পূর্বাভাসে ${bn(P.stats.rounded)} দিন` : "যথেষ্ট তথ্য নেই"}</div></div>
      <div class="stat" style="grid-column:1 / -1"><div class="lbl">নিজে ঠিক করা চক্র (ম্যানুয়াল)</div><div class="val sm">${man != null ? bn(man) + " দিন" : "দেওয়া নেই"}</div><div class="meta">${man != null ? "পূর্বাভাসে এটাই ব্যবহার হচ্ছে, পুরোনো রেকর্ড অপরিবর্তিত" : "দিলে শুধু পরের তারিখের আন্দাজে ব্যবহার হবে"}</div></div>
    </div>
    <form id="pmf" class="card">
      <div class="field"><label for="pmc">নিজে চক্র ঠিক করুন (২১–৪৫ দিন)</label><input type="number" id="pmc" name="manual" inputmode="decimal" min="21" max="45" step="0.1" value="${man != null ? esc(man) : ""}" placeholder="যেমন ২৮ বা ২৯.৫"></div>
      <div class="err" id="pmerr"></div>
      <button class="btn block" type="submit" id="pmsave">সেভ করুন</button>
      ${man != null ? `<button class="btn ghost block" type="button" id="pmclear" style="margin-top:8px">ম্যানুয়াল চক্র সরান</button>` : ""}
    </form>`;
  const hist = sorted.slice().reverse().map((p) => {
    const c = cyc.get(p.start);
    const dur = p.end ? ` – ${dateBn(p.end)}` : "";
    return `<div class="card" style="margin-bottom:8px">
      <div class="row"><span class="k"><b>${dateBn(p.start)}</b>${dur}</span><span class="v">${c ? `${bn(c.len)} দিন` : ""}</span></div>
      ${c && FLAG_TXT[c.flag] ? `<span class="chip ${c.flag === "irregular" ? "warn" : "soft"}">${FLAG_TXT[c.flag]}</span>` : ""}
      ${!p.end ? `<div class="hint">শেষের তারিখ লেখা নেই</div>` : ""}
      <div class="chips"><button class="btn ghost" data-go="#editperiod-${esc(id)}.${esc(p.start)}">বদলান</button><button class="btn danger" data-act="del-period" data-mem="${esc(id)}" data-start="${esc(p.start)}">মুছুন</button></div>
    </div>`;
  }).join("");
  $app.innerHTML = `
    ${profileTop(m, "period")}
    ${demoBanner()}
    ${top}${alert}
    <button class="btn block" data-go="#addperiod-${esc(id)}" style="margin-bottom:12px">➕ মাসিক শুরুর তারিখ যোগ করুন</button>
    ${cycBox}
    <h3 class="sec">ইতিহাস</h3>
    ${hist || `<div class="sub">কোনো রেকর্ড নেই</div>`}
    <p class="note-text">মাসিকের তারিখ পরিবর্তনে গর্ভাবস্থার পাতার তথ্য কখনও বদলায় না। এটি সাধারণ আন্দাজ, ডাক্তারের পরামর্শের বিকল্প নয়।</p>`;
  const form = document.getElementById("pmf");
  if (form) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const err = document.getElementById("pmerr"), btn = document.getElementById("pmsave");
      const raw = String(new FormData(form).get("manual") || "").trim();
      const v = validCycle(raw);
      if (v == null) { err.textContent = "২১ থেকে ৪৫ দিনের মধ্যে লিখুন (দশমিকের পরে ১ ঘর পর্যন্ত)।"; return; }
      if (btn.disabled) return;
      btn.disabled = true;
      try { await savePeriodSettings(m, { manualCycle: v }); toast("সেভ হয়েছে ✔"); go("#period-" + id); }
      catch (er) { console.error(er); btn.disabled = false; err.textContent = "সেভ করা যায়নি। আবার চেষ্টা করুন।"; }
    };
    const clr = document.getElementById("pmclear");
    if (clr) clr.onclick = async () => {
      try { await savePeriodSettings(m, { manualCycle: null }); toast("সরানো হয়েছে"); go("#period-" + id); }
      catch (er) { console.error(er); toast("করা যায়নি"); }
    };
  }
}

async function viewPeriodForm(id, startKey) {
  const d = await loadPeriodData(id);
  if (!d) return go("#members");
  const { m, records, today } = d;
  const old = startKey ? records.find((p) => p.start === startKey) : null;
  if (startKey && !old) return go("#period-" + id);
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-act="back" aria-label="ফিরে যান">←</button>
      <h2>${old ? "মাসিকের তারিখ বদলান" : "মাসিক শুরুর তারিখ"}</h2>
    </div>
    <p class="note-text" style="margin-top:0">${esc(m.name)}-এর জন্য</p>
    <form id="prf" class="card">
      <div class="field"><label for="prs">মাসিক শুরুর প্রথম দিন *</label><input type="date" id="prs" name="start" required max="${today}" value="${old ? esc(old.start) : ""}"></div>
      <div class="field"><label for="pre">মাসিক শেষ হওয়ার দিন <span class="hint">(ঐচ্ছিক)</span></label><input type="date" id="pre" name="end" max="${today}" value="${old && old.end ? esc(old.end) : ""}"></div>
      <div class="err" id="prerr"></div>
      <button class="btn block" type="submit" id="prsave">সেভ করুন</button>
    </form>`;
  const form = document.getElementById("prf");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form), err = document.getElementById("prerr"), btn = document.getElementById("prsave");
    const rec = { start: String(f.get("start") || ""), end: String(f.get("end") || "") };
    const others = records.filter((p) => !old || p.start !== old.start);
    const msg = validatePeriod(rec, others, today, pregState(m.pregnancy, today));
    if (msg) { err.textContent = msg; return; }
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      if (old) await store.updatePeriod(id, old.start, { ...rec, createdAt: old.createdAt });
      else await store.addPeriod(id, rec);
      toast("সেভ হয়েছে ✔");
      go("#period-" + id);
    } catch (er) {
      console.error(er);
      btn.disabled = false;
      err.textContent = er && er.message === "duplicate" ? "এই শুরুর তারিখে আগেই একটি রেকর্ড আছে।" : "সেভ করা যায়নি। আবার চেষ্টা করুন।";
    }
  };
}

async function viewStartPreg(id) {
  const d = await loadPeriodData(id);
  if (!d) return go("#members");
  const { m, today, P, settings } = d;
  // শুধু পজিটিভ ফল লেখা থাকলে এবং সক্রিয় গর্ভাবস্থা না থাকলে এই পাতা খোলে
  const T = settings.test;
  if (!T || T.status !== "positive" || !P.last || T.for !== P.last.start) return go("#period-" + id);
  if (P.ps.state === "active") return go("#preg-" + id);
  const hasOld = !!m.pregnancy;
  const cyc = P.manual != null ? P.manual : P.stats ? P.stats.avg : "";
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-act="back" aria-label="ফিরে যান">←</button>
      <h2>গর্ভাবস্থা শুরু করুন</h2>
    </div>
    <p class="note-text" style="margin-top:0">${esc(m.name)}-এর জন্য। পরীক্ষার ফল “পজিটিভ” লেখা আছে। নিচের তথ্য নিশ্চিত করলে তবেই গর্ভাবস্থার পাতা চালু হবে।</p>
    <form id="spf" class="card">
      <div class="field"><label for="spl">আসল শেষ মাসিকের প্রথম দিন (নিশ্চিত করুন) *</label><input type="date" id="spl" name="lmp" required max="${today}" value="${esc(P.last.start)}"></div>
      <div class="field"><label for="spc">মাসিক চক্র (দিন) <span class="hint">(ঐচ্ছিক; খালি রাখলে ২৮ ধরা হবে)</span></label><input type="number" id="spc" name="cycle" inputmode="decimal" min="21" max="45" step="0.1" value="${esc(cyc)}"></div>
      ${hasOld ? `<label class="check"><input type="checkbox" name="archive"> আগের গর্ভাবস্থার তথ্য ইতিহাসে সরিয়ে রাখুন (মুছবে না)</label>` : ""}
      <label class="check"><input type="checkbox" name="confirm"> আমি নিশ্চিত করছি, পরীক্ষার ফল পজিটিভ এবং এই তারিখ সঠিক</label>
      <div class="err" id="sperr"></div>
      <button class="btn block" type="submit" id="spsave">গর্ভাবস্থা চালু করুন</button>
    </form>
    <p class="note-text">চালু হলে মাসিকের পূর্বাভাস বন্ধ থাকবে; আগের মাসিকের ইতিহাস যেমন আছে তেমনই থাকবে।</p>`;
  const form = document.getElementById("spf");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form), err = document.getElementById("sperr"), btn = document.getElementById("spsave");
    if (!f.get("confirm")) { err.textContent = "নিশ্চিত করার ঘরে টিক দিন।"; return; }
    const cycleRaw = String(f.get("cycle") || "").trim();
    if (cycleRaw && validCycle(cycleRaw) == null) { err.textContent = "চক্র ২১ থেকে ৪৫ দিনের মধ্যে হতে হবে।"; return; }
    const lmpV = String(f.get("lmp") || ""), archiveOld = !!f.get("archive");
    const r = startPregnancy({ member: m, lmp: lmpV, cycle: cycleRaw, today, archiveOld });
    if (!r.ok) { err.textContent = r.error; return; }
    if (!confirm(`গর্ভাবস্থা চালু করবেন? শেষ মাসিকের প্রথম দিন ${dateBn(f.get("lmp"))}, সম্ভাব্য প্রসব ${dateBn(r.patch.pregnancy.edd)}।`)) return;
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      // তাজা তথ্যে আবার নিয়ম দেখে লেখা হয়: অন্য ফোনে এর মধ্যে গর্ভাবস্থা চালু হলে এটি ব্যর্থ হয়, মুছে দেয় না
      await store.beginPregnancy(id, (fresh) => startPregnancy({ member: fresh, lmp: lmpV, cycle: cycleRaw, today, archiveOld }));
      toast("গর্ভাবস্থা চালু হয়েছে ✔"); go("#preg-" + id);
    } catch (er) { console.error(er); btn.disabled = false; err.textContent = er.userMsg ? er.message : "সেভ করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।"; }
  };
}

function postpartumCard(pi, actual) {
  return `<div class="card">
      <h3 class="sec">🌙 প্রসবের পর মাসিক</h3>
      <div class="sub">${actual ? `প্রসবের আসল তারিখ (${dateBn(pi.delivered)}) থেকে আনুমানিক হিসাব:` : `গর্ভধারণ নিশ্চিত হওয়ায় পরের মাসিক প্রসবের পরেই হবে। প্রসবের সম্ভাব্য তারিখ (${dateBn(pi.edd)}) ধরে আনুমানিক হিসাব:`}</div>
      <div class="row"><span class="k">বুকের দুধ না খাওয়ালে<br><span class="hint">প্রথম ডিম্বস্ফুটন (এর কাছাকাছি মাসিক)</span></span><span class="v">${monthYear(pi.after.noFeed[0])} – ${monthYear(pi.after.noFeed[1])}</span></div>
      <div class="row"><span class="k">বুকের দুধ খাওয়ালে<br><span class="hint">প্রথম মাসিক</span></span><span class="v">${monthYear(pi.after.feed[0])} – ${monthYear(pi.after.feed[1])}</span></div>
      <p class="note-text" style="margin-bottom:0">এটি গবেষণার গড় থেকে করা মোটামুটি আন্দাজ, প্রত্যেকের ক্ষেত্রে আলাদা হয়। বুকের দুধ খাওয়ালেও আবার গর্ভধারণ হতে পারে, তাই জন্মনিয়ন্ত্রণ নিয়ে ডাক্তারের সঙ্গে কথা বলুন।${actual ? "" : " প্রসব আগে-পরে হলে এই সময়ও সরবে; প্রসবের পর আসল তারিখ লিখে রাখলে হিসাব ঠিক হবে।"}</p>
    </div>`;
}

async function viewDelivered(id) {
  const m = await store.getMember(id);
  const today = todayISO();
  const pi = m && m.pregnancy ? pregInfo(m.pregnancy, today) : null;
  if (!pi) return go("#preg-" + id);
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-act="back" aria-label="ফিরে যান">←</button>
      <h2>প্রসবের তারিখ</h2>
    </div>
    <p class="note-text" style="margin-top:0">${esc(m.name)}-এর জন্য</p>
    <form id="dlf" class="card">
      <div class="field"><label for="dldt">প্রসব কবে হয়েছে?</label><input type="date" id="dldt" name="delivered" value="${esc(pi.delivered || today)}" min="${esc(pi.base)}" max="${today}"></div>
      <div class="err" id="dlerr"></div>
      <button class="btn block" type="submit" id="dlsave">সেভ করুন</button>
      ${pi.delivered ? `<button class="btn ghost block" type="button" id="dlundo" style="margin-top:10px">ভুল হয়েছে, প্রসবের তারিখ মুছুন</button>` : ""}
    </form>
    <p class="note-text">তারিখ লিখে রাখলে প্রসবের পর মাসিকের আনুমানিক সময় এই আসল তারিখ থেকে হিসাব হবে। এতে আপনার আগের কোনো তথ্য মোছে না।</p>`;
  const save = async (value) => {
    const btn = document.getElementById("dlsave");
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      const res = await saveWith("প্রসবের তারিখ", () => store.patchPregnancy(id, { delivered: value }), { path: `members/${id}:pregnancy-delivered` });
      toast(savedText(res.state));
      go("#preg-" + id);
    } catch (er) { console.error(er); btn.disabled = false; document.getElementById("dlerr").textContent = submitErrorText(er); }
  };
  document.getElementById("dlf").onsubmit = (e) => {
    e.preventDefault();
    const v = String(new FormData(document.getElementById("dlf")).get("delivered") || "");
    const err = document.getElementById("dlerr");
    if (!isDate(v)) { err.textContent = "তারিখটি ঠিক নয়।"; return; }
    if (v > today) { err.textContent = "প্রসবের তারিখ আজকের পরে হতে পারে না।"; return; }
    if (v < pi.base) { err.textContent = "প্রসবের তারিখ গর্ভাবস্থা শুরুর আগে হতে পারে না।"; return; }
    save(v);
  };
  const undo = document.getElementById("dlundo");
  if (undo) undo.onclick = () => { if (confirm("প্রসবের তারিখ মুছে গর্ভাবস্থার পাতায় ফিরবেন?")) save(null); };
}

// আগের গর্ভাবস্থার ইতিহাস (শুধু দেখা); মোছা বা বদলানো যায় না
function pregHistoryCard(m) {
  const list = Array.isArray(m.pregnancyHistory) ? m.pregnancyHistory : [];
  if (!list.length) return "";
  const rows = [...list].reverse().map((h) => {
    const pi = h && isDate(h.edd) ? pregInfo(h, isDate(h.archivedAt) ? h.archivedAt : todayISO()) : null;
    const lines = [];
    if (pi) lines.push(`${pi.lmpEntered ? "শেষ মাসিকের প্রথম দিন" : "আনুমানিক শুরু"}: ${dateBn(pi.base)}`);
    if (h && isDate(h.edd)) lines.push(`প্রসবের সম্ভাব্য তারিখ: ${dateBn(h.edd)}`);
    if (h && isDate(h.delivered)) lines.push(`প্রসব হয়েছে: ${dateBn(h.delivered)}`);
    lines.push(`সাক্ষাৎ সম্পন্ন: ${bn(((h && h.done) || []).length)}টি`);
    if (h && isDate(h.archivedAt)) lines.push(`ইতিহাসে রাখা হয়েছে: ${dateBn(h.archivedAt)}`);
    return `<div class="row" style="display:block;padding:8px 0;border-top:1px solid var(--line, #0001)">${lines.map((l) => `<div class="sub">${esc(l)}</div>`).join("")}</div>`;
  }).join("");
  return `<div class="card"><h3 class="sec">🗂️ আগের গর্ভাবস্থা (ইতিহাস)</h3>${rows}</div>`;
}

async function viewPreg(id, editing) {
  const m = await store.getMember(id);
  if (!m) return go("#members");
  const today = todayISO();
  const pi = m.pregnancy ? pregInfo(m.pregnancy, today) : null;
  const pg = pi ? m.pregnancy : null; // তথ্য অসম্পূর্ণ বা ভাঙা হলে নতুন করে শুরুর ফর্ম
  if (!pg || editing) {
    $app.innerHTML = `
      ${profileTop(m, "preg")}
      <form id="pgf" class="card">
        <h3 class="sec">${pg ? "তারিখ বদলান" : "গর্ভাবস্থা শুরু করুন"}</h3>
        <div class="field"><label for="plmp">শেষ মাসিকের প্রথম দিন</label><input type="date" id="plmp" name="lmp" value="${pi && pi.lmpEntered ? esc(pi.lmp) : ""}" max="${today}"></div>
        <div class="field"><label for="pcyc">মাসিক চক্র কত দিনের? <span class="hint">(ঐচ্ছিক, ২১–৪৫; কয়েক মাসের গড় হলে ২৯.৫ এর মতো লিখতে পারেন)</span></label><input type="number" id="pcyc" name="cycle" inputmode="decimal" min="21" max="45" step="0.1" value="${pg && pg.cycle != null && pi && pi.lmpEntered ? esc(pg.cycle) : ""}" placeholder="খালি রাখলে ২৮ দিন ধরা হবে"></div>
        <label class="check"><input type="checkbox" name="irregular" ${pg && pg.irregular ? "checked" : ""}> মাসিক অনিয়মিত</label>
        <div class="field"><label for="pedd">অথবা ডাক্তারের দেওয়া প্রসবের সম্ভাব্য তারিখ <span class="hint">(শেষ মাসিকের ঘর খালি থাকলে এটাই ধরা হবে; শেষ মাসিকের তারিখ দিলে সেটাই ধরা হবে)</span></label><input type="date" id="pedd" name="edd" value="${pg && !(pi && pi.lmpEntered) ? esc(pg.edd) : ""}"></div>
        <div class="err" id="perr"></div>
        <button class="btn block" type="submit" id="psave">সেভ করুন</button>
      </form>
      ${pg ? "" : pregHistoryCard(m)}
      <p class="note-text">শেষ মাসিকের তারিখ থেকে ২৮০ দিন (৪০ সপ্তাহ) ধরে সম্ভাব্য তারিখ হিসাব হয়; চক্র ২৮ দিনের বেশি বা কম হলে সেই অনুযায়ী মেলানো হয়। আলট্রাসাউন্ডে ডাক্তার অন্য তারিখ দিলে সেটাই দিন।</p>`;
    document.getElementById("pgf").onsubmit = async (e) => {
      e.preventDefault();
      if (document.getElementById("psave").disabled) return;
      const f = new FormData(document.getElementById("pgf"));
      const err = document.getElementById("perr");
      let edd = f.get("edd");
      const lmp = f.get("lmp");
      const cycleRaw = String(f.get("cycle") || "").trim();
      const irregular = !!f.get("irregular");
      if (!edd && !lmp) { err.textContent = "একটি তারিখ দিন।"; return; }
      if (edd && !isDate(edd)) { err.textContent = "প্রসবের তারিখটি ঠিক নয়।"; return; }
      // শেষ মাসিকের তারিখ দিলে সেটাই আসল ভিত্তি; ডাক্তারের তারিখ কেবল তখনই ধরা হয় যখন শেষ মাসিকের ঘর খালি
      const useLmp = !!lmp;
      if (useLmp && !isDate(lmp)) { err.textContent = "শেষ মাসিকের তারিখটি ঠিক নয়।"; return; }
      if (useLmp && lmp > today) { err.textContent = "শেষ মাসিকের তারিখ আজকের পরে হতে পারে না।"; return; }
      if (useLmp && cycleRaw && validCycle(cycleRaw) == null) { err.textContent = "চক্র ২১ থেকে ৪৫ দিনের মধ্যে হতে হবে (দশমিকের পরে ১ ঘর পর্যন্ত)।"; return; }
      const cycle = useLmp && cycleRaw ? validCycle(cycleRaw) : null;
      if (useLmp) {
        const calc = eddFromLmpCycle(lmp, cycle);
        if (edd && edd !== calc && !confirm(`ডাক্তারের দেওয়া তারিখ ${dateBn(edd)} বদলে শেষ মাসিক থেকে হিসাব করা ${dateBn(calc)} ধরা হবে। ঠিক আছে?`)) return;
        edd = calc;
      }
      const p = pregInfo({ edd, lmp: useLmp ? lmp : null, cycle }, today);
      if (p.days < 0 || p.days > 301) { err.textContent = "তারিখটি ঠিক মনে হচ্ছে না (বর্তমান গর্ভাবস্থার জন্য ০–৪৩ সপ্তাহের মধ্যে হতে হবে)।"; return; }
      document.getElementById("psave").disabled = true;
      try {
        await store.beginPregnancy(id, (fresh) => ({ ok: true, patch: { pregnancy: { ...(fresh.pregnancy || {}), edd, lmp: useLmp ? lmp : null, cycle, irregular, done: (fresh.pregnancy && fresh.pregnancy.done) || [] } } }));
        toast("সেভ হয়েছে ✔");
        go("#preg-" + id);
      } catch (er) { console.error(er); document.getElementById("psave").disabled = false; err.textContent = er.userMsg ? er.message : "সেভ করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।"; }
    };
    return;
  }
  if (pi.delivered) {
    $app.innerHTML = `
      ${profileTop(m, "preg")}
      ${demoBanner()}
      <div class="card">
        <div class="sub">👶 প্রসব হয়েছে</div>
        <div class="rec-big">${dateBn(pi.delivered)}</div>
        <div class="sub">${bn(pi.sinceBirth)} দিন আগে · প্রসবের সময় গর্ভকালীন বয়স ${bn(pi.deliveredWeeks)} সপ্তাহ ${bn(pi.deliveredRem)} দিন</div>
        <button class="link-btn" data-go="#delivered-${esc(id)}">প্রসবের তারিখ বদলান</button>
      </div>
      ${postpartumCard(pi, true)}
      ${pregHistoryCard(m)}
      <p class="note-text">নবজাতকের জন্য “নতুন সদস্য” যোগ করে টিকা ও বৃদ্ধির হিসাব রাখতে পারেন।</p>
      <button class="btn danger block" data-act="preg-end" data-mem="${esc(id)}">গর্ভাবস্থা শেষ, ইতিহাসে সরিয়ে রাখুন</button>
      <p class="note-text">এটি সাধারণ তথ্য, ডাক্তারের পরামর্শের বিকল্প নয়।</p>`;
    return;
  }
  const rows = ancRows(pg.edd, pg.done, today, pi.base);
  const CH = { done: "ok", late: "", soon: "warn", later: "soft" };
  const TX = { done: "✔ হয়েছে", late: "সময় পেরিয়েছে", soon: "শিগগির", later: "আসছে" };
  const ORD = ["", "১ম", "২য়", "৩য়", "৪র্থ", "৫ম", "৬ষ্ঠ", "৭ম", "৮ম", "৯ম"];
  const main = pi.notStarted
    ? `<div class="sub">এখন</div><div class="rec-big">শুরু হয়নি</div><div class="sub">শেষ মাসিকের তারিখ আজকের পরে হতে পারে না। তারিখ ঠিক করুন।</div>`
    : `<div class="sub">এখন</div>
      <div class="rec-big">${bn(pi.weeks)} সপ্তাহ ${bn(pi.rem)} দিন</div>
      <div class="chips"><span class="chip ok">${bn(pi.days)} দিন অতিবাহিত</span><span class="chip warn">${ORD[pi.month]} মাস চলছে</span></div>
      <div class="tri">${ORD[pi.trimester]} Trimester</div>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pi.pct)}" aria-label="গর্ভাবস্থার অগ্রগতি"><span style="width:${pi.pct}%"></span></div>
      <div class="barlab"><span>${bn(pi.pctText)}% সম্পন্ন</span><span>${pi.overdue ? "সময় পেরিয়েছে" : `${bn(pi.leftWeeks)} সপ্তাহ ${bn(pi.leftRem)} দিন বাকি`}</span></div>`;
  $app.innerHTML = `
    ${profileTop(m, "preg")}
    ${demoBanner()}
    <div class="card">${main}</div>
    <h3 class="sec">গর্ভধারণের আগের মাসিকের তথ্য${pi.datesEstimated ? ` <span class="chip soft">আনুমানিক</span>` : ""}</h3>
    <div class="grid2">
      <div class="stat"><div class="lbl">শেষ মাসিকের প্রথম দিন (LMP)</div>${pi.lmpEntered
        ? `<div class="val sm">${dateBn(pi.lmp)}</div><div class="meta">আপনার দেওয়া · এখান থেকেই দিন গোনা</div>`
        : `<div class="val sm">জানা নেই</div><div class="meta">দেওয়া হয়নি</div>`}</div>
      <div class="stat"><div class="lbl">আগের মাসিক চক্র</div>${pi.lmpEntered
        ? `<div class="val sm">${bn(pi.cycle)} দিন</div><div class="meta">${pi.cycleAssumed ? "ধরে নেওয়া হয়েছে, আপনার দেওয়া নয়" : pi.rounded ? `আপনার দেওয়া · তারিখের হিসাবে ${bn(pi.cycleUsed)} দিন ধরা` : "আপনার দেওয়া"}</div>`
        : `<div class="val sm">জানা নেই</div>`}</div>
      <div class="stat" style="grid-column:1 / -1"><div class="lbl">মাসিক বন্ধের প্রথম দিন</div>${pi.missed
        ? `<div class="val sm">${dateBn(pi.missed)}</div><div class="meta">আসার কথা ছিল ${dateBn(pi.expected)}, গর্ভধারণের কারণে আসেনি</div>`
        : `<div class="val sm">পাওয়া যায়নি</div>`}</div>
    </div>
    ${pi.lmpEntered
      ? `<p class="note-text">${pi.datesEstimated ? "চক্র ধরে নেওয়া, অনিয়মিত বা গড় হওয়ায় মাসিক বন্ধের তারিখ আনুমানিক। " : ""}গর্ভাবস্থায় মাসিক হয় না। এই তারিখগুলো শুধু হিসাবের জন্য, ডাক্তারকে জানাতে কাজে লাগে।</p>`
      : `<p class="note-text">শুধু প্রসবের সম্ভাব্য তারিখ দেওয়া আছে, আসল শেষ মাসিকের তারিখ নেই। তাই সপ্তাহ-দিন ঐ তারিখ থেকে ২৮০ দিন পিছিয়ে আনুমানিক শুরু (${dateBn(pi.base)}) ধরে হিসাব করা, এটি আপনার মাসিকের তারিখ নয়। আসল তারিখ জানা থাকলে “তারিখ বদলান” থেকে দিন।</p>`}
    <div class="card" style="margin-top:12px">
      <div class="sub">সম্ভাব্য প্রসবের তারিখ</div>
      <div class="rec-big" style="color:var(--brand-dark)">${dateBn(pi.edd)}</div>
      <div class="sub">${pi.overdue ? `${bn(-pi.left)} দিন পেরিয়েছে, ডাক্তারকে জানান` : `আর ${bn(pi.left)} দিন বাকি`} · এটি আনুমানিক, প্রসব এই দিনেই হবে এমন নিশ্চিত নয়</div>
      ${pi.shift ? `<div class="hint">সপ্তাহ-দিন আসল শেষ মাসিক থেকে গোনা। চক্র ২৮ দিন নয় বলে শুধু সম্ভাব্য প্রসবের তারিখ ${bn(Math.abs(pi.shift))} দিন ${pi.shift > 0 ? "পিছিয়ে" : "এগিয়ে"} ধরা হয়েছে।</div>` : ""}
      ${pi.irregular ? `<div class="hint" style="color:var(--red)">মাসিক অনিয়মিত হলে শেষ মাসিক থেকে হিসাব করা তারিখ কম নির্ভরযোগ্য। আলট্রাসাউন্ডে ডাক্তারের দেওয়া তারিখ নিন।</div>` : ""}
      <div class="hint">গর্ভকালীন মাস হিসাব: ৪০ সপ্তাহকে ৯ সমান ভাগে ভাগ (প্রতি মাস প্রায় ৩১ দিন), ক্যালেন্ডারের মাস নয়।</div>
      <button class="link-btn" data-go="#editpreg-${esc(id)}">তারিখ বদলান</button>
    </div>
    ${postpartumCard(pi, false)}
    <div class="card" style="border:2px solid var(--red);background:var(--red-soft)">
      <h3 class="sec" style="color:var(--red)">🚨 এই লক্ষণ দেখলেই ডাক্তারের কাছে</h3>
      <ul class="care">${DANGER.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      <p class="note-text" style="margin-bottom:0">${esc(DANGER_NOTE)}</p>
    </div>
    <h3 class="sec">প্রসবপূর্ব সেবার সাক্ষাৎ</h3>
    <div class="card">
      ${rows.map((r) => `<div class="vax">
        <div class="vax-main"><div class="med-name">${esc(r.label)}</div><div class="sub">${r.week === 12 ? "সম্ভাব্য সময়সীমা " : ""}${dateBn(r.due)}</div></div>
        <div class="vax-side"><span class="chip ${CH[r.status]}">${TX[r.status]}</span>
          <button class="btn ghost" data-act="anc-toggle" data-mem="${esc(id)}" data-id="${r.key}">${r.ok ? "বাতিল" : "হয়েছে"}</button></div>
      </div>`).join("")}
      <p class="note-text">WHO কমপক্ষে ৮ বার সাক্ষাৎ করতে বলে। বাংলাদেশে অন্তত ৪ বার মানসম্মত সেবা নেওয়ার কথা বলা হয়। ডাক্তার অন্য সময় দিলে তাঁর কথাই মানুন।</p>
    </div>
    <div class="card"><h3 class="sec">ছোট কিন্তু জরুরি</h3><ul class="care">${BASICS.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>
    ${pregHistoryCard(m)}
    <button class="btn ghost block" data-go="#addvisit-${esc(id)}" style="margin-bottom:12px">🩺 ডাক্তার দেখানো লিখে রাখুন</button>
    <button class="btn block" data-go="#delivered-${esc(id)}" style="margin-bottom:12px">👶 প্রসব হয়েছে, তারিখ লিখে রাখুন</button>
    <button class="btn danger block" data-act="preg-end" data-mem="${esc(id)}">গর্ভাবস্থা শেষ, ইতিহাসে সরিয়ে রাখুন</button>
    <p class="note-text">এটি সাধারণ তথ্য, ডাক্তারের পরামর্শের বিকল্প নয়।</p>`;
}

// ---------- শিশুর টিকা ----------
const VAX_CHIP = { given: "ok", overdue: "", soon: "warn", later: "soft" };
const VAX_TEXT = { overdue: "দেরি হয়েছে", soon: "শিগগির", later: "আসছে" };
function nextVaxCard(m, rows) {
  const n = nextVax(rows);
  const text = n ? `${esc(n.name)} · ${dateBn(n.due)}${n.status === "overdue" ? " (দেরি হয়েছে)" : ""}` : "সব টিকা দেওয়া হয়েছে ✔";
  return `<div class="card"><h3 class="sec">💉 পরের টিকা</h3><div class="rec-val">${text}</div>
    <button class="link-btn" data-go="#vax-${esc(m.id)}">টিকার তালিকা দেখুন →</button>
    <button class="link-btn" data-go="#care-${esc(m.id)}">বয়স অনুযায়ী খাবার ও যত্ন →</button></div>`;
}

async function viewVax(id) {
  const m = await store.getMember(id);
  if (!m) return go("#members");
  const rows = buildVaxList(m.dob, await store.listVaccines(id), todayISO());
  const n = nextVax(rows);
  const late = rows.filter((x) => x.status === "overdue");
  const groups = [...WHEN_ORDER, "অন্যান্য"].map((w) => ({ w, items: rows.filter((x) => x.when === w) })).filter((g) => g.items.length);
  const row = (x) => `<div class="vax">
      <div class="vax-main">
        <div class="med-name">${esc(x.name)}</div>
        ${x.dis ? `<div class="sub">${esc(x.dis)}</div>` : ""}
        <div class="sub">${x.status === "given" ? `দেওয়া হয়েছে ${dateBn(x.date)}${x.approx ? " (আনুমানিক)" : ""}` : x.due ? `নির্ধারিত ${dateBn(x.due)}` : ""}</div>
      </div>
      <div class="vax-side">
        ${x.status === "given"
          ? `<span class="chip ok">✔</span><button class="link-btn" data-act="undo-vax" data-mem="${esc(id)}" data-id="${esc(x.key)}">ভুল? মুছুন</button>`
          : `<span class="chip ${VAX_CHIP[x.status]}">${VAX_TEXT[x.status]}</span><button class="btn ghost" data-go="#givevax-${esc(id)}.${esc(x.key)}">দিয়েছি</button>`}
      </div>
    </div>`;
  $app.innerHTML = `
    ${profileTop(m, "vax")}
    ${demoBanner()}
    <div class="card">
      <div class="sub">পরের টিকা</div>
      <div class="rec-val">${n ? `${esc(n.name)} · ${dateBn(n.due)}` : "সব টিকা দেওয়া হয়েছে ✔"}</div>
      ${late.length ? `<div class="sub" style="color:var(--red)">${bn(late.length)}টি টিকার নির্ধারিত সময় পেরিয়ে গেছে। টিকা-কার্ড মিলিয়ে নিন।</div>` : ""}
    </div>
    ${groups.map((g) => `<h3 class="sec">${esc(g.w)}</h3><div class="card">${g.items.map(row).join("")}</div>`).join("")}
    <button class="btn peach block add-btn" data-go="#addvax-${esc(id)}">➕ অন্য টিকা যোগ করুন</button>
    ${late.length ? `<button class="btn ghost block" data-act="vax-all" data-mem="${esc(id)}">কার্ডে সব নির্ধারিত টিকা দেওয়া আছে, সব চিহ্নিত করুন</button>` : ""}
    <p class="note-text">এই সূচি বাংলাদেশের সরকারি টিকাদান কর্মসূচির (ইপিআই) সাধারণ সূচি অনুযায়ী (প্রথম আলো, ৩১ মার্চ ২০২৬, এবং Gavi, UNICEF-এর তথ্য মিলিয়ে)। সূচি বদলাতে পারে। সরকারি টিকা-কার্ড ও স্বাস্থ্যকর্মীর কথাই চূড়ান্ত। রোটা ও এইচপিভি এখানে ধরা হয়নি, দরকার হলে “অন্য টিকা” হিসেবে যোগ করুন।</p>`;
}

async function viewGiveVax(memberId, key) {
  const m = await store.getMember(memberId);
  if (!m) return go("#members");
  const rows = buildVaxList(m.dob, await store.listVaccines(memberId), todayISO());
  const x = rows.find((r) => r.key === key);
  if (!x) return go("#vax-" + memberId);
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-act="back" aria-label="ফিরে যান">←</button>
      <h2>টিকা দেওয়া হয়েছে</h2>
    </div>
    <p class="note-text" style="margin-top:0">${esc(m.name)} · ${esc(x.name)}</p>
    <form id="gvf">
      <div class="field"><label for="gd">কবে দেওয়া হয়েছে</label><input type="date" id="gd" name="date" value="${todayISO()}" min="${esc(m.dob)}" max="${todayISO()}"></div>
      <div class="err" id="gerr"></div>
      <button class="btn block" type="submit">সেভ করুন</button>
    </form>`;
  document.getElementById("gvf").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(document.getElementById("gvf"));
    const date = f.get("date") || todayISO();
    try {
      const res = await saveWith("টিকা", () => store.setVaccine(memberId, key, { date, approx: false }), { path: `members/${memberId}/vaccines/${key}` });
      toast(savedText(res.state));
      go("#vax-" + memberId);
    } catch (er) { console.error(er); document.getElementById("gerr").textContent = submitErrorText(er, "সেভ করা যায়নি। আবার চেষ্টা করুন।"); }
  };
}

async function viewAddVax(memberId) {
  const draft = store.newDraft(); // টিকার কী ফর্ম খোলার সময় একবার ঠিক হয়
  const m = await store.getMember(memberId);
  if (!m) return go("#members");
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-act="back" aria-label="ফিরে যান">←</button>
      <h2>অন্য টিকা যোগ</h2>
    </div>
    <p class="note-text" style="margin-top:0">${esc(m.name)}-এর জন্য (যেমন রোটা, এইচপিভি, ডাক্তারের দেওয়া অন্য কোনো টিকা)</p>
    <form id="avf">
      <div class="field"><label for="an">টিকার নাম *</label><input type="text" id="an" name="name" required></div>
      <div class="two">
        <div class="field"><label for="ad">নির্ধারিত তারিখ</label><input type="date" id="ad" name="due"></div>
        <div class="field"><label for="ag">দেওয়া হয়ে থাকলে</label><input type="date" id="ag" name="date" max="${todayISO()}"></div>
      </div>
      <div class="err" id="aerr"></div>
      <button class="btn block" type="submit" id="avsave">সেভ করুন</button>
    </form>`;
  document.getElementById("avf").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(document.getElementById("avf"));
    const name = String(f.get("name") || "").trim();
    if (!name) { document.getElementById("aerr").textContent = "টিকার নাম দিতে হবে।"; return; }
    const btn = document.getElementById("avsave");
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      const vdata = { custom: true, name, due: f.get("due") || "", date: f.get("date") || "" };
      const res = await saveWith("টিকা", () => store.setVaccine(memberId, "x" + draft.id, vdata), { path: `members/${memberId}/vaccines/x${draft.id}`, payload: vdata });
      toast(savedText(res.state));
      go("#vax-" + memberId);
    } catch (er) { console.error(er); btn.disabled = false; document.getElementById("aerr").textContent = submitErrorText(er, "সেভ করা যায়নি। আবার চেষ্টা করুন।"); }
  };
}

// ---------- বয়স অনুযায়ী খাবার ও যত্ন ----------
async function viewCare(id) {
  const m = await store.getMember(id);
  if (!m) return go("#members");
  const a = ageParts(m.dob);
  const c = careFor(a ? a.total : 0);
  const ul = (arr) => `<ul class="care">${arr.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
  $app.innerHTML = `
    ${profileTop(m, "care")}
    <div class="card"><div class="sub">এখন বয়স</div><div class="rec-big" style="font-size:1.5rem">${ageText(m.dob)}</div><span class="chip soft">${esc(c.title)}</span></div>
    <div class="card"><h3 class="sec">🍚 খাবার</h3>${ul(c.feeding)}</div>
    <div class="card"><h3 class="sec">💡 যত্ন ও পরামর্শ</h3>${ul(c.tips)}</div>
    <details class="old"><summary>অন্য বয়সের নির্দেশনা দেখুন</summary>
      ${CARE.filter((x) => x.key !== c.key).map((x) => `<div class="card"><h3 class="sec">${esc(x.title)}</h3>${ul(x.feeding)}</div>`).join("")}
    </details>
    <p class="note-text">খাবারের নির্দেশ WHO-র শিশুর খাবারের সাধারণ নির্দেশনা অনুযায়ী (ছয় মাস পর্যন্ত শুধু বুকের দুধ, তারপর বুকের দুধের সাথে ঘরের খাবার)। প্রতিটি শিশু আলাদা, তাই শিশুরোগ বিশেষজ্ঞ বা স্বাস্থ্যকর্মীর পরামর্শই আগে।</p>`;
}

// ---------- চিকিৎসা: ডাক্তার দেখানোর ইতিহাস ----------
// প্রেসক্রিপশনের ছবি ছোট করে (প্রায় ১০০–২০০ KB) সরাসরি Firestore-এ রাখা হয়
const MAX_IMG_BYTES = 200 * 1024;
const MAX_IMGS = 3;
function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let max = 1400, q = 0.72, out = "";
      for (let i = 0; i < 12; i++) {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * s);
        c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL("image/jpeg", q);
        if (out.length * 0.75 <= MAX_IMG_BYTES) break;
        if (q > 0.45) q -= 0.1; else max = Math.round(max * 0.8);
      }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("ছবি খোলা যায়নি")); };
    img.src = url;
  });
}
const kb = (dataUrl) => bn(Math.round((dataUrl.length * 0.75) / 1024));
const mapsLink = (q) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
const byDateDesc = (a, b) => String(b.date || "").localeCompare(String(a.date || "")) || (b.createdAt || 0) - (a.createdAt || 0);

async function viewVisits(id) {
  const m = await store.getMember(id);
  if (!m) return go("#members");
  const list = (await store.listVisits(id)).sort(byDateDesc);
  const today = todayISO();
  const upcoming = list.filter((v) => v.followUp && v.followUp >= today).sort((a, b) => a.followUp.localeCompare(b.followUp))[0];
  $app.innerHTML = `
    ${profileTop(m, "visits")}
    ${demoBanner()}
    ${upcoming ? `<div class="card" style="background:var(--peach-soft)"><div class="sub">পরের দেখানোর তারিখ</div>
      <div class="rec-val">${dateBn(upcoming.followUp)} · ${esc(upcoming.doctor || "ডাক্তার")}</div></div>` : ""}
    <button class="btn peach block add-btn" data-go="#addvisit-${esc(id)}">➕ ডাক্তার দেখানো যোগ করুন</button>
    ${list.length ? list.map((v) => `
      <button class="member visit" data-go="#visit-${esc(id)}.${esc(v.id)}">
        <div class="info">
          <div class="name">${esc(v.doctor || "ডাক্তারের নাম নেই")}</div>
          <div class="sub">${dateBn(v.date)}${v.place ? " · " + esc(v.place) : ""}</div>
          ${v.reason ? `<div class="sub">${esc(v.reason)}</div>` : ""}
        </div>
        <div class="vcol">
          ${visitTotal(v) ? `<span class="chip soft">৳ ${money(visitTotal(v))}</span>` : ""}
          ${(v.imageCount ?? (v.images || []).length) ? `<span class="chip soft">📎 ${bn(v.imageCount ?? v.images.length)}</span>` : ""}
        </div>
      </button>`).join("") : `<div class="card soon">এখনো কোনো ডাক্তার দেখানোর তথ্য নেই। প্রেসক্রিপশনের ছবি তুলে রাখলে পরে খুঁজে পাওয়া সহজ হয়।</div>`}
    <button class="link-btn" data-go="#costs">💰 খরচের হিসাব দেখুন →</button>
    <button class="link-btn" data-go="#doctors">🩺 ডাক্তার খুঁজুন ও আমাদের ডাক্তার →</button>`;
}

async function viewVisit(memberId, vid) {
  const m = await store.getMember(memberId);
  const v = m && (await store.getVisit(memberId, vid));
  if (!v) return go("#visits-" + memberId);
  let imgs = [];
  try { imgs = await store.getVisitImages(memberId, v); } catch (e) { console.error(e); }
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-go="#visits-${esc(memberId)}" aria-label="ফিরে যান">←</button>
      <h2>${esc(v.doctor || "ডাক্তার দেখানো")}</h2>
      <button class="icon-btn" data-go="#editvisit-${esc(memberId)}.${esc(v.id)}" aria-label="সম্পাদনা">✏️</button>
    </div>
    <div class="card">
      <div class="row"><span class="k">কার জন্য</span><span class="v">${esc(m.name)}</span></div>
      <div class="row"><span class="k">তারিখ</span><span class="v">${dateBn(v.date)}</span></div>
      <div class="row"><span class="k">কোথায়</span><span class="v">${esc(v.place) || "—"}</span></div>
      <div class="row"><span class="k">কী কারণে</span><span class="v">${esc(v.reason) || "—"}</span></div>
      <div class="row"><span class="k">পরের তারিখ</span><span class="v">${v.followUp ? dateBn(v.followUp) : "—"}</span></div>
      ${v.note ? `<div class="row"><span class="k">নোট</span><span class="v">${esc(v.note)}</span></div>` : ""}
    </div>
    ${visitTotal(v) ? `<div class="card"><h3 class="sec">💰 খরচ</h3>
      <div class="row"><span class="k">ডাক্তারের ভিজিট</span><span class="v">৳ ${money(visitFee(v))}</span></div>
      <div class="row"><span class="k">ওষুধ কেনা</span><span class="v">৳ ${money(visitMed(v))}</span></div>
      <div class="row"><span class="k">পরীক্ষা</span><span class="v">৳ ${money(visitTest(v))}</span></div>
      <div class="row"><span class="k"><b>মোট</b></span><span class="v"><b>৳ ${money(visitTotal(v))}</b></span></div></div>` : ""}
    ${(v.imageCount && !imgs.length ? `<div class="card soon">ছবি আনা যায়নি, ইন্টারনেট দেখে আবার চেষ্টা করুন।</div>` : "")}
    ${imgs.map((src, i) => `<div class="card"><div class="sub">প্রেসক্রিপশন/রিপোর্ট ${bn(i + 1)}</div><img class="rx" alt="প্রেসক্রিপশনের ছবি ${bn(i + 1)}" src="${esc(src)}"></div>`).join("")}
    ${v.doctor ? `<a class="btn ghost block" href="${mapsLink(v.doctor + " " + (v.place || ""))}" target="_blank" rel="noopener" style="margin-bottom:12px">📍 Google Maps-এ দেখুন</a>` : ""}
    <button class="btn danger block" data-act="del-visit" data-mem="${esc(memberId)}" data-id="${esc(v.id)}">এই তথ্য মুছুন</button>`;
}

async function viewVisitForm(memberId, vid) {
  const m = await store.getMember(memberId);
  if (!m) return go("#members");
  let ev = null, images = [], keep = false;
  if (vid) {
    ev = await store.getVisit(memberId, vid);
    if (!ev) return go("#visits-" + memberId);
    try { images = [...(await store.getVisitImages(memberId, ev))]; } catch (e) { console.error(e); }
    keep = !!ev.imageCount && !images.length; // ছবি আনা যায়নি: না ছুঁয়ে রাখব
  }
  let touched = false;
  let draft = ev ? null : store.newDraft(); // নতুন ভিজিটের কী ফর্ম খোলার সময় ঠিক হয়; ব্যর্থ হলে আবার চেষ্টায়ও একই (ডুপ্লিকেট নয়)
  const X = ev || {};
  const val = (k) => esc(X[k] == null || X[k] === 0 ? "" : X[k]);
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-act="back" aria-label="ফিরে যান">←</button>
      <h2>${ev ? "তথ্য ঠিক করুন" : "ডাক্তার দেখানো"}</h2>
    </div>
    <p class="note-text" style="margin-top:0">${esc(m.name)}-এর জন্য</p>
    <form id="vf">
      <div class="field"><label for="vd">ডাক্তারের নাম *</label><input type="text" id="vd" name="doctor" value="${val("doctor")}" required></div>
      <div class="field"><label for="vp">কোথায় <span class="hint">(হাসপাতাল/চেম্বার, এলাকা)</span></label><input type="text" id="vp" name="place" value="${val("place")}"></div>
      <div class="two">
        <div class="field"><label for="vdt">তারিখ</label><input type="date" id="vdt" name="date" value="${esc(X.date || todayISO())}" max="${todayISO()}"></div>
        <div class="field"><label for="vfu">পরের তারিখ <span class="hint">(ঐচ্ছিক)</span></label><input type="date" id="vfu" name="followUp" value="${val("followUp")}"></div>
      </div>
      <div class="field"><label for="vr">কী কারণে দেখালেন</label><input type="text" id="vr" name="reason" value="${val("reason")}"></div>
      <div class="field"><label for="vn">ডাক্তারের পরামর্শ/নোট</label><textarea id="vn" name="note">${val("note")}</textarea></div>
      <fieldset>
        <legend>খরচ (টাকা, ঐচ্ছিক)</legend>
        <div class="field"><label for="vfee">ডাক্তারের ভিজিট</label><input type="number" id="vfee" name="fee" value="${val("fee")}" inputmode="numeric" min="0" max="10000000" step="1"></div>
        <div class="field"><label for="vmed">ওষুধ কেনা হয়েছে (মোট টাকা)</label><input type="number" id="vmed" name="medCost" value="${val("medCost")}" inputmode="numeric" min="0" max="10000000" step="1"></div>
        <div class="field"><label for="vtest">পরীক্ষার খরচ</label><input type="number" id="vtest" name="testCost" value="${val("testCost")}" inputmode="numeric" min="0" max="10000000" step="1"></div>
        <div class="hint" id="vtot"></div>
      </fieldset>
      <div class="field"><label>প্রেসক্রিপশন বা রিপোর্টের ছবি <span class="hint">(সর্বোচ্চ ${bn(MAX_IMGS)}টি, ছোট করে সেভ হবে)</span></label>
        <label class="btn ghost block" style="margin:0">📷 ছবি তুলুন বা বেছে নিন<input type="file" id="vimg" accept="image/*" multiple hidden></label>
        <div id="vprev" class="prevs"></div>${keep ? `<div class="hint">আগের ছবি এখন আনা যায়নি, সেগুলো যেমন আছে তেমনই থাকবে। নতুন ছবি দিলে আগেরগুলো বদলে যাবে।</div>` : ""}</div>
      <div class="err" id="verr"></div>
      <button class="btn block" type="submit" id="vsave">${ev ? "বদলগুলো সেভ করুন" : "সেভ করুন"}</button>
    </form>`;
  const form = document.getElementById("vf");
  const prev = () => {
    document.getElementById("vprev").innerHTML = images.map((src, i) =>
      `<div class="prev"><img alt="নির্বাচিত ছবি ${bn(i + 1)}" src="${esc(src)}"><span>${kb(src)} KB</span><button type="button" class="icon-btn" data-act="rm-img" data-i="${i}" aria-label="সরান">✕</button></div>`).join("");
  };
  const totEl = document.getElementById("vtot");
  const updTot = () => {
    const g = (n) => Math.max(0, Math.round(Number(form.elements[n].value) || 0));
    const t = g("fee") + g("medCost") + g("testCost");
    totEl.textContent = t ? `মোট খরচ: ৳ ${money(t)}` : "";
  };
  for (const n of ["fee", "medCost", "testCost"]) form.elements[n].addEventListener("input", updTot);
  updTot(); prev();
  visitImgHook = { remove: (i) => { touched = true; images.splice(i, 1); prev(); } };
  document.getElementById("vimg").onchange = async (e) => {
    const err = document.getElementById("verr");
    err.textContent = "";
    touched = true;
    for (const f of [...e.target.files]) {
      if (images.length >= MAX_IMGS) { err.textContent = `সর্বোচ্চ ${bn(MAX_IMGS)}টি ছবি রাখা যায়।`; break; }
      try { images.push(await shrinkImage(f)); } catch (er) { err.textContent = "একটি ছবি নেওয়া যায়নি।"; }
    }
    e.target.value = "";
    prev();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const err = document.getElementById("verr");
    const doctor = String(f.get("doctor") || "").trim();
    if (!doctor) { err.textContent = "ডাক্তারের নাম দিতে হবে।"; return; }
    const cost = (k) => { const x = Math.round(Number(f.get(k))); return Number.isFinite(x) && x > 0 ? x : 0; };
    for (const k of ["fee", "medCost", "testCost"]) if (Number(f.get(k)) < 0 || Number(f.get(k)) > 1e7) { err.textContent = "খরচের সংখ্যা ঠিক নয়।"; return; }
    const v = {
      fee: cost("fee"), medCost: cost("medCost"), testCost: cost("testCost"),
      doctor, place: String(f.get("place") || "").trim(), date: f.get("date") || todayISO(),
      followUp: f.get("followUp") || "", reason: String(f.get("reason") || "").trim(),
      note: String(f.get("note") || "").trim(), images,
    };
    const btn = document.getElementById("vsave");
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      if (ev && keep && !touched) delete v.images;
      // আকার যাচাই কোনো লেখা শুরুর আগেই; সীমা ছাড়ালে এখানেই থামে
      const plan = ev ? store.planVisit(memberId, vid, v, { create: false }) : store.planVisit(memberId, draft.id, v, { create: true, createdAt: draft.createdAt });
      const res = await saveWith("ভিজিট", () => store.writeVisit(memberId, plan), { path: `members/${memberId}/visits/${ev ? vid : draft.id}`, bytes: plan.totalBytes });
      if (!ev) draft = store.newDraft(); // সফল বা pending হলে এই ফর্মের আর কোনো সেভ নতুন ভিজিট (দ্রুত দুইবার চাপা আটকায় বাটনের লক)
      toast(savedText(res.state, ev ? "ঠিক করা হয়েছে ✔" : "সেভ হয়েছে ✔"));
      go(ev ? "#visit-" + memberId + "." + vid : "#visits-" + memberId);
    } catch (er) {
      console.error(er);
      btn.disabled = false;
      err.textContent = submitErrorText(er, "সেভ করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন। ছবি বেশি থাকলে কম ছবি দিয়ে দেখুন।");
    }
  };
}
let visitImgHook = null;

// ---------- খরচের হিসাব ----------
let costFilter = { period: "all", member: "all" };
async function viewCosts() {
  const members = (await store.listMembers()).filter((m) => !m.archived && !m.deleting);
  const all = [];
  for (const m of members) {
    let vs = [];
    try { vs = await store.listVisits(m.id); } catch (e) { console.error(e); }
    for (const v of vs) all.push({ member: m, visit: v });
  }
  const today = todayISO();
  if (costFilter.member !== "all" && !members.some((m) => m.id === costFilter.member)) costFilter.member = "all";
  const rows = all.filter((r) => (costFilter.member === "all" || r.member.id === costFilter.member) && inPeriod(r.visit.date || "", costFilter.period, today));
  const S = summarize(rows);
  const list = (items) => items.length
    ? items.map((e) => `<div class="row"><span class="k">${esc(e.label)} <span class="hint">(${bn(e.n)} বার)</span></span><span class="v">৳ ${money(e.total)}</span></div>`).join("")
    : `<div class="sub">কিছু নেই</div>`;
  const sorted = [...rows].sort(byDateDesc);
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-act="back" aria-label="ফিরে যান">←</button>
      <h2>খরচের হিসাব</h2>
    </div>
    ${demoBanner()}
    <div class="two">
      <div class="field"><label for="cperiod">সময়</label>
        <select id="cperiod">${Object.entries(PERIODS).map(([k, v]) => `<option value="${k}" ${costFilter.period === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div class="field"><label for="cmember">কার জন্য</label>
        <select id="cmember"><option value="all">সবাই</option>${members.map((m) => `<option value="${esc(m.id)}" ${costFilter.member === m.id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></div>
    </div>
    <div class="card" style="background:var(--peach-soft)">
      <div class="sub">মোট খরচ · ${bn(S.count)}বার ডাক্তার দেখানো</div>
      <div class="rec-big">৳ ${money(S.total)}</div>
    </div>
    <div class="grid2" style="margin-bottom:14px">
      <div class="stat"><div class="lbl">ডাক্তারের ভিজিট</div><div class="val">৳ ${money(S.fee)}</div></div>
      <div class="stat"><div class="lbl">ওষুধ কেনা</div><div class="val">৳ ${money(S.med)}</div></div>
      <div class="stat"><div class="lbl">পরীক্ষা</div><div class="val">৳ ${money(S.test)}</div></div>
    </div>
    ${S.count ? `
    <h3 class="sec">কার জন্য কত</h3><div class="card">${list(S.members)}</div>
    <h3 class="sec">কোন ডাক্তারে কত</h3><div class="card">${list(S.doctors)}</div>
    <h3 class="sec">মাস অনুযায়ী</h3><div class="card">${list(S.months.map((e) => ({ ...e, label: e.key === "—" ? e.label : `${MONTHS[Number(e.key.slice(5, 7)) - 1]} ${bn(e.key.slice(0, 4))}` })))}</div>
    <h3 class="sec">সব ভিজিট</h3>
    <div class="card">${sorted.map(({ member, visit: v }) => `<button class="member visit" style="box-shadow:none;margin:0;border:0;border-bottom:1px solid var(--line);border-radius:0" data-go="#visit-${esc(member.id)}.${esc(v.id)}">
        <div class="info"><div class="name">${esc(v.doctor || "ডাক্তারের নাম নেই")}</div><div class="sub">${dateBn(v.date)} · ${esc(member.name)}</div></div>
        <span class="chip soft">৳ ${money(visitTotal(v))}</span></button>`).join("")}</div>`
    : `<div class="card soon">এই সময়ে কোনো ডাক্তার দেখানোর তথ্য নেই। “চিকিৎসা” ট্যাবে ডাক্তার দেখানো যোগ করার সময় ভিজিট ও ওষুধের খরচ লিখুন।</div>`}
    <p class="note-text">যেসব ভিজিটে খরচ লেখা নেই, সেগুলো ০ টাকা ধরা হয়েছে।</p>`;
  document.getElementById("cperiod").onchange = (e) => { costFilter.period = e.target.value; render(); };
  document.getElementById("cmember").onchange = (e) => { costFilter.member = e.target.value; render(); };
}

// ---------- ডাক্তার খোঁজা ও আমাদের ডাক্তার ----------
let docSuggest = [];
const DOC_HIDE_KEY = "sn_docsep_v1";
function docHidden() { try { return JSON.parse(localStorage.getItem(DOC_HIDE_KEY) || "[]"); } catch (e) { return []; } }
function docHide(norm) { try { localStorage.setItem(DOC_HIDE_KEY, JSON.stringify([...docHidden(), norm])); } catch (e) {} }
const SPECIALTIES = ["মেডিসিন", "ডায়াবেটিস ও হরমোন", "হৃদরোগ", "শিশু", "গাইনি", "চোখ", "নাক-কান-গলা", "হাড় ও জোড়া", "চর্ম", "দাঁত", "স্নায়ু (নিউরো)", "কিডনি"];
async function viewDoctors() {
  const members = (await store.listMembers()).filter((m) => !m.archived && !m.deleting);
  const docs = new Map();
  for (const m of members) {
    let vs = [];
    try { vs = await store.listVisits(m.id); } catch (e) {}
    for (const v of vs) {
      if (!v.doctor) continue;
      const key = (v.doctor.trim() + "|" + (v.place || "").trim()).toLowerCase();
      const d = docs.get(key) || { doctor: v.doctor.trim(), place: (v.place || "").trim(), n: 0, last: "", who: new Set() };
      d.n++; d.who.add(m.name); if ((v.date || "") > d.last) d.last = v.date || "";
      docs.set(key, d);
    }
  }
  const mine = [...docs.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last));
  const allNames = [];
  for (const d of docs.values()) for (let i = 0; i < d.n; i++) allNames.push(d.doctor);
  const hidden = docHidden();
  docSuggest = similarGroups(allNames).filter((g) => !hidden.includes(g.norm));
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-act="back" aria-label="ফিরে যান">←</button>
      <h2>ডাক্তার</h2>
    </div>
    ${docSuggest.map((g, gi) => `<div class="card" style="background:var(--amber-soft)">
      <div class="med-name">একই ডাক্তার হতে পারে?</div>
      <div class="sub">এই নামগুলো প্রায় একই। একই ডাক্তার হলে একটি নাম বেছে নিন, সব ভিজিটে সেই নাম বসে যাবে।</div>
      ${g.variants.map((x, vi) => `<button class="btn ghost block" style="margin-top:8px" data-act="merge-doc" data-g="${gi}" data-v="${vi}">“${esc(x.name)}” নামে এক করুন (${bn(x.n)} বার)</button>`).join("")}
      <button class="link-btn" data-act="split-doc" data-g="${gi}">না, এরা আলাদা ডাক্তার</button>
    </div>`).join("")}
    <h3 class="sec">আমাদের ডাক্তার</h3>
    ${mine.length ? mine.map((d) => `<div class="card">
        <div class="med-name">${esc(d.doctor)}</div>
        ${d.place ? `<div class="sub">${esc(d.place)}</div>` : ""}
        <div class="sub">${bn(d.n)} বার দেখিয়েছেন · শেষ ${dateBn(d.last)} · ${[...d.who].map(esc).join(", ")}</div>
        <a class="link-btn" href="${mapsLink(d.doctor + " " + d.place)}" target="_blank" rel="noopener">📍 Google Maps-এ দেখুন</a>
      </div>`).join("") : `<div class="card soon">কোনো সদস্যের “চিকিৎসা” ট্যাবে ডাক্তার দেখানো যোগ করলে তাঁরা এখানে জমা হবে।</div>`}
    <h3 class="sec">নতুন ডাক্তার খুঁজুন</h3>
    <div class="card">
      <div class="field"><label for="dsp">কোন বিভাগের ডাক্তার</label>
        <select id="dsp"><option value="">যেকোনো</option>${SPECIALTIES.map((x) => `<option>${esc(x)}</option>`).join("")}</select></div>
      <div class="field"><label for="dar">এলাকা বা শহর</label><input type="text" id="dar" placeholder="যেমন মিরপুর, ঢাকা"></div>
      <a class="btn block" id="dgo" href="${mapsLink("ডাক্তার")}" target="_blank" rel="noopener">📍 Google Maps-এ খুঁজুন</a>
      <p class="note-text">Google Maps আলাদা ট্যাবে খুলবে। রেটিং ও রিভিউ দেখে এবং ফোন করে সময় জেনে নিন। এখানকার কোনো ডাক্তারকে আমরা সুপারিশ করছি না।</p>
    </div>`;
  const upd = () => {
    const q = `${document.getElementById("dsp").value || ""} ডাক্তার ${document.getElementById("dar").value || ""}`.replace(/\s+/g, " ").trim();
    document.getElementById("dgo").href = mapsLink(q);
  };
  document.getElementById("dsp").onchange = upd;
  document.getElementById("dar").oninput = upd;
}

function downloadIcs(name, text) {
  const blob = new Blob([text], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---------- ফর্ম (যোগ / সম্পাদনা) ----------
function viewForm(m) {
  const editing = !!m;
  const draft = editing ? null : store.newDraft(); // নতুন সদস্য: স্থির আইডি, ফর্ম খোলার সময় একবার
  m = m || { name: "", dob: "", gender: "", bloodGroup: "", weightKg: "", bp: "unknown", diabetes: "unknown", allergies: "", pastIllness: "", photo: "", lastBP: null, lastSugar: null };
  let photo = m.photo || "";
  const nowY = new Date().getFullYear();
  const dobP = (() => { const p = String(m.dob || "").split("-").map(Number); return p.length === 3 && p[0] ? { y: p[0], m: p[1], d: p[2] } : {}; })();
  const opt = (v, cur, label) => `<option value="${esc(v)}" ${cur === v ? "selected" : ""}>${esc(label ?? v)}</option>`;
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-act="back" aria-label="ফিরে যান">←</button>
      <h2>${editing ? "তথ্য বদলান" : "নতুন সদস্য"}</h2>
    </div>
    <form id="mf">
      <div class="card photo-pick">
        <div id="pv">${avatar({ name: m.name || "?", photo })}</div>
        <label class="btn ghost" style="margin:0">ছবি বেছে নিন<input type="file" id="pf" accept="image/*"></label>
      </div>

      <div class="field"><label for="m-name">নাম *</label><input type="text" id="m-name" name="name" value="${esc(m.name)}" required></div>
      <div class="field"><label>জন্মতারিখ * <span class="hint">(দিন, মাস, বছর আলাদা করে বেছে নিন)</span></label>
        <div class="dob3">
          <select id="dd" aria-label="দিন"><option value="">দিন</option>${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${dobP.d === i + 1 ? "selected" : ""}>${bn(i + 1)}</option>`).join("")}</select>
          <select id="dm" aria-label="মাস"><option value="">মাস</option>${MONTHS.map((n, i) => `<option value="${i + 1}" ${dobP.m === i + 1 ? "selected" : ""}>${n}</option>`).join("")}</select>
          <select id="dy" aria-label="বছর"><option value="">বছর</option>${Array.from({ length: 111 }, (_, i) => nowY - i).map((y) => `<option value="${y}" ${dobP.y === y ? "selected" : ""}>${bn(y)}</option>`).join("")}</select>
        </div>
        <input type="hidden" name="dob" value="${esc(m.dob)}">
        <div class="hint" id="agehint" style="margin-top:6px"></div>
      </div>
      <div class="field"><label for="m-gender">লিঙ্গ</label>
        <select id="m-gender" name="gender">${opt("", m.gender || "", "বেছে নিন")}${opt("পুরুষ", m.gender)}${opt("নারী", m.gender)}</select></div>
      <div class="two">
        <div class="field"><label for="m-bloodGroup">রক্তের গ্রুপ</label>
          <select id="m-bloodGroup" name="bloodGroup">${opt("unknown", m.bloodGroup || "unknown", "জানা নেই")}${BLOODS.map((b) => opt(b, m.bloodGroup)).join("")}</select></div>
        <div class="field"><label for="m-weightKg">ওজন (কেজি)</label><input type="number" id="m-weightKg" name="weightKg" step="0.1" min="0" max="300" inputmode="decimal" value="${esc(m.weightKg)}"></div>
      </div>

      <fieldset id="adult">
        <legend>রক্তচাপ ও ডায়াবেটিস</legend>
        <div class="field"><label for="m-bp">রক্তচাপের অবস্থা <span class="hint">(ডাক্তারের মতে)</span></label>
          <select id="m-bp" name="bp">${Object.entries(BP_LABEL).map(([k, v]) => opt(k, m.bp || "unknown", v)).join("")}</select></div>
        <div class="three">
          <div class="field"><label for="m-sys">উপরের</label><input type="number" id="m-sys" name="sys" inputmode="numeric" min="0" max="300" value="${esc(m.lastBP?.sys ?? "")}"></div>
          <div class="field"><label for="m-dia">নিচের</label><input type="number" id="m-dia" name="dia" inputmode="numeric" min="0" max="200" value="${esc(m.lastBP?.dia ?? "")}"></div>
          <div class="field"><label for="m-bpdate">মাপের তারিখ</label><input type="date" id="m-bpdate" name="bpdate" value="${esc(m.lastBP?.date ?? "")}"></div>
        </div>
        <div class="field"><label for="m-diabetes">ডায়াবেটিস</label>
          <select id="m-diabetes" name="diabetes">${Object.entries(DIA_LABEL).map(([k, v]) => opt(k, m.diabetes || "unknown", v)).join("")}</select></div>
        <div class="two">
          <div class="field"><label for="m-sugar">শেষ সুগার <span class="hint">(${UNIT_LABEL[m.lastSugar?.unit || "mmol"]})</span></label><input type="number" id="m-sugar" name="sugar" step="0.1" min="0" max="${m.lastSugar?.unit === "mgdl" ? 1000 : 60}" inputmode="decimal" value="${esc(m.lastSugar?.value ?? "")}"></div>
          <div class="field"><label for="m-sugardate">মাপের তারিখ</label><input type="date" id="m-sugardate" name="sugardate" value="${esc(m.lastSugar?.date ?? "")}"></div>
        </div>
      </fieldset>

      <div class="field"><label for="m-allergies">অ্যালার্জি <span class="hint">(ওষুধ বা খাবার)</span></label><input type="text" id="m-allergies" name="allergies" value="${esc(m.allergies)}"></div>
      <div class="field"><label for="m-pastIllness">আগের অসুখ বা অপারেশন</label><textarea id="m-pastIllness" name="pastIllness">${esc(m.pastIllness)}</textarea></div>

      <div class="err" id="ferr"></div>
      <button class="btn block" type="submit" id="mfsave">সেভ করুন</button>
    </form>`;

  const form = document.getElementById("mf");
  // শিশুর ক্ষেত্রে রক্তচাপ/ডায়াবেটিসের অংশ লুকানো
  const syncAdult = () => {
    const dob = form.elements.dob.value;
    document.getElementById("adult").classList.toggle("hidden", !!dob && isChild(dob));
  };
  const dobEl = form.elements.dob;
  const readDob = () => {
    const d = Number(document.getElementById("dd").value), mo = Number(document.getElementById("dm").value), y = Number(document.getElementById("dy").value);
    let v = "";
    if (d && mo && y) {
      const t = new Date(y, mo - 1, d);
      if (t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d && t <= new Date()) {
        v = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      }
    }
    dobEl.value = v;
    const hint = document.getElementById("agehint");
    hint.textContent = v ? `বয়স: ${ageText(v)}` : (d && mo && y ? "এই তারিখটি ঠিক নয়, আবার দেখুন।" : "");
    syncAdult();
  };
  for (const k of ["dd", "dm", "dy"]) document.getElementById(k).onchange = readDob;
  if (m.dob) document.getElementById("agehint").textContent = `বয়স: ${ageText(m.dob)}`;
  syncAdult();

  form.elements.name.addEventListener("input", () => {
    document.getElementById("pv").innerHTML = avatar({ name: form.elements.name.value || "?", photo });
  });
  document.getElementById("pf").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const cropped = await cropPhoto(f);
      if (cropped) {
        photo = cropped;
        document.getElementById("pv").innerHTML = avatar({ name: form.elements.name.value || "?", photo });
      }
    } catch (err) { toast("ছবি নেওয়া যায়নি"); }
    e.target.value = "";
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const num = (k) => (f.get(k) === "" ? null : Number(f.get(k)));
    const data = {
      id: editing ? m.id : undefined,
      name: String(f.get("name")).trim(),
      dob: f.get("dob"),
      gender: f.get("gender"),
      bloodGroup: f.get("bloodGroup"),
      weightKg: num("weightKg"),
      bp: f.get("bp"),
      diabetes: f.get("diabetes"),
      lastBP: num("sys") && num("dia") ? { sys: num("sys"), dia: num("dia"), date: f.get("bpdate") || "" } : null,
      lastSugar: num("sugar") ? { value: num("sugar"), unit: m.lastSugar?.unit || "mmol", date: f.get("sugardate") || "" } : null,
      allergies: String(f.get("allergies")).trim(),
      pastIllness: String(f.get("pastIllness")).trim(),
      photo,
    };
    if (!data.name || !data.dob) { document.getElementById("ferr").textContent = "নাম ও জন্মতারিখ দিতে হবে।"; return; }
    const btn = document.getElementById("mfsave");
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      let newId = editing ? m.id : null;
      const res = await saveWith("সদস্যের তথ্য", async () => { if (editing) await store.saveMember(data); else newId = await store.createMember(draft, data); },
        { path: `members/${editing ? m.id : draft.id}`, payload: data });
      toast(savedText(res.state));
      go(`#member-${editing ? m.id : (newId || draft.id)}`);
    } catch (err) {
      console.error(err);
      btn.disabled = false;
      document.getElementById("ferr").textContent = submitErrorText(err);
    }
  };
}

// ---------- ক্লিক হ্যান্ডলার ----------
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-go],[data-act]");
  if (!t) return;
  if (t.dataset.go) return go(t.dataset.go);
  const act = t.dataset.act;
  if (act === "back") return history.length > 1 ? history.back() : go("#members");
  if (act === "soon") return toast("এটি পরের ধাপে আসছে");
  if (act === "toggle-archived") { showArchived = !showArchived; return render(); }
  if (act === "logout") { try { await logoutFlow.request(); } catch (er) { console.error(er); toast("লগআউট করা যায়নি"); } return; }
  if (act === "logout-stay") { logoutFlow.stay(); return; }
  if (act === "logout-force") { try { await logoutFlow.force(); } catch (er) { console.error(er); toast("লগআউট করা যায়নি"); } return; }
  if (act === "carry-dismiss") { if (carryKind !== "wipefail") { marker.releaseCarried(); marker.sync(feedback.snapshot()); } carryKind = null; renderSync(); return; }
  if (act === "clear-demo") {
    if (confirm("নমুনা তথ্য মুছে ফেলবেন? এরপর নিজেদের সদস্য যোগ করতে পারবেন।")) { store.clearDemo(); render(); }
    return;
  }
  if (act === "archive") {
    if (confirm("এই সদস্যকে আর্কাইভ করবেন? তথ্য মুছবে না, পরে ফিরিয়ে আনা যাবে।")) {
      try {
        const res = await saveWith("আর্কাইভ", () => store.setArchived(t.dataset.id, true), { path: `members/${t.dataset.id}:archived` });
        toast(res.state === "synced" ? "আর্কাইভ হয়েছে" : PENDING_MSG); go("#members");
      } catch (er) { console.error(er); toast(submitErrorText(er, "সেভ করা যায়নি")); }
    }
    return;
  }
  if (act === "ics-one" || act === "ics-all") {
    const mm = await store.getMember(t.dataset.mem);
    const meds = await store.listMedicines(t.dataset.mem);
    const list = act === "ics-one" ? meds.filter((x) => x.id === t.dataset.id) : meds;
    const { text, events } = buildIcs({ memberName: mm ? mm.name : "", medicines: list });
    if (!events) return toast("রিমাইন্ডার বানানোর মতো চলমান ওষুধ নেই");
    downloadIcs("oshudh-reminder.ics", text);
    return toast("ফাইল নামছে। খুলে ক্যালেন্ডারে যোগ করুন");
  }
  if (act === "stop-med") {
    if (confirm("এই ওষুধ বন্ধ করবেন? তথ্য মুছবে না, পরে আবার শুরু করা যাবে।")) {
      await store.setMedicineActive(t.dataset.mem, t.dataset.id, false); toast("বন্ধ করা হয়েছে"); render();
    }
    return;
  }
  if (act === "start-med") {
    await store.saveMedicine(t.dataset.mem, { id: t.dataset.id, active: true, startDate: todayISO() });
    toast("আবার শুরু হয়েছে"); render();
    return;
  }
  if (act === "del-rec") {
    if (confirm("এই মাপটি মুছে ফেলবেন?")) {
      await store.deleteReading(t.dataset.mem, t.dataset.id);
      await syncLatest(t.dataset.mem, t.dataset.type);
      toast("মুছে ফেলা হয়েছে"); render();
    }
    return;
  }
  if (act === "anc-toggle") {
    const mm = await store.getMember(t.dataset.mem);
    if (!mm || !mm.pregnancy) return render();
    const want = !((mm.pregnancy.done || []).includes(t.dataset.id));
    try {
      const res = await saveWith("গর্ভাবস্থার সাক্ষাৎ", () => store.togglePregnancyDone(mm.id, t.dataset.id, want), { path: `members/${mm.id}:preg:${t.dataset.id}` });
      if (res.state !== "synced") toast(PENDING_MSG);
    } catch (er) { console.error(er); toast(submitErrorText(er, "সেভ করা যায়নি")); }
    return render();
  }
  if (act === "ptest") {
    const mem = await store.getMember(t.dataset.mem);
    if (!mem) return;
    const st = t.dataset.st;
    if (!["positive", "negative", "untested"].includes(st) || t.disabled) return;
    t.disabled = true;
    try {
      await store.saveMember({ id: mem.id, periodSettings: { ...(mem.periodSettings || {}), test: { for: t.dataset.for, status: st, at: todayISO() } } });
      toast("লেখা হয়েছে ✔");
    } catch (er) { console.error(er); toast("সেভ করা যায়নি"); }
    go("#period-" + mem.id);
    return;
  }
  if (act === "del-period") {
    if (confirm("এই মাসিকের রেকর্ডটি মুছবেন? এটি ফেরানো যাবে না।")) {
      try { await store.deletePeriod(t.dataset.mem, t.dataset.start); toast("মোছা হয়েছে"); }
      catch (er) { console.error(er); toast("মোছা যায়নি"); }
      go("#period-" + t.dataset.mem);
    }
    return;
  }
  if (act === "preg-end") {
    if (t.disabled) return;
    if (confirm("গর্ভাবস্থা শেষ করে তথ্য ইতিহাসে সরিয়ে রাখবেন? কিছু মুছবে না, কিন্তু পাতায় আর দেখা যাবে না।")) {
      t.disabled = true;
      try {
        await store.endPregnancy(t.dataset.mem, todayISO());
        toast("গর্ভাবস্থা শেষ করা হয়েছে, তথ্য ইতিহাসে রাখা আছে"); go("#member-" + t.dataset.mem);
      } catch (er) { console.error(er); t.disabled = false; toast(er.userMsg ? er.message : "সেভ করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।"); }
    }
    return;
  }
  if (act === "undo-vax") {
    if (confirm("এই টিকার “দেওয়া হয়েছে” তথ্য মুছবেন?")) {
      const cur = (await store.listVaccines(t.dataset.mem)).find((x) => x.id === t.dataset.id);
      if (cur && cur.custom) await store.setVaccine(t.dataset.mem, t.dataset.id, { date: "" });
      else await store.deleteVaccine(t.dataset.mem, t.dataset.id);
      toast("মুছে ফেলা হয়েছে"); render();
    }
    return;
  }
  if (act === "vax-all") {
    if (confirm("টিকা-কার্ডে সময় পেরোনো সব টিকা দেওয়া আছে বলে চিহ্নিত হবে (তারিখ আনুমানিক)। ঠিক আছে?")) {
      const mm = await store.getMember(t.dataset.mem);
      const rows = buildVaxList(mm.dob, await store.listVaccines(t.dataset.mem), todayISO());
      try {
        const res = await saveWith("টিকা (সব)", async () => { for (const x of rows.filter((r) => r.status === "overdue" && !r.custom)) await store.setVaccine(t.dataset.mem, x.key, { date: x.due, approx: true }); });
        toast(res.state === "synced" ? "চিহ্নিত হয়েছে" : PENDING_MSG); render();
      } catch (er) { console.error(er); toast(submitErrorText(er, "সেভ করা যায়নি")); }
    }
    return;
  }
  if (act === "rm-img") { if (visitImgHook) visitImgHook.remove(Number(t.dataset.i)); return; }
  if (act === "split-doc") {
    const g = docSuggest[Number(t.dataset.g)];
    if (g) { docHide(g.norm); render(); }
    return;
  }
  if (act === "merge-doc") {
    const g = docSuggest[Number(t.dataset.g)];
    const target = g && g.variants[Number(t.dataset.v)];
    if (!target) return;
    if (!confirm(`“${target.name}” নামে সব ভিজিট এক করবেন? অন্য নামগুলো এই নামে বদলে যাবে।`)) return;
    t.disabled = true;
    try {
      let n = 0;
      for (const m of await store.listMembers()) {
        for (const v of await store.listVisits(m.id)) {
          if (v.doctor && normName(v.doctor) === g.norm && v.doctor.trim() !== target.name) {
            await store.updateVisit(m.id, v.id, { doctor: target.name }); n++;
          }
        }
      }
      toast(`${bn(n)}টি ভিজিটে নাম এক করা হয়েছে ✔`);
    } catch (er) { console.error(er); toast("সব বদলানো যায়নি, আবার চেষ্টা করুন"); }
    render();
    return;
  }
  if (act === "del-visit") {
    if (confirm("এই তথ্য ও ছবি মুছে ফেলবেন? আর ফেরানো যাবে না।")) {
      await store.deleteVisit(t.dataset.mem, t.dataset.id); toast("মুছে ফেলা হয়েছে"); go("#visits-" + t.dataset.mem);
    }
    return;
  }
  if (act === "del-member") {
    const mm = await store.getMember(t.dataset.id);
    if (!mm || !mm.archived) return;
    if (!confirm(`“${mm.name}” এবং তাঁর ওষুধ, রিডিং, ডাক্তার দেখানো, টিকা, মাসিক ও গর্ভাবস্থার সব তথ্য চিরতরে মুছে যাবে। ফেরানো যাবে না। এগোবেন?`)) return;
    const typed = prompt(`নিশ্চিত করতে সদস্যের নামটি হুবহু লিখুন:\n${mm.name}`);
    if (typed == null) return;
    if (typed.trim() !== String(mm.name).trim()) { toast("নাম মেলেনি, কিছু মোছা হয়নি"); return; }
    if (t.dataset.busy) return;
    t.dataset.busy = "1";
    try { await store.deleteMemberForever(t.dataset.id, mm.name); toast("মুছে ফেলা হয়েছে"); showArchived = false; go("#members"); }
    catch (e) {
      console.error(e);
      const c = e && e.code;
      toast(c === "offline" || c === "timeout" ? "ইন্টারনেট সমস্যা, মোছা শেষ হয়নি। সংযোগ ঠিক হলে আবার চেষ্টা করুন"
        : c === "incomplete" ? "সব তথ্য মোছা যায়নি। সদস্য আর্কাইভে আছে, আবার চেষ্টা করুন"
        : c === "unconfirmed" ? "মোছা সার্ভার নিশ্চিত করেনি। একটু পরে তালিকা দেখুন, দরকারে আবার চেষ্টা করুন"
        : c === "busy" ? "মোছা এখনো চলছে, একটু অপেক্ষা করুন"
        : c === "name-mismatch" || c === "not-archived" ? "সদস্যের তথ্য বদলে গেছে, কিছু মোছা হয়নি। পাতা নতুন করে খুলুন"
        : "মোছা যায়নি, আবার চেষ্টা করুন");
    } finally { delete t.dataset.busy; }
    return;
  }
  if (act === "unarchive") {
    const um = await store.getMember(t.dataset.id);
    if (um && um.deleting) { toast("এই সদস্যের মোছা চলছে, ফেরানো যাবে না"); return; }
    try {
      const res = await saveWith("আর্কাইভ থেকে ফেরানো", () => store.setArchived(t.dataset.id, false), { path: `members/${t.dataset.id}:archived` });
      toast(res.state === "synced" ? "ফিরিয়ে আনা হয়েছে" : PENDING_MSG); showArchived = false; go("#members");
    } catch (er) { console.error(er); toast(submitErrorText(er, "সেভ করা যায়নি")); }
    return;
  }
  if (act === "sync-retry") {
    try { const res = await feedback.retry(Number(t.dataset.id)); toast(savedText(res.state, "সিঙ্ক হয়েছে ✔")); render(); }
    catch (er) { console.error(er); toast(submitErrorText(er, "আবার চেষ্টা ব্যর্থ হয়েছে")); }
    return;
  }
  if (act === "sync-discard") { feedback.discard(Number(t.dataset.id)); return; }
});

// ---------- চালু ----------
if ("serviceWorker" in navigator && location.protocol.startsWith("http") && store.isConfigured) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
store.init((s) => {
  session = { ...session, ...s, ready: true };
  if (s.user === null && !s.demo) location.hash = "";
  render();
  if ((s.demo || s.user) && !startupChecked) { startupChecked = true; runStartupCheck().catch((e) => console.error(e)); }
}).catch((e) => {
  console.error(e);
  $app.innerHTML = `<div class="card"><p class="err">অ্যাপ চালু করা যায়নি। firebase-config.js ঠিক আছে কিনা দেখুন।</p></div>`;
});
render();
