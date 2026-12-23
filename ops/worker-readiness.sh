#!/bin/bash
# Read-only runtime and free quota assessment. No prompts or ticket issuance.
set +x
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID == 0 && $(hostname -s) == KMJ-elite ]]
exec 8>/run/kmj-kristi-free-probe.lock
flock -n 8
worker=UNAVAILABLE
quota=NOT_CHECKED
receipt(){
  printf 'WORKER_SCHEMA=%s ROUTING=%s GENERATION=NOT_REQUESTED ACTIVATED=NO\n' "$worker" "$quota" |
    runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin bash -c 'set -eu; umask 077; cd /srv/kmj-kristi-dev-e0a116787479; test ! -L state; cd state; tmp=$(mktemp .ready.XXXXXXXX); cat > "$tmp"; mv -T "$tmp" kristi-ready.txt; cat kristi-ready.txt'
}
trap receipt EXIT
p=$(systemctl show kmj-codebridge-kmj-kristi.service -p MainPID --value)
r=$(readlink -f "/proc/$p/cwd")
n=$(readlink -f "/proc/$p/exe")
[[ $r =~ ^/opt/kmj-codebridge-stable/releases/[A-Za-z0-9._-]+$ && $n =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+$ ]]
dev=/srv/kmj-kristi-dev-e0a116787479
cd "$dev"
worker=CHECK_FAILED
if runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin HOME=/nonexistent timeout 15 "$n" --input-type=module - "$r" 2>/dev/null <<'JS'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const head='cb02fd1383a021a8db2da1cee1993705e6d19390'
const filename='assistant.js'
assert.equal(execFileSync('/usr/bin/git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),head)
assert.equal(createHash('sha256').update(readFileSync(filename)).digest('hex'),'a18d5910a70d486ea7ed48039c9b3b0a3140658f2678f00fd1863adfffdcca97')
const cfg=JSON.parse(readFileSync('/run/kmj-kristi-agent/agent.json'))
assert.equal(cfg.id,'kmj-kristi-kmj-elite')
assert.equal(cfg.projects.length,1)
const project=cfg.projects[0]
assert.equal(project.id,'kmj-kristi')
assert.equal(project.root,process.cwd())
assert.equal(project.writable,true)
assert(!project.autopilotCodingWorker && !project.gates.check_owner_answers)
project.gates.check_owner_answers={command:process.execPath,args:['--check',filename],timeoutMs:15000,autopilotCodingSafe:true}
project.autopilotCodingWorker={
 enabled:false,inferenceRoute:'native-verified-free-cloud-only',model:'modelfabric-auto',
 nativeTokenEnv:'CODEBRIDGE_KMJ_MODELFABRIC_TOKEN',localProcessingApproved:false,
 cloudProxyApproved:false,nativeModelFabricApproved:false,cloudSourceTransferApproved:false,
 maxTokens:768,timeoutSeconds:65,
 recipes:{owner_answers:{verifyGate:'check_owner_answers',approvedSourceHead:head,paths:[filename],contextPaths:[filename]}}
}
const schema=await import(pathToFileURL(process.argv[2]+'/src/config.js'))
assert((schema.enrolledAgentSchema??schema.agentSchema).safeParse(cfg).success)
execFileSync(process.execPath,['--check',filename],{stdio:'ignore'})
JS
then worker=INACTIVE_PROFILE_VALID; fi
cd /home/kmjprod/current/apps/platform
file=/etc/kmj-modelfabric/codebridge-native.env
[[ -f $file && ! -L $file && $(stat -c %u:%a "$file") == 0:600 ]]
quota=CHECK_FAILED
code=$(cat <<'PHP'
use App\Models\AiModelToken;
use App\Models\AiProvider;
use App\Services\AiProviders\ModelFabricGateway;
use App\Services\AiProviders\ModelFabricRouter;
use App\Services\AiProviders\NativeOpenRouterAdmission;
use App\Services\AiProviders\ProviderManager;
try {
require 'vendor/autoload.php';
$app=require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$hash=trim(stream_get_contents(STDIN));
if(!preg_match('/^[a-f0-9]{64}$/D',$hash))exit('TOKEN_FORMAT');
$t=AiModelToken::where('token_hash',$hash)->first();
if(!$t||!$t->isUsable()||!$t->private_source)exit('TOKEN_SCOPE');
$id=$t->organization_id;
$routes=app(ModelFabricRouter::class)->plan($id,'code',true,true,false)['routes'];
$gateway=app(ModelFabricGateway::class);
$manager=app(ProviderManager::class);
$admission=app(NativeOpenRouterAdmission::class);
$stats=['routes'=>count($routes),'native'=>0,'cooling'=>0,'capped'=>0,'unverified'=>0,'near'=>0,'ready'=>0,'wait'=>0,'recent'=>0,'maxleft'=>0];
foreach(array_slice($routes,0,8) as $route){
 $p=AiProvider::where('organization_id',$id)->whereKey($route['provider_id'])->first();
 if(!$p||!$p->enabled||$p->preset!=='openrouter'||$route['cost_class']!=='free')continue;
 $stats['native']++;
 $m=$route['model'];
 if(Illuminate\Support\Facades\Cache::has(App\Services\AiProviders\OpenRouterThrottle::key($p->id,$m)))$stats['recent']++;
 $until=ModelFabricGateway::coolingUntil($p->id);
 if($until!==null){$stats['cooling']++;$stats['wait']=max(0,$until-time());continue;}
 if(!$gateway->nativePreflightAllowed($p,$m)){$stats['capped']++;continue;}
 $q=$admission->verifiedQuota($p->base_url,$p->api_key,$manager->approvedHosts(),$m);
 if(!$q){$stats['unverified']++;continue;}
 $stats['maxleft']=max($stats['maxleft'],(int)$q['remaining']);
 if(NativeOpenRouterAdmission::quotaPressure($q)!=='normal'||$gateway->nativeQuotaNear($p,$m)){$stats['near']++;continue;}
 $stats['ready']++;
}
echo 'CHECKED';
foreach($stats as $k=>$v)echo ' '.$k.'='.$v;
}catch(Throwable $e){echo 'APP_CHECK_FAILED';}
PHP
)
printf '<?php\n%s\n' "$code" | runuser -u kmjprod -- php -l >/dev/null
out=$(python3 -I - "$file" <<'PY' | runuser -u kmjprod -- env -i PATH=/usr/bin:/bin HOME=/home/kmjprod timeout 180 php -d display_errors=0 -r "$code" 2>/dev/null
import re,sys,hashlib
with open(sys.argv[1],'rb') as f:
    values=re.findall(rb"""(?m)^[ \t]*(?:export[ \t]+)?CODEBRIDGE_KMJ_MODELFABRIC_TOKEN[ \t]*=[ \t]*(['"]?)(kmjmf_[A-Za-z0-9]{48})\1[ \t]*\r?$""",f.read())
if len(values)==1: print(hashlib.sha256(values[0][1]).hexdigest())
PY
)
if [[ $out =~ ^CHECKED(\ [a-z]+=[0-9]+){10}$ || $out =~ ^(TOKEN_SCOPE|TOKEN_FORMAT|APP_CHECK_FAILED)$ ]]; then quota=$out; fi
