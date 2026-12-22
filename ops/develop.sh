#!/usr/bin/env bash
# One-time migration of the isolated Kristi agent. Run from a verified checkout.
set -Eeuo pipefail
umask 077
unit=kmj-codebridge-kmj-kristi.service
base=/var/lib/kmj-kristi-enrollment
account=kmjkristicb
old=/srv/kmj-kristi
drop=/etc/systemd/system/$unit.d
file=$drop/40-kristi-development.conf
fail(){ echo "KRISTI_BLOCKED=$1" >&2; exit 1; }
render_dev(){
cat <<UNIT
[Unit]
Description=KMJ Kristi development agent
[Service]
LoadCredential=
LoadCredential=agent.json:$base/development.json
ReadWritePaths=$target
Environment=GIT_CONFIG_COUNT=0
UNIT
}
write_dev(){
"$node" --input-type=module - "$base" "$runtime" "$target" "$node" <<'JS'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
const [base,runtime,root,node]=process.argv.slice(2)
function read(name) {
 const p=base+'/'+name,s=fs.lstatSync(p)
 if(!s.isFile()||s.uid!==process.getuid()||s.nlink!==1||(s.mode&0o077)) throw Error()
 return JSON.parse(fs.readFileSync(p,'utf8'))
}
try {
 const g=read('grant.json'), cfg=read('agent.json')
 if(g.agent?.id!=='kmj-kristi-kmj-elite'||cfg.id!==g.agent.id||cfg.token!==g.agent.token||
    typeof cfg.token!=='string'||cfg.token.length<32||cfg.tenant!==g.agent.tenant||
    cfg.tenant!=='01a0f7db-cb5b-7093-b964-acd4f673bbd7'||cfg.gateway!=='https://kmjtechno.com'||
    (g.gateway!=null && ![cfg.gateway,cfg.gateway+'/'].includes(g.gateway))||
    !Array.isArray(g.permissions)||!['read','write','execute'].every(x=>g.permissions.includes(x))||
    g.projects.length!==1||g.projects[0].id!=='kmj-kristi'||cfg.projects.length!==1||
    cfg.projects[0].id!=='kmj-kristi'||cfg.projects[0].root!=='/srv/kmj-kristi'||
    cfg.projects[0].writable!==false) throw Error()
 const gates={}
 for(const name of ['cli','core','native','skills','adapters','dashboard']){
   gates['check_'+name]={command:node,args:['--check',name+'.js'],timeoutMs:15000}
 }
 const dev={id:cfg.id,tenant:cfg.tenant,token:cfg.token,gateway:cfg.gateway,
   stateDir:'/var/lib/kmj-kristi-agent',license:{mode:'free'},pollMs:500,
   projects:[{id:'kmj-kristi',root,writable:true,gates}]}
 const schema=await import(pathToFileURL(runtime+'/src/config.js'))
 if(!(schema.enrolledAgentSchema??schema.agentSchema).safeParse(dev).success) throw Error()
 const path=base+'/development.json'
 if(fs.existsSync(path)){
   if(JSON.stringify(read('development.json'))!==JSON.stringify(dev)) throw Error()
 }else fs.writeFileSync(path,JSON.stringify(dev),{flag:'wx',mode:0o600})
 console.log('KRISTI_DEV_SCOPE=PASS')
} catch {console.error('KRISTI_BLOCKED=GRANT_OR_CONFIG');process.exit(1)}
JS
}
if [[ ${1:-} == --render ]]; then target=/srv/kmj-kristi-dev-test; render_dev; exit; fi
[[ $EUID == 0 && $(hostname -s) == KMJ-elite ]] || fail HOST
exec 9>/run/kmj-kristi-activate.lock
flock -n 9 || fail BUSY
[[ ! -L $base && $(stat -c %u:%a "$base") == 0:700 ]] || fail GRANT_DIRECTORY
[[ ! -L $drop && ! -e $file && ! -L $file ]] || fail EXISTING_OVERRIDE
[[ $(systemctl show -p User --value "$unit") == "$account" ]] || fail USER
[[ $(systemctl show -p FragmentPath --value "$unit") == /etc/systemd/system/$unit ]] || fail UNIT
[[ -z $(systemctl show -p DropInPaths --value "$unit") ]] || fail OTHER_OVERRIDES
systemctl is-active --quiet "$unit" || fail PREVIOUS_NOT_ACTIVE
pid=$(systemctl show -p MainPID --value "$unit")
node=$(readlink -f "/proc/$pid/exe")
runtime=$(readlink -f "/proc/$pid/cwd")
[[ $runtime =~ ^/opt/kmj-codebridge-stable/releases/[a-zA-Z0-9._-]+$ && $node =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+$ ]] || fail RUNTIME
for f in "$node" "$runtime" "$runtime/src" "$runtime/src/config.js"; do
  [[ ! -L $f && $(stat -c %u "$f") == 0 && -z $(find "$f" -maxdepth 0 -perm /022 -print) ]] || fail OWNERSHIP
