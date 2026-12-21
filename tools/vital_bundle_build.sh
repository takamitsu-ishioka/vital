#!/usr/bin/env bash
# Print one JSON object with everything the screens of web/live.html show
# besides the live heart rate: last night's sleep (stages, score, SpO2,
# breathing, HRV, ...), the last 24 hours (heart rate, steps, stress, skin
# temperature, SpO2), the last 7 days, and all of it on one time axis for
# the chart-recorder screen. Read from a Gadgetbridge database
# export, opened read-only. Tables the band does not fill come out empty.
set -euo pipefail

SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  echo "$SCRIPT_NAME: $1" >&2
  echo "usage: $SCRIPT_NAME <gadgetbridge_db> > bundle.json" >&2
  echo "example: $SCRIPT_NAME _fake/Gadgetbridge > web/_data.json" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "${BASH_SOURCE[0]}" >&2
  exit 2
}

[ "$#" -eq 1 ] || usage "Wrong number of arguments"
[ -f "$1" ] || usage "No such database: $1"
python3 "$SCRIPT_DIR/vital_bundle_build.py" "$1"
echo "$SCRIPT_NAME: done. Next: put it at web/_data.json and run vital_server_setup.sh" >&2
