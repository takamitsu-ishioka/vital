#!/usr/bin/env bash
# Read the TSV from vital_sample_extract.sh on stdin and print the spells
# where the heart rate stayed below <low> or above <high> bpm for at least
# <minutes> minutes (start, end, low|high, peak). Prints only the header when
# there is nothing. Sending the notice is a separate step.
set -euo pipefail

SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  echo "$SCRIPT_NAME: $1" >&2
  echo "usage: $SCRIPT_NAME <low> <high> <minutes> < samples.tsv" >&2
  echo "example: vital_sample_extract.sh _fake/Gadgetbridge 24 tsv | $SCRIPT_NAME 45 120 5" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "${BASH_SOURCE[0]}" >&2
  exit 2
}

[ "$#" -eq 3 ] || usage "Wrong number of arguments"
for v in "$@"; do [[ "$v" =~ ^[1-9][0-9]*$ ]] || usage "Not a positive number: $v"; done
[ "$1" -lt "$2" ] || usage "low must be below high"
python3 "$SCRIPT_DIR/vital_alert_check.py" "$1" "$2" "$3"
echo "$SCRIPT_NAME: done. Next: send new spells with vital_alert_notify.sh" >&2
