// গর্ভাবস্থা: সপ্তাহ-হিসাব, প্রসবপূর্ব সেবার সময়সূচি, সতর্কতার লক্ষণ। ব্রাউজারের কিছু লাগে না।
// সূত্র: WHO (২০১৬) প্রসবপূর্ব সেবার নির্দেশনা (কমপক্ষে ৮ বার সাক্ষাৎ, আয়রন-ফলিক অ্যাসিড, আলট্রাসাউন্ড, টিটেনাস টিকা);
// সতর্কতার লক্ষণ: CDC "Hear Her"; বাংলাদেশে ন্যূনতম ৪ বার মানসম্মত সেবা (প্রথম আলো, ২০ সেপ্টেম্বর ২০২৩)।

const bn = (n) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
export const diff = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);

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

// ---------- কেন্দ্রীয় হিসাব (সব তারিখ শুধু দিনের হিসাবে, সময়-অঞ্চলের গোলমাল নেই) ----------
// সংরক্ষিত তথ্য (পুরোনো তথ্যের সঙ্গে সামঞ্জস্য রেখে): { edd, done[], lmp?, cycle?, irregular? }
// নিয়ম:
//  • আসল শেষ মাসিকের তারিখ (lmp) থাকলে সপ্তাহ-দিন ও অগ্রগতি সরাসরি lmp থেকে গোনা হয়; চক্র তাতে কোনো প্রভাব ফেলে না।
//  • সম্ভাব্য প্রসবের তারিখ (edd) = lmp + ২৮০ + (চক্রের দিন − ২৮)।
//  • চক্রে দশমিক (যেমন ২৯.৫) নেওয়া যায়; তারিখের হিসাবে সবখানে একই নিয়মে নিকটতম পূর্ণ দিনে (অর্ধেক হলে ওপরে) ধরা হয়: ২৯.৫ → ৩০।
//  • lmp না থাকলে (শুধু edd) edd − ২৮০ কেবল আনুমানিক হিসাবের শুরু; সেটা আসল মাসিকের তারিখ নয়, মাসিকের তারিখও বানানো হয় না।
export const MONTH_DAYS = 280 / 9; // ৪০ সপ্তাহকে ৯ সমান ভাগ করে আনুমানিক গর্ভকালীন মাস (প্রতি মাস ≈ ৩১ দিন)
export const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(parse(s)) === s;
// ২১–৪৫ দিন, দশমিকের পরে সর্বোচ্চ ১ ঘর
export const validCycle = (c) => {
  if (c === "" || c == null || typeof c === "boolean") return null;
  const n = Number(c);
  return Number.isFinite(n) && n >= 21 && n <= 45 && Math.abs(n * 10 - Math.round(n * 10)) < 1e-9 ? n : null;
};
export const cycleDays = (c) => Math.round(validCycle(c) ?? 28);
export const eddFromLmpCycle = (lmp, cycle) => addDays(lmp, 280 + (cycleDays(cycle) - 28));

// প্রসবের পর মাসিক/ডিম্বস্ফুটন ফেরার আনুমানিক সময় (প্রসবের সম্ভাব্য তারিখ থেকে দিন গুনে)।
// সূত্র: Jackson & Glasier, Hum Reprod Update ২০১১ (বুকের দুধ না খাওয়ালে প্রথম ডিম্বস্ফুটনের গড় প্রসবের ৪৫–৯৪ দিন পর);
// Bouchard ২০১৮ (PMC6322125) এ উদ্ধৃত গবেষণায় বুকের দুধ খাওয়ালে প্রথম মাসিকের গড় ১৭৯–২৯৮ দিন পর (ব্যক্তিভেদে ৩৫–৬৯৮ দিন)।
export const POSTPARTUM = { noFeed: [45, 94], feed: [179, 298] };

