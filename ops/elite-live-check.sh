#!/bin/bash
set +x
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID == 0 && $(hostname -s) == KMJ-elite ]]
exec 8>/run/kmj-kristi-free-probe.lock
flock -n 8
unit=kmj-kristi-claw-1797942818.service
worker=kmj-kristi-worker.service
agent=kmj-codebridge-kmj-kristi.service
pid(){ systemctl show -p MainPID --value "$1"; }
model=RUNTIME_UNAVAILABLE
dash=UNVERIFIED
relay=UNVERIFIED
record(){
  local wa=NOT_CONFIRMED boot=NO w=0 marker=/run/kmj-kristi-wa/connected
  w=$(pid "$unit" || echo 0)
  if [[ $w =~ ^[1-9][0-9]*$ && -f $marker && ! -L $marker ]] &&
    [[ $(head -c 16 "$marker") == "$w" ]] && systemctl is-active --quiet "$unit"; then wa=CONNECTED; fi
  if [[ $(systemctl is-enabled "$unit" 2>/dev/null || true) == enabled ]]; then boot=YES; fi
  local line
  printf -v line 'UTC_EPOCH=%s WA=%s BOOT=%s RELAY=%s DASHBOARD=%s MODEL=%s\n' "$(date +%s)" "$wa" "$boot" "$relay" "$dash" "$model"
  printf "%s" "$line"
  printf "%s" "$line" |
    runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin bash -c 'set -eu; umask 077; cd /srv/kmj-kristi-dev-e0a116787479; test ! -L state; cd state; tmp=$(mktemp .live.XXXXXXXX); cat > "$tmp"; mv -T "$tmp" kristi-live.txt; true'
}
trap record EXIT
p=$(pid "$worker")
n=$(readlink -f "/proc/$p/exe")
d=$(readlink -f "/proc/$p/cwd")
[[ $n =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+$ && $(stat -c %u "$n") == 0 && -z $(find "$n" -perm /022 -print) ]]
if printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"kristi_status","arguments":{"language":"hi"}}}' |
  runuser -u kmjkristichannel -- env -i PATH=/usr/bin:/bin timeout 10 "$n" /opt/kmj-kristi-status/relay.mjs |
  grep -F 'कामों में' >/dev/null; then relay=PASS; fi
url=$(head -c 100 /var/lib/kmj-kristi-worker/dashboard.url || true)
if [[ $url =~ ^http://127\.0\.0\.1:18743/[a-f0-9]{48}$ ]] &&
  printf 'url = "%s"\n' "$url" | curl -qfsS --max-time 4 --noproxy '*' --config - | grep -F 'Mission Control' >/dev/null; then dash=PASS; fi
unset url
c=$(readlink -f "/proc/$(pid "$agent")/cwd")
model=SOURCE_MISMATCH
[[ $d == /opt/kmj-kristi/cb02fd1383a021a8db2da1cee1993705e6d19390.* && $c =~ ^/opt/kmj-codebridge-stable/releases/[A-Za-z0-9._-]+$ ]]
cd "$d"
[[ $(cat ops/free-check.mjs ops/models.mjs probe.js native.js adapters.js core.js | sha256sum | cut -d' ' -f1) == dafcda4751b3af33a1f2ff4b595a48591e65ae030708138204b86ab081c8baaf ]]
model=CONFIG_UNAVAILABLE
file=/etc/kmj-modelfabric/codebridge-native.env
[[ -f $file && ! -L $file && $(stat -c %u:%a "$file") == 0:600 ]]
model=CHECK_FAILED
out=$(python3 -I - "$file" <<'PY' | runuser -u kmjkristiworker -- env -i PATH=/usr/bin:/bin KRISTI_CODEBRIDGE_ROOT="$c" timeout 1000 "$n" --input-type=module -e '
import {check} from "./ops/free-check.mjs"
import {readFileSync} from "node:fs"
import {setTimeout as pause} from "node:timers/promises"
const key=readFileSync(0,"utf8").trim()
let first=0,reason="NONE",prior="NONE"
for(let attempt=1;attempt<=2;attempt++){
  let step="START",code=0,sent=false,wait=0
  const result=await check(key,async(url,opt)=>{
    if(opt.headers["X-ModelFabric-Policy"]!=="strict-free-cloud"||opt.redirect!=="error"||sent)throw Error()
    const api="https://kmjtechno.com/api/modelfabric/v1/"
    if(url===api+"models"&&opt.method==="GET")step=opt.headers["X-ModelFabric-Request-Digest"]?"ADMISSION":"PLAN"
    else if(url===api+"chat/completions"&&opt.method==="POST"&&step==="ADMISSION"&&opt.headers["X-ModelFabric-Admission-Ticket"]){step="GENERATION";sent=true}
    else throw Error()
    code=0
    const r=await fetch(url,opt)
    code=r.status
    if(code===429){
      const hint=r.headers.get("retry-after")
      if(/^[1-9]\d{0,8}$/.test(hint))wait=Number(hint)
      reason="UNCLASSIFIED"
      try{
        let size=0
        const chunks=[]
        for await(const chunk of r.body){
          size+=chunk.length
          if(size>8192)throw Error()
          chunks.push(chunk)
        }
        const err=JSON.parse(Buffer.concat(chunks).toString()).error
        const name=err?.code
        if(["rate_limited","model_rate_limited","all_routes_cooling_down","provider_daily_quota_exhausted","keyless_hourly_quota_exhausted","daily_cap_reached","credit_cap_reached"].includes(name))reason=name.toUpperCase()
        if(name==="rate_limited"&&err.message==="Token rate limit reached.")reason="TOKEN_RATE_LIMITED"
        if(name==="rate_limited"&&err.message==="No verified-zero route could answer this request.")reason="GATEWAY_RATE_LIMITED"
      }catch{}

    }
    return r
  })
  // The only prompt here is the fixed public readiness fixture. No private prompt replay.
  if(attempt===1&&code===429&&wait>0&&wait<=600&&["RATE_LIMITED","MODEL_RATE_LIMITED","ALL_ROUTES_COOLING_DOWN"].includes(reason)){
    prior=reason
    reason="NONE"
    first=Math.max(60,wait)
    console.error("MODEL_COOLDOWN_SECONDS="+first)
    await pause((first+2)*1000)
    continue
  }
  console.log(result+"_"+step+"_"+code+" REASON="+reason+" PRIOR="+prior+" ATTEMPTS="+attempt+" WAIT_HINT="+first+" RETRY_AFTER="+wait)
  break
}'
import re,sys
with open(sys.argv[1],'rb') as f:
    values=re.findall(rb"""(?m)^[ \t]*(?:export[ \t]+)?CODEBRIDGE_KMJ_MODELFABRIC_TOKEN[ \t]*=[ \t]*(['"]?)(kmjmf_[A-Za-z0-9]{48})\1[ \t]*\r?$""",f.read())
if len(values)==1: sys.stdout.buffer.write(values[0][1])
PY
)
[[ $out =~ ^[A-Z_]{3,80}_[0-9]{1,3}\ REASON=[A-Z_]+\ PRIOR=[A-Z_]+\ ATTEMPTS=[12]\ WAIT_HINT=[0-9]{1,3}\ RETRY_AFTER=[0-9]{1,9}$ ]]
model=$out
