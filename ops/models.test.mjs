import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectPlan } from './models.mjs'
const token='kmjmf_'+'q'.repeat(48)
const plan={scope:'private-source-coding',policy:'strict-free-cloud',status:'ROUTE_AVAILABLE',routes:1,free_routes:1}
const reply=change=>Response.json({object:'list',modelfabric:{...plan,...change}})
test('strict planning sends one no-digest, no-prompt GET and never claims admission',async()=>{
  const calls=[]
  const result=await inspectPlan(token,async(url,opts)=>{calls.push([url,opts]);return reply({})})
  assert.equal(result,'PLAN_ONLY_ADMISSION_UNVERIFIED')
  assert.equal(calls.length,1)
  const [[url,opts]]=calls
  assert.equal(url,'https://kmjtechno.com/api/modelfabric/v1/models')
  assert.equal(opts.method,'GET')
  assert.equal(opts.redirect,'error')
  assert.equal(opts.body,undefined)
  assert.deepEqual(opts.headers,{Accept:'application/json',Authorization:'Bearer '+token,'X-ModelFabric-Policy':'strict-free-cloud'})
})
test('strict planning distinguishes empty plans from inconsistent or unsafe catalogs',async()=>{
  assert.equal(await inspectPlan(token,async()=>reply({status:'NO_FREE_ROUTE_AVAILABLE',routes:0,free_routes:0})),'NO_STRICT_CODING_ROUTE')
  for(const change of [{policy:'default'},{scope:'general-chat'},{free_routes:0},{routes:-1,free_routes:-1},{status:'NO_FREE_ROUTE_AVAILABLE'}])
    assert.equal(await inspectPlan(token,async()=>reply(change)),'INVALID_PLAN')
  for(const body of ['{','a'.repeat(65537)]) assert.equal(await inspectPlan(token,async()=>new Response(body)),'INVALID_PLAN')
})
test('bad tokens and errors never reveal raw provider data',async()=>{
  let calls=0
  assert.equal(await inspectPlan('short',()=>calls++),'INVALID_TOKEN_FORMAT')
  assert.equal(calls,0)
  assert.equal(await inspectPlan(token,async()=>{throw Error(token)}),'TRANSPORT_UNAVAILABLE')
  for(const [code,expected] of [[401,'TOKEN_REJECTED'],[403,'SCOPE_OR_ACCESS_DENIED'],[429,'RATE_LIMITED'],[500,'HTTP_UNAVAILABLE']])
    assert.equal(await inspectPlan(token,async()=>new Response(token,{status:code})),expected)
})
