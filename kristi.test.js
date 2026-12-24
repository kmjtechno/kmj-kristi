import test from 'node:test'
import assert from 'node:assert/strict'
import {Missions,parse} from './core.js'
import {bridge,modelFabric} from './adapters.js'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
const queue=()=>new Missions(':memory:')
test('deny unknown, mutation and excess arguments',()=>{
  for(const cmd of ['release.activate_production','exec whoami','devices x','job a b','capacity x ../y'])
    assert.throws(()=>parse(cmd))
})
test('Hindi and Hinglish',()=>{
  assert.deepEqual(parse('काम बताओ'),parse('kaam batao'))
  assert.deepEqual(parse('pc dikhao'),parse('devices'))
})
test('stable IDs',()=>{
  const q=queue()
  q.add('status','a');q.add('status','a')
  assert.equal(q.list().length,1)
  assert.throws(()=>q.add('devices','a'))
})
test('four simultaneous workers',async()=>{
  const q=queue()
  for(let i=0;i<9;i++) q.add('devices')
  let live=0,peak=0
  await q.drain({read:async()=>{peak=Math.max(peak,++live);await new Promise(r=>setImmediate(r));live--;return []}})
  assert.equal(peak,4)
  assert.ok(q.list().every(j=>j.state==='done'))
})
test('lease fencing and stale job recovery',()=>{
  const q=queue(),id=q.add('devices'),old=q.claim()
  q.db.exec('UPDATE jobs SET due=0')
  const next=q.claim()
  assert.equal(q.finish(old,'done',{}),0)
  assert.equal(q.finish(next,'done',{}),1)
  assert.equal(q.get(id).attempt,2)
})
test('interrupted model calls are held',()=>{
  const q=queue(),id=q.add('ask hello')
  q.claim();q.db.exec('UPDATE jobs SET due=0')
  assert.equal(q.claim(),undefined)
  assert.equal(q.get(id).state,'blocked')
})
test('no free provider, no fallback',async()=>{
  const q=queue(),id=q.add('ask hello')
  await q.step()
  assert.equal(q.get(id).state,'blocked')
  assert.equal(q.resume(id),1)
})
test('consent required, responses are inert',async()=>{
  let calls=0
  const fake=()=>({generate:async opts=>{
    calls++;assert.equal(opts.model,'modelfabric-auto')
    return {outputIsUntrusted:true,response:'release.activate_production'}
  }})
  await assert.rejects(modelFabric(fake,{},()=>false)('hi'))
  const q=queue(),id=q.add('ask hi')
  await q.drain({answer:modelFabric(fake,{},()=>true)})
  assert.equal(calls,1);assert.equal(q.list().length,1);assert.equal(q.get(id).state,'done')
})
test('free-check retries once on retryable POST 429 failover and never retries admission refusal',async()=>{
  const {check}=await import('./ops/free-check.mjs')
  const tok='kmjmf_'+'a'.repeat(48)
  const planBody=JSON.stringify({
    object:'list',
    modelfabric:{scope:'private-source-coding',policy:'strict-free-cloud',routes:2,free_routes:2,status:'ROUTE_AVAILABLE'}
  })
  let postCalls=0
  const req429=async(url,opts)=>{
    if(opts?.method==='POST'){
      postCalls++
      return new Response('',{status:postCalls===1?429:200})
    }
    return new Response(planBody,{status:200,headers:{'Content-Type':'application/json'}})
  }
  const probe429=async(_tok,req)=>{
    const res=await req('https://kmjtechno.com/api/modelfabric/v1/chat/completions',{method:'POST'})
    if(!res.ok) throw Error('NATIVE_MODEL_FABRIC_NOT_AUTHORIZED')
    return true
  }
  assert.equal(await check(tok,req429,probe429),'ANSWER_VERIFIED')
  assert.equal(postCalls,2)
  let getCalls=0
  const reqGet=async(url)=>{
    if(url.includes('/models')) return new Response(planBody,{status:200,headers:{'Content-Type':'application/json'}})
    return new Response('',{status:429})
  }
  const probeGet=async(_tok,req)=>{
    getCalls++
    await req('https://kmjtechno.com/api/modelfabric/v1/admission',{method:'GET'})
    throw Error('NATIVE_MODEL_FABRIC_NOT_AUTHORIZED')
  }
  assert.equal(await check(tok,reqGet,probeGet),'NATIVE_ADMISSION_OR_GENERATION_BLOCKED')
  assert.equal(getCalls,1)
})
test('retry limit and error sanitization',async()=>{
  const q=queue(),id=q.add('devices')
  for(let i=0;i<4;i++){
    await q.step({read:async()=>{throw Object.assign(Error('SECRET'),{retryable:true})}})
    q.db.exec('UPDATE jobs SET due=0')
  }
  assert.equal(q.get(id).state,'failed')
  assert.equal(q.get(id).attempt,3)
  assert.ok(!q.get(id).result.includes('SECRET'))
})
test('reject unsafe tool before fetch',async()=>{
  let calls=0
  await assert.rejects(bridge('token',()=>calls++)('exec',{}))
  assert.equal(calls,0)
})
for(const stream of [true,false]) test('MCP negotiation stream='+stream,async()=>{
  const read=bridge('token',async(url,{body,headers,redirect})=>{
    assert.equal(url,'https://kmjtechno.com/mcp');assert.equal(redirect,'error')
    const {method,id,params}=JSON.parse(body)
    if(method==='initialize') return Response.json({jsonrpc:'2.0',id,result:{protocolVersion:'2025-06-18'}},{headers:{'mcp-session-id':'abc'}})
    assert.equal(headers['Mcp-Session-Id'],'abc')
    if(!id) return new Response(null,{status:202})
    assert.equal(params.name,'execution_capacity')
    const msg={jsonrpc:'2.0',id,result:{structuredContent:{available:2}}}
    return stream?new Response('data: '+JSON.stringify(msg)+'\n\n',{headers:{'Content-Type':'text/event-stream'}}):Response.json(msg)
  })
  assert.deepEqual(await read('execution_capacity',{device:'x',project:'y'}),{available:2})
})
test('restart, notes, audit, stdio isolation',t=>{
  const dir=mkdtempSync(join(tmpdir(),'kristi-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  const run=(args,input='')=>execFileSync(process.execPath,['cli.js',...args],{input,encoding:'utf8',env:{...process.env,KRISTI_HOME:dir}})
  run(['remember','lang','Hindi'])
  assert.equal(JSON.parse(run(['recall','lang'])),'Hindi')
  run(['add','one','status']);run(['drain'])
  assert.deepEqual(JSON.parse(run(['history','one'])).map(e=>e.state),['queued','running','done'])
  const send=name=>JSON.parse(run(['mcp'],JSON.stringify({id:1,method:'tools/call',params:{name}})))
  assert.ok(send('kristi_status').result.content[0].text.includes('done'))
  assert.ok(send('exec').error)
})
import {codingAnswer,digest} from './native.js'
test('prompt mismatch prevents all transfers',async()=>{
  await assert.rejects(codingAnswer('changed',{KRISTI_APPROVED_CODING_SHA256:digest('approved')}),/Unapproved/)
})
test('native CodeBridge transport against simulated admission and completion',
  {skip:!process.env.KRISTI_CODEBRIDGE_ROOT},async()=>{
    const env={KRISTI_CODEBRIDGE_ROOT:process.env.KRISTI_CODEBRIDGE_ROOT,
      KRISTI_APPROVED_CODING_SHA256:digest('hello'),CODEBRIDGE_KMJ_MODELFABRIC_TOKEN:'kmjmf_'+'a'.repeat(48)}
    let count=0
    const transport=async(url,opts)=>{
      count++
      const policy='strict-free-cloud'
      if(opts.method==='GET')return Response.json({object:'list',modelfabric:{policy,scope:'private-source-coding',
        native_admission:{source:'kmj_native_provider_admission',route_model:'modelfabric-auto',
          route_kind:'verified-free-cloud',account_no_charge_verified:true,exact_route_binding_verified:true,
          no_paid_fallback:true,private_source_approved:true,input_price_usd_per_token:0,output_price_usd_per_token:0,
          request_digest:opts.headers['X-ModelFabric-Request-Digest'],ticket:'b'.repeat(64),requests_remaining:1,
          issued_at_ms:Date.now(),expires_at_ms:Date.now()+15000}}})
      assert.equal(opts.headers['X-ModelFabric-Admission-Ticket'],'b'.repeat(64))
      return Response.json({object:'chat.completion',modelfabric:{policy},choices:[
        {finish_reason:'stop',message:{role:'assistant',content:'answer'}}]})
    }
    assert.equal((await codingAnswer('hello',env,transport)).text,'answer')
    assert.equal(count,2)
    await assert.rejects(codingAnswer('hello',env,async()=>Response.json({object:'list'})))
  })
import {Skills} from './skills.js'
import {dashboard} from './dashboard.js'
import {once} from 'node:events'
test('review, source tracking, reuse and rollback',async()=>{
  const q=queue(), s=new Skills(q)
  q.add('status','one');q.add('devices','two')
  assert.throws(()=>s.propose('daily','one'))
  await q.drain({read:async()=>[]})
  const a=s.propose('daily','one'),b=s.propose('daily','two')
  assert.throws(()=>s.run('daily','next'))
  assert.throws(()=>s.select('daily',a.version))
  s.select('daily',a.version,true)
  assert.throws(()=>s.select('daily',b.version))
  s.select('daily',b.version,true)
  s.select('daily',a.version)
  assert.equal(s.inspect('daily').find(r=>r.active).source,'one')
  assert.equal(q.get(s.run('daily','next')).input,q.get('one').input)
})
test('generated output cannot become a skill',async()=>{
  const q=queue(),id=q.add('ask test')
  await q.step({answer:async()=>({text:'status'})})
  assert.throws(()=>new Skills(q).propose('attack',id))
})
test('dashboard rejects unauthenticated access and hides prompts',async t=>{
  const q=queue()
  q.add('ask confidential','mission-1')
  const {server,key}=dashboard(q)
  server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>server.close())
  const base='http://127.0.0.1:'+server.address().port+'/'
  assert.equal((await fetch(base)).status,404)
  const page=await (await fetch(base+key)).text()
  assert.match(page,/mission-1/)
  assert.doesNotMatch(page,/confidential/)
})
import {spawnSync} from 'node:child_process'
test('abrupt worker exit recovers reads and holds ambiguous AI requests',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'kristi-crash-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  const path=join(dir,'missions.db')
  const child=spawnSync(process.execPath,['--input-type=module','-e',`
    import {Missions} from './core.js'
    const q=new Missions(process.argv[1])
    q.add('status','read'); q.add('ask hello','model')
    q.claim();q.claim();process.exit(77)
  `,path])
  assert.equal(child.status,77)
  const q=new Missions(path)
  q.db.exec('UPDATE jobs SET due=0')
  await q.drain()
  assert.equal(q.get('read').state,'done')
  assert.equal(q.get('read').attempt,2)
  assert.equal(q.get('model').state,'blocked')
  assert.equal(q.get('model').attempt,1)
  q.db.close()
})
test('MCP discovery, stateless status, legacy negotiation and version errors',t=>{
  const dir=mkdtempSync(join(tmpdir(),'kristi-protocol-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  const meta=v=>({_meta:{'io.modelcontextprotocol/protocolVersion':v}})
  const req=[['server/discover'],['tools/list',meta('2026-07-28')],
    ['tools/call',{...meta('2026-07-28'),name:'kristi_status'}],
    ['tools/list',meta('2099-01-01')],['initialize',{protocolVersion:'2025-06-18'}],
    ['initialize',{protocolVersion:'2025-11-25'}]]
  const input=req.map(([method,params],id)=>JSON.stringify({id,method,params,jsonrpc:'2.0'})).join('\n')+'\n'
  const result=execFileSync(process.execPath,['cli.js','mcp'],{input,encoding:'utf8',env:{...process.env,KRISTI_HOME:dir}})
  const [discover,list,status,bad,old,recent]=result.trim().split('\n').map(x=>JSON.parse(x))
  assert.deepEqual(discover.result.supportedVersions,['2026-07-28'])
  assert.equal(discover.result.cacheScope,'private')
  assert.deepEqual(list.result.tools.map(t=>t.name),['kristi_status'])
  assert.equal(status.result.content[0].text,'[]')
  assert.equal(bad.error.code,-32022)
  assert.equal(bad.error.data.requested,"2099-01-01")
  assert.equal(old.result.protocolVersion,'2025-06-18')
  assert.equal(recent.result.protocolVersion,'2025-11-25')
})
test('MCP stream size cap includes consumed notifications',async()=>{
  const read=bridge('test',async(_url,{body})=>{
    const {id}=JSON.parse(body)
    const stream=new ReadableStream({start(c){
      for(let i=0;i<4;i++) c.enqueue(Buffer.from('data: '+JSON.stringify({notice:'x'.repeat(70000)})+'\n\n'))
      c.enqueue(Buffer.from('data: '+JSON.stringify({jsonrpc:'2.0',id,result:{}})+'\n\n'))
      c.close()
    }})
    return new Response(stream,{headers:{'Content-Type':'text/event-stream'}})
  })
  await assert.rejects(read('list_devices',{}),/Oversize/)
})
import {probeNative} from './probe.js'
test('native probe rejects missing token without network',async()=>{
  let calls=0
  await assert.rejects(probeNative('',async()=>calls++))
  assert.equal(calls,0)
})
test('native probe stops before prompt transfer without a route ticket',{skip:!process.env.KRISTI_CODEBRIDGE_ROOT},async()=>{
  const calls=[]
  await assert.rejects(probeNative('kmjmf_'+'a'.repeat(48),async(url,opt)=>{
    calls.push([opt.method,opt.body])
    return Response.json({object:'list',modelfabric:{routes:0}})
  }))
  assert.deepEqual(calls,[['GET',undefined]])
})
import {snapshot,mission} from './monitor.js'
import {spawn} from 'node:child_process'
import {readFileSync,existsSync} from 'node:fs'
import {setTimeout as pause} from 'node:timers/promises'
test('CodeBridge monitor binds exact mission and discards device names and task text',async()=>{
  const sample=await snapshot(async(name,args)=>name==='mission_status'
    ? {id:args.mission,tasks:[{state:'succeeded',objective:'private'},{state:'queued'}]}
    : {devices:[{id:'private',online:true}]})
  assert.deepEqual([sample.total,sample.completed,sample.online],[2,1,1])
  assert.ok(!JSON.stringify(sample).includes('private'))
  await assert.rejects(snapshot(async()=>({id:mission+'x',tasks:[],devices:[]})))
})
test('service processes a durable task and rotates dashboard URL after restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'kristi-worker-'))
  const env={...process.env,KRISTI_HOME:dir,KRISTI_PORT:'0',KRISTI_MCP_TOKEN:'',KRISTI_USE_MCP:'0'}
  const file=join(dir,'dashboard.url')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  let previous=''
  for(const id of ['cold','restart']){
    execFileSync(process.execPath,['cli.js','add',id,'status'],{env})
    const proc=spawn(process.execPath,['cli.js','serve'],{env,stdio:'ignore'})
    const exit=once(proc,'exit')
    try{
      let url=''
      for(let i=0;i<120;i++){
        if(existsSync(file))url=readFileSync(file,'utf8').trim()
        if(url && url!==previous)break
        await pause(50)
      }
      assert.notEqual(url,previous)
      const page=await (await fetch(url)).text()
      assert.match(page,/cold/);assert.ok(page.includes(id))
      assert.match(page,/localService/);assert.match(page,/Live summary unavailable/)
      assert.ok(JSON.parse(execFileSync(process.execPath,['cli.js','get',id],{env,encoding:'utf8'})).state==='done')
      previous=url
    }finally{proc.kill('SIGTERM');await exit}
  }
})
