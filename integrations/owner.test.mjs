import test from 'node:test'
import assert from 'node:assert/strict'
import {Missions} from '../core.js'
import {fragment,hermesName,whatsappStatus} from './owner.mjs'
import {mkdtempSync,chmodSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'kristi-channel-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'missions.db')
  const q=new Missions(path)
  q.add('ask secret-prompt','secret-id')
  q.db.close()
  chmodSync(path,0o600)
  return dir
}
const owner='+15551234567'
const event={jid:'15551234567:2@s.whatsapp.net',kind:'dm',fromMe:false,text:'काम बताओ'}
test('owner direct message accepts device JIDs and rejects other senders without a read',()=>{
  let calls=0
  const read=()=>{calls++;return [{id:'private',state:'done'}]}
  for(const patch of [{kind:'group'},{fromMe:true},{jid:'15551234567@lid'},{jid:'15551234567@g.us'},
    {jid:'15551234568@s.whatsapp.net'},{jid:'15551234567:x@s.whatsapp.net'},{text:'exec'},{text:'status; ask secret'}])
    assert.equal(whatsappStatus(owner,{...event,...patch},read),null)
  assert.equal(calls,0)
  assert.match(whatsappStatus(owner,event,read),/1 पूरे/)
  assert.match(whatsappStatus(owner,{...event,text:'status'},read),/1 completed/)
  assert.throws(()=>whatsappStatus('*',event,read))
})
test('Hermes registry name is bounded and distinct for long names',()=>{
  assert.equal(hermesName('kristi','kristi_status'),'mcp__kristi__kristi_status')
  const long='a-b'.repeat(40)
  assert.match(hermesName(long,'tool'),/^[a-z_]{55}_[a-f0-9]{8}$/)
  assert.notEqual(hermesName(long,'one'),hermesName(long,'two'))
})
for(const client of ['openclaw','hermes'])test(client+' aggregate stdio denies writes and hides IDs',{skip:process.getuid?.()===0},t=>{
  const dir=fixture(t)
  const cfg=fragment(client,dir)
  const svc=client==='openclaw'?cfg.mcp.servers.kristi:cfg.mcp_servers.kristi
  const call=(args,name='kristi_status')=>['tools/call',{name,arguments:args}]
  const requests=[['initialize',{protocolVersion:'2025-11-25'}],['tools/list',{}],call({}),call({language:'hi'}),call({command:'exec'}),call({},'exec')]
  const input=requests.map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id,method,params})).join('\n')+'\n'
  const output=execFileSync(svc.command,svc.args,{input,timeout:5000,encoding:'utf8',env:{}})
  assert.doesNotMatch(output,/secret-id|secret-prompt/)
  const [init,list,en,hi,extra,exec]=output.trim().split('\n').map(s=>JSON.parse(s))
  assert.equal(init.result.protocolVersion,'2025-11-25')
  assert.deepEqual(list.result.tools.map(x=>x.name),['kristi_status'])
  assert.match(en.result.content[0].text,/1 job,/)
  assert.match(hi.result.content[0].text,/कामों/)
  assert.equal(extra.error.code,-32602)
  assert.equal(exec.error.code,-32601)
  if(client==='hermes')assert.equal(svc.trust,'untrusted')
  chmodSync(dir,0o755)
  assert.throws(()=>fragment(client,dir))
})
test('WhatsApp fragment uses one owner, no groups or wildcard',{skip:process.getuid?.()===0},t=>{
  const dir=fixture(t)
  assert.deepEqual(fragment('openclaw',dir,owner).channels.whatsapp,{dmPolicy:'allowlist',allowFrom:[owner],groupPolicy:'disabled'})
  assert.throws(()=>fragment('openclaw',dir,'*'))
  assert.throws(()=>fragment('hermes',dir,owner))
  assert.equal(fragment('openclaw',dir).channels,undefined)
})
