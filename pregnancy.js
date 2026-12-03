// গর্ভাবস্থা: সপ্তাহ-হিসাব, প্রসবপূর্ব সেবার সময়সূচি, সতর্কতার লক্ষণ। ব্রাউজারের কিছু লাগে না।
// সূত্র: WHO (২০১৬) প্রসবপূর্ব সেবার নির্দেশনা (কমপক্ষে ৮ বার সাক্ষাৎ, আয়রন-ফলিক অ্যাসিড, আলট্রাসাউন্ড, টিটেনাস টিকা);
// সতর্কতার লক্ষণ: CDC "Hear Her"; বাংলাদেশে ন্যূনতম ৪ বার মানসম্মত সেবা (প্রথম আলো, ২০ সেপ্টেম্বর ২০২৩)।

const bn = (n) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
const diff = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);

export const eddFromLmp = (lmp) => addDays(lmp, 280);
export const lmpFromEdd = (edd) => addDays(edd, -280);

export function progress(edd, today) {
  const lmp = lmpFromEdd(edd);
  const days = diff(lmp, today);
  const weeks = Math.floor(days / 7);
  return {
    lmp, days, weeks, rem: days % 7,
    left: diff(today, edd),
    trimester: weeks < 14 ? 1 : weeks < 28 ? 2 : 3,
    pct: Math.max(0, Math.min(100, Math.round((days / 280) * 100))),
  };
}

// WHO: প্রথম সাক্ষাৎ ১২ সপ্তাহের মধ্যে, তারপর ২০, ২৬, ৩০, ৩৪, ৩৬, ৩৮, ৪০ সপ্তাহে
export const ANC = [12, 20, 26, 30, 34, 36, 38, 40].map((w, i) => ({
  key: "w" + w, week: w,
  label: i === 0 ? "প্রথম সাক্ষাৎ, ১২ সপ্তাহের মধ্যে" : `${bn(i + 1)}ম সাক্ষাৎ, ${bn(w)} সপ্তাহে`,
}));
export function ancRows(edd, done, today) {
  const lmp = lmpFromEdd(edd);
  return ANC.map((a) => {
    const due = addDays(lmp, a.week * 7);
    const ok = (done || []).includes(a.key);
    return { ...a, due, ok, status: ok ? "done" : due < today ? "late" : diff(today, due) <= 14 ? "soon" : "later" };
  });
}

export const DANGER = [
  "যে মাথাব্যথা সারে না বা বাড়তে থাকে",
  "মাথা ঘোরা বা অজ্ঞান হয়ে যাওয়া",
  "চোখে ঝাপসা, দুটো দেখা বা আলো ঝলকানো",
  "জ্বর (১০০.৪°ফা বা ৩৮°সে বা তার বেশি)",
  "হাত বা মুখ অতিরিক্ত ফুলে যাওয়া",
  "শ্বাসকষ্ট, বুকে ব্যথা বা বুক ধড়ফড়",
  "খুব বেশি বমি, পানিও পেটে না থাকা",
  "পেটে তীব্র ব্যথা যা কমে না",
  "পেটের শিশুর নড়াচড়া বন্ধ হয়ে যাওয়া বা কমে যাওয়া",
  "যোনিপথে রক্তপাত বা পানি ঝরা",
  "এক পায়ে বা হাতে ব্যথা, লাল হওয়া বা ফোলা",
  "খিঁচুনি",
  "নিজের বা শিশুর ক্ষতি করার চিন্তা",
];
export const DANGER_NOTE = "এসবের কোনো একটি হলে দেরি না করে ডাক্তার বা নিকটতম হাসপাতালে যান। তালিকাটি সম্পূর্ণ নয়, অন্য কিছু অস্বাভাবিক লাগলেও ডাক্তারকে জানান।";

export const BASICS = [
  "আয়রন ও ফলিক অ্যাসিড প্রতিদিন (WHO: ৩০–৬০ মিগ্রা আয়রন ও ৪০০ মাইক্রোগ্রাম ফলিক অ্যাসিড), মাত্রা ডাক্তার ঠিক করবেন।",
  "২৪ সপ্তাহের আগে অন্তত একবার আলট্রাসাউন্ড করানো ভালো (WHO)।",
  "টিটেনাস টিকা আগের টিকার ইতিহাস অনুযায়ী লাগবে কিনা, ডাক্তার বা স্বাস্থ্যকর্মীকে জিজ্ঞেস করুন।",
  "প্রতি সাক্ষাতে ওজন, রক্তচাপ মাপা ও রক্ত-প্রস্রাবের পরীক্ষা করান।",
  "ডাক্তারকে না জিজ্ঞেস করে কোনো ওষুধ বা ভেষজ খাবেন না।",
];
