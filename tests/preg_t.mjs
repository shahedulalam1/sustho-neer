import { pregInfo, eddFromLmpCycle, validCycle, cycleDays, isDate, addDays, ancRows } from "./pregnancy.mjs";
let bad = 0, n = 0; const eq = (name, a, b) => { n++; const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) bad++; console.log(ok ? "✓" : "✗", name, ok ? "" : `পেলাম ${JSON.stringify(a)}, চাই ${JSON.stringify(b)}`); };
const T = "2026-12-05", LMP = "2026-09-24";
const mk = (lmp, cycle, extra = {}) => ({ edd: eddFromLmpCycle(lmp, cycle), lmp, cycle: cycle ?? null, ...extra });
const row = (c) => { const p = pregInfo(mk(LMP, c), T); return { days: p.days, wk: [p.weeks, p.rem], exp: p.expected, miss: p.missed, edd: p.edd }; };
// টেস্ট ১–৫: একই LMP-তে দিন সবসময় ৭২, ১০ সপ্তাহ ২ দিন
eq("T1 ২৮ দিন", row(28), { days: 72, wk: [10, 2], exp: "2026-10-22", miss: "2026-10-23", edd: "2027-07-01" });
eq("T2 ৩০ দিন", row(30), { days: 72, wk: [10, 2], exp: "2026-10-24", miss: "2026-10-25", edd: "2027-07-03" });
eq("T3 ২৬ দিন", row(26), { days: 72, wk: [10, 2], exp: "2026-10-20", miss: "2026-10-21", edd: "2027-06-29" });
eq("T4 ২৯ দিন", row(29), { days: 72, wk: [10, 2], exp: "2026-10-23", miss: "2026-10-24", edd: "2027-07-02" });
eq("T5 ২৯.৫ দিন (অর্ধেক ওপরে → ৩০)", row(29.5), { days: 72, wk: [10, 2], exp: "2026-10-24", miss: "2026-10-25", edd: "2027-07-03" });
eq("৩০ ও ২৯.৫ একই নিয়মে", [row(29.5).edd === row(30).edd, cycleDays(29.5), cycleDays(29.4), cycleDays(29.6)], [true, 30, 29, 30]);
eq("সব চক্রে দিন একই (২১–৪৫, ০.৫ ধাপে)", [...Array(49)].map((_, i) => 21 + i * 0.5).every((c) => pregInfo(mk(LMP, c), T).days === 72 && pregInfo(mk(LMP, c), T).rem === 2), true);
eq("সব চক্রে অগ্রগতি একই", [...new Set([26, 28, 29, 29.5, 30].map((c) => pregInfo(mk(LMP, c), T).pctText))], [25.7]);
eq("সব চক্রে মাস/ট্রাইমেস্টার একই", [...new Set([26, 28, 29.5, 30].map((c) => { const p = pregInfo(mk(LMP, c), T); return p.month + "/" + p.trimester; }))], ["3/1"]);
eq("দিন ও ত্রুটি: LMP অপরিবর্তিত", pregInfo(mk(LMP, 30), T).lmp, LMP);
eq("EDD সব জায়গায় একই (সংরক্ষিত = পুনর্গণনা)", [26, 28, 29, 29.5, 30].every((c) => pregInfo(mk(LMP, c), T).lmpEntered), true);
eq("বাকি দিন EDD থেকে", pregInfo(mk(LMP, 30), T).left, 210);
// চক্র না দিলে: ধরে নেওয়া চিহ্ন
let p = pregInfo(mk(LMP, null), T); eq("চক্র ধরে নেওয়া", [p.cycle, p.cycleAssumed, p.datesEstimated, p.edd], [28, true, true, "2027-07-01"]);
p = pregInfo(mk(LMP, 28), T); eq("চক্র দেওয়া ২৮ → আনুমানিক নয়", [p.cycleAssumed, p.datesEstimated, p.shift], [false, false, 0]);
p = pregInfo(mk(LMP, 29.5), T); eq("২৯.৫ আনুমানিক ও rounded", [p.rounded, p.datesEstimated, p.cycle, p.cycleUsed], [true, true, 29.5, 30]);
// অনিয়মিত
eq("অনিয়মিত টিক", pregInfo(mk(LMP, 28, { irregular: true }), T).irregular, true);
eq("চক্র ৩৬ → অনিয়মিত", pregInfo(mk(LMP, 36), T).irregular, true);
eq("চক্র ৩৫ → নিয়মিত", pregInfo(mk(LMP, 35), T).irregular, false);
// T6: শুধু EDD
p = pregInfo({ edd: "2027-07-01", done: ["w12"] }, T);
eq("T6 EDD-only: আসল LMP নেই", [p.lmp, p.lmpEntered, p.expected, p.missed, p.cycle], [null, false, null, null, null]);
eq("T6 EDD-only: আনুমানিক শুরু ও সপ্তাহ", [p.base, p.days, p.weeks, p.rem], ["2026-09-24", 72, 10, 2]);
eq("EDD-only: ডাক্তারের EDD অক্ষত", p.edd, "2027-07-01");
// পুরোনো/অসম্পূর্ণ/ভাঙা তথ্য
eq("তথ্য নেই", [pregInfo(null, T), pregInfo(undefined, T), pregInfo({}, T)], [null, null, null]);
eq("EDD নেই কিন্তু LMP আছে", pregInfo({ lmp: LMP }, T), null);
eq("অবৈধ EDD", [pregInfo({ edd: "2027-02-30" }, T), pregInfo({ edd: "abc" }, T), pregInfo({ edd: 5 }, T)], [null, null, null]);
eq("অবৈধ আজ", pregInfo({ edd: "2027-07-01" }, "x"), null);
eq("অবৈধ lmp বাদ", pregInfo({ edd: "2027-07-01", lmp: "2026-02-30", cycle: 28 }, T).lmpEntered, false);
eq("অমিল lmp বাদ (পরে ডাক্তারের EDD)", pregInfo({ edd: "2027-07-20", lmp: LMP, cycle: null }, T).lmpEntered, false);
eq("অবৈধ চক্র সংরক্ষিত থাকলে ২৮", pregInfo({ edd: "2027-07-01", lmp: LMP, cycle: "abc" }, T).cycle, 28);
eq("null চক্র/lmp (পুরোনো সংস্করণের রেকর্ড)", pregInfo({ edd: "2027-07-01", lmp: null, cycle: null, irregular: false, done: [] }, T).lmpEntered, false);
// ভবিষ্যতের LMP
p = pregInfo(mk("2027-01-10", 28), T); eq("ভবিষ্যৎ LMP", [p.notStarted, p.weeks, p.rem, p.pct, p.month], [true, 0, 0, 0, 0]);
// ৪০ সপ্তাহের পর
p = pregInfo(mk("2026-01-01", 28), T); eq("৪০+ সপ্তাহ", [p.overdue, p.pct, p.month, p.trimester, p.leftWeeks, p.leftRem], [true, 100, 9, 3, 0, 0]);
p = pregInfo(mk("2026-01-01", 30), "2026-10-08"); eq("৩০ দিনের চক্রে ২৮০ দিনে: অগ্রগতি ১০০, তবু EDD বাকি", [p.pct, p.left, p.overdue], [100, 2, false]);
eq("প্রসবের দিনেই", pregInfo(mk("2026-01-01", 28), "2026-10-08").left, 0);
// অধিবর্ষ, মাস/বছরের শেষ
eq("অধিবর্ষ EDD", eddFromLmpCycle("2027-11-14", 28), "2028-08-20");
eq("২৯ ফেব্রুয়ারি LMP", pregInfo(mk("2028-02-29", 28), "2028-03-07").days, 7);
eq("বছর পেরোনো", pregInfo(mk("2026-12-28", 28), "2027-01-04").days, 7);
eq("মাসের শেষ", addDays("2026-01-31", 1), "2026-02-01");
eq("তারিখ যাচাই", [isDate("2027-02-29"), isDate("2028-02-29"), isDate("2026-13-01"), isDate("2026-9-4"), isDate("")], [false, true, false, false, false]);
// চক্র যাচাই
eq("চক্র যাচাই", [validCycle("28"), validCycle(29.5), validCycle("29.5"), validCycle(""), validCycle(null), validCycle(true), validCycle("20.9"), validCycle("46"), validCycle("29.55"), validCycle("abc"), validCycle("21"), validCycle("45")], [28, 29.5, 29.5, null, null, null, null, null, null, null, 21, 45]);
// আজকের তারিখ বদলালে
eq("আজ বদলালে একদিন বাড়ে", [pregInfo(mk(LMP, 28), "2026-12-05").days, pregInfo(mk(LMP, 28), "2026-12-06").days], [72, 73]);
// ANC: আসল LMP ভিত্তি
const a = ancRows(mk(LMP, 30).edd, [], T, LMP)[0], b = ancRows(mk(LMP, 30).edd, [], T)[0];
eq("ANC ১২ সপ্তাহ: আসল LMP থেকে", [a.due, b.due], ["2026-12-17", "2026-12-19"]);
// মাসের সীমা
const monthAt = (d) => pregInfo(mk("2026-01-01", 28), addDays("2026-01-01", d)).month;
eq("মাসের সীমা", [monthAt(0), monthAt(31), monthAt(32), monthAt(279), monthAt(280), monthAt(400)], [1, 1, 2, 9, 9, 9]);
p = pregInfo(mk(LMP, 28), T);
eq("প্রসবের পর: দুধ না খাওয়ালে ৪৫–৯৪ দিন", p.after.noFeed, ["2027-08-15", "2027-10-03"]);
eq("প্রসবের পর: দুধ খাওয়ালে ১৭৯–২৯৮ দিন", p.after.feed, ["2027-12-27", "2028-04-24"]);
eq("EDD-only রেকর্ডেও প্রসবের পরের সময় আসে", pregInfo({ edd: "2027-07-01" }, T).after.noFeed, ["2027-08-15", "2027-10-03"]);
eq("চক্র ৩০ হলে EDD সরে, প্রসবের-পরের সময়ও EDD থেকে", pregInfo(mk(LMP, 30), T).after.noFeed[0], "2027-08-17");
// আসল প্রসবের তারিখ
const dv = (d) => pregInfo({ ...mk(LMP, 28), delivered: d }, "2027-07-20");
eq("প্রসব: ১ জুলাই ২০২৭ → ৩৯ সপ্তাহ ৩ দিন... ", [dv("2027-06-28").delivered, dv("2027-06-28").deliveredWeeks, dv("2027-06-28").deliveredRem], ["2027-06-28", 39, 4]);
eq("প্রসব: কত দিন আগে", dv("2027-06-28").sinceBirth, 22);
eq("প্রসব: মাসিকের হিসাব আসল তারিখ থেকে", [dv("2027-06-28").after.noFeed, dv("2027-06-28").after.feed], [["2027-08-12", "2027-09-30"], ["2027-12-24", "2028-04-21"]]);
eq("প্রসব না থাকলে EDD থেকে", [dv(null).delivered, dv(null).after.noFeed[0]], [null, "2027-08-15"]);
eq("প্রসব: ভবিষ্যৎ তারিখ বাদ", pregInfo({ ...mk(LMP, 28), delivered: "2027-08-01" }, "2027-07-20").delivered, null);
eq("প্রসব: শুরুর আগের তারিখ বাদ", pregInfo({ ...mk(LMP, 28), delivered: "2026-09-01" }, "2027-07-20").delivered, null);
eq("প্রসব: অবৈধ তারিখ বাদ", [dv("2027-02-30").delivered, dv("xx").delivered, dv(5).delivered], [null, null, null]);
eq("প্রসব: আজকের তারিখেই বৈধ", dv("2027-07-20").delivered, "2027-07-20");
console.log(bad ? `\n${bad}/${n} ব্যর্থ` : `\nসব ${n}টি পাস, TZ=${process.env.TZ || "default"}`); process.exit(bad ? 1 : 0);
