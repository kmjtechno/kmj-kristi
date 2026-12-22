import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'

export function dashboard(queue,current=()=>null) {
  const key=randomBytes(24).toString('hex')
  const server=createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    const nonce=randomBytes(18).toString('hex')
    res.setHeader('Content-Security-Policy',"script-src 'nonce-"+nonce+"'; "+"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
    if(req.method!=='GET'||req.headers.host!=='127.0.0.1:'+server.address().port||req.url!=='/'+key) {
      res.writeHead(404);res.end();return
    }
    const jobs=queue.list()
    const stats=current()
    const count=x=>Number.isSafeInteger(x)&&x>=0?x:0
    const remote=stats?`CodeBridge · ${count(stats.completed)}/${count(stats.total)} tasks complete · ${count(stats.online)}/${count(stats.devices)} devices online · ${new Date(stats.at).toISOString()}`:'CodeBridge · Live summary unavailable'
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
    section{padding:18px 0;display:flex;gap:12px;flex-wrap:wrap}strong{font-size:1.35em}small{color:#bfc2d0}</style>
    <header>KMJ TECHNO / KRISTI<h1>Mission Control</h1></header>
    <p>${remote}</p>
    <section><strong>${done} done · ${blocked} need attention</strong>
    <button id="hi" lang="hi">हिंदी में सुनें</button><button id="en">Listen in English</button></section>
    <small id="feedback" role="status">Latest 50 local missions · Refreshes every 15 seconds</small>
    <script nonce="${nonce}">
    const speech=window.speechSynthesis
    function speak(lang,text){
      const voice=speech?.getVoices().find(v=>v.localService && v.lang.toLowerCase().startsWith(lang))
      if(!voice){document.getElementById('feedback').textContent='No local voice available for this language.';return}
      const u=new SpeechSynthesisUtterance(text);u.voice=voice;u.lang=voice.lang;speech.cancel();speech.speak(u)
    }
    document.getElementById('hi').onclick=()=>speak('hi','${done} काम पूरे हुए। ${blocked} कामों पर ध्यान देना है।')
    document.getElementById('en').onclick=()=>speak('en','${done} completed. ${blocked} need attention.')
    setInterval(()=>{if(!document.hidden && !speech?.speaking) location.reload()},15000)
    </script>
    <table><thead><tr><th>Mission</th><th>State</th><th>Attempts</th></tr></thead>
    <tbody>${rows||'<tr><td colspan="3">No missions yet</td></tr>'}</tbody></table></html>`)
  })
  return {server,key}
}
