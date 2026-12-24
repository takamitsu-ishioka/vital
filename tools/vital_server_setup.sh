#!/usr/bin/env bash
# Put this repository's web/ on the vital server and serve it over https with
# Caddy (which gets the certificate by itself). Idempotent: run it again after
# any change to web/. Caddy keeps no access log (visitors' IPs stay out).
# Browsers must ask for a newer page each time (no-cache): a phone once kept reading
# the band with an old page after a fix was out.
# /box/* goes to the sealed-box program (vital_box_setup.sh, run it first): it holds only
# what the pages have encrypted, the live heart rate (while a patient shows it) included.
set -euo pipefail

SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(dirname "$SCRIPT_DIR")"

usage() {
  echo "$SCRIPT_NAME: $1" >&2
  echo "usage: $SCRIPT_NAME <ssh_host> <domain> [--dry-run]" >&2
  echo "example: $SCRIPT_NAME jibundev-vital vital.jibundev.starship.jp --dry-run" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "${BASH_SOURCE[0]}" >&2
  exit 2
}

[ "$#" -ge 2 ] && [ "$#" -le 3 ] || usage "Wrong number of arguments"
HOST="$1"; DOMAIN="$2"; DRY_RUN=0
if [ "$#" -eq 3 ]; then [ "$3" = "--dry-run" ] || usage "Unknown option: $3"; DRY_RUN=1; fi
[ -d "$REPO_DIR/web" ] || usage "No web/ in $REPO_DIR"

echo "== $SCRIPT_NAME" >&2
echo "   from: $REPO_DIR/web/  to: $HOST:/srv/vital/  served at: https://$DOMAIN/" >&2
if [ "$DRY_RUN" -eq 1 ]; then
  echo "$SCRIPT_NAME: dry run, nothing changed." >&2; exit 0
fi

ssh "$HOST" 'command -v caddy >/dev/null || { sudo apt-get -qq update && sudo DEBIAN_FRONTEND=noninteractive apt-get -qq install -y caddy rsync >/dev/null; }; sudo mkdir -p /srv/vital && sudo chown "$USER" /srv/vital'
# _data.json: sample data of an older version, left alone on the server.
rsync -a --delete --exclude /_data.json --exclude /_data.json.new "$REPO_DIR/web/" "$HOST:/srv/vital/"
[ -f "$REPO_DIR/web/_data.json" ] && rsync -a --ignore-existing "$REPO_DIR/web/_data.json" "$HOST:/srv/vital/_data.json"
printf '{\n\tlog default {\n\t\texclude http.log.error http.log.access\n\t}\n}\n\n%s {\n\troot * /srv/vital\n\theader ?Cache-Control no-cache\n\treverse_proxy /box/* 127.0.0.1:8787\n\tfile_server\n}\n' "$DOMAIN" \
  | ssh "$HOST" 'sudo tee /etc/caddy/Caddyfile >/dev/null && sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -1 && sudo systemctl reload-or-restart caddy'
echo "$SCRIPT_NAME: done. Next: open https://$DOMAIN/live.html on the phone (Chrome)." >&2