done
rev=$(git rev-parse HEAD)
[[ $rev == "${1:-}" && -z $(git status --porcelain) ]] || fail UNPINNED
[[ $(git remote get-url origin) == https://github.com/kmjtechno/kmj-kristi.git ]] || fail SOURCE
target=/srv/kmj-kristi-dev-${rev:0:12}
as_agent(){ runuser -u "$account" -- env -i PATH=/usr/bin:/bin GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_TERMINAL_PROMPT=0 GIT_OPTIONAL_LOCKS=0 git -C "$@" ; }
if as_agent "$old" status --porcelain >/dev/null 2>&1; then echo PREVIOUS_GIT=OK; else echo PREVIOUS_GIT=FAILED; fi
if [[ ! -e $target && ! -L $target ]]; then
  git clone -q --no-local --no-checkout "$PWD" "$target"
  git -C "$target" checkout -q -b kristi-development "$rev"
  git -C "$target" remote set-url origin https://github.com/kmjtechno/kmj-kristi.git
  chown -Rh "$account:$account" "$target"
fi
[[ ! -L $target && $(stat -c %U "$target") == "$account" ]] || fail CHECKOUT
[[ $(as_agent "$target" rev-parse HEAD) == "$rev" ]] || fail REVISION
status=$(as_agent "$target" status --porcelain=v1 --branch --untracked-files=normal)
[[ $status == '## kristi-development' ]] || fail DIRTY
echo KRISTI_GIT_STATUS=PASS
write_dev
# Run the pinned tests outside the agent credential environment.
systemd-run --quiet --wait --pipe --collect --property=PrivateNetwork=yes --property=PrivateTmp=yes --property=ProtectSystem=strict --property=ProtectHome=yes --property=NoNewPrivileges=yes --property="InaccessiblePaths=$base /run/kmj-kristi-agent /var/lib/kmj-kristi-agent" --uid="$account" --working-directory="$target" "$node" --test --test-reporter=dot
echo KRISTI_OFFLINE_QA=PASS
install -d -m755 "$drop"
rollback(){
  trap - ERR INT TERM
  rm -f "$file"
  systemctl daemon-reload
  systemctl reset-failed "$unit" >/dev/null 2>&1 || true
  systemctl restart "$unit" && sleep 4 && systemctl is-active --quiet "$unit" && echo KRISTI_PREVIOUS_UNIT_ACTIVE || echo KRISTI_ROLLBACK_REVIEW_REQUIRED
  exit 1
}
trap rollback ERR INT TERM
render_dev > "$file"
chmod 644 "$file"
systemd-analyze verify "/etc/systemd/system/$unit"
systemctl daemon-reload
systemctl restart "$unit"
sleep 7
systemctl is-active --quiet "$unit"
test "$(systemctl show -p NRestarts --value "$unit")" = 0
trap - ERR INT TERM
echo "KRISTI_LOCAL_DEV=ACTIVE REV=$rev GATEWAY_CHECK=REQUIRED"
