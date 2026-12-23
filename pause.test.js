import test from 'node:test'
import assert from 'node:assert/strict'
import {Missions} from './core.js'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

for(const retry of ['7','600',null,'invalid',new Date(Date.now()+900000).toUTCString()]){
  test('429 pauses only new model jobs across restart: '+retry,async t=>{
    const dir=mkdtempSync(join(tmpdir(),'kristi-limit-'))
    const file=join(dir,'missions.db')
    let q=new Missions(file)
    t.after(()=>{q.db.close();rmSync(dir,{recursive:true,force:true})})
    let calls=0
    const start=Date.now()
    const answer=q.guardedAnswer(async(_,env,request)=>{
      await request('mock',{})
      throw Error('native denied')
    },async()=>{calls++;return new Response(null,{status:429,headers:retry?{'Retry-After':retry}:{}})})
    q.add('ask first','one')
    q.add('ask second','two')
    q.add('status','read')
    await q.drain({answer})
    assert.equal(calls,1)
    assert.equal(q.get('read').state,'done')
    assert.equal(q.get('one').state,'blocked')
    assert.equal(JSON.parse(q.get('one').result),'MODEL_RATE_LIMITED')
    assert.equal(q.get('two').attempt,0)
    q.db.close()
    q=new Missions(file)
    assert.equal(q.claim(),undefined)
    const until=q.db.prepare('SELECT until_ms FROM model_pause').get().until_ms
    assert.ok(until>=start+(retry==='600'?600000:120000))
    if(retry?.includes('GMT'))assert.ok(until>=Date.parse(retry))
    q.db.exec('UPDATE model_pause SET until_ms=0')
    assert.equal(q.claim().id,'two')
    assert.equal(q.get('one').attempt,1)
  })
}
import {codingAnswer,digest} from './native.js'
test('native CodeBridge transport reports a generation 429 without disclosing response data',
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
      return new Response('private upstream detail',{status:429})
    }
    const q=new Missions(':memory:')
    try{
      q.add('ask hello','native')
      const answer=q.guardedAnswer((question,_,request)=>codingAnswer(question,env,request),transport)
      await q.drain({answer})
      assert.equal(count,2)
      assert.equal(JSON.parse(q.get('native').result),'MODEL_RATE_LIMITED')
    }finally{q.db.close()}
  })

test('success clears repeated 429 backoff and blocked prompts stay blocked',async t=>{
  const q=new Missions(':memory:')
  t.after(()=>q.db.close())
  let limited=true
  const answer=q.guardedAnswer(async(_,env,request)=>{
    if(!(await request('mock',{})).ok)throw Error('limited')
    return 'ok'
  },async()=>new Response(null,{status:limited?429:200}))
  for(const [i,seconds] of [120,240,480,960,1920,3600,3600,0,120].entries()){
    limited=seconds!==0
    q.db.exec('UPDATE model_pause SET until_ms=0')
    q.add('ask example','task'+i)
    const start=Date.now()
    await q.step({answer})
    const until=q.db.prepare('SELECT until_ms FROM model_pause').get().until_ms
    if(limited)assert.ok(until>=start+seconds*1000 && until<=Date.now()+seconds*1000)
    else assert.equal(q.get('task'+i).state,'done')
    assert.equal(q.get('task0').attempt,1)
    assert.equal(q.get('task0').state,'blocked')
  }
})

test('one increase per job survives restart and respects a longer provider delay',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'kristi-backoff-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  for(const [i,expected] of [7200,240].entries()){
    const q=new Missions(join(dir,'queue.db'))
    try{
      q.db.exec('UPDATE model_pause SET until_ms=0')
      q.add('ask example','restart'+i)
      const answer=q.guardedAnswer(async(_,env,request)=>{
        await request('mock',{})
        await request('mock',{})
        throw Error('limited')
      },async()=>new Response(null,{status:429,headers:{'Retry-After':i?'5':'7200'}}))
      const start=Date.now()
      await q.step({answer})
      const until=q.db.prepare('SELECT until_ms FROM model_pause').get().until_ms
      assert.ok(until>=start+expected*1000 && until<=Date.now()+expected*1000)
    }finally{q.db.close()}
  }
})

