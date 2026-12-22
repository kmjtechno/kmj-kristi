import test from 'node:test'
import assert from 'node:assert/strict'
import {Duplex,Readable,Writable} from 'node:stream'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync,chmodSync} from 'node:fs'
import {Missions} from '../core.js'
import {clientProfile,relay} from './relay.mjs'

test('relay profiles do not grant database access',()=>{
  const a=clientProfile('openclaw').mcp.servers.kristi,b=clientProfile('hermes').mcp_servers.kristi
  assert.deepEqual(a.args,b.args)
  assert.equal(a.args.length,1)
  assert.deepEqual(a.toolFilter.include,['kristi_status'])
  assert.equal(b.trust,'untrusted')
  assert.throws(()=>clientProfile('other'))
})
test('duplex relay reads counts and denies arbitrary action',{skip:process.getuid?.()===0,timeout:8000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'kmj-relay-'))
  const file=join(dir,'missions.db'),sock=join(dir,'owner.sock')
  const q=new Missions(file)
  q.add('ask private-text','hidden-id')
  chmodSync(file,0o600)
  for(const suffix of ['-wal','-shm'])chmodSync(file+suffix,0o600)
  const child=spawn(process.execPath,['integrations/owner.mjs','serve',dir],{env:{}})
  t.after(()=>{child.kill();q.db.close();rmSync(dir,{recursive:true,force:true})})
  const done=once(child,'close')
  let out=''
  const input=Readable.from(['kristi_status','exec'].map((name,id)=>JSON.stringify({id,method:'tools/call',jsonrpc:'2.0',params:{name,arguments:{language:'hi'}}})+'\n'))
  await relay(sock,input,new Writable({write(chunk,enc,cb){out+=chunk;cb()}}),opts=>{
    assert.deepEqual(opts,{path:sock,allowHalfOpen:true})
    return Duplex.from({writable:child.stdin,readable:child.stdout})
  })
  assert.equal((await done)[0],0)
  assert.doesNotMatch(out,/hidden-id|private-text/)
  const [status,bad]=out.trim().split('\n').map(x=>JSON.parse(x))
  assert.match(status.result.content[0].text,/1 काम/)
  assert.equal(bad.error.code,-32601)
})
