#!/usr/bin/env bash
# Draw the map of vital: what it gives (narrow sense, green), what it lives among (broad sense), and what makes it (JibunDev, the onion).
# Which part is used where is read from the pages themselves; only the short descriptions are written in vital_map_build.py.
# Prints one SVG. Fails when a part has no description, or a description has no part.
set -euo pipefail
SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ "$#" -ne 1 ] || [ ! -d "$1/web" ]; then
  echo "$SCRIPT_NAME: Give the folder of the vital repository" >&2; echo "usage: $SCRIPT_NAME <vital_dir> > map.svg" >&2; echo "example: $SCRIPT_NAME . > _map.svg" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "$HERE/$SCRIPT_NAME" >&2; exit 2
fi
python3 "$HERE/vital_map_build.py" "$1"
echo "$SCRIPT_NAME: done. Next: open the SVG in a browser." >&2
