#!/usr/bin/env bash
# First installation only. No gateway credentials are copied into the service.
set -Eeuo pipefail
umask 077
unit=kmj-kristi-worker.service
file=/etc/systemd/system/$unit
agent=kmj-codebridge-kmj-kristi.service
home=/var/lib/kmj-kristi-worker
fail(){ echo "KRISTI_BLOCKED=$1" >&2; exit 1; }
render_worker(){
cat <<UNIT
[Unit]
Description=Kristi local mission worker and loopback dashboard
After=network-online.target
StartLimitIntervalSec=300
StartLimitBurst=4
[Service]
User=kmjkristiworker
Group=kmjkristiworker
StateDirectory=kmj-kristi-worker
StateDirectoryMode=0700
WorkingDirectory=$dest
Environment=KRISTI_HOME=$home
Environment=HOME=$home
ExecStart=$node $dest/cli.js serve
Restart=on-failure
RestartSec=5
UMask=0077
PrivateTmp=yes
PrivateDevices=yes
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
ProtectKernelModules=yes
ProtectKernelTunables=yes
ProtectControlGroups=yes
CapabilityBoundingSet=
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
InaccessiblePaths=-/var/lib/kmj-kristi-enrollment -/run/kmj-kristi-agent
[Install]
WantedBy=multi-user.target
UNIT
}
if [[ ${1:-} == --render ]]; then node=$(command -v node); dest=/opt/kmj-kristi/test; render_worker; exit; fi
[[ $EUID == 0 && $(hostname -s) == KMJ-elite ]] || fail HOST
exec 9>/run/kmj-kristi-worker.lock
flock -n 9 || fail BUSY
rev=$(git rev-parse HEAD)
[[ $rev == "${1:-}" && $(git remote get-url origin) == https://github.com/kmjtechno/kmj-kristi.git && -z $(git status --porcelain) ]] || fail SOURCE
[[ ! -e $file && ! -L $file && ! -e $home && ! -L $home ]] || fail EXISTING_INSTALL
if systemctl cat "$unit" >/dev/null 2>&1; then fail NAME_CONFLICT; fi
pid=$(systemctl show -p MainPID --value "$agent")
((pid>1)) || fail AGENT
node=$(readlink -f "/proc/$pid/exe")
runtime=$(readlink -f "/proc/$pid/cwd")
[[ $node =~ ^/(opt|usr)/[A-Za-z0-9._/-]+$ && $(stat -c %u "$node") == 0 && -z $(find "$node" -maxdepth 0 -perm /022 -print) ]] || fail NODE
[[ $runtime =~ ^/opt/kmj-codebridge-stable/releases/[a-zA-Z0-9._-]+$ ]] || fail RUNTIME
if ! id kmjkristiworker >/dev/null 2>&1; then
  useradd --system --user-group --home-dir "$home" --no-create-home --shell /usr/sbin/nologin kmjkristiworker
fi
[[ $(getent passwd kmjkristiworker | cut -d: -f6-7) == "$home:/usr/sbin/nologin" && $(id -Gn kmjkristiworker) == kmjkristiworker ]] || fail ACCOUNT
[[ ! -L /opt/kmj-kristi ]] || fail DESTINATION
install -d -m755 /opt/kmj-kristi
dest=$(mktemp -d "/opt/kmj-kristi/$rev.XXXXXXXX")
git archive "$rev" | tar -x --no-same-owner -C "$dest"
chgrp -Rh kmjkristiworker "$dest"
chmod -R u=rwX,g=rX,o= "$dest"
tmp=$(mktemp -d)
trap 'rm -f "$tmp/$unit"; rmdir "$tmp"' EXIT
render_worker > "$tmp/$unit"
systemd-analyze verify "$tmp/$unit"
systemd-run --quiet --wait --pipe --collect --uid=kmjkristiworker --property=PrivateTmp=yes --property=ProtectSystem=strict --property=ProtectHome=yes --property=PrivateNetwork=yes --working-directory="$dest" "$node" --test --test-reporter=dot
echo KRISTI_WORKER_TESTS=PASS
health(){
  for i in {1..20}; do
    if systemctl is-active --quiet "$unit" && [[ -s $home/dashboard.url ]]; then
      url=$(cat "$home/dashboard.url")
      if [[ $url =~ ^http://127\.0\.0\.1:18743/[a-f0-9]{48}$ && $url != "$1" ]] &&
         printf 'url = "%s"\n' "$url" | curl -qfsS --max-time 2 --noproxy '*' --config - | grep -q 'Mission Control'; then return 0; fi
    fi
    sleep 1
  done
  return 1
}
rollback(){
  trap - ERR INT TERM
  systemctl disable --now "$unit" >/dev/null 2>&1 || true
  rm -f "$file"
  systemctl daemon-reload
  echo KRISTI_WORKER_ROLLED_BACK
  exit 1
}
trap rollback ERR INT TERM
install -m644 "$tmp/$unit" "$file"
systemctl daemon-reload
systemctl enable --now "$unit"
health ''
local_cli(){ (cd "$dest"; runuser -u kmjkristiworker -- env -i PATH=/usr/bin:/bin HOME="$home" KRISTI_HOME="$home" "$node" cli.js "$@"); }
local_cli add worker-health status >/dev/null
for i in {1..10}; do
  if local_cli get worker-health | grep -q '"state":"done"'; then break; fi
  sleep 1
done
local_cli get worker-health | grep -q '"state":"done"'
first=$url
systemctl restart "$unit"
health "$first"
local_cli get worker-health | grep -q '"state":"done"'
echo KRISTI_DURABLE_JOB=PASS
trap - ERR INT TERM
echo "KRISTI_WORKER=ACTIVE RESTART=PASS DASHBOARD_LOOPBACK=PASS REV=$rev"
echo "PRIVATE_URL_FILE=$home/dashboard.url"
if [[ -t 0 ]]; then
  cd "$dest"
  set +x
  read -rsp 'Optional ModelFabric coding token for one public JS test only (Enter skips): ' token || token=''
  echo
  if [[ -n $token ]]; then
    printf '%s\n' "$token" | runuser -u kmjkristiworker -- env -i PATH=/usr/bin:/bin KRISTI_CODEBRIDGE_ROOT="$runtime" "$node" "$dest/cli.js" probe || echo KRISTI_PROBE_NOT_VERIFIED
  else echo KRISTI_PROBE=SKIPPED; fi
  unset token
fi
