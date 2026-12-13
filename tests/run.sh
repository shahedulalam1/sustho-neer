#!/usr/bin/env bash
# সব স্বয়ংক্রিয় পরীক্ষা চালায়। রিপোর মূল ফাইলে হাত দেয় না; কপি অস্থায়ী ফোল্ডারে হয়।
# ব্যবহার: bash tests/run.sh          (তিন টাইম জোনে সব স্যুট)
#          TZS="Asia/Dhaka" bash tests/run.sh
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
B="$(mktemp -d)"
trap 'rm -rf "$B"' EXIT

# ১) রিপোর *.js থেকে .mjs কপি (ইমপোর্ট নিজেদের মধ্যে ঘুরিয়ে; আসল ফায়ারবেস কনফিগের বদলে প্লেসহোল্ডার)
for f in "$ROOT"/*.js; do
  n="$(basename "$f" .js)"
  case "$n" in sw|firebase-config) continue;; esac
  sed -E 's#"\./firebase-config\.js"#"./cfg.mjs"#g; s#from "\./([A-Za-z0-9_-]+)\.js"#from "./\1.mjs"#g; s#import\("\./([A-Za-z0-9_-]+)\.js"\)#import("./\1.mjs")#g' "$f" > "$B/$n.mjs"
done
cp "$HERE"/*.mjs "$B"/

fail=0

# ২) সিনট্যাক্স-চেক
for f in "$ROOT"/*.js; do
  if ! node --check "$f" 2>/tmp/sn_syn.$$; then echo "✗ সিনট্যাক্স: $(basename "$f")"; cat /tmp/sn_syn.$$; fail=1; fi
done
rm -f /tmp/sn_syn.$$

# ৩) সব স্যুট, তিন টাইম জোনে
TZS="${TZS:-Asia/Dhaka America/Los_Angeles Pacific/Kiritimati}"
for tz in $TZS; do
  for s in t preg_t per_t dbl_t conc_t sw_t del_t sf_t sfui_t fb_t guard_t p2d_app_t vis_t wipe_t p1_app_t; do
    out="$(cd "$B" && REPO_ROOT="$ROOT" TZ="$tz" node "$s.mjs" 2>&1)"; code=$?
    last="$(printf '%s\n' "$out" | tail -1)"
    if [ $code -ne 0 ]; then
      echo "✗ [$tz] $s.mjs"; printf '%s\n' "$out" | grep -E '^✗' | head -20; fail=1
    else
      echo "✓ [$tz] $s.mjs: $last"
    fi
  done
done

# ৪) আসল ব্রাউজারে কনট্রাস্ট (Playwright না থাকলে নিজেই স্কিপ করে)
cout="$(node "$HERE/contrast_browser.cjs" 2>&1)"; ccode=$?
if [ $ccode -ne 0 ]; then echo "✗ কনট্রাস্ট (ব্রাউজার)"; printf '%s\n' "$cout" | tail -20; fail=1; else echo "✓ কনট্রাস্ট (ব্রাউজার): $(printf '%s\n' "$cout" | tail -1)"; fi

if [ $fail -ne 0 ]; then echo; echo "ব্যর্থ: কমিট করবেন না।"; exit 1; fi
echo; echo "সব পরীক্ষা পাস।"
