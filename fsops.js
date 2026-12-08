// Firestore-এর বহু-ধাপের কাজ। F ও db প্যারামিটার হিসেবে আসে, তাই নকল Firestore দিয়ে পরীক্ষা করা যায়।

// সদস্য ও তার সব উপ-তালিকা মোছা (সেরা চেষ্টা; ক্লায়েন্ট থেকে একধাপে নিশ্চিত মোছা সম্ভব নয়):
// ১) সদস্যে deleting চিহ্ন, ২) সব উপ-তালিকা ব্যাচে মোছা, ৩) আবার পড়ে যাচাই (নতুন কিছু ঢুকলে আবার মোছা),
// ৪) যাচাই ফাঁকা হলে তবেই সদস্যের নথি মোছা। যাচাই না মিললে নথি থেকে যায় (চিহ্নসহ), আবার চেষ্টা করা যায়।
export const SUBS = ["medicines", "readings", "visits", "visitImages", "vaccines", "periods"];
const BATCH = 400;

async function sweep(F, db, id, subs) {
  let found = 0;
  for (const sub of subs) {
    const snap = await F.getDocs(F.collection(db, "members", id, sub));
    found += snap.docs.length;
    for (let i = 0; i < snap.docs.length; i += BATCH) {
      const b = F.writeBatch(db);
      for (const d of snap.docs.slice(i, i + BATCH)) b.delete(d.ref);
      await b.commit();
    }
  }
  return found;
}

export async function purgeMemberDocs(F, db, id, { subs = SUBS, maxPasses = 5 } = {}) {
  await F.setDoc(F.doc(db, "members", id), { deleting: true }, { merge: true });
  let clean = false, passes = 0;
  while (passes < maxPasses && !clean) {
    passes++;
    clean = (await sweep(F, db, id, subs)) === 0;
  }
  if (!clean) { const e = new Error("সব উপ-তথ্য মোছা যায়নি"); e.incomplete = true; throw e; }
  await F.deleteDoc(F.doc(db, "members", id));
  return { passes };
}
