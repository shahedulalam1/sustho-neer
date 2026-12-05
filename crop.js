// ছবি ক্রপের হিসাব (ব্রাউজারের কিছু লাগে না)। ফ্রেম F×F বর্গ; ছবি ফ্রেম ঢেকে থাকে।
export const MAX_ZOOM = 8;

// ছবির বড় দিক যেন ফ্রেম ঢাকে: zoom=1 মানে ছোট দিক ঠিক ফ্রেমের মাপ
export const baseScale = (w, h, F) => F / Math.min(w, h);

// অফসেট (ফ্রেমের কেন্দ্র থেকে ছবির কেন্দ্র কতটা সরেছে) এমনভাবে বেঁধে দেওয়া যেন ফ্রেমের ভেতর ফাঁকা না থাকে
export function clampOffset({ w, h, F, zoom }, ox, oy) {
  const sc = baseScale(w, h, F) * zoom;
  const mx = Math.max(0, (w * sc - F) / 2), my = Math.max(0, (h * sc - F) / 2);
  return { ox: Math.min(mx, Math.max(-mx, ox)), oy: Math.min(my, Math.max(-my, oy)) };
}

// মূল ছবির যে অংশ ফ্রেমে দেখা যাচ্ছে: { sx, sy, size }
export function cropRect({ w, h, F, zoom, ox, oy }) {
  const sc = baseScale(w, h, F) * zoom;
  const size = F / sc;
  return { sx: (w * sc / 2 - ox - F / 2) / sc, sy: (h * sc / 2 - oy - F / 2) / sc, size };
}
