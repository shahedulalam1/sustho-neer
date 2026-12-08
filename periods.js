// মাসিক ট্র্যাকার: হিসাব ও নিয়ম। ব্রাউজারের কিছু লাগে না, তাই আলাদা পরীক্ষা করা যায়।
// গর্ভাবস্থার তথ্য (pregnancy) এখানে শুধু পড়া হয়; এই ফাইল কখনও তা বদলায় না।
import { addDays, diff, isDate, pregInfo, validCycle, eddFromLmpCycle } from "./pregnancy.js";

export const AVG_RANGE = [15, 60];       // এর বাইরের ব্যবধান গড়ে ধরা হয় না (রেকর্ড বাদ পড়া বা বড় ফাঁক ধরা হয়)
export const REGULAR_RANGE = [21, 35];   // এর বাইরের চক্র "অনিয়মিত" চিহ্নিত
export const MAX_DURATION = 21;          // শুরু থেকে শেষ সর্বোচ্চ কত দিন

export const sortPeriods = (list) => [...(list || [])].filter((p) => p && isDate(p.start)).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));

// গর্ভাবস্থা কোন অবস্থায়: none | active | delivered
export function pregState(pg, today) {
  const pi = pg ? pregInfo(pg, today) : null;
  if (!pi) return { state: "none" };
  if (pi.delivered) return { state: "delivered", delivered: pi.delivered, base: pi.base };
  return { state: "active", base: pi.base, pi };
}

// একটি মাসিকের রেকর্ড যাচাই। others = এই রেকর্ড বাদে বাকিগুলো
export function validatePeriod({ start, end }, others, today, ps) {
  if (!isDate(start)) return "শুরুর তারিখটি ঠিক নয়।";
  if (start > today) return "শুরুর তারিখ আজকের পরে হতে পারে না।";
  if (end) {
    if (!isDate(end)) return "শেষের তারিখটি ঠিক নয়।";
    if (end < start) return "শেষের তারিখ শুরুর আগে হতে পারে না।";
    if (end > today) return "শেষের তারিখ আজকের পরে হতে পারে না।";
    if (diff(start, end) > MAX_DURATION) return `শুরু থেকে শেষ ${MAX_DURATION} দিনের বেশি হতে পারে না।`;
  }
  if ((others || []).some((p) => p.start === start)) return "এই শুরুর তারিখে আগেই একটি রেকর্ড আছে।";
  // গর্ভাবস্থা চলাকালে শুধু আগের ইতিহাস (গর্ভাবস্থা শুরুর দিন বা তার আগের) লেখা যায়
  if (ps && ps.state === "active" && start > ps.base) return "গর্ভাবস্থা চলছে, তার পরের তারিখে মাসিকের রেকর্ড দেওয়া যায় না। শুধু আগের ইতিহাস যোগ করা যায়।";
  if (ps && ps.state === "delivered" && start < ps.delivered) return "প্রসবের তারিখের আগের তারিখ দেওয়া যায় না।";
  return null;
}

// পরপর দুই মাসিকের শুরুর ব্যবধান = চক্র। গর্ভাবস্থা ও বড় ফাঁকের ব্যবধান গড় থেকে বাদ।
export function cyclesOf(list, ps) {
  const s = sortPeriods(list), out = [];
  for (let i = 1; i < s.length; i++) {
    const from = s[i - 1].start, to = s[i].start, len = diff(from, to);
    let flag = "ok", use = true;
    if (ps && ps.state === "delivered" && from <= addDays(ps.base, 0) && to >= ps.delivered) { flag = "pregnancy"; use = false; }
    else if (len < AVG_RANGE[0] || len > AVG_RANGE[1]) { flag = "gap"; use = false; }
    else if (len < REGULAR_RANGE[0] || len > REGULAR_RANGE[1]) flag = "irregular";
    out.push({ from, to, len, flag, use });
  }
  return out;
}

