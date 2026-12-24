#!/bin/bash
# Serve the sealed boxes (/box/<id>) on 127.0.0.1:<port>, kept in <folder>.
# A web server in front gives https. The contents are encrypted by the pages:
# this program knows neither names nor values, and writes no log.
set -euo pipefail
SCRIPT_NAME="$(basename "$0")"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  echo "$SCRIPT_NAME: $1" >&2
  echo "usage: $SCRIPT_NAME <folder> <port>" >&2
  echo "example: $SCRIPT_NAME /srv/vital-box 8787" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "${BASH_SOURCE[0]}" >&2
  exit 2
}
[ "$#" -eq 2 ] || usage "Wrong number of arguments"
[[ "$2" =~ ^[0-9]+$ ]] || usage "Not a port: $2"
echo "$SCRIPT_NAME: boxes in $1, listening on 127.0.0.1:$2. Next: point /box/* of the web server here." >&2
exec python3 "$SCRIPT_DIR/vital_box.py" "$1" "$2"
