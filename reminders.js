// ওষুধের সময়সূচি ও ফোনের ক্যালেন্ডারে যোগ করার ফাইল (.ics) তৈরি।
// এখানে ব্রাউজারের কোনো জিনিস লাগে না, তাই আলাদা করে পরীক্ষা করা যায়।

export const SLOTS = [
  { key: "morning", label: "সকাল", time: "08:00" },
  { key: "noon", label: "দুপুর", time: "14:00" },
  { key: "evening", label: "বিকাল", time: "18:00" },
  { key: "night", label: "রাত", time: "21:00" },
];
export const MEALS = { before: "খাবারের আগে", after: "খাবারের পরে", any: "যেকোনো সময়" };
export const ONGOING_DAYS = 90; // "চলমান" ওষুধের রিমাইন্ডার কত দিনের জন্য বানানো হবে

const bnDigits = (s) => String(s).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);
const pad = (n) => String(n).padStart(2, "0");

export function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function parseISO(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);

export function slotLabel(key) {
  return (SLOTS.find((s) => s.key === key) || {}).label || key;
}
// "21:00" -> "রাত ৯:০০" কিন্তু সময়ের নামসহ দেখানোর জন্য slot লাগে
export function timeText(slot) {
  const [h, m] = String(slot.time || "00:00").split(":").map(Number);
  const h12 = h % 12 || 12;
  return `${slotLabel(slot.key)} ${bnDigits(h12)}:${bnDigits(pad(m || 0))}`;
}

// বাকি দিন: null হলে চলমান
export function remainingDays(med, today = todayISO()) {
  if (!med.days) return null;
  const start = med.startDate || today;
  const elapsed = Math.max(0, diffDays(start, today));
  return Math.max(0, med.days - elapsed);
}

// ---------- ICS ----------
const esc = (s) =>
  String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// লাইন ৭৫ বাইটের বেশি হলে ভেঙে দেওয়া (বাংলা অক্ষর ভাঙা হয় না)
function fold(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = "", bytes = 0, limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) {
      out.push(cur);
      cur = " " + ch; bytes = 1 + n; limit = 75;
    } else {
      cur += ch; bytes += n;
    }
  }
  out.push(cur);
  return out.join("\r\n");
}
const fmtLocal = (d) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;

export function buildIcs({ memberName, medicines, now = new Date() }) {
  const today = todayISO(now);
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sustho Neer//BN//",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  let events = 0;
  for (const med of medicines) {
    if (med.active === false) continue;
    const left = remainingDays(med, today);
    if (left === 0) continue; // কোর্স শেষ
    const count = left === null ? ONGOING_DAYS : left;
    const startISO = med.startDate && med.startDate > today ? med.startDate : today;
    for (const slot of med.slots || []) {
      const [h, m] = String(slot.time || "08:00").split(":").map(Number);
      const s = parseISO(startISO);
      s.setHours(h || 0, m || 0, 0, 0);
      const e = new Date(s.getTime() + 15 * 60000);
      const title = `💊 ${med.name}${med.dose ? " (" + med.dose + ")" : ""}`;
      const desc = `${memberName}: ${med.name}${med.dose ? ", " + med.dose : ""}, ${MEALS[med.meal] || MEALS.any}${med.note ? ". " + med.note : ""}`;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${med.id}-${slot.key}@sustho-neer`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${fmtLocal(s)}`,
        `DTEND:${fmtLocal(e)}`,
        `RRULE:FREQ=DAILY;COUNT=${count}`,
        `SUMMARY:${esc(title)}`,
        `DESCRIPTION:${esc(desc)}`,
        "BEGIN:VALARM",
        "TRIGGER:-PT0M",
        "ACTION:DISPLAY",
        `DESCRIPTION:${esc(title)}`,
        "END:VALARM",
        "END:VEVENT"
      );
      events++;
    }
  }
  lines.push("END:VCALENDAR");
  return { text: lines.map(fold).join("\r\n") + "\r\n", events };
}
