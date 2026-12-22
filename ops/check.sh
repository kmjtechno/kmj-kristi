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
bash -n ops/develop.sh
mkdir "$base/kristi.service.d"
bash ops/develop.sh --render > "$base/kristi.service.d/dev.conf"
systemd-analyze verify "$base/kristi.service"
source <(sed -n '/^write_dev(){/,/^if \[\[/ { /^if /!p; }' ops/develop.sh)
target=/srv/kmj-kristi-dev-test
if write_dev 2>/dev/null; then exit 1; fi
test ! -e "$base/development.json"
node --input-type=module - "$base/grant.json" <<'JS'
import fs from 'node:fs'
const path=process.argv[2],g=JSON.parse(fs.readFileSync(path))
g.permissions.push('write','execute')
fs.writeFileSync(path,JSON.stringify(g))
JS
echo 'export const agentSchema={safeParse:cfg=>({success:cfg.projects.length===1&&cfg.projects[0].writable&&Object.keys(cfg.projects[0].gates).length===6})}' > "$base/src/config.js"
write_dev
write_dev
test "$(stat -c %a "$base/development.json")" = 600
node --input-type=module - "$base" <<'JS'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const load=n=>JSON.parse(fs.readFileSync(process.argv[2]+'/'+n+'.json')).projects[0]
assert.equal(load('agent').writable,false)
const p=load('development')
assert.equal(p.root,'/srv/kmj-kristi-dev-test')
for(const g of Object.values(p.gates)) {
  assert.equal(g.args[0],'--check')
  assert.equal(g.args.length,2)
}
JS
git init -q "$base/test-source"
git -C "$base/test-source" -c user.name=test -c user.email=test@example.invalid commit --allow-empty -qm test
git clone -q --no-local --no-checkout "$base/test-source" "$base/dev"
git -C "$base/dev" checkout -q -b kristi-development HEAD
test "$(env -i PATH=/usr/bin:/bin GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_OPTIONAL_LOCKS=0 git -C "$base/dev" status --porcelain=v1 --branch --untracked-files=normal)" = '## kristi-development'
echo 'DEV_GIT_AND_SCOPED_CONFIG=PASS'
bash -n ops/worker.sh
bash ops/worker.sh --render > "$base/kmj-kristi-worker.service"
systemd-analyze verify "$base/kmj-kristi-worker.service"
grep -Fxq 'User=kmjkristiworker' "$base/kmj-kristi-worker.service"
grep -Fxq 'ProtectSystem=strict' "$base/kmj-kristi-worker.service"
echo WORKER_UNIT=PASS
