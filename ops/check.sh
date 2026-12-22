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
