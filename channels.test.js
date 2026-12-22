import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {chmodSync,mkdtempSync,rmSync,symlinkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {profile} from './channels.js'

const skip=typeof process.getuid!=='function'||process.getuid()===0
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'kristi private '))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  execFileSync(process.execPath,['cli.js','add','alpha','ask','private-question'],{
    env:{KRISTI_HOME:dir}})
  chmodSync(join(dir,'missions.db'),0o600)
  return dir
}
for(const client of ['openclaw','hermes'])test(client+' owner fragment starts a status-only stdio server',{skip},t=>{
  const dir=fixture(t)
  const text=execFileSync(process.execPath,['channels.js',client,dir],{
    encoding:'utf8',env:{KRISTI_MCP_TOKEN:'secret-marker'}})
  assert.doesNotMatch(text,/secret-marker/)
  const fragment=JSON.parse(text)
  const server=client==='openclaw'?fragment.mcp.servers.kristi:fragment.mcp_servers.kristi
  assert.deepEqual((server.tools??server.toolFilter).include,['kristi_status'])
  if(client==='hermes'){
    assert.equal(server.trust,'untrusted')
    assert.equal(server.tools.prompts,false)
    assert.equal(server.tools.resources,false)
  }
  const requests=[['initialize',{protocolVersion:'2025-11-25'}],['tools/list',{}],
    ['tools/call',{name:'kristi_status',arguments:{}}],['tools/call',{name:'exec'}]]
  const input=requests.map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id,method,params})).join('\n')+'\n'
  const response=execFileSync(server.command,server.args,{input,encoding:'utf8',timeout:5000,
    env:{KRISTI_USE_MCP:'1',CREDENTIALS_DIRECTORY:'/should-not-be-read'}})
  assert.doesNotMatch(response,/private-question/)
  const [hello,list,status,bad]=response.trim().split('\n').map(x=>JSON.parse(x))
  assert.equal(hello.result.protocolVersion,'2025-11-25')
  assert.deepEqual(list.result.tools.map(x=>x.name),['kristi_status'])
  assert.equal(JSON.parse(status.result.content[0].text)[0].id,'alpha')
  assert.equal(bad.error.code,-32601)
  chmodSync(dir,0o755)
  assert.equal(spawnSync(server.command,server.args,{input,timeout:5000}).status,1)
})
test('rejects shared or linked state and unknown clients',{skip},t=>{
  const dir=fixture(t)
  assert.throws(()=>profile('other',dir))
  assert.throws(()=>profile('hermes','relative'))
  symlinkSync(dir,join(dir,'alias'))
  assert.throws(()=>profile('openclaw',join(dir,'alias')))
  chmodSync(join(dir,'missions.db'),0o644)
  assert.throws(()=>profile('openclaw',dir))
})
