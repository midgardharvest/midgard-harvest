#!/usr/bin/env bash
# From the dev machine: package the game and install it on the SNI-router VPS.
#   DOMAIN=example.com HOSTIP=<server ip> SSH_KEY=<path to your ssh key> bash deploy/push.sh   (GET_CERT=1 once DNS points there)
set -euo pipefail
: "${DOMAIN:?set DOMAIN}"; : "${HOSTIP:?set HOSTIP}"; SSH_KEY=${SSH_KEY:-$HOME/.ssh/id_ed25519}
cd "$(dirname "$0")/.."
node tools/export-artifacts.cjs >/dev/null
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
tar --exclude=node_modules --exclude=data --exclude=web/styleboard.html --exclude=web/meta-art.html -czf "$TMP/midgard-harvest.tgz" web game server package.json package-lock.json
O=(-i "$SSH_KEY" -o BatchMode=yes -o LogLevel=ERROR)
scp -q "${O[@]}" "$TMP/midgard-harvest.tgz" deploy/remote.sh "root@$HOSTIP:/tmp/"
ssh "${O[@]}" "root@$HOSTIP" "DOMAIN=$DOMAIN GET_CERT=${GET_CERT:-0} bash /tmp/remote.sh; rm -f /tmp/midgard-harvest.tgz /tmp/remote.sh"
