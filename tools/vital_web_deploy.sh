#!/usr/bin/env bash
# Put the changed files of web/ on the server that is already set up (vital_server_setup.sh does the first time).
# Shows what would change, then waits for a line on stdin: "yes" goes on, anything else changes nothing.
# Keeps a copy of what was there (~/before_<time> on the server), sends scripts before pages, deletes nothing, and compares
# every file as it is served with the one here. --dry-run only shows what would change.
# Exit: 0 done or nothing to do, 1 failed, 2 wrong use, 3 not approved.
set -euo pipefail
SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$SCRIPT_NAME"
usage() {
  echo "$SCRIPT_NAME: $1" >&2; echo "usage: $SCRIPT_NAME <ssh_host> <domain> [--dry-run]" >&2
  echo "example: $SCRIPT_NAME jibundev-vital vital.jibundev.starship.jp --dry-run" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "$SELF" >&2; exit 2
}
[ "$#" -ge 2 ] && [ "$#" -le 3 ] || usage "Wrong number of arguments"
[ "$#" -eq 2 ] || [ "$3" = "--dry-run" ] || usage "Unknown option: $3"
HOST="$1"; DOMAIN="$2"; cd "$(dirname "$SELF")/../web"
FILES=(.well-known/assetlinks.json *.js *.html) # scripts first: a new page must not meet an old script
OUT="$(mktemp -d)"; trap 'rm -rf "$OUT"' EXIT; mkdir "$OUT/.well-known"
export DOMAIN OUT
compare() { # prints the names of the files that are not served as they are here
  printf '%s\n' "${FILES[@]}" | xargs -P 6 -I{} sh -c '
    code=$(curl -s -m 20 -o "$OUT/{}" -w "%{http_code}" "https://$DOMAIN/{}") || { echo "{} unreachable" >>"$OUT/errors"; exit 0; }
    case "$code" in 200) cmp -s "$OUT/{}" "{}" || echo "{}";; 404) echo "{}";; *) echo "{} $code" >>"$OUT/errors";; esac'
  if [ -e "$OUT/errors" ]; then cat "$OUT/errors" >&2; echo "$SCRIPT_NAME: could not compare. Next: look at the server." >&2; return 1; fi
}
echo "$SCRIPT_NAME: from $PWD to $HOST:/srv/vital, served at https://$DOMAIN/" >&2
DIFFERENT="$(compare)"
[ -n "$DIFFERENT" ] || { echo "$SCRIPT_NAME: all ${#FILES[@]} files are already there. Next: nothing." >&2; exit 0; }
CHANGED=(); for f in "${FILES[@]}"; do if grep -qx "$f" <<<"$DIFFERENT"; then CHANGED+=("$f"); fi; done
printf 'would put: %s\n' "${CHANGED[@]}" >&2
[ "$#" -eq 2 ] || { echo "$SCRIPT_NAME: dry run, nothing changed." >&2; exit 0; }
echo "$SCRIPT_NAME: put these ${#CHANGED[@]} files on the public server? (yes / no)" >&2
read -r ANSWER || ANSWER=""
[ "$ANSWER" = yes ] || { echo "$SCRIPT_NAME: not approved, nothing changed." >&2; exit 3; }
BEFORE="before_$(date +%Y%m%d_%H%M%S)"
ssh -n -o ConnectTimeout=15 "$HOST" "cp -a /srv/vital ~/$BEFORE"
for f in "${CHANGED[@]}"; do rsync -tR "$f" "$HOST:/srv/vital/"; done
LEFT="$(compare)"
if [ -n "$LEFT" ]; then echo "$SCRIPT_NAME: still different: $LEFT. Next: look at the server; the old files are in ~/$BEFORE there." >&2; exit 1; fi
echo "$SCRIPT_NAME: done, all ${#FILES[@]} files served as they are here. The old ones: $HOST:~/$BEFORE. Next: reload the clinic's page." >&2
