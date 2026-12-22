#!/usr/bin/env bash
# Run only from an authenticated, pinned checkout on KMJ-elite.
set -Eeuo pipefail
umask 077
unit=kmj-codebridge-kmj-kristi.service
base=/var/lib/kmj-kristi-enrollment
project=/srv/kmj-kristi
service=/etc/systemd/system/$unit
account=kmjkristicb
fail(){ echo "KRISTI_BLOCKED=$1" >&2; exit 1; }
render(){
cat <<UNIT
[Unit]
Description=KMJ Kristi isolated read-only CodeBridge agent
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=300
StartLimitBurst=4

[Service]
User=$account
Group=$account
StateDirectory=kmj-kristi-agent
StateDirectoryMode=0700
Environment=HOME=/var/lib/kmj-kristi-agent
Environment=GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=safe.directory GIT_CONFIG_VALUE_0=$project
WorkingDirectory=$runtime
LoadCredential=agent.json:$base/agent.json
# systemd can expose the credential with ACL mask bits rejected by the CLI.
RuntimeDirectory=kmj-kristi-agent
RuntimeDirectoryMode=0700
RuntimeDirectoryPreserve=no
ExecStartPre=/usr/bin/install -m 0600 -- %d/agent.json /run/kmj-kristi-agent/agent.json
ExecStart=$node $runtime/src/cli.js agent /run/kmj-kristi-agent/agent.json
Restart=on-failure
RestartSec=10
UMask=0077
NoNewPrivileges=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
CapabilityBoundingSet=
ReadOnlyPaths=$project
InaccessiblePaths=$base
[Install]
WantedBy=multi-user.target
UNIT
}
configure(){
"$node" --input-type=module - "$base" "$runtime" "$project" <<'JS'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
const [base,runtime,root]=process.argv.slice(2)
const stop=reason=>{console.error('KRISTI_BLOCKED='+reason);process.exit(1)}
try {
 const file=base+'/grant.json'
 const st=fs.lstatSync(file)
 if(!st.isFile() || st.nlink!==1 || (st.mode&0o077) || st.uid!==process.getuid()) stop('PRIVATE_FILE_REQUIRED')
 const g=JSON.parse(fs.readFileSync(file,'utf8'))
 const gateway='https://kmjtechno.com'
 if(g.gateway!=null && ![gateway,gateway+'/'].includes(g.gateway)) stop('GATEWAY')
 if(g.agent?.id!=='kmj-kristi-kmj-elite'||g.agent.tenant!=='01a0f7db-cb5b-7093-b964-acd4f673bbd7'||
    typeof g.agent.token!=='string'||g.agent.token.length<32||g.projects?.length!==1||
    g.projects[0].id!=='kmj-kristi'||!Array.isArray(g.permissions)||!g.permissions.includes('read')) stop('GRANT_SCOPE')
 const cfg={gateway,id:g.agent.id,tenant:g.agent.tenant,token:g.agent.token,
   stateDir:'/var/lib/kmj-kristi-agent',pollMs:500,license:{mode:'free'},
   projects:[{id:'kmj-kristi',root,writable:false,gates:{}}]}
 const schema=await import(pathToFileURL(runtime+'/src/config.js'))
 if(!(schema.enrolledAgentSchema??schema.agentSchema).safeParse(cfg).success) stop('CONFIG_SCHEMA')
 const out=base+'/agent.json'
 const content=JSON.stringify(cfg)
 if(fs.existsSync(out)){
   const s=fs.lstatSync(out)
   if(!s.isFile()||s.uid!==st.uid||s.nlink!==1||(s.mode&0o077)||fs.readFileSync(out,'utf8')!==content) stop('CONFIG_CONFLICT')
 }else fs.writeFileSync(out,content,{flag:'wx',mode:0o600})
 console.log('KRISTI_SCOPE=PASS')
} catch {stop('GRANT_OR_RUNTIME_VALIDATION')}
JS
}
if [[ ${1:-} == --render ]]; then runtime=/opt/kmj-codebridge-stable/releases/example; node=$(command -v node); render; exit; fi
[[ $EUID == 0 && $(hostname -s) == KMJ-elite ]] || fail HOST
exec 9>/run/kmj-kristi-activate.lock
flock -n 9 || fail BUSY
[[ ! -L $base && $(stat -c %u:%a "$base") == 0:700 ]] || fail GRANT_DIRECTORY
[[ ! -L $project && -d $project && $(stat -c %u "$project") == 0 ]] || fail PROJECT_DIRECTORY
[[ ! -e $service && ! -L $service ]] || fail SERVICE_EXISTS
if systemctl cat "$unit" >/dev/null 2>&1; then fail UNIT_CONFLICT; fi
pid=$(systemctl show -p MainPID --value kmj-codebridge-dev.service)
((pid>1)) || fail NO_RUNTIME
node=$(readlink -f "/proc/$pid/exe")
runtime=$(readlink -f "/proc/$pid/cwd")
[[ $runtime =~ ^/opt/kmj-codebridge-stable/releases/[a-zA-Z0-9._-]+$ && $node =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+$ ]] || fail RUNTIME_PATH
for f in "$node" "$runtime" "$runtime/src" "$runtime/src/cli.js" "$runtime/src/config.js"; do
  [[ ! -L $f && $(stat -c %u "$f") == 0 && -z $(find "$f" -maxdepth 0 -perm /022 -print) ]] || fail RUNTIME_OWNERSHIP
