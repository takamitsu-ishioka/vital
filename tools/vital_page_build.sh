#!/usr/bin/env bash
# Read the TSV from vital_sample_extract.sh on stdin and print one HTML page
# (heart-rate graph with the normal range from <low> to <high> bpm, latest
# value, SpO2 range, steps). The page has no script and no external files.
set -euo pipefail

SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  echo "$SCRIPT_NAME: $1" >&2
  echo "usage: $SCRIPT_NAME <title> <low> <high> < samples.tsv > page.html" >&2
  echo "example: vital_sample_extract.sh _fake/Gadgetbridge 24 tsv | $SCRIPT_NAME 'バイタル（デモ）' 45 120 > _site/index.html" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "${BASH_SOURCE[0]}" >&2
  exit 2
}

[ "$#" -eq 3 ] || usage "Wrong number of arguments"
[[ "$2" =~ ^[1-9][0-9]*$ && "$3" =~ ^[1-9][0-9]*$ ]] || usage "low and high must be positive numbers"
[ "$2" -lt "$3" ] || usage "low must be below high"
python3 "$SCRIPT_DIR/vital_page_build.py" "$1" "$2" "$3"
echo "$SCRIPT_NAME: done. Next: open the page in a browser, or copy it to the server." >&2
