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
