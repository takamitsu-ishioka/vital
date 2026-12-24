#!/bin/bash
# The whole way in real Chrome with the real server program: add a person, QR, agree, send, see, end.
# Uses Windows Chrome from WSL (it says it is an Android phone, as the patient page asks), without a window, with a profile that is thrown away.
set -uo pipefail
SCRIPT_NAME="$(basename "$0")"
if [ "$#" -ne 1 ]; then
  echo "$SCRIPT_NAME: Wrong number of arguments" >&2; echo "usage: $SCRIPT_NAME <port>" >&2; echo "example: $SCRIPT_NAME 8932" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "$0" >&2; exit 2
fi
HERE="$(cd "$(dirname "$0")" && pwd)"; TMP="$(mktemp -d)"; WIN="$(mktemp -d /mnt/c/Temp/vital_test_XXXXXX)"
mkdir "$TMP/web"; cp "$HERE"/../web/*.html "$HERE"/../web/*.js "$HERE/box_chrome.html" "$TMP/web/"
python3 "$HERE/box_site.py" "$TMP/web" "$TMP/boxes" "$1" >/dev/null 2>&1 & SERVER=$!
trap 'kill $SERVER; rm -rf "$TMP" "$WIN"' EXIT
for _ in $(seq 100); do curl -sf -m 2 -o /dev/null "http://localhost:$1/box_chrome.html" && break; sleep 0.1; done
curl -sf -m 2 -o /dev/null "http://localhost:$1/box_chrome.html" || { echo "$SCRIPT_NAME: the test server did not start on port $1. Next: try another port." >&2; exit 1; }
timeout 80 "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe" --headless --disable-gpu --user-agent="Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile" --enable-logging=stderr --user-data-dir="$(wslpath -w "$WIN")\\p" --virtual-time-budget=90000 --dump-dom "http://localhost:$1/box_chrome.html" >"$TMP/dom" 2>"$TMP/err"
sed -n '/<pre/,/<\/pre>/p' "$TMP/dom" | sed 's/<[^>]*>//g'
grep -a CONSOLE "$TMP/err"
if grep -q '<title>PASSED' "$TMP/dom"; then echo "$SCRIPT_NAME: passed. Next: nothing." >&2; else echo "$SCRIPT_NAME: FAILED. Next: read the FAIL lines above." >&2; exit 1; fi
