import * as store from "./store.js";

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

function dateBn(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const months = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
  return `${bn(d.getDate())} ${months[d.getMonth()]} ${bn(d.getFullYear())}`;
}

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

async function render() {
  if (!session.ready) { $app.innerHTML = `<div class="loading">লোড হচ্ছে…</div>`; return; }
  const h = location.hash.slice(1);
  const i = h.indexOf("-");
  const page = i < 0 ? h : h.slice(0, i);
  const id = i < 0 ? "" : h.slice(i + 1);
  if (!session.demo && !session.user) return viewLogin();
  try {
    if (!page) return viewWelcome();
    if (page === "members") return await viewMembers();
    if (page === "member") return await viewProfile(id);
    if (page === "add") return viewForm(null);
    if (page === "edit") return viewForm(await store.getMember(id));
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
      <img class="logo" src="icon.svg" alt="">
      <h1>সুস্থ নীড়</h1>
      <p>শুধু পরিবারের জন্য। লগইন করুন।</p>
      <form id="login" class="card" style="width:100%;text-align:left">
        <div class="field"><label>ইমেইল</label><input type="email" name="email" required autocomplete="username"></div>
        <div class="field"><label>পাসওয়ার্ড</label><input type="password" name="pw" required autocomplete="current-password"></div>
        <div class="err" id="lerr">${""}</div>
        <button class="btn block" type="submit">প্রবেশ করুন</button>
      </form>
    </div>`;
  document.getElementById("login").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try { await store.login(f.get("email"), f.get("pw")); }
    catch (err) { document.getElementById("lerr").textContent = "ইমেইল বা পাসওয়ার্ড ঠিক নয়।"; }
  };
}

// ---------- ওয়েলকাম ----------
async function viewWelcome() {
  let members = [];
  try { members = (await store.listMembers()).filter((m) => !m.archived); } catch (e) {}
  const faces = members.slice(0, 5).map((m) => avatar(m)).join("");
  $app.innerHTML = `
    <div class="welcome">
      <img class="logo" src="icon.svg" alt="">
      <h1>সুস্থ নীড়-এ স্বাগতম</h1>
      <p>পরিবারের সবার সুস্থতার তথ্য, এক জায়গায়, যত্নে।</p>
      ${faces ? `<div class="avatars">${faces}</div>` : ""}
      <button class="btn big" data-go="#members">প্রবেশ করুন →</button>
      ${session.demo ? `<div class="banner" style="max-width:22rem">ডেমো মোড: নমুনা তথ্য দেখানো হচ্ছে</div>` : ""}
      ${!session.demo ? `<button class="link-btn" data-act="logout">লগ আউট</button>` : ""}
    </div>`;
}

// ---------- সদস্য তালিকা ----------
let showArchived = false;
async function viewMembers() {
  const all = await store.listMembers();
  const list = all.filter((m) => !!m.archived === showArchived)
    .sort((a, b) => (new Date(a.dob) - new Date(b.dob)));
  const archivedCount = all.filter((m) => m.archived).length;
  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-go="#" aria-label="ফিরে যান">←</button>
      <h2>${showArchived ? "আর্কাইভ করা সদস্য" : "পরিবারের সদস্য"}</h2>
    </div>
    ${demoBanner()}
    ${all.length > 6 ? `<input class="search" id="q" type="search" placeholder="নাম দিয়ে খুঁজুন">` : ""}
    <div id="list">${list.map(memberCard).join("") || `<div class="soon">কেউ নেই</div>`}</div>
    ${showArchived ? "" : `<button class="btn peach block add-btn" data-go="#add">➕ নতুন সদস্য যোগ করুন</button>`}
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

// ---------- প্রোফাইল ----------
async function viewProfile(id) {
  const m = await store.getMember(id);
  if (!m) return go("#members");
  const child = isChild(m.dob);
  const bpClass = m.bp === "high" ? "alert" : m.bp === "low" ? "warn" : m.bp === "normal" ? "ok" : "";
  const diaClass = m.diabetes === "yes" ? "alert" : m.diabetes === "no" ? "ok" : "";
  const lastBP = m.lastBP && m.lastBP.sys ? `${bn(m.lastBP.sys)}/${bn(m.lastBP.dia)}` : "—";
  const lastSugar = m.lastSugar && m.lastSugar.value ? bn(m.lastSugar.value) : "—";
  const bg = m.bloodGroup && m.bloodGroup !== "unknown" ? esc(m.bloodGroup) : "?";

  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" data-go="#members" aria-label="ফিরে যান">←</button>
      <h2>প্রোফাইল</h2>
      <button class="icon-btn" data-go="#edit-${esc(m.id)}" aria-label="তথ্য বদলান">✎</button>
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
      <button class="tab active">সারসংক্ষেপ</button>
      <button class="tab off" data-act="soon">${child ? "টিকা" : "ওষুধ"}</button>
      <button class="tab off" data-act="soon">${child ? "বৃদ্ধি" : "রেকর্ড"}</button>
      <button class="tab off" data-act="soon">চিকিৎসা</button>
    </div>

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
        <div class="meta">${m.lastSugar && m.lastSugar.value ? "শেষ সুগার " + lastSugar + " mmol/L" : "সুগারের মাপ লেখা নেই"}</div>
        <div class="meta">${m.lastSugar && m.lastSugar.date ? dateBn(m.lastSugar.date) : ""}</div>
      </div>
    </div>`}

    <div class="card">
      <div class="row"><span class="k">জন্মতারিখ</span><span class="v">${m.dob ? dateBn(m.dob) : "—"}</span></div>
      <div class="row"><span class="k">অ্যালার্জি</span><span class="v">${esc(m.allergies) || "—"}</span></div>
      <div class="row"><span class="k">আগের অসুখ/অপারেশন</span><span class="v">${esc(m.pastIllness) || "—"}</span></div>
    </div>

    <div class="card soon">
      ${child ? "টিকার তালিকা, ওজন-উচ্চতার গ্রাফ ও খাবারের পরামর্শ পরের ধাপে আসছে।"
              : "ওষুধের সময়, রেকর্ডের গ্রাফ ও চিকিৎসার ইতিহাস পরের ধাপে আসছে।"}
    </div>

    <div class="actions">
      <button class="btn ghost block" data-go="#edit-${esc(m.id)}">✎ তথ্য বদলান</button>
      ${m.archived
        ? `<button class="btn ghost block" data-act="unarchive" data-id="${esc(m.id)}">আর্কাইভ থেকে ফিরিয়ে আনুন</button>`
        : `<button class="btn danger block" data-act="archive" data-id="${esc(m.id)}">আর্কাইভ করুন</button>`}
    </div>`;
}

// ---------- ফর্ম (যোগ / সম্পাদনা) ----------
function viewForm(m) {
  const editing = !!m;
  m = m || { name: "", dob: "", gender: "", bloodGroup: "", weightKg: "", bp: "unknown", diabetes: "unknown", allergies: "", pastIllness: "", photo: "", lastBP: null, lastSugar: null };
  let photo = m.photo || "";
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

      <div class="field"><label>নাম *</label><input type="text" name="name" value="${esc(m.name)}" required></div>
      <div class="two">
        <div class="field"><label>জন্মতারিখ *</label><input type="date" name="dob" value="${esc(m.dob)}" required max="${new Date().toISOString().slice(0, 10)}"></div>
        <div class="field"><label>লিঙ্গ</label>
          <select name="gender">${opt("", m.gender || "", "বেছে নিন")}${opt("পুরুষ", m.gender)}${opt("নারী", m.gender)}</select></div>
      </div>
      <div class="two">
        <div class="field"><label>রক্তের গ্রুপ</label>
          <select name="bloodGroup">${opt("unknown", m.bloodGroup || "unknown", "জানা নেই")}${BLOODS.map((b) => opt(b, m.bloodGroup)).join("")}</select></div>
        <div class="field"><label>ওজন (কেজি)</label><input type="number" name="weightKg" step="0.1" min="0" max="300" inputmode="decimal" value="${esc(m.weightKg)}"></div>
      </div>

      <fieldset id="adult">
        <legend>রক্তচাপ ও ডায়াবেটিস</legend>
        <div class="field"><label>রক্তচাপের অবস্থা <span class="hint">(ডাক্তারের মতে)</span></label>
          <select name="bp">${Object.entries(BP_LABEL).map(([k, v]) => opt(k, m.bp || "unknown", v)).join("")}</select></div>
        <div class="three">
          <div class="field"><label>উপরের</label><input type="number" name="sys" inputmode="numeric" min="0" max="300" value="${esc(m.lastBP?.sys ?? "")}"></div>
          <div class="field"><label>নিচের</label><input type="number" name="dia" inputmode="numeric" min="0" max="200" value="${esc(m.lastBP?.dia ?? "")}"></div>
          <div class="field"><label>মাপের তারিখ</label><input type="date" name="bpdate" value="${esc(m.lastBP?.date ?? "")}"></div>
        </div>
        <div class="field"><label>ডায়াবেটিস</label>
          <select name="diabetes">${Object.entries(DIA_LABEL).map(([k, v]) => opt(k, m.diabetes || "unknown", v)).join("")}</select></div>
        <div class="two">
          <div class="field"><label>শেষ সুগার <span class="hint">(mmol/L)</span></label><input type="number" name="sugar" step="0.1" min="0" max="60" inputmode="decimal" value="${esc(m.lastSugar?.value ?? "")}"></div>
          <div class="field"><label>মাপের তারিখ</label><input type="date" name="sugardate" value="${esc(m.lastSugar?.date ?? "")}"></div>
        </div>
      </fieldset>

      <div class="field"><label>অ্যালার্জি <span class="hint">(ওষুধ বা খাবার)</span></label><input type="text" name="allergies" value="${esc(m.allergies)}"></div>
      <div class="field"><label>আগের অসুখ বা অপারেশন</label><textarea name="pastIllness">${esc(m.pastIllness)}</textarea></div>

      <div class="err" id="ferr"></div>
      <button class="btn block" type="submit">সেভ করুন</button>
    </form>`;

  const form = document.getElementById("mf");
  // শিশুর ক্ষেত্রে রক্তচাপ/ডায়াবেটিসের অংশ লুকানো
  const syncAdult = () => {
    const dob = form.elements.dob.value;
    document.getElementById("adult").classList.toggle("hidden", !!dob && isChild(dob));
  };
  form.elements.dob.addEventListener("input", syncAdult);
  syncAdult();

  form.elements.name.addEventListener("input", () => {
    document.getElementById("pv").innerHTML = avatar({ name: form.elements.name.value || "?", photo });
  });
  document.getElementById("pf").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      photo = await resizePhoto(f);
      document.getElementById("pv").innerHTML = avatar({ name: form.elements.name.value || "?", photo });
    } catch (err) { toast("ছবি নেওয়া যায়নি"); }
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
      lastSugar: num("sugar") ? { value: num("sugar"), date: f.get("sugardate") || "" } : null,
      allergies: String(f.get("allergies")).trim(),
      pastIllness: String(f.get("pastIllness")).trim(),
      photo,
    };
    if (!data.name || !data.dob) { document.getElementById("ferr").textContent = "নাম ও জন্মতারিখ দিতে হবে।"; return; }
    try {
      const newId = await store.saveMember(data);
      toast("সেভ হয়েছে ✔");
      go(`#member-${editing ? m.id : newId}`);
    } catch (err) {
      console.error(err);
      document.getElementById("ferr").textContent = "সেভ করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।";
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
  if (act === "logout") { await store.logout(); return; }
  if (act === "clear-demo") {
    if (confirm("নমুনা তথ্য মুছে ফেলবেন? এরপর নিজেদের সদস্য যোগ করতে পারবেন।")) { store.clearDemo(); render(); }
    return;
  }
  if (act === "archive") {
    if (confirm("এই সদস্যকে আর্কাইভ করবেন? তথ্য মুছবে না, পরে ফিরিয়ে আনা যাবে।")) {
      await store.setArchived(t.dataset.id, true); toast("আর্কাইভ হয়েছে"); go("#members");
    }
    return;
  }
  if (act === "unarchive") {
    await store.setArchived(t.dataset.id, false); toast("ফিরিয়ে আনা হয়েছে"); showArchived = false; go("#members");
  }
});

// ---------- চালু ----------
if ("serviceWorker" in navigator && location.protocol.startsWith("http") && store.isConfigured) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
store.init((s) => {
  session = { ...session, ...s, ready: true };
  if (s.user === null && !s.demo) location.hash = "";
  render();
}).catch((e) => {
  console.error(e);
  $app.innerHTML = `<div class="card"><p class="err">অ্যাপ চালু করা যায়নি। firebase-config.js ঠিক আছে কিনা দেখুন।</p></div>`;
});
render();
