import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {buildConfig,validateTarget} from './ops/agent-config.mjs'
import {files,processFiles,run} from './ops/format.mjs'
const node='/usr/bin/node',mode='--enable-gates-and-repair'
function fixture(){
  const gateway='https://kmjtechno.com',agent={id:'kmj-kristi-kmj-elite',tenant:'01a0f7db-cb5b-7093-b964-acd4f673bbd7',token:'x'.repeat(48)}
  const grant={agent,gateway,projects:[{id:'kmj-kristi'}],permissions:['read','write','execute']}
  const gates=Object.fromEntries(files.map(file=>['check_'+file.slice(0,-3),{command:node,args:['--check',file],timeoutMs:15000}]))
  const dev={...agent,gateway,stateDir:'/var/lib/kmj-kristi-agent',license:{mode:'free'},pollMs:500,
    projects:[{id:'kmj-kristi',root:'/srv/kmj-kristi-dev-e0a116787479',writable:true,gates}]}
  return {dev,grant}
}
test('approved isolated worker config is deterministic and never extends ordinary gate queue to fixers',()=>{
  const {dev,grant}=fixture(),original=structuredClone(dev)
  const gateOnly=buildConfig(dev,grant,node,'--enable-gates')
  assert.equal(gateOnly.projects[0].autopilotRepairWorker,undefined)
  const cfg=buildConfig(dev,grant,node,mode),p=cfg.projects[0]
  assert.deepEqual(cfg,buildConfig(dev,grant,node,mode))
  assert.deepEqual(dev,original)
  assert.deepEqual(p.autopilotGateWorker.gates,Object.keys(dev.projects[0].gates))
  assert.equal(p.autopilotGateWorker.isolatedWorktree,true)
  assert.deepEqual(p.autopilotRepairWorker.recipes.final_newline.paths,files)
  const hash=createHash('sha256').update(fs.readFileSync('ops/format.mjs')).digest('hex')
  assert.deepEqual(p.gates.eof_fix.args,['/opt/kmj-kristi-tools/format-'+hash+'.mjs','fix'])
  assert.equal(p.gates.eof_verify.args[1],'verify')
  assert.equal(cfg.supervisorSocket,undefined)
})
test('worker rejects mismatched grant or edited source configuration',()=>{
  const {dev,grant}=fixture()
  assert.throws(()=>buildConfig(dev,grant,node,'unknown'))
  assert.throws(()=>buildConfig(dev,{...grant,permissions:['read']},node,mode))
  assert.throws(()=>buildConfig({...dev,tenant:'different'},grant,node,mode))
  assert.throws(()=>buildConfig({...dev,supervisorSocket:'other'},grant,node,mode))
  assert.throws(()=>validateTarget('/srv/kmj-kristi-dev-000000000000/../other'))
  dev.projects[0].gates.check_cli.args=['cli.js']
  assert.throws(()=>buildConfig(dev,grant,node,mode))
})
function repo(t){
  const dir=fs.mkdtempSync(join(tmpdir(),'kristi-repair-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  for(const f of files)fs.writeFileSync(join(dir,f),'throw Error("must never execute")\n')
  return dir
}
test('bounded formatter only appends missing LF and verifier parses without execution',t=>{
  const root=repo(t),path=join(root,'core.js'),code='export const x = `keep   \n spaces  `'
  fs.writeFileSync(path,code)
  assert.throws(()=>processFiles(root,'verify'))
  processFiles(root,'fix');processFiles(root,'fix');processFiles(root,'verify')
  assert.equal(fs.readFileSync(path,'utf8'),code+'\n')
  fs.writeFileSync(path,'const = invalid\n')
  assert.throws(()=>processFiles(root,'verify'))
  assert.throws(()=>run('fix'))
})
test('formatter rejects symlinks, hardlinks and oversized files before writes',t=>{
  const root=repo(t),path=join(root,'dashboard.js'),first=join(root,'cli.js')
  fs.writeFileSync(first,'export const untouched = 1')
  fs.unlinkSync(path);fs.symlinkSync(first,path)
  assert.throws(()=>processFiles(root,'fix'))
  fs.unlinkSync(path);fs.linkSync(first,path)
  assert.throws(()=>processFiles(root,'fix'))
  fs.unlinkSync(path);fs.writeFileSync(path,'x'.repeat(65537))
  assert.throws(()=>processFiles(root,'fix'))
  assert.equal(fs.readFileSync(first,'utf8'),'export const untouched = 1')
})
