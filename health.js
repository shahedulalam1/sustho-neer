// মাপের মান-বিচার (রং-সংকেত) ও গ্রাফ। ব্রাউজারের কিছু লাগে না, তাই আলাদা পরীক্ষা করা যায়।
// মানগুলো সাধারণ নির্দেশক মাত্র, ডাক্তারের দেওয়া লক্ষ্যমাত্রা আলাদা হতে পারে।

const bn = (s) => String(s).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);

export const UNIT_LABEL = { mmol: "mmol/L", mgdl: "mg/dL" };
export const SUGAR_CTX = { fasting: "খালি পেটে", after: "খাওয়ার পরে (২ ঘণ্টা)", random: "যেকোনো সময়" };

export const toMmol = (value, unit) => (unit === "mgdl" ? value / 18 : value);

// রক্তচাপ: ≥১৪০ বা ≥৯০ বেশি, ১৩০-১৩৯ বা ৮০-৮৯ একটু বেশি, ১২০-১২৯ সামান্য বেশি (আমেরিকান হার্ট অ্যাসোসিয়েশন)।
// "কম"-এর সীমা (৯০/৬০) সাধারণভাবে ব্যবহৃত মান।
export function bpStatus(sys, dia) {
  if (sys > 180 || dia > 120) return { level: "alert", label: "খুব বেশি, ডাক্তারকে জানান" };
  if (sys >= 140 || dia >= 90) return { level: "alert", label: "বেশি" };
  if (sys >= 130 || dia >= 80) return { level: "warn", label: "একটু বেশি" };
  if (sys >= 120) return { level: "warn", label: "সামান্য বেশি" };
  if (sys < 90 || dia < 60) return { level: "warn", label: "কম" };
  return { level: "ok", label: "স্বাভাবিক" };
}

// সুগার (mmol/L): খালি পেটে <৬.১ স্বাভাবিক, ৬.১-<৭.০ একটু বেশি, ≥৭.০ বেশি;
// খাওয়ার পরে বা যেকোনো সময়ে <৭.৮ স্বাভাবিক, ৭.৮-<১১.১ একটু বেশি, ≥১১.১ বেশি (NHS)।
// "কম"-এর সীমা (৩.৯) সাধারণভাবে ব্যবহৃত মান।
export function sugarStatus(value, unit, ctx) {
  const v = toMmol(value, unit);
  if (v < 3.9) return { level: "alert", label: "কম, ডাক্তারকে জানান" };
  const [warnAt, alertAt] = ctx === "fasting" ? [6.1, 7.0] : [7.8, 11.1];
  if (v >= alertAt) return { level: "alert", label: "বেশি" };
  if (v >= warnAt) return { level: "warn", label: "একটু বেশি" };
  return { level: "ok", label: "স্বাভাবিক" };
}

export const readingKey = (r) => `${r.date || ""} ${r.time || "00:00"} ${String(r.createdAt || 0).padStart(15, "0")}`;
export const sortAsc = (list) => [...list].sort((a, b) => readingKey(a).localeCompare(readingKey(b)));

export function readingText(r) {
  if (r.type === "bp") return `${bn(r.sys)}/${bn(r.dia)}`;
  if (r.type === "sugar") return `${bn(r.value)} ${UNIT_LABEL[r.unit || "mmol"]}`;
  if (r.type === "weight") return `${bn(r.weightKg)} কেজি`;
  if (r.type === "height") return `${bn(r.heightCm)} সেমি`;
  return "";
}
export function readingStatus(r) {
  if (r.type === "bp") return bpStatus(r.sys, r.dia);
  if (r.type === "sugar") return sugarStatus(r.value, r.unit || "mmol", r.ctx || "random");
  return null;
}

// ---------- গ্রাফ (SVG) ----------
// series: [{ cls: "l1"|"l2", pts: [{ y, level? }] }] সব সিরিজে বিন্দুর সংখ্যা সমান
// labels: [প্রথম তারিখ, শেষ তারিখ]
export function chartSvg({ series, labels, aria }) {
  const n = series[0].pts.length;
  const ys = series.flatMap((s) => s.pts.map((p) => p.y));
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo < 1) { hi += 0.5; lo -= 0.5; }
  const pad = (hi - lo) * 0.12;
  lo -= pad; hi += pad;
  const L = 38, R = 312, T = 10, B = 138;
  const X = (i) => (n === 1 ? (L + R) / 2 : L + (i * (R - L)) / (n - 1));
  const Y = (v) => B - ((v - lo) / (hi - lo)) * (B - T);
  const fmt = (v) => bn(hi - lo > 20 ? Math.round(v) : Math.round(v * 10) / 10);
  const ticks = [hi, (hi + lo) / 2, lo];
  const grid = ticks
    .map((v) => `<line class="grid" x1="${L}" x2="${R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="axis" x="${L - 5}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end">${fmt(v)}</text>`)
    .join("");
  const lines = series
    .map((s) => `<polyline class="${s.cls}" points="${s.pts.map((p, i) => `${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ")}"/>`)
    .join("");
  const dots = series
    .map((s) => s.pts.map((p, i) => `<circle class="dot ${p.level || "none"}" cx="${X(i).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${n > 20 ? 3 : 4.5}"/>`).join(""))
    .join("");
  const xl = labels
    ? `<text class="axis" x="${L}" y="160" text-anchor="start">${labels[0]}</text><text class="axis" x="${R}" y="160" text-anchor="end">${labels[1]}</text>`
    : "";
  return `<svg class="chart" viewBox="0 0 320 168" role="img" aria-label="${aria || "গ্রাফ"}">${grid}${lines}${dots}${xl}</svg>`;
}
