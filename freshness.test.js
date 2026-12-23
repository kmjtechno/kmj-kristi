import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {dashboard} from './dashboard.js'
test('dashboard expires old remote counts and displays live IST',async t=>{
  let at=Date.now()
  const {server,key}=dashboard({list:()=>[]},()=>({at,completed:4,total:9,online:1,devices:2}))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const html=async()=> (await fetch('http://127.0.0.1:'+server.address().port+'/'+key)).text()
  assert.match(await html(),/4\/9 tasks complete.* IST/)
  at-=181000
  assert.match(await html(),/Live summary unavailable/)
})
import {check} from './ops/free-check.mjs'
test('paid or mixed catalog stops before admission and completion',async()=>{
  let calls=0
  const result=await check('kmjmf_'+'a'.repeat(48),async(_,options)=>{
    calls++
    assert.equal(options.method,'GET')
    return Response.json({object:'list',modelfabric:{scope:'private-source-coding',policy:'strict-free-cloud',status:'ROUTE_AVAILABLE',routes:2,free_routes:1}})
  })
  assert.equal(result,'INVALID_PLAN')
  assert.equal(calls,1)
})
import {Missions} from './core.js'
test('private dashboard displays only an active model pause',async t=>{
  const q=new Missions(':memory:')
  const {server,key}=dashboard(q)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();q.db.close()})
  const base='http://127.0.0.1:'+server.address().port+'/'
  const html=async()=> (await fetch(base+key)).text()
  q.db.prepare('INSERT INTO model_pause VALUES(1,?)').run(Date.now()+60000)
  assert.match(await html(),/AI jobs paused until .* IST/)
  assert.equal((await fetch(base+'unknown')).status,404)
  q.db.exec('UPDATE model_pause SET until_ms=0')
  assert.doesNotMatch(await html(),/AI jobs paused/)
})
import {answer} from './assistant.js'
test('dashboard and assistant enforce Main Platform read-only business/revenue/licensing policy',async t=>{
  let at=Date.now()
  let business={policy:'ADR-005/ADR-009',activeLicenses:12,paidOrders:8,pendingOrders:2,revenueInr:45000}
  const q={list:()=>[],get:()=>null}
  const snap=()=>({at,completed:5,total:9,online:9,devices:10,business})
  const {server,key}=dashboard(q,snap)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const html=async()=> (await fetch('http://127.0.0.1:'+server.address().port+'/'+key)).text()
  assert.match(await html(),/Main Platform \(ADR-005\/ADR-009\) · 12 active licenses · 8 paid orders \(2 pending\) · INR 45000/)
  assert.match(answer('revenue',q,snap()).text,/12 active licenses, 8 paid orders \(2 pending\), INR 45000/)
  assert.equal(answer('व्यापार',q,snap()).lang,'hi')
  business={policy:'unapproved',activeLicenses:12,paidOrders:8,pendingOrders:2,revenueInr:45000}
  assert.match(await html(),/Business, revenue & licensing summary unavailable/)
  assert.match(answer('licensing',q,snap()).text,/unavailable/)
  business={policy:'ADR-005/ADR-009',activeLicenses:12,paidOrders:8,pendingOrders:2,revenueInr:45000}
  at-=181000
  assert.match(await html(),/Business, revenue & licensing summary unavailable/)
})
