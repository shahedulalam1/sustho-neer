// খরচের হিসাব: ডাক্তার দেখানোর ভিজিট, ওষুধ ও পরীক্ষার খরচ। ব্রাউজারের কিছু লাগে না।
const num = (x) => { const n = Number(x); return Number.isFinite(n) && n > 0 ? n : 0; };

export const visitFee = (v) => num(v.fee);
export const visitMed = (v) => num(v.medCost);
export const visitTest = (v) => num(v.testCost);
export const visitTotal = (v) => visitFee(v) + visitMed(v) + visitTest(v);

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const PERIODS = { all: "সব সময়", month: "এই মাস", m3: "গত ৩ মাস", year: "এই বছর" };
export function inPeriod(date, period, today) {
  if (period === "all" || !date) return period === "all";
  const t = new Date(today + "T00:00:00");
  if (period === "month") return date.slice(0, 7) === today.slice(0, 7);
  if (period === "year") return date.slice(0, 4) === today.slice(0, 4);
  if (period === "m3") { const s = new Date(t.getFullYear(), t.getMonth() - 2, 1); return date >= iso(s) && date <= today; }
  return true;
}

// বাংলাদেশের মতো গোনা: ১,২৩,৪৫৬
export function money(n) {
  const s = String(Math.round(n));
  let out = s.slice(-3), rest = s.slice(0, -3);
  while (rest.length > 2) { out = rest.slice(-2) + "," + out; rest = rest.slice(0, -2); }
  if (rest) out = rest + "," + out;
  return out.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);
}

// rows: [{ member: {id,name}, visit }]
export function summarize(rows) {
  const sum = { total: 0, fee: 0, med: 0, test: 0, count: rows.length, byMember: new Map(), byDoctor: new Map(), byMonth: new Map() };
  const add = (map, key, label, t) => {
    const e = map.get(key) || { label, total: 0, n: 0 };
    e.total += t; e.n++; map.set(key, e);
  };
  for (const { member, visit: v } of rows) {
    const t = visitTotal(v);
    sum.total += t; sum.fee += visitFee(v); sum.med += visitMed(v); sum.test += visitTest(v);
    add(sum.byMember, member.id, member.name, t);
    const dk = (v.doctor || "").trim().toLowerCase() + "|" + (v.place || "").trim().toLowerCase();
    add(sum.byDoctor, dk, (v.doctor || "নাম নেই").trim() + (v.place ? " · " + v.place.trim() : ""), t);
    add(sum.byMonth, (v.date || "").slice(0, 7) || "—", (v.date || "").slice(0, 7) || "তারিখ নেই", t);
  }
  const sorted = (m, byKey) => [...m.entries()].map(([k, e]) => ({ key: k, ...e })).sort(byKey ? (a, b) => b.key.localeCompare(a.key) : (a, b) => b.total - a.total);
  return { ...sum, members: sorted(sum.byMember), doctors: sorted(sum.byDoctor), months: sorted(sum.byMonth, true) };
}

// ---------- ডাক্তারের নাম মেলানো (শুধু পরামর্শ; এক করতে ব্যবহারকারীর নিশ্চিতকরণ লাগে) ----------
const TITLES = new Set(["ডাঃ", "ডা", "ডাক্তার", "dr", "prof", "প্রফেসর"]);
export function normName(s) {
  return String(s || "").toLowerCase().replace(/[.:,()\-]/g, " ").split(/\s+/).filter((t) => t && !TITLES.has(t)).join(" ");
}
// names: [নাম, ...] (পুনরাবৃত্তিসহ) → [{ norm, variants: [{name, n}] }]; যেসব নাম লেখায় আলাদা কিন্তু উপাধি বাদে একই
export function similarGroups(names) {
  const by = new Map();
  for (const raw of names) {
    const name = String(raw || "").trim();
    const norm = normName(name);
    if (!norm) continue;
    const g = by.get(norm) || new Map();
    g.set(name, (g.get(name) || 0) + 1);
    by.set(norm, g);
  }
  return [...by.entries()].filter(([, g]) => g.size > 1)
    .map(([norm, g]) => ({ norm, variants: [...g.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n) }));
}
