import {monitor} from './monitor.js'
import {Skills} from "./skills.js"
import {dashboard} from "./dashboard.js"
import {once} from "node:events"
import {codingAnswer,digest} from "./native.js"
import {parse} from "./core.js"
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {createInterface} from 'node:readline'
import {Missions} from './core.js'
import {bridge} from './adapters.js'

// A single non-private coding test with no repository or mission context.
if(process.argv[2]==='probe') {
  const {probeNative}=await import('./probe.js')
  const lines=createInterface({input:process.stdin})
  try {
    const token=(await lines[Symbol.asyncIterator]().next()).value
    const passed=await probeNative(token)
    console.log(passed?'KRISTI_NATIVE_PROBE=PASS':'KRISTI_NATIVE_PROBE=NO_MATCH')
    process.exitCode=passed?0:1
  } catch {
    console.error('KRISTI_NATIVE_PROBE=BLOCKED_OR_UNAVAILABLE')
    process.exitCode=1
  } finally {lines.close()}
  process.exit(process.exitCode)
}
process.umask(0o077)
const dir=process.env.KRISTI_HOME||join(homedir(),'.kmj-kristi')
mkdirSync(dir,{recursive:true,mode:0o700})
const q=new Missions(join(dir,'missions.db'))
const token=process.env.CREDENTIALS_DIRECTORY && process.env.KRISTI_USE_MCP==='1'
  ?readFileSync(join(process.env.CREDENTIALS_DIRECTORY,'mcp'),'utf8').trim():process.env.KRISTI_MCP_TOKEN
const host={answer:q.guardedAnswer(codingAnswer),read:bridge(token)}
const [cmd,key,...rest]=process.argv.slice(2)
const print=x=>console.log(JSON.stringify(x??null))
const modern='2026-07-28'
const legacy=['2025-11-25','2025-06-18','2025-03-26']
const serverInfo={name:'kmj-kristi',version:'0.5.0'}
export function handle({id,method,params={}}) {
  if(id===undefined) return
  const reply={id,jsonrpc:'2.0'}
  const version=params?._meta?.['io.modelcontextprotocol/protocolVersion']
  if(version!==undefined && version!==modern)
    return {...reply,error:{code:-32022,message:'Unsupported protocol version',
      data:{supported:[modern,...legacy],requested:version}}}
  if(method==='server/discover') return {...reply,result:{
    supportedVersions:[modern],capabilities:{tools:{}},ttlMs:0,cacheScope:'private',
    _meta:{'io.modelcontextprotocol/serverInfo':serverInfo}}}
  if(method==='initialize' && version===undefined) return {...reply,result:{
    protocolVersion:legacy.includes(params.protocolVersion)?params.protocolVersion:legacy[0],
    capabilities:{tools:{}},serverInfo}}
  if(method==='ping') return {...reply,result:{}}
  if(method==='tools/list') return {...reply,result:{...(version?{ttlMs:0,cacheScope:'private'}:{}),tools:[{name:'kristi_status',
    description:'Latest 50 mission IDs, states and attempt counts',inputSchema:{type:'object',properties:{},additionalProperties:false}}]}}
  if(method==='tools/call' && params.name==='kristi_status')
    return {...reply,result:{content:[{type:'text',text:JSON.stringify(q.list())}]}}
  return {...reply,error:{code:-32601,message:'Unsupported method or tool'}}
}
try {
  switch(cmd) {
    case 'serve': {
      const feed=token?monitor(host.read):null
      const {server,key:secret}=dashboard(q,feed?.current)
      server.listen(Number(process.env.KRISTI_PORT||18743),'127.0.0.1')
      await once(server,'listening')
      const url='http://127.0.0.1:'+server.address().port+'/'+secret
      writeFileSync(join(dir,'dashboard.url'),url+'\n',{mode:0o600})
      let stopping=false
      const stop=()=>{stopping=true;server.close();feed?.close()}
      process.once('SIGTERM',stop);process.once('SIGINT',stop)
      while(!stopping){await q.drain(host);if(!stopping)await delay(1000)}
      break
    }
    case 'dashboard': {
      const {server,key:secret}=dashboard(q)
      server.listen(0,'127.0.0.1')
      await once(server,'listening')
      console.log('http://127.0.0.1:'+server.address().port+'/'+secret)
      await once(server,'close')
      break
    }
    case 'propose': print(new Skills(q).propose(key,rest[0])); break
    case 'versions': print(new Skills(q).inspect(key)); break
    case 'approve': case 'rollback':
      new Skills(q).select(key,Number(rest[0]),cmd==='approve'); break
    case 'skill': print(new Skills(q).run(key,rest[0])); break
    case 'digest': print(digest(parse(['ask',key,...rest].join(' ')).params.question)); break
    case 'add': print(q.add(rest.join(' '),key)); break
    case 'get': print(q.get(key)); break
    case 'history': print(q.db.prepare('SELECT * FROM events WHERE id=? ORDER BY rowid').all(key)); break
    case 'resume': print(q.resume(key)); break
    case 'remember': q.remember(key,rest.join(' ')); break
    case 'recall': print(q.recall(key)); break
    case 'drain': await q.drain(host); print(q.list()); break
    case 'worker': while(true) {await q.drain(host);await delay(1500)}
    case 'mcp':
      for await(const line of createInterface({input:process.stdin})) {
        try {const out=handle(JSON.parse(line));if(out) print(out)}
        catch {print({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}})}
      }
      break
    case 'status': case undefined: print(q.list()); break
    default: throw Error('Unknown command')
  }
} catch(e) {console.error(e.message);process.exitCode=1}
finally {q.db.close()}
