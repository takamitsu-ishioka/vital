#!/usr/bin/env bash
# Write a fake Gadgetbridge database (SQLite) for a HUAWEI Band, ending now:
# one activity sample a minute, plus sleep stages and sleep stats for each
# night, stress every 30 minutes and skin temperature every hour. Same table
# and column names as the real export, so every later step can be tried
# before the band arrives. The heart rate goes too high once (12 hours ago)
# and too low once (4 hours ago); SpO2 dips once in the last night.
set -euo pipefail

SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  echo "$SCRIPT_NAME: $1" >&2
  echo "usage: $SCRIPT_NAME <out_db> <days> <seed>" >&2
  echo "example: $SCRIPT_NAME _fake/Gadgetbridge 7 1" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "${BASH_SOURCE[0]}" >&2
  exit 2
}

[ "$#" -eq 3 ] || usage "Wrong number of arguments"
OUT="$1"; DAYS="$2"; SEED="$3"
[[ "$DAYS" =~ ^[1-9][0-9]*$ ]] || usage "Bad days: $DAYS"
[[ "$SEED" =~ ^[0-9]+$ ]] || usage "Bad seed: $SEED"
[ ! -e "$OUT" ] || { echo "$SCRIPT_NAME: $OUT exists. Next: remove it or choose another path." >&2; exit 1; }
mkdir -p "$(dirname "$OUT")"
python3 "$SCRIPT_DIR/vital_sample_fake.py" "$OUT" "$DAYS" "$SEED"
echo "$SCRIPT_NAME: done. Next: vital_sample_extract.sh $OUT <hours> tsv" >&2
