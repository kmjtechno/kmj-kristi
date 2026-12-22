// Standalone opt-in generator. Does not replace a unit, running config or grant.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'

const base='/var/lib/kmj-kristi-enrollment'
const tools='/opt/kmj-kristi-tools'
const sha='8319d04ef70ed1aee3cb67e5c4972d6b9fca936c4f7eb83fcf2ced14a4693a3f'
const formatter=tools+'/format-'+sha+'.mjs'
const names=['cli','core','native','skills','adapters','dashboard']
const gateway='https://kmjtechno.com'
function check(ok){if(!ok)throw Error('SCOPE_OR_CONFIG')}
export function buildConfig(dev,grant,node,mode){
  check(['--enable-gates','--enable-gates-and-repair'].includes(mode))
  check(/^\/(usr|opt)\/[\w./-]+\/node$/.test(node)&&resolve(node)===node)
  check(grant.agent?.id==='kmj-kristi-kmj-elite'&&grant.agent.tenant==='01a0f7db-cb5b-7093-b964-acd4f673bbd7')
  check(typeof grant.agent.token==='string' && grant.agent.token.length>=32)
  check(grant.gateway==null||[gateway,gateway+'/'].includes(grant.gateway))
  check(Array.isArray(grant.projects)&&grant.projects.length===1&&grant.projects[0].id==='kmj-kristi')
  check(Array.isArray(grant.permissions)&&['read','write','execute'].every(p=>grant.permissions.includes(p)))
  const root=dev.projects?.[0]?.root
  check(/^\/srv\/kmj-kristi-dev-[a-f0-9]{12}$/.test(root))
  const gates=Object.fromEntries(names.map(name=>['check_'+name,{command:node,args:['--check',name+'.js'],timeoutMs:15000}]))
  const project={id:'kmj-kristi',root,writable:true,gates}
  const expected={id:grant.agent.id,tenant:grant.agent.tenant,token:grant.agent.token,gateway,
    stateDir:'/var/lib/kmj-kristi-agent',license:{mode:'free'},pollMs:500,projects:[project]}
  // Only upgrade the untouched ops/develop.sh profile. Never drop other settings.
  check(isDeepStrictEqual(dev,expected))
  project.autopilotGateWorker={enabled:true,isolatedWorktree:true,gates:Object.keys(gates)}
  if(mode==='--enable-gates-and-repair'){
    for(const action of ['fix','verify'])gates['eof_'+action]={command:node,args:[formatter,action],timeoutMs:30000}
    project.autopilotRepairWorker={enabled:true,recipes:{
      final_newline:{fixGate:'eof_fix',verifyGate:'eof_verify',paths:names.map(n=>n+'.js')}
    }}
  }
  return expected
}
function trusted(path,isDir=false,privateFile=false){
  const s=fs.lstatSync(path)
  check(s.uid===0&&fs.realpathSync(path)===path&&(isDir?s.isDirectory():s.isFile()&&s.nlink===1))
  check(!(s.mode&(privateFile?0o077:0o022)))
}
function save(path,data,mode){
  if(fs.existsSync(path)){
    trusted(path,false,mode===0o600)
    check(fs.readFileSync(path).equals(Buffer.from(data)))
  }else fs.writeFileSync(path,data,{mode,flag:'wx'})
}
export function validateTarget(target){
  check(typeof target==='string'&&/^\/srv\/kmj-kristi-dev-[a-f0-9]{12}$/.test(target))
  check(fs.realpathSync(target)===target&&fs.realpathSync(target+'/.git')===target+'/.git')
  const uid=Number(execFileSync('/usr/bin/id',['-u','kmjkristicb'],{encoding:'utf8'}).trim())
  check(uid>0&&fs.statSync(target).uid===uid&&fs.statSync(target+'/.git').uid===uid)
  const head=execFileSync('/usr/sbin/runuser',['-u','kmjkristicb','--','/usr/bin/git','-C',target,'rev-parse','HEAD'],
    {encoding:'utf8',env:{PATH:'/usr/bin:/bin',GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'},
      timeout:4000,stdio:['ignore','pipe','ignore']}).trim()
  check(/^[a-f0-9]{40}$/.test(head)&&target.endsWith(head.slice(0,12)))
  return target
}
async function generate(mode,runtime,target){
  check(process.getuid()===0&&/^\/opt\/kmj-codebridge-stable\/releases\/[a-zA-Z0-9._-]+$/.test(runtime))
  trusted(base,true,true);trusted(runtime,true);trusted(runtime+'/src/config.js');trusted(process.execPath)
  const read=name=>{
    const p=base+'/'+name+'.json'
    trusted(p,false,true)
    return JSON.parse(fs.readFileSync(p,'utf8'))
  }
  const config=buildConfig(read('development'),read('grant'),process.execPath,mode)
  if(target!==undefined)config.projects[0].root=validateTarget(target)
  const schema=await import(pathToFileURL(runtime+'/src/config.js'))
  check((schema.enrolledAgentSchema??schema.agentSchema).safeParse(config).success)
  if(mode==='--enable-gates-and-repair'){
    const data=fs.readFileSync(new URL('./format.mjs',import.meta.url))
    check(createHash('sha256').update(data).digest('hex')===sha)
    if(!fs.existsSync(tools)) fs.mkdirSync(tools,{mode:0o755})
    trusted(tools,true)
    fs.chmodSync(tools,0o755)
    save(formatter,data,0o644)
    fs.chmodSync(formatter,0o644)
  }
  save(base+'/workers.json',JSON.stringify(config),0o600)
  console.log('KRISTI_WORKER_CONFIG=STAGED_NOT_ACTIVE')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{await generate(...process.argv.slice(2))}
  catch{console.error('KRISTI_WORKER_CONFIG=REFUSED');process.exitCode=1}
}
