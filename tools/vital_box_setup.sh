#!/bin/bash
# Put the sealed-box program (server/) on a server as a service (idempotent).
# It listens on 127.0.0.1:8787 only; vital_server_setup.sh makes the web server
# pass /box/* to it. Boxes are kept in /var/lib/vital-box, encrypted by the pages.
set -euo pipefail
SCRIPT_NAME="$(basename "$0")"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

usage() {
  echo "$SCRIPT_NAME: $1" >&2
  echo "usage: $SCRIPT_NAME <ssh_host> [--dry-run]" >&2
  echo "example: $SCRIPT_NAME jibundev-vital --dry-run" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "${BASH_SOURCE[0]}" >&2
  exit 2
}
[ "$#" -ge 1 ] && [ "$#" -le 2 ] || usage "Wrong number of arguments"
HOST="$1"; [ "$#" -eq 1 ] || [ "$2" = "--dry-run" ] || usage "Unknown option: $2"

echo "== $SCRIPT_NAME" >&2
echo "   from: $REPO_DIR/server/  to: $HOST:/opt/vital/server/  service: vital-box (127.0.0.1:8787)" >&2
echo "   boxes: $HOST:/var/lib/vital-box (kept as they are)" >&2
if [ "$#" -eq 2 ]; then echo "$SCRIPT_NAME: dry run, nothing changed." >&2; exit 0; fi

rsync -a --rsync-path="sudo mkdir -p /opt/vital/server && sudo rsync" --chown=root:root "$REPO_DIR/server/vital_box.py" "$REPO_DIR/server/vital_box_serve.sh" "$HOST:/opt/vital/server/"
ssh "$HOST" 'sudo tee /etc/systemd/system/vital-box.service >/dev/null && sudo systemctl daemon-reload && sudo systemctl enable --quiet vital-box && sudo systemctl restart vital-box && sleep 1 && systemctl is-active vital-box' <<'UNIT'
[Unit]
Description=vital: sealed boxes between patients' phones and the clinic
After=network.target

[Service]
ExecStart=/opt/vital/server/vital_box_serve.sh /var/lib/vital-box 8787
DynamicUser=yes
StateDirectory=vital-box
StateDirectoryMode=0700
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
NoNewPrivileges=yes
MemoryMax=300M
Restart=on-failure

[Install]
WantedBy=multi-user.target
UNIT
echo "$SCRIPT_NAME: done. Next: run vital_server_setup.sh so that /box/* reaches it." >&2