export function averageOf(cycles) {
  const used = cycles.filter((c) => c.use);
  if (!used.length) return null;
  const avg = used.reduce((a, c) => a + c.len, 0) / used.length;
  return { n: used.length, avg: Math.round(avg * 10) / 10, rounded: Math.round(avg) };
}

// পূর্বাভাস। settings = সদস্যের periodSettings ({ manualCycle, test:{for,status,at} })
export function predict({ records, settings, pregnancy, today }) {
  const ps = pregState(pregnancy, today);
  const s = sortPeriods(records);
  const cycles = cyclesOf(s, ps);
  const stats = averageOf(cycles);
  const manual = validCycle(settings && settings.manualCycle);
  const base = { ps, cycles, stats, manual, last: s.length ? s[s.length - 1] : null, latestCycle: cycles.length ? cycles[cycles.length - 1] : null };
  if (ps.state === "active") return { ...base, state: "paused" };
  if (!s.length) return { ...base, state: "empty" };
  if (ps.state === "delivered" && base.last.start < ps.delivered) return { ...base, state: "postpartum", delivered: ps.delivered };
  if (!stats && manual == null) return { ...base, state: "insufficient" };
  const source = manual != null ? "manual" : stats.n >= 2 ? "avg" : "single";
  const cycleUsed = manual != null ? Math.round(manual) : stats.rounded; // ২৯.৫ → ৩০
  const expected = addDays(base.last.start, cycleUsed);
  const daysLeft = diff(today, expected);
  const test = settings && settings.test && settings.test.for === base.last.start ? settings.test : null;
  return {
    ...base, state: "ok", source, cycleUsed, expected, daysLeft, passed: daysLeft < 0,
    missed: daysLeft < 0, test, alert: daysLeft < 0 && !test,
    irregular: cycles.some((c) => c.flag === "irregular"),
  };
}

// ---------- পজিটিভ পরীক্ষার পর গর্ভাবস্থা চালু ----------
// m = সদস্য; lmp = প্রশাসকের নিশ্চিত করা আসল শেষ মাসিকের প্রথম দিন; cycle = ঐচ্ছিক; archiveOld = আগের গর্ভাবস্থা ইতিহাসে সরানোর সম্মতি
// ফেরত: { ok:true, patch } অথবা { ok:false, error, needsArchive? }। নিজে কিছু লেখে না।
export function startPregnancy({ member, lmp, cycle, today, archiveOld }) {
  if (!isDate(lmp)) return { ok: false, error: "শেষ মাসিকের তারিখটি ঠিক নয়।" };
  if (lmp > today) return { ok: false, error: "শেষ মাসিকের তারিখ আজকের পরে হতে পারে না।" };
  if (diff(lmp, today) > 301) return { ok: false, error: "তারিখটি ঠিক মনে হচ্ছে না (৪৩ সপ্তাহের বেশি আগে)।" };
  const c = validCycle(cycle);
  const old = member && member.pregnancy && member.pregnancy.edd ? member.pregnancy : null; // শুধু done-সহ ভাঙা খোসা পুরোনো ধরা হয় না
  const pi = old ? pregInfo(old, today) : null;
  if (pi && !pi.delivered) return { ok: false, error: "এই সদস্যের গর্ভাবস্থার তথ্য আগেই চালু আছে। নতুন করে শুরু করা যাবে না।", active: true };
  const patch = {
    pregnancy: { edd: eddFromLmpCycle(lmp, c), lmp, cycle: c, irregular: false, delivered: null, done: [] },
  };
  if (old) {
    if (!archiveOld) return { ok: false, error: "আগের গর্ভাবস্থার তথ্য আছে। সেটি ইতিহাসে সরিয়ে রেখে নতুন শুরু করতে সম্মতি দিন।", needsArchive: true };
    patch.pregnancyHistory = [...(member.pregnancyHistory || []), { ...old, archivedAt: today }];
  }
  return { ok: true, patch };
}

export const TEST_LABEL = { positive: "পজিটিভ", negative: "নেগেটিভ", untested: "পরীক্ষা করা হয়নি" };
