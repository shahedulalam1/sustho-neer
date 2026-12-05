import * as store from "./store.js";
import { SLOTS, MEALS, timeText, remainingDays, todayISO, buildIcs } from "./reminders.js";
import { eddFromLmp, lmpFromEdd, progress, ancRows, DANGER, DANGER_NOTE, BASICS } from "./pregnancy.js";
import { visitTotal, visitFee, visitMed, visitTest, PERIODS, inPeriod, money, summarize, normName, similarGroups } from "./costs.js";
import { SCHEDULE, WHEN_ORDER, buildVaxList, nextVax, careFor, CARE } from "./childcare.js";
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
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const months = MONTHS;
  return `${bn(d.getDate())} ${months[d.getMonth()]} ${bn(d.getFullYear())}`;
}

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
  const inner = m.photo ? `<img alt="" src="${esc(m.photo)}">` : esc((m.name || "?").trim().charAt(0));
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

// ---------- রাউটার ----------
const go = (h) => { location.hash = h; };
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
  updateNav(page, authed && !["add", "edit", "addmed", "editmed", "addrec", "addvisit", "editvisit", "givevax", "addvax", "editpreg"].includes(page));
  if (!authed) return viewLogin();
  try {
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
  try { members = (await store.listMembers()).filter((m) => !m.archived); } catch (e) {}
  const faces = members.slice(0, 5).map((m) => avatar(m)).join("");
  $app.innerHTML = `
    <div class="welcome">
      <div class="today" aria-label="আজকের তারিখ">📅 ${todayText()}</div>
      <img class="logo" src="icon-192.png" alt="">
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
