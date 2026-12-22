// Interactive, receive-only owner status. No message body, JID or QR in receipts.
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline/promises'
import {whatsappStatus} from './owner.mjs'

export function languageFor(owner,item,now){
  const key=item?.key
  const age=now-Number(item?.messageTimestamp)
  if(!key?.id||key.participant||!Number.isFinite(age)||age< -5||age>90)return null
  const jid=key.remoteJid
  if(typeof jid!=='string')return null
  const phone=/^[1-9]\d{0,18}(:\d{1,5})?@lid$/.test(jid)?key.remoteJidAlt:jid
  const text=item.message?.conversation??item.message?.extendedTextMessage?.text
  const value=whatsappStatus(owner,{kind:'dm',fromMe:key.fromMe,jid:phone,text},()=>[])
  return value===null?null:value.includes('कामों')?'hi':'en'
}
function counts(language){
  const input=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'kristi_status',arguments:{language}}})+'\n'
  const raw=execFileSync(process.execPath,['/opt/kmj-kristi-status/relay.mjs'],{input,timeout:6000,maxBuffer:4096,env:{},stdio:['pipe','pipe','ignore']})
  const s=JSON.parse(raw).result.content[0].text
  if(!(language==='hi'?/^\d+ कामों में \d+ पूरे हुए। \d+ पर ध्यान देना है।$/:/^\d+ jobs?, \d+ completed, \d+ need attention\.$/).test(s))throw Error()
  return s
}
async function main(){
  process.umask(0o077)
  if(process.getuid()===0)throw Error()
  const root=process.cwd()
  const ext=createRequire(root+'/extensions/whatsapp/package.json')
  const {default:makeSocket,useMultiFileAuthState,DisconnectReason}=await import(pathToFileURL(ext.resolve('baileys')).href)
  const qr=createRequire(root+'/package.json')('qrcode')
  if(typeof makeSocket!=='function'||typeof useMultiFileAuthState!=='function'||!DisconnectReason?.restartRequired)throw Error()
  await qr.toString('offline',{type:'terminal',small:true})
  counts('hi');counts('en')
  if(process.argv[2]==='check'){console.log('WA_PREFLIGHT_PASS');return}
  if(process.argv[2]!=='link'||!process.stdin.isTTY||!process.stdout.isTTY)throw Error()
  const dir=process.env.HOME+'/owner-wa-v1'
  mkdirSync(dir,{recursive:true,mode:0o700})
  const file=dir+'/owner'
  if(!existsSync(file)){
    const rl=createInterface({input:process.stdin,output:process.stdout})
    const value=await rl.question('Authorized sender number (+countrycode...): ')
    rl.close()
    if(!/^\+[1-9]\d{7,14}$/.test(value))throw Error()
    writeFileSync(file,value,{flag:'wx',mode:0o600})
  }
  const owner=readFileSync(file,'utf8')
  const quiet={level:'silent',child(){return this},trace(){},debug(){},info(){},warn(){},error(){},fatal(){}}
  const seen=new Set()
  for(let i=0;i<3;i++){
    const {state,saveCreds}=await useMultiFileAuthState(dir+'/auth')
    const socket=makeSocket({auth:state,logger:quiet,markOnlineOnConnect:false,syncFullHistory:false,shouldSyncHistoryMessage:()=>false})
    let saves=Promise.resolve()
    const restart=await new Promise((resolve,reject)=>{
      socket.ev.on('creds.update',()=>{saves=saves.then(saveCreds);saves.catch(reject)})
      socket.ev.on('connection.update',u=>{
        if(u.qr&&!state.creds.registered)qr.toString(u.qr,{type:'terminal',small:true}).then(console.log,reject)
        if(u.connection==='open')console.log('LINKED. Send status or स्थिति from the authorized number. Replies appear only here. Ctrl+C to stop.')
        if(u.connection==='close')resolve(u.lastDisconnect?.error?.output?.statusCode===DisconnectReason.restartRequired)
      })
      socket.ev.on('messages.upsert',({type,messages})=>{
        if(type!=='notify')return
        for(const item of messages){
          const lang=languageFor(owner,item,Date.now()/1000)
          if(!lang||seen.has(item.key.id))continue
          seen.add(item.key.id)
          if(seen.size>256)seen.delete(seen.values().next().value)
          try{console.log(counts(lang))}catch{console.error('Relay unavailable')}
        }
      })
    })
    await saves
    if(!restart)break
  }
  throw Error()
}
if(import.meta.main)main().then(()=>process.exit(0),()=>{console.error('WhatsApp console unavailable. Pairing files retained.');process.exit(1)})
