// P-1: লগআউটের পর স্থানীয় ক্যাশ মোছা। ক্রম, কখন চলে/চলে না, ব্যর্থতায় ভান নয়, কোন কী মোছে।
import { createLogoutFlow, wipeLocalData } from "./syncguard.mjs";
import { CARRY_TEXT, LOGOUT_TEXT } from "./syncui.mjs";

let fails = 0, unhandled = 0;
process.on("unhandledRejection", () => { unhandled++; });
const ok = (name, cond, extra = "") => { if (cond) console.log("✓", name); else { fails++; console.log("✗", name, extra); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const mk = ({ unresolved = false, terminateErr = null, clearErr = null, keys = null } = {}) => {
  const log = []; const ls = keys || { sn_unsynced: "1", sn_docsep_v2: "[\"ডা. এক\"]", sn_members_v3: "[{}]", sn_sugar_unit: "mmol", theme: "dark", other_app: "x" };
  const deps = {
    terminate: async () => { log.push("terminate"); if (terminateErr) throw terminateErr; },
    clear: async () => { log.push("clear"); if (clearErr) throw clearErr; },
    listKeys: () => Object.keys(ls), removeKey: (k) => { log.push("rm:" + k); delete ls[k]; },
    setFlag: () => { log.push("flag"); ls.sn_wipe_failed = "1"; }, reload: () => { log.push("reload"); },
  };
  const flow = createLogoutFlow({
    state: async () => ({ unresolved }), showDialog: () => log.push("dialog"), hideDialog: () => log.push("hide"),
    signOut: async () => { log.push("signOut"); }, afterSignOut: () => wipeLocalData(deps),
  });
  return { flow, log, ls, deps };
};

// ১) স্বাভাবিক: signOut → terminate → clear → কী মোছা → reload, এই ক্রমে
{ const { flow, log, ls } = mk(); const r = await flow.request();
  ok("ফল done", r === "done");
  const iS = log.indexOf("signOut"), iT = log.indexOf("terminate"), iC = log.indexOf("clear"), iR = log.indexOf("reload"), iK = log.findIndex((x) => x.startsWith("rm:"));
  ok("ক্রম: signOut < terminate < clear < কী মোছা < reload", iS >= 0 && iS < iT && iT < iC && iC < iK && iK < iR, log.join(","));
  ok("reload ঠিক একবার, flag নেই", log.filter((x) => x === "reload").length === 1 && !log.includes("flag"));
  ok("sn_ কী মোছে, শুধু sn_sugar_unit রাখে", !("sn_unsynced" in ls) && !("sn_docsep_v2" in ls) && !("sn_members_v3" in ls) && ls.sn_sugar_unit === "mmol", JSON.stringify(ls));
  ok("sn_ ছাড়া অন্য কী ছোঁয়নি", ls.theme === "dark" && ls.other_app === "x"); }
// ২) অমীমাংসিত থাকলে: ক্যাশ-মোছার কিছুই চলে না, signOut-ও নয়
{ const { flow, log } = mk({ unresolved: true }); const r = await flow.request();
  ok("অমীমাংসিত → asked", r === "asked");
  ok("অমীমাংসিত: signOut/terminate/clear/কী-মোছা/reload কিছুই নয়", !log.some((x) => ["signOut", "terminate", "clear", "reload", "flag"].includes(x) || x.startsWith("rm:")), log.join(",")); }
// ৩) "থাকুন" কিছুই মোছে না
{ const { flow, log, ls } = mk({ unresolved: true }); await flow.request(); const before = JSON.stringify(ls); log.length = 0;
  flow.stay();
  ok("থাকুন: শুধু ঘর বন্ধ, ক্যাশ/কী অক্ষত", log.join() === "hide" && JSON.stringify(ls) === before, log.join(",")); }
// ৪) "তবুও লগআউট": signOut একবার, ক্যাশ মোছা নয়, কী অক্ষত (জমা লেখা বাঁচে)
{ const { flow, log, ls } = mk({ unresolved: true }); await flow.request(); log.length = 0; const before = JSON.stringify(ls);
  const r = await flow.force();
  ok("তবুও লগআউট: signOut ঠিক একবার", r === "done" && log.filter((x) => x === "signOut").length === 1);
  ok("তবুও লগআউট: terminate/clear/কী-মোছা/reload নেই", !log.some((x) => ["terminate", "clear", "reload", "flag"].includes(x) || x.startsWith("rm:")) && JSON.stringify(ls) === before, log.join(",")); }
// ৫) clear ব্যর্থ: ভান নয় (ok:false), flag বসে, কী তবু মোছে, reload হয় (অ্যাপ আবার চালু)
{ const { deps, log, ls } = mk({ clearErr: new Error("failed-precondition") });
  const r = await wipeLocalData(deps);
  ok("clear ব্যর্থ → ok:false, step=clear", r.ok === false && r.step === "clear");
  ok("flag বসে (পরের শুরুতে জানানোর জন্য), পরে কী-মোছার পরেই", log.includes("flag") && log.indexOf("flag") > log.findIndex((x) => x.startsWith("rm:")) && ls.sn_wipe_failed === "1");
  ok("কী মোছা হয়েছে, reload হয়েছে", !("sn_unsynced" in ls) && log.includes("reload")); }
// ৬) terminate ব্যর্থ: clear ডাকা হয় না, reload নয়, কোনো কী মোছা নয়, flag বসে (অ্যাপ চালু থাকে)
{ const { deps, log, ls } = mk({ terminateErr: new Error("x") });
  const before = { ...ls };
  const r = await wipeLocalData(deps);
  ok("terminate ব্যর্থ → step=terminate", r.ok === false && r.step === "terminate");
  ok("clear/reload নয়", !log.includes("clear") && !log.includes("reload"));
  ok("কোনো কী মোছা হয়নি (removeKey ডাকা হয়নি)", !log.some((x) => x.startsWith("rm:")), log.join(","));
  const { sn_wipe_failed, ...rest } = ls;
  ok("সব আগের কী অক্ষত (sn_sugar_unit ও অন্য কী সহ), শুধু ফ্ল্যাগ যোগ", JSON.stringify(rest) === JSON.stringify(before), JSON.stringify(ls));
  ok("flag বসেছে ঠিক একবার", sn_wipe_failed === "1" && log.filter((x) => x === "flag").length === 1, log.join(","));
  ok("ক্রম: terminate < flag", log.indexOf("terminate") < log.indexOf("flag")); }
// ৬খ) terminate ব্যর্থ + setFlag ভাঙা: throw নয়, কী/reload/clear নয়
{ const { deps, log } = mk({ terminateErr: new Error("x") }); deps.setFlag = () => { throw new Error("quota"); };
  let threw = false, r; try { r = await wipeLocalData(deps); } catch (e) { threw = true; }
  ok("terminate ব্যর্থ + setFlag ভাঙা → throw নয়, step=terminate", !threw && r.ok === false && r.step === "terminate");
  ok("তবু কী/clear/reload নয়", !log.includes("clear") && !log.includes("reload") && !log.some((x) => x.startsWith("rm:"))); }
// ৭) ভাঙা সহায়ক কিছুই ভাঙে না
{ const { deps } = mk(); deps.listKeys = () => { throw new Error("storage"); }; deps.reload = () => { throw new Error("rl"); };
  let threw = false; let r; try { r = await wipeLocalData(deps); } catch (e) { threw = true; }
  ok("listKeys/reload ভাঙলেও throw করে না", !threw && r.ok === true); }
// ৮) বার্তা: নতুন কেসেও নিষিদ্ধ শব্দ নেই; লগআউট-বার্তায় ক্যাশ-থাকার কথা আছে
{ const F = /✔|সফল|সিঙ্ক হয়েছে|সেভ হয়েছে/;
  ok("wipefail বার্তায় নিষিদ্ধ শব্দ নেই, ক্যাশ-মোছা-হয়নি বলে", !F.test(CARRY_TEXT.wipefail) && CARRY_TEXT.wipefail.includes("মোছা যায়নি"));
  ok("লগআউট-ঘরের বার্তা: ক্যাশ মোছা হবে না জানায়, নিষিদ্ধ শব্দ নেই", LOGOUT_TEXT.includes("মোছা হবে না") && !F.test(LOGOUT_TEXT)); }
ok("unhandledRejection ০", (await sleep(30), unhandled === 0), String(unhandled));
console.log(fails ? `\n${fails}টি ব্যর্থ` : "\nসব পরীক্ষা পাস");
process.exit(fails ? 1 : 0);
