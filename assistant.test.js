import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {Missions} from './core.js'
import {dashboard} from './dashboard.js'
import {answer} from './assistant.js'
import {Script} from 'node:vm'
test('owner questions never expose prompt text or execute commands',async t=>{
  const q=new Missions(':memory:')
  t.after(()=>q.db.close())
  q.add('ask secret','ABC')
  await q.drain()
  const {server,key}=dashboard(q)
  server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>server.close())
  const origin='http://127.0.0.1:'+server.address().port,url=origin+'/'+key
  const html=await (await fetch(url)).text()
  new Script(html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1])
  const ask=(question,source=origin)=>fetch(url,{method:'POST',headers:{origin:source,'content-type':'application/json'},body:JSON.stringify({question})})
  assert.equal((await ask('status','https://external.example')).status,403)
  assert.equal((await ask('x'.repeat(201))).status,400)
  assert.equal((await (await ask('काम बताओ')).json()).lang,'hi')
  assert.match((await (await ask('job ABC')).json()).text,/ABC is blocked/)
  assert.doesNotMatch(await (await ask('blockers')).text(),/secret/)
  await ask('deploy production')
  assert.equal(q.list().length,1)
})
test('stale fleet counts are never presented as current',()=>{
  const q=new Missions(':memory:')
  const info={at:0,total:9,completed:4,devices:10,online:9}
  assert.match(answer('mission',q,info).text,/unavailable/)
  assert.match(answer('mission',q,{...info,at:Date.now()}).text,/4 of 9/)
  q.db.close()
})
