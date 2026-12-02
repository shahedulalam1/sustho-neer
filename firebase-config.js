// Firebase সেটআপ: Firebase Console > Project settings > Your apps > Web app থেকে
// মানগুলো এখানে বসান। না বসালে অ্যাপ "ডেমো মোডে" চলবে (তথ্য শুধু এই ফোনে থাকবে)।
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT",
  appId: "YOUR_APP_ID",
};
// কে ঢুকতে পারবে, তা ঠিক করে Firebase-এর নিরাপত্তা নিয়ম (firestore.rules)। ইমেইল এখানে লিখবেন না,
// কারণ এই ফাইল ওয়েবে সবার দেখার মতো থাকে।
