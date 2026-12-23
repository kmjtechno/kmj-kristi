#!/bin/bash
# Run from reviewed Kristi source. Requires the already released CodeBridge runtime.
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
agent=kmj-codebridge-kmj-kristi.service
name=kmj-kristi-supervisor
unit=/etc/systemd/system
drop=$agent.d/70-kristi-status.conf
socket=/run/kmj-codebridge-kristi/supervisor.sock
pid(){ systemctl show -p MainPID --value "$1"; }
check_source(){
  (cd "$1" && sha256sum --check --status <<'HASH'
e7703dc6c7fd0f7b7dfe4fd1996f4bad796b2ba05476db2cb3828d377570bb1c  src/agent.js
5c7be8ab6de90da438defd20bebb6b4c9ee1ef37d11eb57c1c0f1217a6bc9976  src/supervisor.js
3d42347f224ce9b7e3a80d52a64aa43117e21694a0a873f20b895b5efc51cf0b  src/supervisor-client.js
7a810b8a2f972409fb0b46abaaca18a846515f807709a7277215fce748d0a9a1  src/config.js
HASH
  )
}
if [[ ${1:-} == --check-source ]]; then check_source "$2"; exit; fi
[[ $EUID == 0 && $(hostname -s) == KMJ-elite ]]
echo '587ebdd72b039a0d4d2035ed16025ac0078ea898fa6083102c4ad779b3a56b1d  ops/render-supervisor.sh' | sha256sum -c -
exec 9>/run/kmj-kristi-activate.lock
flock -n 9
exec 8>/run/kmj-kristi-worker.lock
flock -n 8
stage=PRECHECK
installed=0
changed=0
tmp=$(mktemp -d)
finish(){
  set +e
  local rollback=NONE
  if [[ $stage != PASS && $installed == 1 ]]; then
    systemctl disable --now "$name.socket"
    systemctl stop "$name.service"
    rm -f "$unit/$drop" "$unit/$name.socket" "$unit/$name.service"
    systemctl daemon-reload
    rollback=REMOVED
    if ((changed)); then
      rollback=REVIEW
      if systemctl restart "$agent" && systemctl is-active --quiet "$agent"; then rollback=RESTORED; fi
    fi
  fi
  rm -rf -- "$tmp"
  printf 'KRISTI_SUPERVISOR=%s ROLLBACK=%s\n' "$stage" "$rollback" |
    runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin bash -c 'set -eu; umask 077; cd /srv/kmj-kristi-dev-e0a116787479; test ! -L state; cd state; f=$(mktemp .supervisor.XXXXXXXX); cat >"$f"; mv -T "$f" kristi-supervisor.txt; cat kristi-supervisor.txt'
}
trap finish EXIT
systemctl is-active --quiet "$agent"
[[ $(systemctl show -p User --value "$agent") == kmjkristicb ]]
old=$(pid "$agent")
worker=$(pid kmj-kristi-worker.service)
wa=$(pid kmj-kristi-claw-1797942818.service)
[[ $worker != 0 && $wa != 0 ]]
node=$(readlink -f "/proc/$old/exe")
previous=$(readlink -f "/proc/$old/cwd")
stage=SIGNED_RUNTIME_REQUIRED
runtime=$(readlink -f /opt/kmj-codebridge-stable/current)
[[ -L /opt/kmj-codebridge-stable/current && $(stat -c %u /opt/kmj-codebridge-stable/current) == 0 ]]
[[ $runtime =~ ^/opt/kmj-codebridge-stable/releases/[a-zA-Z0-9._-]+$ && $node =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+/node$ ]]
for f in /opt/kmj-codebridge-stable /opt/kmj-codebridge-stable/releases "$node" "$runtime" "$runtime/src" "$runtime"/src/{agent,supervisor,config,supervisor-client,cli}.js "$unit/$agent.d"; do
  [[ ! -L $f && $(stat -c %u "$f") == 0 && -z $(find "$f" -maxdepth 0 -perm /022 -print) ]]
done
stage=SIGNED_RUNTIME_REQUIRED
check_source "$runtime"
stage=CONFLICT
for f in "$unit/$drop" "$unit/$name.socket" "$unit/$name.service" "$socket"; do [[ ! -e $f && ! -L $f ]]; done
for suffix in service socket; do [[ $(systemctl show -p LoadState --value "$name.$suffix" || true) == not-found ]]; done
stage=VERIFY
bash ops/render-supervisor.sh "$tmp/units" "$node" "$runtime"
if [[ $previous != "$runtime" ]]; then
  printf 'WorkingDirectory=%s\nExecStart=\nExecStart=%s %s/src/cli.js agent /run/kmj-kristi-agent/agent.json\n' "$runtime" "$node" "$runtime" >> "$tmp/units/$drop"
fi
systemd-analyze verify "$tmp/units/$name.service" "$tmp/units/$name.socket"
probe(){
  (cd / && runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin "$node" --input-type=module - "$runtime" "$socket" "$1" <<'JS'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const [root,path,pid]=process.argv.slice(2)
const {supervisorRequest}=await import(pathToFileURL(root+'/src/supervisor-client.js'))
const status=await supervisorRequest(path,{op:'status',service:'agent'},{timeoutMs:10000})
assert.equal(status.mainPid,Number(pid))
assert.equal(status.activeState,'active')
await assert.rejects(supervisorRequest(path,{op:'status',service:'gateway'}),/SUPERVISOR_SERVICE_NOT_ALLOWED/)
JS
  )
}
stage=SOCKET
installed=1
install -m 0644 "$tmp/units/$name.socket" "$tmp/units/$name.service" "$unit/"
systemctl daemon-reload
systemctl start "$name.socket"
probe "$old"
stage=BIND
install -m 0644 "$tmp/units/$drop" "$unit/$drop"
systemctl daemon-reload
[[ $(pid "$agent") == "$old" ]]
changed=1
systemctl restart "$agent"
new=$(pid "$agent")
sleep 6
[[ $new != 0 && $old != "$new" && $(pid "$agent") == "$new" ]]
[[ $(readlink -f "/proc/$new/cwd") == "$runtime" ]]
probe "$new"
[[ $(pid kmj-kristi-worker.service) == "$worker" && $(pid kmj-kristi-claw-1797942818.service) == "$wa" ]]
systemctl enable "$name.socket"
stage=PASS
