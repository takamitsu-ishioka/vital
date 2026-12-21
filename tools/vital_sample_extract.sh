#!/usr/bin/env bash
# Print the last <hours> of heart rate, SpO2 and steps from a Gadgetbridge
# database export (the file Gadgetbridge's auto export writes, named
# "Gadgetbridge"). One line a minute, local time. Values the band did not
# measure are empty. The database is opened read-only.
set -euo pipefail

SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  echo "$SCRIPT_NAME: $1" >&2
  echo "usage: $SCRIPT_NAME <gadgetbridge_db> <hours> <tsv|json>" >&2
  echo "example: $SCRIPT_NAME _fake/Gadgetbridge 24 tsv" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "${BASH_SOURCE[0]}" >&2
  exit 2
}

[ "$#" -eq 3 ] || usage "Wrong number of arguments"
DB="$1"; HOURS="$2"; FMT="$3"
[ -f "$DB" ] || usage "No such database: $DB"
[[ "$HOURS" =~ ^[1-9][0-9]*$ ]] || usage "Bad hours: $HOURS"
[[ "$FMT" =~ ^(tsv|json)$ ]] || usage "Bad format: $FMT"
python3 "$SCRIPT_DIR/vital_sample_extract.py" "$DB" "$HOURS" "$FMT"
echo "$SCRIPT_NAME: done. Next: pipe the tsv into vital_page_build.sh or vital_alert_check.sh" >&2
