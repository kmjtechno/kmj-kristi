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
