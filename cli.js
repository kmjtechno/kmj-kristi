import {Skills} from "./skills.js"
import {dashboard} from "./dashboard.js"
import {once} from "node:events"
import {codingAnswer,digest} from "./native.js"
import {parse} from "./core.js"
import {mkdirSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {createInterface} from 'node:readline'
import {Missions} from './core.js'
import {bridge} from './adapters.js'

const dir=process.env.KRISTI_HOME||join(homedir(),'.kmj-kristi')
mkdirSync(dir,{recursive:true,mode:0o700})
const q=new Missions(join(dir,'missions.db'))
const host={answer:codingAnswer,read:bridge(process.env.KRISTI_MCP_TOKEN)}
const [cmd,key,...rest]=process.argv.slice(2)
const print=x=>console.log(JSON.stringify(x??null))
export function handle({id,method,params={}}) {
  if(id===undefined) return
  const reply={id,jsonrpc:'2.0'}
  if(method==='initialize') return {...reply,result:{protocolVersion:'2025-06-18',
    capabilities:{tools:{}},serverInfo:{name:'kmj-kristi',version:'0.2.0'}}}
  if(method==='ping') return {...reply,result:{}}
  if(method==='tools/list') return {...reply,result:{tools:[{name:'kristi_status',
    description:'Latest 50 mission IDs, states and attempt counts',inputSchema:{type:'object',properties:{},additionalProperties:false}}]}}
  if(method==='tools/call' && params.name==='kristi_status')
    return {...reply,result:{content:[{type:'text',text:JSON.stringify(q.list())}]}}
  return {...reply,error:{code:-32601,message:'Unsupported method or tool'}}
}
try {
  switch(cmd) {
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
