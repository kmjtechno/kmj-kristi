#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
base=cb02fd1383a021a8db2da1cee1993705e6d19390
root=/opt/kmj-kristi-status
client=kmjkristichannel
name=kmj-kristi-status
socket=$name.socket
service=$name@.service
units=/etc/systemd/system
state=/var/lib/kmj-kristi-worker
render(){
cat >"$1/$socket" <<UNIT
[Socket]
ListenStream=/run/$name/owner.sock
DirectoryMode=0755
SocketUser=root
SocketGroup=$client
SocketMode=0660
Accept=yes
MaxConnections=4
RemoveOnStop=yes
[Install]
WantedBy=sockets.target
UNIT
cat >"$1/$service" <<UNIT
[Service]
User=kmjkristiworker
ExecStart=$node $root/app/integrations/owner.mjs serve $state
StandardInput=socket
StandardOutput=socket
StandardError=null
UMask=0077
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
PrivateNetwork=yes
RestrictAddressFamilies=AF_UNIX
CapabilityBoundingSet=
InaccessiblePaths=-/var/lib/kmj-kristi-enrollment -/run/kmj-kristi-agent -/etc/kmj-modelfabric
RuntimeMaxSec=300
MemoryMax=160M
TasksMax=32
UNIT
}
rev=${1:-}
if [[ $rev == --render ]]; then node=$2/node; render "$2"; exit; fi
[[ $rev =~ ^[0-9a-f]{40}$ && $EUID == 0 && $(hostname -s) == KMJ-elite ]]
exec 9>/run/kmj-kristi-worker.lock
flock -n 9
[[ $(git remote get-url origin) == https://github.com/kmjtechno/kmj-kristi.git ]]
[[ $(git rev-parse HEAD) == "$rev" && -z $(git status --porcelain) ]]
git merge-base --is-ancestor "$base" "$rev"
worker=kmj-kristi-worker.service
agent=kmj-codebridge-kmj-kristi.service
pid(){ systemctl show -p MainPID --value "$1"; }
wp=$(pid "$worker")
ap=$(pid "$agent")
stable(){
  systemctl is-active --quiet "$worker"
  systemctl is-active --quiet "$agent"
  [[ $wp != 0 && $ap != 0 && $(pid "$worker") == "$wp" && $(pid "$agent") == "$ap" ]]
}
stable
[[ $(readlink -f "/proc/$wp/cwd") == /opt/kmj-kristi/$base.* ]]
node=$(readlink -f "/proc/$wp/exe")
[[ $node =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+$ && $(stat -c %u "$node") == 0 && -z $(find "$node" -perm /022 -print) ]]
for f in "$root" "/run/$name" "$units/$socket" "$units/$service"; do [[ ! -e $f && ! -L $f ]]; done
for u in "$socket" "$name@test.service"; do [[ $(systemctl show -p LoadState --value "$u" || true) == not-found ]]; done
if getent passwd "$client" || getent group "$client"; then exit 1; fi
mkdir "$root"
account=0
placed=0
cleanup(){
  set +e
  if ((placed)); then
    systemctl disable --now "$socket"
    rm -f "$units/$socket" "$units/$service"
    systemctl daemon-reload
    rmdir "/run/$name" 2>/dev/null
  fi
  if ((account)); then userdel "$client"; fi
  rm -rf -- "$root"
  echo KRISTI_STATUS_INSTALL_FAILED >&2
}
trap cleanup EXIT
mkdir "$root/app"
git archive "$rev" channels.js package.json integrations/owner.mjs integrations/relay.mjs | tar -x -C "$root/app"
chgrp -R kmjkristiworker "$root/app"
chmod -R u=rwX,g=rX,o= "$root/app"
chmod 755 "$root"
useradd --system --user-group --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin "$client"
account=1
install -g "$client" -m 0640 "$root/app/integrations/relay.mjs" "$root/relay.mjs"
asclient(){ runuser -u "$client" -- env -i PATH=/usr/bin:/bin timeout 15 "$node" "$root/relay.mjs" "$@"; }
cd "$root"
for c in openclaw hermes; do
  asclient "$c" > "$c.json"
  chgrp "$client" "$c.json"
  chmod 640 "$c.json"
done
render "$root"
systemd-analyze verify "$root/$socket" "$root/$service"
placed=1
install -m 0644 "$socket" "$service" "$units/"
systemctl daemon-reload
systemctl start "$socket"
asclient <<'JSON' | "$node" -e '
const [list,hi,en,bad]=require("fs").readFileSync(0,"utf8").trim().split("\n").map(x=>JSON.parse(x))
if(list.result.tools.length!==1 || list.result.tools[0].name!=="kristi_status" ||
 !/कामों/.test(hi.result.content[0].text) || !/ jobs?,/.test(en.result.content[0].text) ||
 bad.error.code!==-32601)process.exit(1)'
{"jsonrpc":"2.0","method":"tools/list","id":1}
{"jsonrpc":"2.0","method":"tools/call","id":2,"params":{"name":"kristi_status","arguments":{"language":"hi"}}}
{"jsonrpc":"2.0","method":"tools/call","id":3,"params":{"name":"kristi_status","arguments":{"language":"en"}}}
{"jsonrpc":"2.0","method":"tools/call","id":4,"params":{"name":"exec"}}
JSON
systemctl enable "$socket"
stable
systemctl is-active --quiet "$socket"
printf 'STATUS_RELAY=PASS SHA=%s HI_EN=PASS EXEC_DENIED=PASS SAME_PIDS=PASS\n' "$rev" |
  runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin bash -c 'set -eu; umask 077; cd /srv/kmj-kristi-dev-e0a116787479; test ! -L state; cd state; tmp=$(mktemp .status.XXXXXXXX); cat > "$tmp"; mv -T "$tmp" kristi-status.txt'
trap - EXIT
echo KRISTI_STATUS_RELAY=PASS
