import {answer} from './assistant.js'
import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'

export function dashboard(queue,current=()=>null) {
  const key=randomBytes(24).toString('hex')
  const server=createServer(async (req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    const nonce=randomBytes(18).toString('hex')
    res.setHeader('Content-Security-Policy',"script-src 'nonce-"+nonce+"'; "+"default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
    const host='127.0.0.1:'+server.address().port
    if(req.headers.host!==host||req.url!=='/'+key) {res.writeHead(404);res.end();return}
    if(req.method==='POST'){
      if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'){
        res.writeHead(403);res.end();return
      }
      try{
        let body=''
        for await(const part of req){
          body+=part.toString('latin1')
          if(body.length>2048)throw Error()
        }
        const {question}=JSON.parse(Buffer.from(body,'latin1').toString('utf8'))
        if(typeof question!=='string'||question.length>200)throw Error()
        res.setHeader('Content-Type','application/json')
        res.end(JSON.stringify(answer(question,queue,current())))
      }catch{res.writeHead(400);res.end()}
      return
    }
    if(req.method!=='GET'){res.writeHead(405);res.end();return}
    const jobs=queue.list()
    const until=queue.db?.prepare("SELECT until_ms FROM model_pause WHERE id=1").get()?.until_ms
    const pause=Number.isSafeInteger(until) && until>Date.now() && until<=8640000000000000
      ? '<p role="status" class="blocked">AI jobs paused until '+new Intl.DateTimeFormat('en-GB',{
          timeZone:'Asia/Kolkata',dateStyle:'short',timeStyle:'medium'
        }).format(until)+' IST. Local status checks remain available.</p>' : ''
    const sample=current()
    const stats=Number.isFinite(sample?.at) && Math.abs(Date.now()-sample.at)<=180000?sample:null
    const count=x=>Number.isSafeInteger(x)&&x>=0?x:0
    const remote=stats?`CodeBridge · ${count(stats.completed)}/${count(stats.total)} tasks complete · ${count(stats.online)}/${count(stats.devices)} devices online · ${new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',dateStyle:'short',timeStyle:'medium'}).format(stats.at)+' IST'}`:'CodeBridge · Live summary unavailable'
    const b=stats?.business
    const okBiz=b&&typeof b==='object'&&['ADR-005/ADR-009','read-only'].includes(b.policy)
      &&[b.activeLicenses,b.paidOrders,b.pendingOrders,b.revenueInr].every(v=>Number.isSafeInteger(v)&&v>=0)
    const biz=okBiz?`Main Platform (${b.policy}) · ${b.activeLicenses} active licenses · ${b.paidOrders} paid orders (${b.pendingOrders} pending) · INR ${b.revenueInr}`:'Main Platform · Business, revenue & licensing summary unavailable'
    const done=jobs.filter(j=>j.state==='done').length
    const blocked=jobs.filter(j=>['blocked','failed'].includes(j.state)).length
    const rows=jobs.map(({id,state,attempt})=>{
      const safe=String(id).replace(/[^a-zA-Z0-9_.-]/g,'_')
      const status=String(state).replace(/[^a-z]/g,'')
      return '<tr><td>'+safe+'</td><td class="'+status+'">'+status+'</td><td>'+Number(attempt)+'</td></tr>'
    }).join('')
    res.setHeader('Content-Type','text/html; charset=utf-8')
    res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Kristi · Missions</title>
    <style>body{background:#101115;color:#eee;font:16px system-ui;margin:6vw auto;padding:0 5%;max-width:960px}
    header{border-left:5px solid #ff4157;padding-left:16px}h1{margin:8px 0}p,th{color:#abb1bc}
    table{width:100%;border-collapse:collapse;text-align:left;background:#191b21}
    td,th{padding:14px 8px;border-bottom:1px solid #30323b;overflow-wrap:anywhere}
    .done{color:#74deb3}.blocked,.failed{color:#ff8292}.running{color:#82baff}button{background:#242632;border:1px solid #454654;color:white;border-radius:8px;padding:10px;cursor:pointer}
    section{padding:18px 0;display:flex;gap:12px;flex-wrap:wrap}strong{font-size:1.35em}small{color:#bfc2d0}form{display:flex;gap:10px;flex-wrap:wrap}input{flex:1;min-width:170px;color:white;background:#171921;border:1px solid #595a62;padding:14px;border-radius:8px;font:inherit}
    #ask{background:#b42139;border:none;font-weight:700}output{display:block;margin:15px 0;overflow-wrap:anywhere;line-height:1.6}button:hover{border-color:#ff4157}</style>
    <header>KMJ TECHNO / KRISTI<h1>Mission Control</h1></header>
    <p>${remote}</p><p id="business">${biz}</p>${pause}
    <form id="query"><input id="question" maxlength="200" autocomplete="off" aria-label="Ask Kristi" placeholder="काम बताओ · blockers · mission · job ID" required>
    <button id="ask" type="submit">Ask Kristi</button></form>
    <output id="reply" aria-live="polite">Read-only questions about your missions. No cloud transfer.</output>
    <section><strong>${done} done · ${blocked} need attention</strong>
    <button id="hi" lang="hi">हिंदी में सुनें</button><button id="en">Listen in English</button></section>
    <small id="feedback" role="status">Latest 50 local missions · Refreshes every 15 seconds</small>
    <script nonce="${nonce}">
    const speech=window.speechSynthesis
    const field=document.getElementById('question'),reply=document.getElementById('reply')
    let last,sequence=0
    document.getElementById('query').onsubmit=async e=>{
      e.preventDefault()
      const request=++sequence
      last=null
      try {
        const res=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:field.value})})
        if(!res.ok)throw Error()
        const result=await res.json()
        if(request!==sequence)return
        last=result
        reply.textContent=last.text
      }catch{if(request===sequence)reply.textContent='Could not read mission state.'}
    }
    function speak(lang,text){
      const all=speech?.getVoices()||[]
      const target=lang==='hi'?'hi-in':'en-in'
      const maleRe=/\\b(male|man|ravi|prabhat|hemant|madhur|rishi|arjun|kabir|rohan|david|mark|daniel)\\b/i
      const femRe=/\\b(swara|neerja|heera|kalpana|lekha|veena|aditi|kajal|raveena|isha|sangeeta|kavya|ananya|meera|priya|female)\\b/i
      const exact=all.filter(v=>(v.lang||'').toLowerCase().replace('_','-')===target)
      const fam=all.filter(v=>(v.lang||'').toLowerCase().startsWith(lang))
      const pick=p=>p.find(v=>!maleRe.test(v.name)&&femRe.test(v.name))||p.find(v=>!maleRe.test(v.name))||null
      const voice=pick(exact)||pick(fam)||exact[0]||fam.find(v=>v.localService)||fam[0]
      if(!voice){document.getElementById('feedback').textContent='No local voice available for this language.';return}
      let spoken=String(text||'')
      spoken=lang==='hi'
        ?spoken.replace(/\\bkmj\\s*[-_]?\\s*techno\\b/gi,'के एम जे टेक्नो').replace(/\\bkmj(?=[-_\\s]|$)/gi,'के एम जे').replace(/\\bkristi\\b/gi,'क्रिस्टी')
        :spoken.replace(/\\bkmj\\s*[-_]?\\s*techno\\b/gi,'K M J Techno').replace(/\\bkmj(?=[-_\\s]|$)/gi,'K M J')
      const u=new SpeechSynthesisUtterance(spoken);u.voice=voice;u.lang=voice.lang;u.rate=0.94;u.pitch=1.05;speech.cancel();speech.speak(u)
    }
    document.getElementById('hi').onclick=()=>last?.lang==='hi'?speak('hi',last.text):speak('hi','${done} काम पूरे हुए। ${blocked} कामों पर ध्यान देना है।')
    document.getElementById('en').onclick=()=>last?.lang==='en'?speak('en',last.text):speak('en','${done} completed. ${blocked} need attention.')
    setInterval(()=>{if(!field.value && document.activeElement!==field && !document.hidden && !speech?.speaking) location.reload()},15000)
    </script>
    <table><thead><tr><th>Mission</th><th>State</th><th>Attempts</th></tr></thead>
    <tbody>${rows||'<tr><td colspan="3">No missions yet</td></tr>'}</tbody></table></html>`)
  })
  return {server,key}
}