done
[[ $("$node" -p 'process.versions.node.split(".")[0]') == 24 ]] || fail NODE24
configure
src=$(git rev-parse --show-toplevel)
rev=$(git rev-parse HEAD)
[[ $(git remote get-url origin) == https://github.com/kmjtechno/kmj-kristi.git || $(git remote get-url origin) == git@github.com:kmjtechno/kmj-kristi.git ]] || fail SOURCE
if [[ -z $(ls -A "$project") ]]; then
  git clone -q --no-local --no-checkout "$src" "$project"
  git -C "$project" checkout -q --detach "$rev"
  git -C "$project" remote set-url origin https://github.com/kmjtechno/kmj-kristi.git
  chmod -R u=rwX,go= "$project"
  printf "%s\n" "$rev" > "$base/checkout-revision"
elif [[ ! -f "$base/checkout-revision" || $(cat "$base/checkout-revision") != "$rev" || $(git -C "$project" rev-parse HEAD) != "$rev" || -n $(git -C "$project" status --porcelain) ]]; then fail PROJECT_CONFLICT
fi
if ! id "$account" >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /var/lib/kmj-kristi-agent --no-create-home --shell /usr/sbin/nologin "$account"
fi
[[ $(getent passwd "$account" | cut -d: -f6-7) == /var/lib/kmj-kristi-agent:/usr/sbin/nologin && $(id -Gn "$account") == "$account" ]] || fail ACCOUNT
chgrp -Rh "$account" "$project"
chmod -R g+rX,o-rwx "$project"
runuser -u "$account" -- "$node" --version
runuser -u "$account" -- test -r "$runtime/src/cli.js" || fail RUNTIME_READ
runuser -u "$account" -- test -r "$project/package.json" || fail CHECKOUT_READ
tmp=$(mktemp -d)
trap 'rm -f "$tmp/$unit"; rmdir "$tmp"' EXIT
render > "$tmp/$unit"
systemd-analyze verify "$tmp/$unit"
install -m644 "$tmp/$unit" "$service"
rollback(){ systemctl disable --now "$unit" >/dev/null 2>&1 || true; rm -f "$service"; systemctl daemon-reload; }
trap 'journalctl -u "$unit" -n 12 --no-pager -o cat 2>/dev/null | grep -Eo "Startup failed \[[A-Z0-9_]+\]|status=[0-9]+/[A-Z_]+" || true; rollback; echo KRISTI_SERVICE_ROLLED_BACK >&2' ERR
systemctl daemon-reload
systemctl enable --now "$unit"
sleep 5
systemctl is-active --quiet "$unit"
test "$(systemctl show "$unit" -p NRestarts --value)" = 0
trap - ERR
echo "KRISTI_LOCAL_AGENT=ACTIVE REV=$rev GATEWAY_CHECK=REQUIRED"
