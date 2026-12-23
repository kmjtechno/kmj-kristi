import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
const code=readFileSync(new URL('./elite-live-check.sh',import.meta.url),'utf8').split("--input-type=module -e '")[1].split("'\nimport re")[0]
function run(status,hint,reason="rate_limited",message=""){
  const fake=`let calls=0;globalThis.fetch=async()=>{calls++;if(calls>2)process.exit(20);return Response.json({error:{code:${JSON.stringify(reason)},message:${JSON.stringify(message)}}},{status:${status},headers:{"Retry-After":${JSON.stringify(hint)}}})};`
  const r=spawnSync(process.execPath,['--input-type=module','-e',fake+code+';console.log(calls)'],{input:'kmjmf_'+'x'.repeat(48),encoding:'utf8',timeout:4000})
  assert.equal(r.status,0,r.stderr)
  return r.stdout.trim()
}
assert.match(run(429,'17'),/ATTEMPTS=1 WAIT_HINT=0 RETRY_AFTER=17\n1$/)
for(const hint of ['0','601','-7','unknown',''])assert.match(run(429,hint),/ATTEMPTS=1 .*\n1$/)
assert.match(run(403,'17'),/SCOPE_OR_ACCESS_DENIED_PLAN_403 REASON=NONE PRIOR=NONE ATTEMPTS=1 .*\n1$/)
for(const reason of ['daily_cap_reached','credit_cap_reached','provider_daily_quota_exhausted','sensitive_unrecognized']){
  const out=run(429,'5',reason)
  assert.match(out,/ATTEMPTS=1 .*\n1$/)
  assert.doesNotMatch(out,/sensitive/i)
}
for(const [message,label] of [
  ['Token rate limit reached.','TOKEN_RATE_LIMITED'],
  ['No verified-zero route could answer this request.','GATEWAY_RATE_LIMITED']
]){
  const out=run(429,'5','rate_limited',message)
  assert.ok(out.includes('REASON='+label+' '))
  assert.match(out,/ATTEMPTS=1 WAIT_HINT=0 RETRY_AFTER=5\n1$/)
  assert.ok(!out.includes(message))
}
console.log('FREE_COOLDOWN_PASS')
if(process.env.KRISTI_CODEBRIDGE_ROOT){
  const fake=`
let plans=0,tickets=0,posts=0
globalThis.fetch=async(url,opt)=>{
  const policy="strict-free-cloud",scope="private-source-coding"
  const digest=opt.headers["X-ModelFabric-Request-Digest"]
  if(opt.method==="GET"&&!digest){
    plans++
    return Response.json({object:"list",modelfabric:{policy,scope,routes:1,free_routes:1,status:"ROUTE_AVAILABLE"}})
  }
  if(opt.method==="GET"){
    tickets++
    return Response.json({object:"list",modelfabric:{policy,scope,native_admission:{
      source:"kmj_native_provider_admission",route_model:"modelfabric-auto",route_kind:"verified-free-cloud",
      account_no_charge_verified:true,exact_route_binding_verified:true,no_paid_fallback:true,private_source_approved:true,
      input_price_usd_per_token:0,output_price_usd_per_token:0,request_digest:digest,ticket:String(tickets).repeat(64),
      requests_remaining:2,issued_at_ms:Date.now(),expires_at_ms:Date.now()+15000}}})
  }
  posts++
  if(opt.headers["X-ModelFabric-Admission-Ticket"]!==String(posts).repeat(64))process.exit(22)
  if(posts===1)return Response.json({error:{code:"rate_limited"}},{status:429,headers:{"Retry-After":"17"}})
  return Response.json({object:"chat.completion",modelfabric:{policy},choices:[{finish_reason:"stop",message:{role:"assistant",content:"KRISTI_READY"}}]})
}
`
  const r=spawnSync(process.execPath,['--input-type=module','-e',fake+code+';console.log(plans,tickets,posts)'],{input:'kmjmf_'+'x'.repeat(48),encoding:'utf8',timeout:5000})
  assert.equal(r.status,0,r.stderr)
  assert.match(r.stdout,/GENERATION_429 REASON=RATE_LIMITED PRIOR=NONE ATTEMPTS=1 WAIT_HINT=0 RETRY_AFTER=17\n1 1 1/)
  const ok=spawnSync(process.execPath,['--input-type=module','-e',fake.replace('if(posts===1)','if(false)')+code+';console.log(plans,tickets,posts)'],{input:'kmjmf_'+'x'.repeat(48),encoding:'utf8',timeout:5000})
  assert.equal(ok.status,0,ok.stderr)
  assert.match(ok.stdout,/ANSWER_VERIFIED_GENERATION_200 REASON=NONE PRIOR=NONE ATTEMPTS=1 WAIT_HINT=0 RETRY_AFTER=0\n1 1 1/)
  console.log('SINGLE_TICKET_PUBLIC_PROBE_PASS')
}
