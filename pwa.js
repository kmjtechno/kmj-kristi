// Zero-dependency installable Mobile App (PWA) for KMJ Kristi Jarvis.
// Provides 1-tap Tier-C HMAC approvals, Hinglish chat, pure-SQLite memory, and live fleet/mission status.
import { createServer } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { routeOwnerMessage } from './router.js'
import { planWithModelFabric } from './planner.js'

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" rx="40" fill="#0F172A"/><circle cx="96" cy="96" r="56" fill="none" stroke="#5EEAD4" stroke-width="12"/><circle cx="96" cy="96" r="22" fill="#0D6E6E"/></svg>`

const MANIFEST_JSON = JSON.stringify({
  name: 'KMJ Kristi · Jarvis',
  short_name: 'Kristi',
  description: 'Private mobile command center and 1-tap approval app for KMJ TECHNO.',
  start_url: '/',
  display: 'standalone',
  background_color: '#0B1120',
  theme_color: '#0D6E6E',
  icons: [{ src: '/icon.svg', sizes: '192x192', type: 'image/svg+xml', purpose: 'any maskable' }],
})

const SERVICE_WORKER_JS = `
const CACHE = 'kristi-pwa-v1';
const SHELL = ['/', '/manifest.json', '/icon.svg'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.url.includes('/api/')) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
self.addEventListener('push', e => {
  let data = { title: 'KMJ Kristi', body: 'New alert or approval waiting.' };
  try { if (e.data) data = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(data.title || 'KMJ Kristi', { body: data.body || '', icon: '/icon.svg' }));
});
`

const APP_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0D6E6E">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="manifest" href="/manifest.json">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<title>Kristi · Jarvis</title>
<style>
:root{--bg:#0B1120;--panel:#111827;--line:#1E293B;--ink:#F8FAFC;--mute:#94A3B8;--teal:#14B8A6;--teal-bg:#0D3331;--amber:#F59E0B;--red:#EF4444}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
header{position:sticky;top:0;z-index:10;background:rgba(11,17,32,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--line);padding:14px 16px;display:flex;align-items:center;justify-content:space-between}
header h1{margin:0;font-size:18px;font-weight:700;letter-spacing:-.02em}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--teal);margin-right:8px}
main{max-width:600px;margin:0 auto;padding:16px 16px 96px;display:flex;flex-direction:column;gap:14px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:14px}
.kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px}
.kpi strong{display:block;font-size:22px;color:var(--teal)}
.kpi span{font-size:12px;color:var(--mute)}
h2{margin:0 0 10px;font-size:14px;text-transform:uppercase;letter-spacing:.05em;color:var(--mute)}
.approval{border:1px solid rgba(245,158,11,.45);background:rgba(245,158,11,.08);border-radius:12px;padding:12px;margin-bottom:10px}
.approval:last-child{margin-bottom:0}
.btn-row{display:flex;gap:8px;margin-top:10px}
button{border:0;border-radius:10px;padding:10px 14px;font:600 14px inherit;cursor:pointer}
.btn-ok{background:var(--teal);color:#042F2E;flex:1}
.btn-no{background:#1E293B;color:var(--ink)}
.btn-chip{background:#1E293B;color:var(--ink);font-size:13px;padding:7px 12px;border-radius:999px}
.chips{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px}
.msg{padding:10px 12px;border-radius:12px;background:#1E293B;margin-top:8px;white-space:pre-wrap;word-break:break-word}
.msg.me{background:var(--teal-bg);border:1px solid rgba(20,184,166,.4);align-self:flex-end}
.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line);font-size:14px}
.row:last-child{border-bottom:0}
.st-done{color:var(--teal)}.st-blocked,.st-failed{color:var(--red)}
.composer{position:fixed;bottom:0;left:0;right:0;background:rgba(11,17,32,.96);border-top:1px solid var(--line);padding:10px 14px calc(10px + env(safe-area-inset-bottom))}
.composer form{max-width:600px;margin:0 auto;display:flex;gap:8px}
input{flex:1;background:var(--panel);border:1px solid var(--line);border-radius:12px;color:var(--ink);padding:11px 13px;font:inherit;min-width:0}
.hidden{display:none}
</style>
</head>
<body>
<header>
  <h1><span class="dot"></span>Kristi Jarvis</h1>
  <button class="btn-chip" id="muteBtn">Mute 1h</button>
</header>
<main>
  <section id="authCard" class="card hidden">
    <h2>Owner Access Token</h2>
    <form id="authForm" style="display:flex;gap:8px">
      <input id="tokInput" type="password" placeholder="Paste Kristi app token" required>
      <button class="btn-ok" type="submit" style="flex:0">Unlock</button>
    </form>
  </section>

  <section class="kpis">
    <div class="kpi"><strong id="kDone">0</strong><span>Done Jobs</span></div>
    <div class="kpi"><strong id="kPend">0</strong><span>Approvals</span></div>
    <div class="kpi"><strong id="kDev">-</strong><span>Devices</span></div>
  </section>

  <section class="card">
    <h2>Pending 1-Tap Approvals</h2>
    <div id="approvals"><span style="color:var(--mute)">No pending approvals.</span></div>
  </section>

  <section class="card">
    <h2>Quick Commands</h2>
    <div class="chips">
      <button class="btn-chip" data-q="kaam batao">Kaam Batao</button>
      <button class="btn-chip" data-q="vyapar">Vyapar</button>
      <button class="btn-chip" data-q="pc dikhao">Fleet</button>
      <button class="btn-chip" data-q="rukawat">Blockers</button>
      <button class="btn-chip" data-q="/pending">Pending</button>
    </div>
    <div id="chatLog"></div>
  </section>

  <section class="card">
    <h2>Recent Missions</h2>
    <div id="jobs"></div>
  </section>
</main>

<div class="composer">
  <form id="chatForm">
    <input id="msgInput" placeholder="Kristi se kuch bhi poocho (Hinglish/English)..." autocomplete="off">
    <button class="btn-ok" type="submit" style="flex:0">Send</button>
  </form>
</div>

<script>
let TOKEN = localStorage.getItem('kristi_token') || '';
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});

