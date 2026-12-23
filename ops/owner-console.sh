#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID == 0 && $(hostname -s) == KMJ-elite && -t 0 && -t 1 ]]
exec 8>/run/kmj-kristi-console.lock
flock -n 8
dir=kmj-kristi-claw-1797942818
[[ -d /var/lib/private/$dir/src ]]
dest=$(mktemp -d /opt/kmj-kristi-status/console.XXXXXXXX)
trap 'rm -rf -- "$dest"' EXIT
install -m 0644 integrations/wa-console.mjs "$dest/"
chmod 755 "$dest"
node=$(readlink -f "/proc/$(systemctl show kmj-kristi-worker.service -p MainPID --value)/exe")
[[ $node =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+$ && $(stat -c %u "$node") == 0 && -z $(find "$node" -perm /022 -print) ]]
# Import the deployed owner filter via a separate copy to keep the worker directory private.
mkdir -m 755 "$dest/integrations"
mv "$dest/wa-console.mjs" "$dest/integrations/"
install -m 0644 /opt/kmj-kristi-status/app/{channels.js,package.json} "$dest/"
install -m 0644 /opt/kmj-kristi-status/app/integrations/owner.mjs "$dest/integrations/"
run(){
  local opts=(--pipe -p PrivateNetwork=yes -p RuntimeMaxSec=45)
  if [[ $1 == link ]]; then opts=(--pty -p IPAddressDeny=link-local -p RuntimeMaxSec=3600); fi
  systemd-run --quiet --wait --collect "${opts[@]}" --unit="$dir" -p DynamicUser=yes -p "StateDirectory=$dir kmj-kristi-owner-wa" -p StateDirectoryMode=0700 \
    -p WorkingDirectory="/var/lib/$dir/src" -p SupplementaryGroups=kmjkristichannel -p PrivateTmp=yes -p ProtectHome=yes -p ProtectSystem=strict \
    -p PrivateDevices=yes -p NoNewPrivileges=yes -p CapabilityBoundingSet= -p TasksMax=128 -p MemoryMax=1G -p CPUQuota=100% \
    -p 'InaccessiblePaths=-/srv -/var/lib/kmj-kristi-worker -/var/lib/kmj-kristi-enrollment -/etc/kmj-modelfabric -/run/dbus -/run/docker.sock' \
    /usr/bin/env -i HOME=/var/lib/kmj-kristi-owner-wa PATH="${node%/*}:/usr/bin:/bin" "$node" "$dest/integrations/wa-console.mjs" "$1"
}
url=$(cat /var/lib/kmj-kristi-worker/dashboard.url)
dashboard=FAIL
if [[ $url =~ ^http://127\.0\.0\.1:18743/[a-f0-9]{48}$ ]] &&
  printf 'url = "%s"\n' "$url" | curl -qfsS --max-time 4 --noproxy '*' --config - |
  "$node" -e 'const s=require("fs").readFileSync(0,"utf8");if(!["Mission Control","speechSynthesis","हिंदी","Listen in English"].every(x=>s.includes(x)))process.exit(1)'; then dashboard=PASS; fi
unset url
wa=FAIL
if run check </dev/null; then wa=PASS; fi
receipt(){
  printf 'DASHBOARD_HTML=%s WA_PREFLIGHT=%s VOICE_HARDWARE=UNVERIFIED PAIRING=UNVERIFIED LINK_RC=%s\n' "$dashboard" "$wa" "$1" |
  runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin bash -c 'set -eu; umask 077; cd /srv/kmj-kristi-dev-e0a116787479; test ! -L state; cd state; tmp=$(mktemp .console.XXXXXXXX); cat > "$tmp"; mv -T "$tmp" kristi-console.txt; cat kristi-console.txt'
}
receipt NOT_STARTED
[[ $wa == PASS ]]
read -r -p 'Type LINK to connect a separate WhatsApp account for terminal-only status, or Enter to exit: ' answer
if [[ $answer == LINK ]]; then
  rc=0
  run link || rc=$?
  receipt "$rc"
  exit "$rc"
fi
