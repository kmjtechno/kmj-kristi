#!/usr/bin/env bash
# Reusable on-demand, network-isolated checks of both installed CLI clients.
set -Eeuo pipefail
umask 077
build=1797942818
probe(){
  set -Eeuo pipefail
  umask 077
  [[ $EUID != 0 && . -ef "$HOME" && -O . ]] || exit 10
  cd -P "$HOME/src" || exit 11
  [[ $(git rev-parse HEAD) == "$2" ]] || exit 12
  git diff --quiet HEAD -- pnpm-lock.yaml uv.lock || exit 13
  export HOME=$(mktemp -d) NO_COLOR=1 CI=1 DO_NOT_TRACK=1
  local relay=/opt/kmj-kristi-status
  test -r "$relay/relay.mjs" || exit 14
  case "$1" in
    claw)
      export OPENCLAW_STATE_DIR="$HOME/.openclaw" OPENCLAW_CONFIG_PATH="$HOME/openclaw.json"
      cp "$relay/openclaw.json" "$OPENCLAW_CONFIG_PATH" || exit 15
      timeout 75 node openclaw.mjs mcp probe kristi --json >"$HOME/result" || exit 21
      node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).servers.kristi;if(s.tools!==1 || s.error) process.exit(1)' "$HOME/result" || exit 22
      timeout 25 node --input-type=module <<'JS' || exit 23
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const {command,args}=JSON.parse(readFileSync(process.env.OPENCLAW_CONFIG_PATH)).mcp.servers.kristi
const client=new Client({name:'kmj-owner-status',version:'1.0.0'})
try {
  await client.connect(new StdioClientTransport({command,args}))
  assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['kristi_status'])
  for(const language of ['hi','en']){
    const result=await client.callTool({name:'kristi_status',arguments:{language}})
    assert.equal(result.content.length,1)
    assert.match(result.content[0].text,language==='hi'?/^\d+ कामों में /:/^\d+ jobs?, /)
  }
} finally {await client.close()}
JS
      ;;
    hermes)
      export HERMES_HOME="$HOME/.hermes" PYTHONDONTWRITEBYTECODE=1
      mkdir "$HERMES_HOME"
      cp "$relay/hermes.json" "$HERMES_HOME/config.yaml" || exit 15
      timeout 75 .venv/bin/hermes mcp test kristi >"$HOME/result" 2>&1 || exit 31
      grep -q 'kristi_status' "$HOME/result" || exit 32
      ;;
    *) exit 40;;
  esac
}
if [[ ${1:-} == --check ]]; then
  bash -n "$0"
  declare -f probe | bash -n
  sed -n '/^import { Client }/,/^JS$/{ /^JS$/!p; }' "$0" | node --input-type=module --check
  exit
fi
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID == 0 && $(hostname -s) == KMJ-elite ]]
exec 9>/run/kmj-kristi-worker.lock
flock -n 9
worker=kmj-kristi-worker.service
agent=kmj-codebridge-kmj-kristi.service
pid(){ systemctl show -p MainPID --value "$1"; }
wp=$(pid "$worker")
ap=$(pid "$agent")
stable(){
  [[ $wp =~ ^[1-9][0-9]*$ && $ap =~ ^[1-9][0-9]*$ && $(pid "$worker") == "$wp" && $(pid "$agent") == "$ap" ]] || return 1
  systemctl is-active --quiet kmj-kristi-status.socket
}
stable
node=$(readlink -f "/proc/$wp/exe")
[[ $node =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+$ && $(stat -c %u "$node") == 0 && -z $(find "$node" -perm /022 -print) ]]
run(){
  local dir=kmj-kristi-$1-$build
  [[ -d /var/lib/private/$dir/src && ! -L /var/lib/private/$dir ]] || return 41
  (declare -f probe; echo "probe $1 $2 </dev/null") |
    systemd-run --quiet --wait --pipe --collect --unit="$dir" -p DynamicUser=yes -p StateDirectory="$dir" -p StateDirectoryMode=0700 \
    -p WorkingDirectory="/var/lib/$dir" -p SupplementaryGroups=kmjkristichannel -p PrivateNetwork=yes -p RestrictAddressFamilies=AF_UNIX \
    -p ProtectSystem=strict -p ProtectHome=yes -p PrivateTmp=yes -p PrivateDevices=yes -p NoNewPrivileges=yes -p CapabilityBoundingSet= \
    -p 'InaccessiblePaths=-/srv -/var/lib/kmj-kristi-worker -/var/lib/kmj-kristi-enrollment -/etc/kmj-modelfabric -/run/dbus -/run/docker.sock' \
    -p CPUQuota=150% -p MemoryMax=2G -p TasksMax=128 -p RuntimeMaxSec=125 \
    /usr/bin/env -i HOME="/var/lib/$dir" PATH="${node%/*}:/usr/bin:/bin" /bin/bash -s > /dev/null
}
run claw 60522056d4360a4518014d44a405af89a21767cc & a=$!
run hermes 6875b4abf467bcc9d9cda51573fb33b1f6d741da & b=$!
ca=0 cb=0 result=FAIL same=FAIL
wait "$a" || ca=$?
wait "$b" || cb=$?
if stable; then same=PASS; fi
if [[ $ca == 0 && $cb == 0 && $same == PASS ]]; then
  target=/opt/kmj-kristi-status/client-connect.sh
  if [[ ! -e $target && ! -L $target ]]; then install -m 0700 "$0" "$target"; fi
  cmp -s "$0" "$target"
  result=PASS
fi
printf 'BUILD=%s MCP_PROBE=%s CLAW_RC=%s HERMES_RC=%s SAME_PIDS=%s MODE=ON_DEMAND NETWORK=PRIVATE\n' "$build" "$result" "$ca" "$cb" "$same" |
  runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin bash -c 'set -eu; umask 077; cd /srv/kmj-kristi-dev-e0a116787479; test ! -L state; cd state; tmp=$(mktemp .probe.XXXXXXXX); cat > "$tmp"; mv -T "$tmp" kristi-probe-clients.txt; cat kristi-probe-clients.txt'
[[ $result == PASS ]]
