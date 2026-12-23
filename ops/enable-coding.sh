#!/bin/bash
# Activate only after a fresh public fixture succeeds in the same invocation.
set +x
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID == 0 && $(hostname -s) == KMJ-elite ]]
exec 9>/run/kmj-kristi-activate.lock
flock -n 9
exec 7>/run/kmj-kristi-worker.lock
flock -n 7
agent=kmj-codebridge-kmj-kristi.service
base=/var/lib/kmj-kristi-enrollment
drop=/etc/systemd/system/$agent.d
override=$drop/80-kristi-coding.conf
target=$base/owner-answers.json
dev=/srv/kmj-kristi-dev-e0a116787479
head=cb02fd1383a021a8db2da1cee1993705e6d19390
pid(){ systemctl show -p MainPID --value "$1"; }
old=$(pid "$agent")
wa=$(pid kmj-kristi-claw-1797942818.service)
worker=$(pid kmj-kristi-worker.service)
stage=PRECHECK
# Enabling the single private recipe requires the owner's explicit selection.
[[ ${1:-} == --enable-owner-answers && $# == 1 ]] || exit 2
cd "$(dirname "$0")/.."
[[ $(pwd -P) == "$(readlink -f "/proc/$worker/cwd")" ]]
changed=0
created=0
placed=0
scratch=$(mktemp -d)
finish(){
  set +e
  local rollback=NONE
  if [[ $stage != CONFIG_ACTIVE ]]; then
    if ((placed)); then rm -f "$override"; systemctl daemon-reload; fi
    if ((created)); then rm -f "$target"; fi
    if ((changed)); then
      rollback=REVIEW
      if systemctl restart "$agent" && systemctl is-active --quiet "$agent"; then rollback=RESTORED; fi
    fi
  fi
  rm -rf -- "$scratch"
  printf 'CODING=%s ROLLBACK=%s HEAD=%s SCOPE=assistant.js MODEL=NATIVE_FREE_ONLY\n' "$stage" "$rollback" "$head" |
    runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin bash -c 'set -eu; umask 077; cd /srv/kmj-kristi-dev-e0a116787479; test ! -L state; cd state; f=$(mktemp .coding.XXXXXXXX); cat > "$f"; mv -T "$f" kristi-coding.txt; cat kristi-coding.txt'
}
trap finish EXIT
[[ $old != 0 && $wa != 0 && $worker != 0 && $(systemctl show -p User --value "$agent") == kmjkristicb ]]
[[ $(stat -c %u:%a "$base") == 0:700 && ! -L $base && ! -L $drop && $(stat -c %u "$drop") == 0 ]]
for f in "$target" "$override"; do [[ ! -e $f && ! -L $f ]]; done
runtime=$(readlink -f "/proc/$old/cwd")
node=$(readlink -f "/proc/$old/exe")
[[ $runtime =~ ^/opt/kmj-codebridge-stable/releases/[A-Za-z0-9._-]+$ && $node =~ ^/(usr|opt)/[A-Za-z0-9._/-]+/node$ ]]
for f in "$runtime" "$runtime/src" "$runtime/src/config.js" "$node" "$base/development.json" "$base/grant.json"; do
  [[ ! -L $f && $(stat -c %u "$f") == 0 && -z $(find "$f" -maxdepth 0 -perm /022 -print) ]]
done
stage=HEAD_MISMATCH
gitcheck(){
  runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null git -c core.hooksPath=/dev/null -C "$dev" "$@"
}
verify(){
  [[ $(gitcheck rev-parse HEAD) == "$head" && -z $(gitcheck status --porcelain) ]] || return 1
  [[ $(gitcheck show HEAD:assistant.js | sha256sum |cut -d' ' -f1) == a18d5910a70d486ea7ed48039c9b3b0a3140658f2678f00fd1863adfffdcca97 ]]
}
verify
# Re-check only this project's original queued task, without printing journal contents.
check_task(){
  runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin HOME=/nonexistent "$node" --input-type=module - <<'JS'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
const f='/var/lib/kmj-kristi-agent/autopilot/state.json'
const st=fs.lstatSync(f)
if(!st.isFile()||st.size>8388608)process.exit(1)
const pending=JSON.parse(fs.readFileSync(f,'utf8')).tasks.filter(x=>x.project==='kmj-kristi' && ['queued','waiting','running'].includes(x.state))
const t=pending[0]
if(pending.length!==1||t.id!=='a262a188-b5b8-423f-ab11-fcea684aaf98'||t.state!=='queued'||t.attempts!==0||
  t.key!=='auto-code:owner_answers:cb02fd1383a021a8db2da1cee1993705e6d19390')process.exit(1)
const {project,key,objective,priority,dependsOn}=t
const fp=createHash('sha256').update(JSON.stringify({project,key,objective,priority,dependsOn})).digest('hex')
if(fp!==t.fingerprint||fp!=='22acdd5bcf284984c376d32c2e45542186ccccbe651d8ceee79db7b5eaffb58b')process.exit(1)
JS
}
stage=ORIGINAL_JOB_REQUIRED
check_task
stage=PROFILE_MISMATCH
python3 -I - "$base" "$dev" "$node" "$head" >"$scratch/candidate" <<'PY'
import sys,json,pathlib
base,root,node,head=sys.argv[1:]
base=pathlib.Path(base)
cfg=json.loads((base/'development.json').read_text())
grant=json.loads((base/'grant.json').read_text())
def require(x):
 if not x: raise SystemExit(1)
require(cfg==json.loads(pathlib.Path('/run/kmj-kristi-agent/agent.json').read_text()))
require(cfg['id']==grant['agent']['id']=='kmj-kristi-kmj-elite' and cfg['token']==grant['agent']['token'])
require(cfg['tenant']==grant['agent']['tenant']=='01a0f7db-cb5b-7093-b964-acd4f673bbd7')
require(cfg['gateway']=='https://kmjtechno.com' and set(grant['permissions']) >= {'read','write','execute'})
require([x['id'] for x in grant['projects']]==['kmj-kristi'] and len(cfg['projects'])==1)
p=cfg['projects'][0]
require(p['id']=='kmj-kristi' and p['root']==root and p['writable'] is True and 'autopilotCodingWorker' not in p)
require('check_owner_answers' not in p['gates'])
p['gates']['check_owner_answers']=dict(command=node,args=['--check','assistant.js'],timeoutMs=15000,autopilotCodingSafe=True)
recipe=dict(verifyGate='check_owner_answers',approvedSourceHead=head,paths=['assistant.js'],contextPaths=['assistant.js'])
p['autopilotCodingWorker']=dict(enabled=True,inferenceRoute='native-verified-free-cloud-only',model='modelfabric-auto',nativeTokenEnv='CODEBRIDGE_KMJ_MODELFABRIC_TOKEN',localProcessingApproved=False,cloudProxyApproved=False,nativeModelFabricApproved=True,cloudSourceTransferApproved=True,maxTokens=768,timeoutSeconds=65,recipes={'owner_answers':recipe})
print(json.dumps(cfg))
PY
(cd /; runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin "$node" --input-type=module -e '
import {readFileSync} from "node:fs"
const s=await import(process.argv[1]+"/src/config.js")
const c=JSON.parse(readFileSync(0,"utf8"))
if(!(s.enrolledAgentSchema??s.agentSchema).safeParse(c).success)process.exit(1)
' "$runtime" <"$scratch/candidate")
stage=CREDENTIAL_SCOPE
file=/etc/kmj-modelfabric/codebridge-native.env
[[ ! -L $file && $(stat -c %u:%a "$file") == 0:600 ]]
python3 -I - "$file" <<'PY'
import re,sys
lines=[l.strip() for l in open(sys.argv[1]) if l.strip() and not l.lstrip().startswith('#')]
if len(lines)!=1 or not re.fullmatch(r"""CODEBRIDGE_KMJ_MODELFABRIC_TOKEN=(['"]?)kmjmf_[A-Za-z0-9]{48}\1""",lines[0]):raise SystemExit(1)
PY
stage=MODEL_NOT_VERIFIED
echo '0c3b3527199876974d66d0db82fe3c8761c4035258261835bb6eb7147f9deafa  ops/elite-live-check.sh' | sha256sum -c -
bash ops/elite-live-check.sh | tee "$scratch/probe"
grep -Eq '^UTC_EPOCH=[0-9]+ WA=CONNECTED BOOT=YES RELAY=PASS DASHBOARD=PASS MODEL=ANSWER_VERIFIED_GENERATION_200 ' "$scratch/probe"
stage=CHANGED
check_task
[[ $(basename "$(readlink -f /home/kmjprod/current)") == platform-50b75676bb2a ]]
[[ $(pid kmj-kristi-worker.service) == "$worker" && $(pid kmj-kristi-claw-1797942818.service) == "$wa" ]]
verify
[[ $(pid "$agent") == "$old" && $(readlink -f "/proc/$old/cwd") == "$runtime" ]]
install -m 0600 "$scratch/candidate" "$target"
created=1
cat >"$scratch/override" <<UNIT
[Service]
LoadCredential=
LoadCredential=agent.json:$target
EnvironmentFile=$file
UNIT
install -m 0644 "$scratch/override" "$override"
placed=1
stage=START_FAILED
systemctl daemon-reload
changed=1
systemctl restart "$agent"
new=$(pid "$agent")
sleep 8
[[ $new != "$old" && $new != 0 && $(pid "$agent") == "$new" ]]
systemctl is-active --quiet "$agent"
cmp -s "$target" /run/kmj-kristi-agent/agent.json
[[ $(pid kmj-kristi-worker.service) == "$worker" && $(pid kmj-kristi-claw-1797942818.service) == "$wa" ]]
stage=CONFIG_ACTIVE
