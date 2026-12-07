import { predict, validatePeriod, startPregnancy, pregState, cyclesOf, averageOf, sortPeriods } from "./periods.mjs";
import { pregInfo, eddFromLmpCycle } from "./pregnancy.mjs";
let bad = 0, n = 0; const eq = (name, a, b) => { n++; const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) bad++; console.log(ok ? "✓" : "✗", name, ok ? "" : `পেলাম ${JSON.stringify(a)}, চাই ${JSON.stringify(b)}`); };
const rec = (...d) => d.map((s) => ({ start: s }));
const R3 = rec("2026-07-27", "2026-08-26", "2026-09-24");
const T = "2026-12-05";
// স্বয়ংক্রিয় চক্র ও গড়
const cy = cyclesOf(R3, { state: "none" });
eq("চক্র ৩০, ২৯", cy.map((c) => c.len), [30, 29]);
eq("গড় ২৯.৫, রাউন্ড ৩০", averageOf(cy), { n: 2, avg: 29.5, rounded: 30 });
let p = predict({ records: R3, settings: {}, pregnancy: null, today: "2026-10-20" });
eq("পূর্বাভাস: ২৪ অক্টোবর, ৪ দিন বাকি", [p.state, p.cycleUsed, p.expected, p.daysLeft, p.passed, p.alert, p.source], ["ok", 30, "2026-10-24", 4, false, false, "avg"]);
p = predict({ records: R3, settings: {}, pregnancy: null, today: T });
eq("মিসড-পিরিয়ড সনাক্ত", [p.missed, p.alert, p.daysLeft], [true, true, -42]);
p = predict({ records: R3, settings: {}, pregnancy: null, today: "2026-10-24" });
eq("প্রত্যাশিত দিনেই: এখনো মিসড নয়", [p.daysLeft, p.missed, p.alert], [0, false, false]);
p = predict({ records: R3, settings: {}, pregnancy: null, today: "2026-10-25" });
eq("প্রত্যাশিত দিনের পরদিন: মিসড", [p.missed, p.alert], [true, true]);
// ম্যানুয়াল ওভাররাইড
p = predict({ records: R3, settings: { manualCycle: 28 }, pregnancy: null, today: "2026-10-20" });
eq("ম্যানুয়াল ২৮: শুধু পূর্বাভাস বদলায়", [p.source, p.cycleUsed, p.expected, p.cycles.map((c) => c.len), p.stats.avg], ["manual", 28, "2026-10-22", [30, 29], 29.5]);
eq("ম্যানুয়াল ২৯.৫ → ৩০", predict({ records: R3, settings: { manualCycle: 29.5 }, pregnancy: null, today: T }).cycleUsed, 30);
eq("অবৈধ ম্যানুয়াল উপেক্ষিত", predict({ records: R3, settings: { manualCycle: 99 }, pregnancy: null, today: T }).source, "avg");
// তথ্য অপর্যাপ্ত
eq("কোনো রেকর্ড নেই", predict({ records: [], settings: {}, pregnancy: null, today: T }).state, "empty");
p = predict({ records: rec("2026-09-24"), settings: {}, pregnancy: null, today: T });
eq("একটি রেকর্ড: অপর্যাপ্ত, ২৮ নীরবে ধরা হয় না", [p.state, p.expected, p.cycleUsed], ["insufficient", undefined, undefined]);
p = predict({ records: rec("2026-09-24"), settings: { manualCycle: 30 }, pregnancy: null, today: T });
eq("একটি রেকর্ড + ম্যানুয়াল: পূর্বাভাস", [p.state, p.expected], ["ok", "2026-10-24"]);
p = predict({ records: rec("2026-08-26", "2026-09-24"), settings: {}, pregnancy: null, today: "2026-10-01" });
eq("দুটি রেকর্ড: ১টি চক্র, কম নির্ভরযোগ্য", [p.source, p.cycleUsed], ["single", 29]);
// অনিয়মিত ও ফাঁক
const cyI = cyclesOf(rec("2026-01-01", "2026-02-10", "2026-03-12", "2026-07-01"), { state: "none" });
eq("অনিয়মিত ও ফাঁক চিহ্ন", cyI.map((c) => [c.len, c.flag, c.use]), [[40, "irregular", true], [30, "ok", true], [111, "gap", false]]);
eq("গড় থেকে ফাঁক বাদ", averageOf(cyI).avg, 35);
// গর্ভাবস্থা বিরতি
const PG = { edd: "2027-07-03", lmp: "2026-09-24", cycle: 30, done: [] };
p = predict({ records: R3, settings: {}, pregnancy: PG, today: T });
eq("সক্রিয় গর্ভাবস্থা: পূর্বাভাস ও সতর্কতা বন্ধ", [p.state, p.alert, p.missed, p.expected], ["paused", undefined, undefined, undefined]);
eq("ইতিহাস অক্ষত থাকে", p.cycles.length, 2);
const DEL = { ...PG, delivered: "2027-06-28" };
p = predict({ records: R3, settings: {}, pregnancy: DEL, today: "2027-07-20" });
eq("প্রসবের পর: অনুমানে নতুন চক্র শুরু নয়", [p.state, p.delivered, p.expected], ["postpartum", "2027-06-28", undefined]);
p = predict({ records: [...R3, ...rec("2027-08-20")], settings: {}, pregnancy: DEL, today: "2027-09-01" });
eq("আসল মাসিক লিখলে ট্র্যাকার আবার চালু", [p.state, p.last.start], ["ok", "2027-08-20"]);
eq("গর্ভাবস্থার ব্যবধান গড়ে নেই", p.cycles.map((c) => [c.flag, c.use]), [["ok", true], ["ok", true], ["pregnancy", false]]);
eq("গড় শুধু আগের ২টি", p.stats.n, 2);
// পরীক্ষার অবস্থা স্বীকৃত হলে সতর্কতা আবার আসে না
p = predict({ records: R3, settings: { test: { for: "2026-09-24", status: "negative", at: T } }, pregnancy: null, today: T });
eq("নেগেটিভ লেখা: সতর্কতা আর নেই কিন্তু মিসড", [p.alert, p.missed, p.test.status], [false, true, "negative"]);
p = predict({ records: R3, settings: { test: { for: "2026-08-26", status: "negative" } }, pregnancy: null, today: T });
eq("পুরোনো রেকর্ডের পরীক্ষা নতুন সতর্কতা আটকায় না", p.alert, true);
p = predict({ records: [...R3, ...rec("2026-10-26")], settings: { test: { for: "2026-09-24", status: "untested" } }, pregnancy: null, today: "2026-10-27" });
eq("নতুন মাসিক লিখলে আগের অবস্থা নতুন চক্রে প্রযোজ্য নয়", [p.alert, p.last.start], [false, "2026-10-26"]);
// যাচাই
const ps0 = { state: "none" };
const V = (r, o = [], ps = ps0) => validatePeriod(r, o, T, ps);
eq("বৈধ", V({ start: "2026-09-24", end: "2026-09-29" }), null);
eq("অবৈধ তারিখ", V({ start: "2026-02-30" }), "শুরুর তারিখটি ঠিক নয়।");
eq("ভবিষ্যৎ শুরু", V({ start: "2026-12-06" }), "শুরুর তারিখ আজকের পরে হতে পারে না।");
eq("শেষ < শুরু", V({ start: "2026-09-24", end: "2026-09-20" }), "শেষের তারিখ শুরুর আগে হতে পারে না।");
eq("ভবিষ্যৎ শেষ", V({ start: "2026-12-04", end: "2026-12-06" }), "শেষের তারিখ আজকের পরে হতে পারে না।");
eq("অতি দীর্ঘ মাসিক", V({ start: "2026-09-01", end: "2026-09-30" }).includes("দিনের বেশি"), true);
eq("ডুপ্লিকেট শুরু", V({ start: "2026-09-24" }, R3), "এই শুরুর তারিখে আগেই একটি রেকর্ড আছে।");
eq("সক্রিয় গর্ভাবস্থায় পরের তারিখ নিষেধ", V({ start: "2026-10-30" }, [], pregState(PG, T)).includes("গর্ভাবস্থা চলছে"), true);
eq("সক্রিয় গর্ভাবস্থায় আগের ইতিহাস চলে", V({ start: "2026-06-28" }, [], pregState(PG, T)), null);
eq("প্রসবের আগের তারিখ নিষেধ", validatePeriod({ start: "2027-05-01" }, [], "2027-07-20", pregState(DEL, "2027-07-20")), "প্রসবের তারিখের আগের তারিখ দেওয়া যায় না।");
eq("প্রসবের পরের তারিখ চলে", validatePeriod({ start: "2027-07-10" }, [], "2027-07-20", pregState(DEL, "2027-07-20")), null);
// গর্ভাবস্থা চালু করা
const M0 = { id: "x", name: "ক", gender: "নারী", pregnancy: null };
let r = startPregnancy({ member: M0, lmp: "2026-09-24", cycle: 29.5, today: T });
eq("নিশ্চিত LMP থেকে গর্ভাবস্থা", [r.ok, r.patch.pregnancy], [true, { edd: "2027-07-03", lmp: "2026-09-24", cycle: 29.5, irregular: false, delivered: null, done: [] }]);
eq("পাতার হিসাব একই (১০ সপ্তাহ ২ দিন)", [pregInfo(r.patch.pregnancy, T).weeks, pregInfo(r.patch.pregnancy, T).rem, pregInfo(r.patch.pregnancy, T).lmpEntered], [10, 2, true]);
r = startPregnancy({ member: M0, lmp: "2026-09-24", cycle: "", today: T });
eq("চক্র না দিলে null (২৮ নীরবে নয়, লেবেল দেখায়)", [r.patch.pregnancy.cycle, r.patch.pregnancy.edd], [null, "2027-07-01"]);
eq("অবৈধ LMP", startPregnancy({ member: M0, lmp: "2026-02-30", today: T }).ok, false);
eq("ভবিষ্যৎ LMP", startPregnancy({ member: M0, lmp: "2026-12-06", today: T }).ok, false);
eq("অতি পুরোনো LMP", startPregnancy({ member: M0, lmp: "2025-12-01", today: T }).ok, false);
r = startPregnancy({ member: { ...M0, pregnancy: PG }, lmp: "2026-09-24", today: T, archiveOld: true });
eq("সক্রিয় থাকলে নতুন নয় (সম্মতি দিলেও)", [r.ok, r.active], [false, true]);
r = startPregnancy({ member: { ...M0, pregnancy: DEL }, lmp: "2027-09-01", today: "2027-10-01" });
eq("আগের প্রসব হওয়া তথ্য: সম্মতি ছাড়া নয়", [r.ok, r.needsArchive], [false, true]);
r = startPregnancy({ member: { ...M0, pregnancy: DEL }, lmp: "2027-09-01", today: "2027-10-01", archiveOld: true });
eq("সম্মতিতে পুরোনো তথ্য ইতিহাসে, মুছে না", [r.ok, r.patch.pregnancyHistory.length, r.patch.pregnancyHistory[0].delivered, r.patch.pregnancyHistory[0].lmp, r.patch.pregnancy.delivered], [true, 1, "2027-06-28", "2026-09-24", null]);
// ইনপুট বদলায় না
const frozen = JSON.parse(JSON.stringify(DEL)); startPregnancy({ member: { ...M0, pregnancy: DEL }, lmp: "2027-09-01", today: "2027-10-01", archiveOld: true }); predict({ records: R3, settings: {}, pregnancy: DEL, today: T });
eq("গর্ভাবস্থার ঘর অপরিবর্তিত", DEL, frozen);
eq("বাছাই: ক্রম", sortPeriods([{ start: "2026-09-24" }, { start: "2026-07-27" }, { start: "bad" }]).map((x) => x.start), ["2026-07-27", "2026-09-24"]);
console.log(bad ? `\n${bad}/${n} ব্যর্থ` : `\nসব ${n}টি পাস, TZ=${process.env.TZ || "default"}`); process.exit(bad ? 1 : 0);
