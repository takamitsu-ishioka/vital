#!/usr/bin/env bash
# Put this repository's web/ on the vital server and serve it over https with
# Caddy (which gets the certificate by itself). Idempotent: run it again after
# any change to web/. Caddy keeps no access log (visitors' IPs stay out).
# The pages have no server part: the live heart rate never reaches the server.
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
rsync -a --delete "$REPO_DIR/web/" "$HOST:/srv/vital/"
printf '{\n\tlog default {\n\t\texclude http.log.error http.log.access\n\t}\n}\n\n%s {\n\troot * /srv/vital\n\tfile_server\n}\n' "$DOMAIN" \
  | ssh "$HOST" 'sudo tee /etc/caddy/Caddyfile >/dev/null && sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -1 && sudo systemctl reload-or-restart caddy'
echo "$SCRIPT_NAME: done. Next: open https://$DOMAIN/live.html on the phone (Chrome)." >&2
