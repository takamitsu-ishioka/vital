#!/usr/bin/env bash
# Write a fake Gadgetbridge database (SQLite) with one HUAWEI Band sample a
# minute, ending now. It has the same tables and columns as the real export,
# so every later step can be tried before the band arrives. The heart rate
# goes too high once (12 hours ago) and too low once (4 hours ago).
set -euo pipefail

SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  echo "$SCRIPT_NAME: $1" >&2
  echo "usage: $SCRIPT_NAME <out_db> <days> <seed>" >&2
  echo "example: $SCRIPT_NAME _fake/Gadgetbridge 2 1" >&2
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
