#!/usr/bin/env bash
# Build the Android app and put it in a folder that the phone can see (Google Drive, for example).
# After building, waits for a line on stdin: "yes" copies it, anything else leaves the folder as it is.
# <android_dir> and <page>: see app/vital_app_build.sh. The app is kept in _app/ here as well.
# Exit: 0 done, 1 failed, 2 wrong use, 3 not approved.
set -euo pipefail
SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$SCRIPT_NAME"; REPO="$(dirname "$(dirname "$SELF")")"
usage() {
  echo "$SCRIPT_NAME: $1" >&2; echo "usage: $SCRIPT_NAME <android_dir> <page> <folder>" >&2
  echo "example: $SCRIPT_NAME ~/android trial.html \"\$GDRIVE\"" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "$SELF" >&2; exit 2
}
[ "$#" -eq 3 ] || usage "Wrong number of arguments"
[ -d "$3" ] || usage "No such folder: $3"
case "$2" in band.html) NAME=JibunDevVital.apk;; trial.html) NAME=JibunDevVital_trial.apk;; *) usage "The page must be band.html or trial.html";; esac
APK="$REPO/_app/$NAME"
"$REPO/app/vital_app_build.sh" "$1" "$2" "$APK"
python3 -I - "$APK" "$2" "$REPO" <<'P'
import re, sys, zipfile
apk, page, repo = sys.argv[1:]
z = zipfile.ZipFile(apk); bad = z.testzip()
got = z.read("assets/web/" + page).decode()
wrong = [n for n in re.findall(r'src="([a-z_]+\.js)', got)
         if z.read("assets/web/" + n) != open(f"{repo}/{'app' if n == 'bluetooth.js' else 'web'}/{n}", "rb").read()]
if bad or wrong or z.read("assets/start").decode().strip() != page: sys.exit(f"the app does not hold what it should: {bad} {wrong}")
P
if [ -e "$3/$NAME" ]; then WHAT="replace"; else WHAT="put"; fi
echo "$SCRIPT_NAME: $WHAT $3/$NAME? (yes / no)" >&2
read -r ANSWER || ANSWER=""
[ "$ANSWER" = yes ] || { echo "$SCRIPT_NAME: not approved, nothing copied. The app is at $APK" >&2; exit 3; }
cp "$APK" "$3/$NAME"; cmp "$APK" "$3/$NAME"
echo "$SCRIPT_NAME: done. Next: on the phone, open $NAME, choose the package installer, and update." >&2
