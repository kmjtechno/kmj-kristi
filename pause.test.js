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