export function pregInfo(pg, today) {
  if (!pg || !isDate(pg.edd) || !isDate(today)) return null;
  const cycle = validCycle(pg.cycle);
  // আসল lmp তখনই ধরা হয় যখন সেটি সংরক্ষিত edd-র সঙ্গে মেলে (ডাক্তারের edd পরে দিলে পুরোনো lmp বাদ)
  const lmpEntered = isDate(pg.lmp) && pg.edd === eddFromLmpCycle(pg.lmp, cycle);
  const base = lmpEntered ? pg.lmp : addDays(pg.edd, -280);
  const days = diff(base, today);
  const left = diff(today, pg.edd);
  const weeks = Math.floor(Math.max(days, 0) / 7);
  const pct = Math.min(100, Math.max(0, (days / 280) * 100));
  const used = cycleDays(cycle);
  const cycleAssumed = lmpEntered && cycle == null;
  const rounded = cycle != null && cycle !== Math.round(cycle);
  const irregular = pg.irregular === true || (cycle != null && (cycle < 24 || cycle > 35));
  const expected = lmpEntered ? addDays(pg.lmp, used) : null;
  // আসল প্রসবের তারিখ (ঐচ্ছিক, পরে লেখা): গণনার শুরুর পরে এবং আজকের মধ্যে হলেই ধরা হয়
  const delivered = isDate(pg.delivered) && diff(base, pg.delivered) >= 0 && diff(pg.delivered, today) >= 0 ? pg.delivered : null;
  const ref = delivered || pg.edd; // প্রসবের পর মাসিকের হিসাব আসল তারিখ থেকে, না থাকলে সম্ভাব্য তারিখ থেকে
  const bd = delivered ? diff(base, delivered) : 0;
  return {
    delivered, deliveredWeeks: Math.floor(bd / 7), deliveredRem: bd % 7, sinceBirth: delivered ? diff(delivered, today) : 0,
    afterBase: ref,
    notStarted: days < 0, days, weeks, rem: days < 0 ? 0 : days % 7,
    month: days < 0 ? 0 : Math.min(9, Math.floor(days / MONTH_DAYS) + 1),
    trimester: weeks < 14 ? 1 : weeks < 28 ? 2 : 3,
    pct, pctText: Math.round(pct * 10) / 10,
    edd: pg.edd, left, overdue: left < 0, leftWeeks: left > 0 ? Math.floor(left / 7) : 0, leftRem: left > 0 ? left % 7 : 0,
    base, lmpEntered, lmp: lmpEntered ? pg.lmp : null,
    cycle: lmpEntered ? (cycle ?? 28) : null, cycleUsed: used, cycleAssumed, rounded,
    expected, missed: expected ? addDays(expected, 1) : null,
    after: {
      noFeed: [addDays(ref, POSTPARTUM.noFeed[0]), addDays(ref, POSTPARTUM.noFeed[1])],
      feed: [addDays(ref, POSTPARTUM.feed[0]), addDays(ref, POSTPARTUM.feed[1])],
    },
    shift: lmpEntered ? used - 28 : 0, // সম্ভাব্য প্রসবের তারিখ ২৮ দিনের চক্রের তুলনায় কত দিন সরেছে
    datesEstimated: lmpEntered && (cycleAssumed || irregular || rounded),
    irregular,
  };
}

// WHO: প্রথম সাক্ষাৎ ১২ সপ্তাহের মধ্যে, তারপর ২০, ২৬, ৩০, ৩৪, ৩৬, ৩৮, ৪০ সপ্তাহে
export const ANC = [12, 20, 26, 30, 34, 36, 38, 40].map((w, i) => ({
  key: "w" + w, week: w,
  label: i === 0 ? "প্রথম সাক্ষাৎ, ১২ সপ্তাহের মধ্যে" : `${bn(i + 1)}ম সাক্ষাৎ, ${bn(w)} সপ্তাহে`,
}));
// base: গণনার শুরুর তারিখ (আসল শেষ মাসিক থাকলে সেটা); না দিলে edd − ২৮০
export function ancRows(edd, done, today, base) {
  const lmp = base || lmpFromEdd(edd);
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
