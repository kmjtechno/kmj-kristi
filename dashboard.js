import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'

export function dashboard(queue) {
  const key=randomBytes(24).toString('hex')
  const server=createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
    if(req.method!=='GET'||req.headers.host!=='127.0.0.1:'+server.address().port||req.url!=='/'+key) {
      res.writeHead(404);res.end();return
    }
    const jobs=queue.list()
    const rows=jobs.map(({id,state,attempt})=>{
      const safe=String(id).replace(/[^a-zA-Z0-9_.-]/g,'_')
      const status=String(state).replace(/[^a-z]/g,'')
      return '<tr><td>'+safe+'</td><td class="'+status+'">'+status+'</td><td>'+Number(attempt)+'</td></tr>'
    }).join('')
    res.setHeader('Content-Type','text/html; charset=utf-8')
    res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="refresh" content="5"><title>Kristi · Missions</title>
    <style>body{background:#101115;color:#eee;font:16px system-ui;margin:6vw auto;padding:0 5%;max-width:960px}
    header{border-left:5px solid #ff4157;padding-left:16px}h1{margin:8px 0}p,th{color:#abb1bc}
    table{width:100%;border-collapse:collapse;text-align:left;background:#191b21}
    td,th{padding:14px 8px;border-bottom:1px solid #30323b;overflow-wrap:anywhere}
    .done{color:#74deb3}.blocked,.failed{color:#ff8292}.running{color:#82baff}</style>
    <header>KMJ TECHNO / KRISTI<h1>Mission Control</h1></header>
    <p>Local worker · Latest 50 missions · Refreshes every 5 seconds</p>
    <table><thead><tr><th>Mission</th><th>State</th><th>Attempts</th></tr></thead>
    <tbody>${rows||'<tr><td colspan="3">No missions yet</td></tr>'}</tbody></table></html>`)
  })
  return {server,key}
}