test('strict native admission 429 keeps the same job through restart, bounded to three GETs',
  {skip:!process.env.KRISTI_CODEBRIDGE_ROOT},async t=>{
    const dir=mkdtempSync(join(tmpdir(),'kristi-admission-'))
    t.after(()=>rmSync(dir,{recursive:true,force:true}))
    const env={KRISTI_CODEBRIDGE_ROOT:process.env.KRISTI_CODEBRIDGE_ROOT,
      KRISTI_APPROVED_CODING_SHA256:digest('hello'),CODEBRIDGE_KMJ_MODELFABRIC_TOKEN:'kmjmf_'+'a'.repeat(48)}
    const calls=[]
    for(let i=1;i<=3;i++){
      const q=new Missions(join(dir,'queue.db'))
      try{
        if(i===1){q.add('ask hello','original');q.add('status','health')}
        else q.db.exec('UPDATE model_pause SET until_ms=0; UPDATE jobs SET due=0')
        const answer=q.guardedAnswer((question,_,request)=>codingAnswer(question,env,request),async(url,opt)=>{
          calls.push(opt.method)
          return new Response(null,{status:429,headers:{'Retry-After':'7200'}})
        })
        const start=Date.now()
        await q.drain({answer})
        assert.equal(q.get('health').state,'done')
        assert.equal(q.get('original').attempt,i)
        assert.equal(q.get('original').state,i===3?'blocked':'queued')
        assert.equal(q.list().length,2)
        assert.equal(q.claim(),undefined)
        assert.ok(q.db.prepare('SELECT until_ms FROM model_pause').get().until_ms>=start+7200000)
        assert.deepEqual(calls,Array(i).fill('GET'))
      }finally{q.db.close()}
    }
  })

test('a prior dispatch or unknown request prevents automatic requeue',async t=>{
  for(const method of ['POST','GET']){
    const q=new Missions(':memory:')
    t.after(()=>q.db.close())
    q.add('ask hello','original')
    const answer=q.guardedAnswer(async(_,env,request)=>{
      await request('https://kmjtechno.com/api/modelfabric/v1/chat/completions',{method})
      await request('https://kmjtechno.com/api/modelfabric/v1/models',{method:'GET',redirect:'error',
        headers:{'X-ModelFabric-Policy':'strict-free-cloud','X-ModelFabric-Request-Digest':'a'.repeat(64)}})
      throw Error('limited')
    },async()=>new Response(null,{status:429}))
    await q.drain({answer})
    assert.equal(q.get('original').state,'blocked')
  }
})

test('after an admission throttle only one successful POST is made for the original job',
  {skip:!process.env.KRISTI_CODEBRIDGE_ROOT},async()=>{
    const env={KRISTI_CODEBRIDGE_ROOT:process.env.KRISTI_CODEBRIDGE_ROOT,
      KRISTI_APPROVED_CODING_SHA256:digest('hello'),CODEBRIDGE_KMJ_MODELFABRIC_TOKEN:'kmjmf_'+'a'.repeat(48)}
    let count=0
    const transport=async(url,opts)=>{
      count++
      if(count===1)return new Response(null,{status:429,headers:{'Retry-After':'60'}})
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
    const q=new Missions(':memory:')
    try{
      q.add('ask hello','original')
      const answer=q.guardedAnswer((question,_,request)=>codingAnswer(question,env,request),transport)
      await q.drain({answer})
      assert.equal(q.get('original').state,'queued')
      assert.equal(count,1)
      q.db.exec('UPDATE model_pause SET until_ms=0; UPDATE jobs SET due=0')
      await q.drain({answer})
      assert.equal(count,3)
      assert.equal(q.get('original').state,'done')
      assert.equal(q.get('original').attempt,2)
      assert.equal(q.list().length,1)
      assert.equal(q.db.prepare('SELECT count(*) AS n FROM model_backoff').get().n,0)
    }finally{q.db.close()}
  })
