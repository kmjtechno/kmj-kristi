// OpenClaw phone helpers, ported from TypeScript. MIT, see NOTICES.md.
import {createHash} from 'node:crypto'
const WHATSAPP_LID_RE = /@(lid|hosted\.lid)$/i;
export function normalizeDeviceScopedJid(jid) {
  return jid ? jid.replace(/:\d+/, "") : null;
}
export function isLidJid(jid) {
  return Boolean(jid && WHATSAPP_LID_RE.test(jid));
}
export function normalizeE164(number) {
  const withoutPrefix = number.replace(/^[a-z][a-z0-9-]*:/i, "").trim();
  const digits = withoutPrefix.replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}

// Hermes Agent tools/mcp/schema.py, ported from Python. MIT, see NOTICES.md.
export function hermesName(server,tool){
  const clean=value=>String(value||'').replace(/[^A-Za-z0-9_]/gu,'_')
  const name='mcp__'+clean(server)+'__'+clean(tool)
  return name.length<=64?name:name.slice(0,55)+'_'+createHash('sha256').update(name).digest('hex').slice(0,8)
}

import {profile} from '../channels.js'
import {fileURLToPath} from 'node:url'
import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import {createInterface} from 'node:readline'

function phone(value){
  if(typeof value!=='string'||!/^\+[1-9]\d{7,14}$/.test(value)||value.trim()!==value)
    throw Error('Expected one E.164 number')
  return value
}

// Call only from an authenticated transport. Never derive these fields from message text.
export function whatsappStatus(owner,event,read){
  phone(owner)
  if(event?.kind!=='dm'||event.fromMe!==false||typeof event.jid!=='string'||
    isLidJid(event.jid)||!/^([1-9]\d{7,14})(:\d{1,5})?@s\.whatsapp\.net$/.test(event.jid)
    ||event.jid.trim()!==event.jid)return null
  const sender=normalizeE164(normalizeDeviceScopedJid(event.jid).split('@')[0])
  if(sender!==owner||typeof event.text!=='string'||event.text.length>80)return null
  const question=event.text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')
  if(!['status','progress','स्थिति','काम बताओ','kam batao','kaam batao'].includes(question))return null
  return message(read(),['status','progress'].includes(question)?'en':'hi')
}

function message(rows,lang){
  const total=rows.length
  const done=rows.filter(r=>r.state==='done').length
  const blocked=rows.filter(r=>r.state==='blocked'||r.state==='failed').length
  return lang==='hi'? total+' कामों में '+done+' पूरे हुए। '+blocked+' पर ध्यान देना है।':
    total+(total===1?' job, ':' jobs, ')+done+' completed, '+blocked+' need attention.'
}

export function fragment(client,dir,owner){
  const cfg=profile(client,dir)
  const service=client==='openclaw'?cfg.mcp.servers.kristi:cfg.mcp_servers.kristi
  service.args=[fileURLToPath(import.meta.url),'serve',dir]
  if(owner!==undefined){
    if(client!=='openclaw')throw Error('WhatsApp requires OpenClaw')
    cfg.channels={whatsapp:{dmPolicy:'allowlist',allowFrom:[phone(owner)],groupPolicy:'disabled'}}
  }
  return cfg
}

const tool={name:'kristi_status',description:'Counts for the latest 50 local jobs. English or Hindi.',
  inputSchema:{type:'object',properties:{language:{type:'string',enum:['en','hi']}},additionalProperties:false}}
function reply(req,read){
  const {id,method,params={}}=req
  if(id===undefined)return
  const base={jsonrpc:'2.0',id}
  const error=(code,message)=>({...base,error:{code,message}})
  if(req.jsonrpc!=='2.0'||!params||typeof params!=='object')return error(-32600,'Invalid request')
  let result
  if(method==='initialize'){
    const versions=['2025-11-25','2025-06-18','2025-03-26']
    result={protocolVersion:versions.includes(params.protocolVersion)?params.protocolVersion:versions[0],
      capabilities:{tools:{}},serverInfo:{name:'kmj-kristi-counts',version:'1.0.0'}}
  }else if(method==='ping')result={}
  else if(method==='tools/list')result={tools:[tool]}
  else if(method==='tools/call'&&params.name===tool.name){
    const args=params.arguments===undefined?{}:params.arguments
    if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(k=>k!=='language')
      ||!['hi','en',undefined].includes(args.language))return error(-32602,'Invalid arguments')
    result={content:[{type:'text',text:message(read(),args.language)}]}
  }else return error(-32601,'Unsupported method or tool')
  return {...base,result}
}

if(import.meta.main){
  process.umask(0o077)
  const print=x=>console.log(JSON.stringify(x))
  try{
    const [action,dir,...extra]=process.argv.slice(2)
    if(extra.length)throw Error()
    if(action==='inspect'){
      const openclaw=fragment('openclaw',dir).mcp.servers.kristi
      const hermes=fragment('hermes',dir).mcp_servers.kristi
      print({openclaw:openclaw.toolFilter.include,hermes:hermes.tools.include.map(name=>hermesName('kristi',name)),mode:'counts-only',pairingVerified:false})
    }else if(action==='serve'){
      profile('openclaw',dir) // Repeat owner and file checks at every launch.
      const db=new DatabaseSync(join(dir,'missions.db'),{readOnly:true})
      try{
        db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=2000')
        const read=db.prepare('SELECT state FROM jobs ORDER BY rowid DESC LIMIT 50')
        for await(const line of createInterface({input:process.stdin})){
          try{
            if(Buffer.byteLength(line)>16384)throw Error()
            const out=reply(JSON.parse(line),()=>read.all())
            if(out)print(out)
          }catch{print({jsonrpc:'2.0',id:null,error:{code:-32603,message:'Request unavailable'}})}
        }
      }finally{db.close()}
    }else if(action==='whatsapp'){
      const lines=createInterface({input:process.stdin})
      try{
        const {value,done}=await lines[Symbol.asyncIterator]().next()
        if(done)throw Error()
        print(fragment('openclaw',dir,value))
      }finally{lines.close()}
    }else print(fragment(action,dir))
  }catch{console.error('Check client, private mission directory and owner identity.');process.exitCode=1}
}
