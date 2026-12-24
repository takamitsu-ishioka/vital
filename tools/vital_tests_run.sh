#!/usr/bin/env bash
# Run every test: all the Node ones (tests/*.js that say "Run: node ...") at the same time, then the whole way in real
# Chrome by itself (it is slower beside others). <port> is a free port on this PC for the Chrome part.
set -uo pipefail
SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
usage() {
  echo "$SCRIPT_NAME: $1" >&2; echo "usage: $SCRIPT_NAME <port>" >&2; echo "example: $SCRIPT_NAME 8950" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "tools/$SCRIPT_NAME" >&2; exit 2
}
[ "$#" -eq 1 ] || usage "Wrong number of arguments"
[[ "$1" =~ ^[0-9]{4,5}$ ]] || usage "The port must be a number"
OUT="$(mktemp -d)"; trap 'rm -rf "$OUT"' EXIT; FAILED=0; declare -A JOB
for f in $(grep -l 'Run: node tests/' tests/*.js); do
  timeout 60 node --no-warnings "$f" >"$OUT/$(basename "$f")" 2>&1 & JOB[$f]=$!
done
[ "${#JOB[@]}" -gt 0 ] || { echo "$SCRIPT_NAME: found no tests" >&2; exit 1; }
for f in "${!JOB[@]}"; do
  if wait "${JOB[$f]}"; then echo "ok      $f"; else echo "FAILED  $f"; tail -15 "$OUT/$(basename "$f")"; FAILED=1; fi
done
if tests/box_chrome.sh "$1" >"$OUT/chrome" 2>&1; then echo "ok      tests/box_chrome.sh"; else echo "FAILED  tests/box_chrome.sh"; tail -15 "$OUT/chrome"; FAILED=1; fi
if [ "$FAILED" -eq 0 ]; then echo "$SCRIPT_NAME: all $((${#JOB[@]} + 1)) passed. Next: tools/vital_web_deploy.sh, or commit." >&2
else echo "$SCRIPT_NAME: something failed. Next: read the lines under FAILED. Do not deploy." >&2; fi
exit "$FAILED"