const hdrs = () => ({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + TOKEN });
async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: hdrs(), body: JSON.stringify(body) } : { headers: hdrs() });
  if (res.status === 401) { document.getElementById('authCard').classList.remove('hidden'); throw Error('AUTH'); }
  document.getElementById('authCard').classList.add('hidden');
  return res.json();
}
function addMsg(text, me) {
  const d = document.createElement('div');
  d.className = 'msg' + (me ? ' me' : '');
  d.textContent = text;
  document.getElementById('chatLog').prepend(d);
}
async function refresh() {
  try {
    const s = await api('/api/state');
    document.getElementById('kDone').textContent = s.jobs.filter(j => j.state === 'done').length;
    document.getElementById('kPend').textContent = s.approvals.length;
    document.getElementById('kDev').textContent = s.remote ? (s.remote.online + '/' + s.remote.devices) : '-';

    const ap = document.getElementById('approvals');
    if (!s.approvals.length) {
      ap.innerHTML = '<span style="color:var(--mute)">No pending approvals.</span>';
    } else {
      ap.innerHTML = '';
      for (const a of s.approvals) {
        const box = document.createElement('div');
        box.className = 'approval';
        box.innerHTML = '<strong>Tier ' + a.tier + ' · ' + a.action + '</strong><br><small style="color:var(--mute)">' + a.target + '</small>';
        const row = document.createElement('div'); row.className = 'btn-row';
        const ok = document.createElement('button'); ok.className = 'btn-ok'; ok.textContent = 'Approve';
        ok.onclick = async () => { const r = await api('/api/approve', { id: a.id, token: a.token }); addMsg(r.message || r.error, false); refresh(); };
        const no = document.createElement('button'); no.className = 'btn-no'; no.textContent = 'Reject';
        no.onclick = async () => { const r = await api('/api/reject', { id: a.id }); addMsg(r.message || r.error, false); refresh(); };
        row.append(ok, no); box.append(row); ap.append(box);
      }
    }

    const jb = document.getElementById('jobs');
    jb.innerHTML = s.jobs.slice(0, 12).map(j => '<div class="row"><span>' + j.id + '</span><span class="st-' + j.state + '">' + j.state + '</span></div>').join('') || '<span style="color:var(--mute)">No jobs yet.</span>';
  } catch {}
}
async function sendChat(q) {
  if (!q.trim()) return;
  addMsg(q, true);
  try {
    const r = await api('/api/chat', { text: q });
    addMsg(r.reply || r.text || 'Done', false);
    refresh();
  } catch (e) { if (e.message !== 'AUTH') addMsg('Could not reach Kristi.', false); }
}
document.getElementById('authForm').onsubmit = e => { e.preventDefault(); TOKEN = document.getElementById('tokInput').value.trim(); localStorage.setItem('kristi_token', TOKEN); refresh(); };
document.getElementById('chatForm').onsubmit = e => { e.preventDefault(); const f = document.getElementById('msgInput'); sendChat(f.value); f.value = ''; };
document.getElementById('muteBtn').onclick = async () => { const r = await api('/api/mute', { minutes: 60 }); addMsg(r.message, false); };
document.querySelectorAll('.btn-chip[data-q]').forEach(b => b.onclick = () => sendChat(b.dataset.q));
refresh();
setInterval(refresh, 15000);
</script>
</body>
</html>`

function safeEqualToken(provided, expected) {
  const a = Buffer.from(String(provided ?? ''), 'utf8')
  const b = Buffer.from(String(expected ?? ''), 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

async function readJson(req, limit = 8192) {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk.toString('utf8')
    if (Buffer.byteLength(raw) > limit) throw Error('BODY_TOO_LARGE')
  }
  return raw ? JSON.parse(raw) : {}
}

export function createKristiMobileApp({ appToken, queue, memory, gate, registry, heartbeat, currentRemote = () => null, answerFn = null }) {
  if (!appToken || String(appToken).length < 16) throw Error('appToken >=16 chars required')

  const sendJson = (res, status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }

  return createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')

    // Public PWA shell assets (no sensitive state inside)
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(APP_HTML); return
    }
    if (req.method === 'GET' && url.pathname === '/manifest.json') {
      res.writeHead(200, { 'Content-Type': 'application/manifest+json' })
      res.end(MANIFEST_JSON); return
    }
    if (req.method === 'GET' && url.pathname === '/sw.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' })
      res.end(SERVICE_WORKER_JS); return
    }
    if (req.method === 'GET' && url.pathname === '/icon.svg') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' })
      res.end(ICON_SVG); return
    }

    // All /api/* endpoints strictly require owner Bearer token
    if (url.pathname.startsWith('/api/')) {
      const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '').trim()
      if (!safeEqualToken(auth, appToken)) {
        sendJson(res, 401, { error: 'UNAUTHORIZED' }); return
      }
      try {
        if (req.method === 'GET' && url.pathname === '/api/state') {
          const pending = gate ? gate.listPending().map(p => ({
            ...p,
            token: gate.sign(p.id, p.action, p.target_hash ?? '', p.payload_hash ?? '', p.expires_ms),
          })) : []
          // Re-read full rows so token signature always matches stored hashes
          const approvals = gate ? gate.db.prepare(
            "SELECT id, tier, action, target, target_hash, payload_hash, diff_summary, expires_ms FROM pending_approvals WHERE status='pending' AND expires_ms > ? ORDER BY created_ms DESC LIMIT 20"
          ).all(Date.now()).map(r => ({
            id: r.id, tier: r.tier, action: r.action, target: r.target, diff_summary: r.diff_summary, expires_ms: r.expires_ms,
            token: gate.sign(r.id, r.action, r.target_hash, r.payload_hash, r.expires_ms),
          })) : []
          sendJson(res, 200, { jobs: queue.list(), approvals, remote: currentRemote(), ts: Date.now() })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/chat') {
          const body = await readJson(req)
          const routed = routeOwnerMessage(body.text, { queue, remote: currentRemote(), memory, gate, registry, heartbeat })
          if (!routed.llmRequired) {
            sendJson(res, 200, { mode: 'deterministic', route: routed.route, reply: routed.text })
            return
          }
          const planned = await planWithModelFabric({
            query: routed.query, memories: routed.memories, tools: routed.tools, answerFn, gate,
          })
          sendJson(res, 200, { mode: 'planner', ...planned })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/approve') {
          const body = await readJson(req)
          const approved = gate.approve(body.id, body.token, body.currentTargetHash ?? null)
          sendJson(res, 200, { ok: true, approved, message: `Approved ${approved.action} on ${approved.target}` })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/reject') {
          const body = await readJson(req)
          const ok = gate.reject(body.id)
          sendJson(res, 200, { ok, message: ok ? `Rejected ${body.id}` : 'Approval already closed.' })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/memory') {
          const body = await readJson(req)
          if (body.query) {
            sendJson(res, 200, { hits: memory.recall(body.query, { limit: 5, trustedOnly: true }) })
          } else {
            const id = memory.save({ kind: body.kind || 'semantic', title: body.title, body: body.body, origin: 'owner', importance: body.importance ?? 0.7 })
            sendJson(res, 200, { ok: true, id })
          }
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/mute') {
          const body = await readJson(req)
          const until = heartbeat.mute(body.minutes ?? 60)
          sendJson(res, 200, { ok: true, until, message: `Non-P0 alerts muted for ${body.minutes ?? 60} min.` })
          return
        }
      } catch (err) {
        sendJson(res, 400, { error: err.message })
        return
      }
    }

    res.writeHead(404); res.end('Not found')
  })
}
