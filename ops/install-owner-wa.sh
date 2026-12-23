#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
dir=kmj-kristi-claw-1797942818
unit=$dir.service
dest=/opt/kmj-kristi-status/owner-service
file=/etc/systemd/system/$unit
render(){
cat <<UNIT
[Unit]
Description=Kristi WhatsApp owner status replies
After=network-online.target kmj-kristi-status.socket kmj-kristi-worker.service
Wants=network-online.target kmj-kristi-status.socket
StartLimitIntervalSec=600
StartLimitBurst=8
[Service]
Type=simple
DynamicUser=yes
StateDirectory=$dir kmj-kristi-owner-wa
StateDirectoryMode=0700
RuntimeDirectory=kmj-kristi-wa
RuntimeDirectoryMode=0700
WorkingDirectory=/var/lib/$dir/src
SupplementaryGroups=kmjkristichannel
ExecStart=/usr/bin/env -i HOME=/var/lib/kmj-kristi-owner-wa PATH=${node%/*}:/usr/bin:/bin $node $dest/integrations/wa-console.mjs owner-replies
Restart=on-failure
RestartSec=20s
RestartPreventExitStatus=61 62 63 64 65 70 71 72 74 76 81
UMask=0077
NoNewPrivileges=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=yes
CapabilityBoundingSet=
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
IPAddressDeny=link-local
InaccessiblePaths=-/srv -/var/lib/kmj-kristi-worker -/var/lib/kmj-kristi-enrollment -/etc/kmj-modelfabric -/run/dbus -/run/docker.sock
MemoryMax=1G
CPUQuota=100%
TasksMax=128
StandardOutput=null
StandardError=null
[Install]
WantedBy=multi-user.target
UNIT
}
if [[ ${1:-} == --render ]]; then node=/usr/bin/node; render; exit; fi
[[ ${1:-} == --owner-replies && $EUID == 0 && $(hostname -s) == KMJ-elite ]]
echo '0b965c8b72d1261c6c76940d87d9aac3412fee37a6c92d9b6bb1b2e3a7f5e030  integrations/wa-console.mjs' | sha256sum -c -
exec 8>/run/kmj-kristi-console.lock
flock -n 8 || { echo STOP_INTERACTIVE_CONSOLE_FIRST; exit 1; }
exec 9>/run/kmj-kristi-worker.lock
flock -n 9
pid(){ systemctl show "$1" -p MainPID --value; }
worker=kmj-kristi-worker.service
agent=kmj-codebridge-kmj-kristi.service
wp=$(pid "$worker")
ap=$(pid "$agent")
stable(){
  [[ $wp =~ ^[1-9][0-9]*$ && $ap =~ ^[1-9][0-9]*$ && $(pid "$worker") == "$wp" && $(pid "$agent") == "$ap" ]] || return 1
  systemctl is-active --quiet kmj-kristi-status.socket
}
stable
node=$(readlink -f "/proc/$wp/exe")
[[ $node =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+$ && $(stat -c %u "$node") == 0 && -z $(find "$node" -perm /022 -print) ]]
[[ -d /var/lib/private/$dir/src && -d /var/lib/private/kmj-kristi-owner-wa ]]
[[ ! -e $dest && ! -L $dest && ! -e $file && ! -L $file ]]
[[ $(systemctl show "$unit" -p LoadState --value || true) == not-found ]] || { echo CONSOLE_UNIT_STILL_PRESENT; exit 1; }
receipt(){
  printf 'WA_SERVICE=%s BUILD=1797942818 OWNER_STATUS_ONLY=YES RC=%s\n' "$1" "$2" |
    runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin bash -c 'set -eu; umask 077; cd /srv/kmj-kristi-dev-e0a116787479; test ! -L state; cd state; tmp=$(mktemp .wa.XXXXXXXX); cat > "$tmp"; mv -T "$tmp" kristi-wa-service.txt; cat kristi-wa-service.txt'
}
placed=0
rollback(){
  set +e
  local rc
  rc=$(systemctl show "$unit" -p ExecMainStatus --value)
  if ((placed)); then
    systemctl disable --now "$unit"
    if systemctl is-active --quiet "$unit"; then receipt STOP_FAILED 1; return; fi
    rm -f "$file"
    systemctl daemon-reload
  fi
  rm -rf -- "$dest"
  receipt FAILED "${rc:-UNKNOWN}"
}
mkdir "$dest"
trap rollback EXIT
chmod 755 "$dest"
mkdir -m 755 "$dest/integrations"
install -m 0644 /opt/kmj-kristi-status/app/{channels.js,package.json} "$dest/"
install -m 0644 /opt/kmj-kristi-status/app/integrations/owner.mjs integrations/wa-console.mjs "$dest/integrations/"
render > "$dest/$unit"
systemd-analyze verify "$dest/$unit"
install -m 0644 "$dest/$unit" "$file"
placed=1
systemctl daemon-reload
systemctl start "$unit"
ready(){
  local p
  p=$(pid "$unit")
  [[ $p =~ ^[1-9][0-9]*$ && -f /run/kmj-kristi-wa/connected && ! -L /run/kmj-kristi-wa/connected ]] || return 1
  [[ $(head -c 16 /run/kmj-kristi-wa/connected) == "$p" ]] && systemctl is-active --quiet "$unit"
}
for i in {1..90}; do
  if ready; then break; fi
  if systemctl is-failed --quiet "$unit"; then exit 1; fi
  sleep 1
done
ready
sleep 4
stable
ready
systemctl enable "$unit"
systemctl is-enabled --quiet "$unit"
ready
receipt CONNECTED 0
trap - EXIT
