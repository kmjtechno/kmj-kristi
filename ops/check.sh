#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash -n ops/activate.sh
base=$(mktemp -d)
trap 'rm -rf "$base"' EXIT
runtime=$base
node=$(command -v node)
project=/srv/kmj-kristi
bash ops/activate.sh --render > "$base/kristi.service"
systemd-analyze verify "$base/kristi.service"
mkdir "$base/src"
echo 'export const agentSchema={safeParse:cfg=>({success:cfg.projects[0].writable===false})}' > "$base/src/config.js"
source <(sed -n '/^configure(){/,/^}$/p' ops/activate.sh)
for key in device project gateway tenant permission; do
  "$node" --input-type=module - "$base" "$key" <<'JS'
import fs from 'node:fs'
const [base,k]=process.argv.slice(2)
const grant={gateway:'https://kmjtechno.com',agent:{id:'kmj-kristi-kmj-elite',tenant:'01a0f7db-cb5b-7093-b964-acd4f673bbd7',token:'x'.repeat(48)},projects:[{id:'kmj-kristi'}],permissions:['read']}
const bad=structuredClone(grant)
if(k==='device') bad.agent.id='other'
if(k==='project') bad.projects[0].id='other'
if(k==='tenant') bad.agent.tenant='other'
if(k==='permission') bad.permissions=['write']
if(k==='gateway') bad.gateway='https://invalid.example'
for (const [name,value] of [['good',grant],['grant',bad]]) fs.writeFileSync(base+'/'+name+'.json',JSON.stringify(value),{mode:0o600})
JS
  if configure 2>/dev/null; then exit 1; fi
  test ! -f "$base/agent.json"
done
cp "$base/good.json" "$base/grant.json"
configure
configure
cmp "$base/good.json" "$base/grant.json"
test "$(stat -c %a "$base/agent.json")" = 600
echo 'CONFIG_FIXTURES_AND_UNIT=PASS'
# Simulate the group-readable credential mount. Exercise the actual pre-start command.
mkdir -m 0700 "$base/credentials" "$base/run"
install -m 0440 "$base/agent.json" "$base/credentials/agent.json"
grep -Fxq 'RuntimeDirectoryMode=0700' "$base/kristi.service"
grep -Fxq 'RuntimeDirectoryPreserve=no' "$base/kristi.service"
grep -Eq '^ExecStart=.* agent /run/kmj-kristi-agent/agent.json$' "$base/kristi.service"
read -ra copy < <(sed -n 's/^ExecStartPre=//p' "$base/kristi.service")
[[ ${copy[*]} == '/usr/bin/install -m 0600 -- %d/agent.json /run/kmj-kristi-agent/agent.json' ]]
for attempt in 1 2; do
  "${copy[@]:0:4}" "$base/credentials/agent.json" "$base/run/agent.json"
  test "$(stat -c %a "$base/run/agent.json")" = 600
  test "$(stat -c %a "$base/credentials/agent.json")" = 440
  cmp "$base/run/agent.json" "$base/credentials/agent.json"
done
echo 'PRIVATE_RUNTIME_CONFIG=PASS'
