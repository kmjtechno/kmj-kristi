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
export function normalizeSender(input){
  if(typeof input!=='string'||input.length>48)return null
  let n=input.trim().replace(/[ ()-]/g,'')
  if(/^[6-9]\d{9}$/.test(n))n='+91'+n
  else if(/^91[6-9]\d{9}$/.test(n))n='+'+n
  return /^\+[1-9]\d{7,14}$/.test(n)?n:null
}
export async function askSender(ask){
  while(true){
    const raw=await ask('Sender mobile (10 digits for India or +countrycode, Q to quit): ')
    if(raw.trim().toUpperCase()==='Q')return null
    const n=normalizeSender(raw)
    if(!n){console.log('Invalid or blank number. Please retry.');continue}
    if((await ask('Authorize '+n.slice(0,3)+'…'+n.slice(-4)+'? Type YES to save: ')).trim().toUpperCase()==='YES')return n
  }
}
let stage=60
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
  stage=61
  const dir=process.env.HOME+'/owner-wa-v1'
  mkdirSync(dir,{recursive:true,mode:0o700})
  const file=dir+'/owner'
  if(!existsSync(file)){
    stage=62
    const rl=createInterface({input:process.stdin,output:process.stdout})
    let value
    try{value=await askSender(prompt=>rl.question(prompt))}finally{rl.close()}
    if(!value){console.log('Cancelled.');return}
    stage=63
    writeFileSync(file,value,{flag:'wx',mode:0o600})
  }else console.log('Using previously saved sender. No change to pairing.')
  stage=64
  const owner=readFileSync(file,'utf8')
  if(normalizeSender(owner)!==owner)throw Error()
  const quiet={level:'silent',child(){return this},trace(){},debug(){},info(){},warn(){},error(){},fatal(){}}
  const seen=new Set()
  for(let i=0;i<3;i++){
    stage=65
    const {state,saveCreds}=await useMultiFileAuthState(dir+'/auth')
    stage=66
    console.log('Connecting to WhatsApp…')
    const socket=makeSocket({auth:state,logger:quiet,markOnlineOnConnect:false,syncFullHistory:false,shouldSyncHistoryMessage:()=>false})
    let saves=Promise.resolve()
    const restart=await new Promise((resolve,reject)=>{
      socket.ev.on('creds.update',()=>{saves=saves.then(saveCreds);saves.catch(()=>{stage=67;reject()})})
      socket.ev.on('connection.update',u=>{
        if(u.qr&&!state.creds.registered)qr.toString(u.qr,{type:'terminal',small:true}).then(console.log,()=>{stage=68;reject()})
        if(u.connection==='open')console.log('LINKED. Send status or स्थिति from the authorized number. Replies appear only here. Ctrl+C to stop.')
        if(u.connection==='close'){
          const code=u.lastDisconnect?.error?.output?.statusCode
          const known=[401,403,405,408,411,428,440,500,503,515]
          const idx=known.indexOf(code)
          stage=idx<0?69:70+idx
          console.error('WA_CLOSE='+ (idx<0?'OTHER':code))
          resolve(code===DisconnectReason.restartRequired||[408,428,503].includes(code))
        }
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
    if(i<2)await new Promise(done=>setTimeout(done,1500*(i+1)))
  }
  throw Error()
}
if(import.meta.main)main().then(()=>process.exit(0),()=>{
  const labels=['PREFLIGHT','DIRECTORY','INPUT','SAVE_OWNER','READ_OWNER','AUTH_STATE','SOCKET','SAVE_AUTH','QR']
  console.error('WA_STAGE='+(labels[stage-60]??'DISCONNECT')+' RC='+stage+'. Existing files retained.')
  process.exit(stage)
})
