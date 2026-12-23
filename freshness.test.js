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

test('owner links are fixed, omit the dashboard key and suppress referrers',async t=>{
  const {server,key}=dashboard({list:()=>[]})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/'+key)
  assert.equal(response.headers.get('referrer-policy'),'no-referrer')
  const html=await response.text()
  assert.ok(!html.includes(key))
  const links=[...html.matchAll(/<a target="_blank" rel="noopener noreferrer" href="([^"]+)"/g)]
  assert.deepEqual(links.map(m=>m[1]),['super-admin','operator/payments','operator/kslp'].map(p=>'https://kmjtechno.com/'+p))
})
test('dashboard rejects malformed aggregate counts and retains valid zeroes',async t=>{
  let sample
  const {server,key}=dashboard({list:()=>[]},()=>sample)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const html=async()=> (await fetch('http://127.0.0.1:'+server.address().port+'/'+key)).text()
  const base={at:Date.now(),completed:0,total:0,online:0,devices:0}
  for(const bad of [{completed:1},{total:-1},{online:1},{devices:0.5},{online:null},{devices:2**53},{total:'2'}]){
    sample={...base,...bad}
    assert.match(await html(),/Live summary unavailable/)
  }
  sample=base
  assert.match(await html(),/0\/0 tasks complete · 0\/0 devices online/)
})
