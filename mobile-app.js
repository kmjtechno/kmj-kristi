// Zero-dependency installable Full-Control Mobile App (PWA) for Kristi (KMJ Main Platform Theme).
// 4-Tab Native Mobile UI: Chat + Voice Mic/TTS + Persistent History, Control Center + Live Vitals, 1-Tap Approvals + Receipts, and SQLite FTS5 Memory.
import { createServer } from 'node:http'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { routeOwnerMessage } from './router.js'
import { getFreeLlmPoolStatus, getExtendedFreeLlmPoolStatus, planWithModelFabric, WorkflowJournal, runReActAgentLoop } from './planner.js'
import { collectLiveBriefing, executeTierATool, probePublicSite, tryJarvisInstantAction } from './jarvis-core.js'
import { scanSkillSafety } from './dream-engine.js'
import { executeApprovedAction } from './action-executor.js'
import { buildLlmsTxtProposal } from './growth-engine.js'
import { DEFAULT_KRISTI_EMAIL } from './mail-bridge.js'
import { KMJ_REPO_FLEET, CiSelfHealLoop, createIntentCapsule, findFleetRepo } from './dev-orchestrator.js'
import { PROJECT_BLUEPRINTS, proposeNewProject } from './project-factory.js'
import { validateMcpOrigin, validateMcpHeaders } from './protocols.js'
import { synthesizeBestTts, synthesizeEdgeNeuralTts, transcribeAudio, buildSpokenReply, getVoiceConfig } from './voice-server.js'

const HERE = dirname(fileURLToPath(import.meta.url))

function detectAppVersion() {
  let pkgVer = '1.0.0'
  try {
    const pkg = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8'))
    if (pkg?.version) pkgVer = String(pkg.version)
  } catch {}
  try {
    const head = readFileSync(join(HERE, '.git', 'HEAD'), 'utf8').trim()
    let sha = head
    if (head.startsWith('ref:')) {
      const refPath = join(HERE, '.git', head.slice(4).trim())
      if (existsSync(refPath)) sha = readFileSync(refPath, 'utf8').trim()
    }
    if (/^[a-f0-9]{7,40}$/i.test(sha)) return `v${pkgVer}-${sha.slice(0, 7)}`
  } catch {}
  return `v${pkgVer}`
}
export const APP_VERSION = detectAppVersion()

// Canonical KMJ TECHNO brand icon (from kmj-main-platform/apps/platform/public/favicon.svg)
const KMJ_ICON_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAKMUlEQVR42u1ZXaylZ1V+nvW+3/ftv9POGajAtFDH1vLnKFGoDhcQYoyXEE1MjI3gjeFCmgaIqGCxNCYmDQRRqYokBOKdIVxomgoqKa1GS43aMhREmfHYdoaemdnnb5+9v+9918PFu/eZaUPPzDmDwSb7vTrZ+3xrr2et9az1vOtjb7CCF/MxvMjPEsASwBLAEsASwBLAEsASwBLAEsAP7sT9vyYB8LIPdAV7uuJ/LCwvrL+wzfnvSjoMAAlVFWKsdMlzASJBUH6ZXfriGQOdpATxObghuywEKrGhFgBYPps/QaMkMgCkoevatm1JHjQDAow0uUMCnQBhrSC5fOEHCDhECEAW3cho4fm/Rs1NUhRIzCSXl8dKZEr6JMEogvReiLxS2uO+SXZAUPHVHQiwl8cYIMnn1UIRBhhJwAibeb7QzdwuRYycR3ieFrNdzz8k1qSDpJGGME+AYAIYrInVMzubWSbpuWV8EA4AmQZJEAVk+Z+MVt8kTty5h1PFSXdoYOFxz7+4/tRujJHPKyMQJLndTe/Ids+RY5WZqoC6RoiqK44GHDRex4qhPzpyz7ee/LMn/71qmnwtJL68nuRCSjeMd44iH5GsxEWQIJd7dqgGVytzkNKCo3B3sOSI293uu+SfGLyknyaiURGeECJUIbqQmGI7Grz30a/cv3ZmOBi4rqkLETApS5LLAXqX4DJrhVCqFsndRXMCYkV2UvYMo7vTrBS+CRncTdP3Kd47PGrOmTzCsmBAMHqMHq2qq+/Uza8+9i8Pnjs3Go4gQQHIxcghSEzAgLzoSw53yem0wka55JBDoksA3SVI7nKDQZJkVAdvO/sw6t9tRim5GwIKaQjCYZ67KoyeVL7jq//02MWN64ZDCQS4LwEOWEJatB13ARLl5S+6XC4BUhYDQJcIQQpAglKX7sPwrrqfvCOj0bjgtKBOXa/u/8PO9jsfe2ItT1cGKy4ECyAPP8iKaS/dQ/NeJMg9laKW6HLX3H2HS0qS25zXpXftSrHr/pTX/VqoZjkZA+mg3CzIsoCUe8P6s5PNO7/931vCqB44RJrKoKOuoY1SgvyyRkyHpwzIQTozXPJCEEd2KMmS5IIkAybJV52fZvN2t6myBQlykk4CibLscVDdd3H8W2efQaiHlYk0mgyazznfhwBX4oBIoVQ6JLkMhJRzTiwTSa5y3OGC3JkgSAbflh/L+Gxc+dnMHbTGCpLkAM2QHCEq9/p3jtfvP79eN1WkuRnNQBpJsrQu0g9DYpW2rUsztExLSMlTAqFFl4RcDqKV+siBgfJpZ7cFfM6GtyffACtC3mWSDOZIUhO6Z6z5jfWzn9/ZaOoeaTLMK6c4K5Ya+v6QGJh3BSh3rkQnoEIQwuEu9pXXKn6029kCforhM6pe02pMCzFnwcyKIx18YPUTpneOn/3Xrh30eiIQjKRMRqPFq9GNV0Ni+KVAz2FkTxnuEigHATkgYUh+PdgHcvePWW+r6/tDdWPbjoloIftcKgkB9FFV/Y123zU+vw4AmEynsAC0oIMgo8Smbvq93jXKaQJepuxePIzM8ixPlJXiB1pwZOFh+Ptz+pbwS1X9McThtN1irOhZIGFgFiv4sGo+Od25Z2g3nzx5C0CrQ4ghWJEZFgIcq0dX19ZOf+2JU3WsQB5STi8GMeiYW5BcOUNJnktyIEgDqz5vvLubrZveXfc/ksEO2xYrdRmBcAMc1pNCVf/27sVProx+5s1ve+lLVpNyr+nFGGmIsa7qXl1VR66//vTpbz7y8JlgvMYMfI/LhogMZeYESIxArOwvmO9tu476cF3flX0nZ1ll8ESRmUB2WyFn0X59evGvX/Gyt7zxZFU1FzY3o9l01sYQQzBaGAzSdSujL33xgYe+/Hd10/R6PUm8FgASKPjiqiHABQckZVhD24r6I/mnOg1oH20Gv5zyRmrJaJ4SwECTJ/GI2SnTnd34zK23vfV1JwRMUxssgiJpwQQMerVZevCBL3zj1Kn+cBhCLF1DhwdAsHTtcm8us6cobGAArIfwQaQHko4F+8PYvLVNG+4RJnkugkOk56Mx/C3TXdn9dSfecPzW3bYNIQYzeZIZc26l0Wg4Hl946O+/dPHCen+4QlKSSBUf9lUUEQeqoeI97fHID+XuEfcfi9XHjSe62Viw0pcEEA6aVFXxz1P+/Tq+7MQbj93w0sl0GmOV3SVYMLq7e7/XX/uf0//8yMNtO+sNR4DIA6wa4lUKucWlWD3aV0J4f07/5fy5GP+A4eVtvggY3SHRCGSgj5xj/yOp/czKymt/4iev6w+nbRtCUHaQOUKuykKs4je+/h+nnnjcYuz1ewTMAstNiPz+ALgsBVYb/0r+heznhDuq+nfoTTfbQIhEkX0GOLgCroX6Q9300Rte8eOvfk2IYTZraeYuIFswJMUqeu7+7fHH1k5/O9RNjLEICDMDJPIKMnqv0vd5zRqCmZm7F0HqEj3tdjOIv1k178k+62ZTWijXSroDFIa0r4Z4t3Duxpt+9OZbc5dkshBJGgOs3GDCZGfzm09+bXzxfNMMYCXwZkYzCvQiJGik5ZRy1+LgW4nFruDSDsw78nrG3wv2jtRt5CzSilyFJEaoZvOXpnu7dtbr3X7sxs6TQxQ8dWYmk8GS1PSaZ09/Z3zxfNMfGoS5eFuoR5QiIubqZT85GmLV7LtVoeYoBDAL90q/0um8O6lAAykoARUwCc190MdyZxa6rtvY2VxdvQGCy8mSQkEA2bXdq374ZgHPnj1XN32SLGOLViJt8zUQjXS5e36hvdALAyBKQssgMGgi/+lkH/A880yWxZAAOTSw+J+xfq/7Azl9sKnfVw8e9DSe7Kbd2crqEboA24tlYdVksvvq226j2dNPP930mr3Nli0ITJAgoezZ5cRBARQMe9syoHX/Bemkum7RLUvtDM0esuo9qT0nfLyp3+HdLW17rNf7oufNyZacR1aP5pznWyRBlIBg3N7aOv4jt8Qq/O/aWtPUZTlTIs2FkCbg8kMCMNpe4gi0yj8Pf31Sh1Aoa8BOCH9s4e7krwz4VBVPdmnTsQ68Xlpt6i9nTbY2EDkarbjyJVlWdKA03hgfP348mD311NN1XYsAKQDGOR8MLkd28OAAShfQJQB+wvPtUhaNTiIC61W90xu+3fhudq9KedvdoIpopTcjzKr60dxtbWw0VTMcji7fMMwjarYxHh8/fpzU2bNnY1U9v38vbn04MInneTTN24wniY7byVaakFNgi6yk17azm3I3cV0AW2BCzsCJ4UJOJ4KdCeFMztvb273+IFZVzp1ycvcsz3m+1djY2Lzxple2s9l4YxwsQCpMmJNMe3r4gHPge000jcBQVOLCpi8W8Xzu2BNpEskNFEHDEMLeauY5G3RAQBXjdDrl1Q3gwwDY00JXOSP34MRL8lb7il+ZHfiFS/w/f+CyrOwf3YPG/pD+CP+/zvIl3xLAEsASwBLAEsASwBLAEsCL+HwXF+08SbyMlkoAAAAASUVORK5CYII='
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#12151f"/><image width="64" height="64" href="data:image/png;base64,${KMJ_ICON_PNG_B64}"/></svg>`

function loadAssetPng(filename, fallbackBuf) {
  const localPath = join(HERE, 'assets', filename)
  if (existsSync(localPath)) {
    try { return readFileSync(localPath) } catch {}
  }
  return fallbackBuf
}
const FALLBACK_PNG = Buffer.from(KMJ_ICON_PNG_B64, 'base64')
const ICON_PNG = loadAssetPng('kmj-app-icon.png', FALLBACK_PNG)
const ICON_192 = loadAssetPng('icon-192.png', ICON_PNG)
const ICON_512 = loadAssetPng('icon-512.png', ICON_PNG)

const MANIFEST_JSON = JSON.stringify({
  id: '/',
  name: 'Kristi',
  short_name: 'Kristi',
  description: 'Kristi — Private mobile command center by KMJ TECHNO.',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#12151f',
  theme_color: '#12151f',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  shortcuts: [
    { name: 'Kristi Live Voice', short_name: 'Voice', url: '/?mode=voice', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
    { name: 'Morning Briefing', short_name: 'Briefing', url: '/?mode=briefing', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
  ],
})

const SERVICE_WORKER_JS = `
const CACHE = 'kristi-pwa-${APP_VERSION}';
const SHELL = ['/', '/manifest.json', '/icon-192.png', '/icon-512.png', '/icon.png', '/icon.svg'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.url.includes('/api/')) return;
  e.respondWith(fetch(e.request, { cache: 'no-store' }).catch(() => caches.match(e.request)));
});
self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('push', e => {
  let data = { title: 'Kristi', body: 'New alert or approval waiting.' };
  try { if (e.data) data = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(data.title || 'Kristi', { body: data.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: 'kristi-alert', renotify: true }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('/');
  }));
});
`

const APP_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#12151f">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Kristi">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="manifest" href="/manifest.json">
<link rel="icon" href="/icon-192.png" sizes="192x192" type="image/png">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-192.png">
<title>Kristi</title>
<style>
/* KMJ Main Platform visual tokens (admin-premium.css): KMJ Red primary, Teal verified, Amber review, Slate/Indigo surfaces */
:root{
  --bg:#12151f;
  --card:#1c2130;
  --card2:#23293b;
  --line:rgba(153,174,203,.20);
  --hi:rgba(225,236,255,.06);
  --ink:#f4f6fb;
  --mute:#adb5c7;
  --red:#e13242;
  --red-dark:#ae182b;
  --red-soft:rgba(225,50,66,.16);
  --indigo:#566eae;
  --teal:#14b8a6;
  --amber:#f59e0b;
}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
html,body{
  margin:0;height:100%;height:100dvh;overflow:hidden;overscroll-behavior:none;
  color:var(--ink);-webkit-user-select:none;user-select:none;
  font:15px/1.45 -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,sans-serif;
  background:
    radial-gradient(ellipse at 94% 0%,rgba(85,104,160,.18),transparent 48%),
    radial-gradient(ellipse at 2% 6%,rgba(204,46,59,.13),transparent 39%),
    var(--bg);
}
body{display:flex;flex-direction:column}
header{
  flex-shrink:0;z-index:20;position:relative;
  background:rgba(14,17,26,.94);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);
  border-bottom:1px solid var(--line);
  padding:calc(10px + env(safe-area-inset-top)) 14px 10px;
  display:flex;align-items:center;justify-content:space-between;gap:8px;
}
header::after{
  content:'';position:absolute;inset:auto 0 0 0;height:1.5px;
  background:linear-gradient(90deg,#e13242 0%,#566eae 50%,transparent 92%);
  opacity:.85;pointer-events:none;
}
.brand{display:flex;align-items:center;gap:10px;min-width:0}
.brand img{width:34px;height:34px;border-radius:11px;border:1px solid rgba(255,255,255,.14);background:#12151f;flex-shrink:0;box-shadow:0 4px 12px rgba(0,0,0,.35)}
.brand-txt{display:flex;flex-direction:column;line-height:1.15;min-width:0}
.brand-txt strong{font-size:16px;font-weight:800;letter-spacing:-.02em;color:var(--ink)}
.brand-txt span{font-size:10.5px;letter-spacing:.06em;color:var(--teal);font-weight:700;display:flex;align-items:center;gap:5px}
.hdr-btns{display:flex;gap:6px;align-items:center}
.icon-btn{
  width:36px;height:36px;padding:0;border-radius:12px;
  background:var(--card2);border:1px solid var(--line);color:var(--ink);
  display:inline-flex;align-items:center;justify-content:center;
}
.icon-btn.on{background:var(--red-soft);color:#fca5a5;border-color:rgba(225,50,66,.55)}
.icon-btn svg{width:17px;height:17px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
main{
  flex:1;min-height:0;overflow-y:auto;overscroll-behavior-y:contain;-webkit-overflow-scrolling:touch;
  width:100%;max-width:560px;margin:0 auto;padding:12px 12px 144px;
  display:flex;flex-direction:column;gap:12px;
}
.card{
  background:linear-gradient(180deg,rgba(28,33,48,.96),rgba(21,26,39,.96));
  border:1px solid var(--line);border-radius:20px;padding:14px;
  box-shadow:inset 0 1px 0 var(--hi),0 10px 28px rgba(0,0,0,.22);
}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.kpi{
  background:var(--card);border:1px solid var(--line);border-radius:16px;padding:11px 6px;text-align:center;
  box-shadow:inset 0 1px 0 var(--hi);
}
.kpi strong{display:block;font-size:16px;font-weight:800;color:var(--ink);line-height:1.2}
.kpi span{font-size:10.5px;color:var(--mute)}
.vitals{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.vital{background:var(--card2);border:1px solid var(--line);border-radius:14px;padding:9px 6px;text-align:center}
.vital strong{display:block;font-size:13.5px;font-weight:800;color:var(--teal)}
.vital span{font-size:10px;color:var(--mute)}
.seg-bar{
  display:grid;grid-template-columns:repeat(4,1fr);gap:4px;
  background:rgba(14,17,26,.85);border:1px solid var(--line);border-radius:14px;padding:4px;
  position:sticky;top:0;z-index:8;backdrop-filter:blur(12px);
}
.seg-bar button{
  background:transparent;color:var(--mute);border-radius:10px;padding:8px 4px;font-size:11.5px;font-weight:700;
}
.seg-bar button.active{
  background:linear-gradient(145deg,var(--red),var(--red-dark));color:#fff;
  box-shadow:0 4px 12px rgba(225,50,66,.28);
}
h2{margin:0 0 10px;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--mute);display:flex;justify-content:space-between;align-items:center}
.approval{border:1px solid rgba(245,158,11,.45);background:rgba(245,158,11,.08);border-radius:12px;padding:12px;margin-bottom:10px}
.approval:last-child{margin-bottom:0}
.btn-row{display:flex;gap:8px;margin-top:10px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
button{border:0;border-radius:10px;padding:10px 12px;font:600 13px inherit;cursor:pointer;transition:transform .12s,filter .12s}
button:active{transform:scale(.98);filter:brightness(.94)}
.btn-ok{
  background:linear-gradient(145deg,var(--red),var(--red-dark));color:#fff;flex:1;
  border:1px solid rgba(255,157,163,.22);
  box-shadow:0 8px 20px rgba(170,28,43,.24),inset 0 1px 0 rgba(255,255,255,.18);
}
.btn-no{background:var(--card2);color:var(--ink);border:1px solid var(--line)}
.btn-warn{background:rgba(245,158,11,.14);color:#fcd34d;border:1px solid rgba(245,158,11,.35)}
.btn-chip{background:var(--card2);color:var(--ink);border:1px solid var(--line);font-size:12px;padding:6px 10px;border-radius:999px;white-space:nowrap}
.btn-chip.on{background:var(--red-soft);color:#fca5a5;border-color:rgba(225,50,66,.55)}
.btn-install{
  background:linear-gradient(145deg,var(--red),var(--red-dark));color:#fff;
  border:1px solid rgba(255,157,163,.25);font-size:12px;padding:6px 11px;border-radius:999px;white-space:nowrap;
}
.btn-mic{background:var(--card2);border:1px solid var(--line);color:#f16c7a;padding:10px 12px;border-radius:12px;flex:0}
.btn-mic.rec{background:var(--red);color:#fff;border-color:var(--red)}
.chips{display:flex;gap:7px;overflow-x:auto;padding-bottom:6px;scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chat-box{display:flex;flex-direction:column;gap:10px;min-height:180px;padding:4px 2px;background:transparent;border:0;box-shadow:none}
.msg{
  padding:11px 14px;border-radius:20px 20px 20px 6px;
  background:var(--card);border:1px solid var(--line);
  white-space:pre-wrap;word-break:break-word;max-width:88%;align-self:flex-start;
  font-size:14.5px;line-height:1.48;-webkit-user-select:text;user-select:text;
  box-shadow:0 4px 14px rgba(0,0,0,.18);
}
.msg.me{
  border-radius:20px 20px 6px 20px;
  background:linear-gradient(145deg,var(--red),var(--red-dark));
  border-color:rgba(255,157,163,.28);color:#fff;align-self:flex-end;
  box-shadow:0 6px 18px rgba(225,50,66,.26);
}
.msg.err{background:rgba(225,50,66,.16);border-color:rgba(225,50,66,.5);color:#fca5a5}
.row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid var(--line);font-size:13px}
.row:last-child{border-bottom:0}
.badge{font-size:11px;padding:2px 7px;border-radius:999px;background:var(--card2);border:1px solid var(--line);color:var(--mute)}
.st-done,.st-approved,.st-auto_approved{color:var(--teal)}.st-blocked,.st-failed,.st-rejected{color:#f87171}.st-queued,.st-running{color:var(--amber)}
.composer{
  position:fixed;bottom:calc(66px + env(safe-area-inset-bottom));left:0;right:0;z-index:15;
  padding:8px 12px;pointer-events:none;
}
.composer form{
  max-width:540px;margin:0 auto;display:flex;align-items:center;gap:7px;pointer-events:auto;
  background:rgba(24,29,43,.94);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
  border:1px solid rgba(153,174,203,.28);border-radius:999px;padding:5px 6px 5px 8px;
  box-shadow:0 12px 32px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.08);
}
input,select,textarea{width:100%;background:var(--card2);border:1px solid var(--line);border-radius:12px;color:var(--ink);padding:10px 12px;font:inherit;min-width:0;-webkit-user-select:text;user-select:text}
input:focus,textarea:focus{outline:2px solid rgba(225,50,66,.6);outline-offset:1px}
.composer input{flex:1;background:transparent;border:0;padding:8px 6px;outline:none;font-size:14.5px}
.composer input:focus{outline:none}
.composer .btn-mic{width:38px;height:38px;padding:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:var(--card2)}
.composer .btn-send{
  width:38px;height:38px;padding:0;border-radius:50%;flex:0 0 38px;
  display:inline-flex;align-items:center;justify-content:center;
  background:linear-gradient(145deg,var(--red),var(--red-dark));color:#fff;
  box-shadow:0 4px 14px rgba(225,50,66,.38);
}
.composer .btn-live{
  width:38px;height:38px;padding:0;border-radius:50%;flex:0 0 38px;
  display:inline-flex;align-items:center;justify-content:center;
  background:linear-gradient(145deg,#14b8a6,#0f766e);color:#fff;
  box-shadow:0 4px 14px rgba(20,184,166,.35);
}
.chat-hero{
  display:flex;flex-direction:column;align-items:center;text-align:center;
  padding:26px 10px 10px;gap:14px;
}
.hero-orb{
  width:88px;height:88px;border-radius:50%;cursor:pointer;position:relative;
  background:radial-gradient(circle at 32% 28%,#ff6b78,#e13242 54%,#1c2130 100%);
  box-shadow:0 0 38px rgba(225,50,66,.45),inset 0 2px 12px rgba(255,255,255,.32);
  display:flex;align-items:center;justify-content:center;
  animation:orbPulse 3.2s ease-in-out infinite;
}
.hero-orb img{width:46px;height:46px;border-radius:12px;border:1px solid rgba(255,255,255,.25)}
.hero-title{font-size:21px;font-weight:800;letter-spacing:-.02em;margin:0}
.hero-sub{font-size:13px;color:var(--mute);margin:-8px 0 2px}
.sugg-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;width:100%}
.sugg-card{
  background:var(--card);border:1px solid var(--line);border-radius:18px;
  padding:13px 12px;text-align:left;color:var(--ink);
  display:flex;flex-direction:column;gap:4px;
  box-shadow:inset 0 1px 0 var(--hi),0 8px 20px rgba(0,0,0,.18);
}
.sugg-card strong{font-size:13px;font-weight:700}
.sugg-card span{font-size:11.5px;color:var(--mute);font-weight:500}
.status-pill{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  background:rgba(28,33,48,.75);border:1px solid var(--line);border-radius:999px;
  padding:6px 12px;font-size:12px;color:var(--mute);
}
.status-pill-left{display:flex;align-items:center;gap:7px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.composer svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2.1;stroke-linecap:round;stroke-linejoin:round}
nav.tabs{
  position:fixed;bottom:0;left:0;right:0;z-index:20;
  height:calc(64px + env(safe-area-inset-bottom));
  background:rgba(13,16,25,.95);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);
  border-top:1px solid var(--line);
  display:grid;grid-template-columns:repeat(5,1fr);padding:4px 4px env(safe-area-inset-bottom);
}
nav.tabs button{
  background:none;color:var(--mute);border-radius:14px;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;
  font-size:10.5px;font-weight:700;padding:4px 2px;position:relative;transition:color .2s;
}
nav.tabs button .ic-wrap{
  width:46px;height:28px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;
  transition:background .2s,transform .2s;position:relative;
}
nav.tabs button svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
nav.tabs button.active{color:#ff6b78}
nav.tabs button.active .ic-wrap{background:rgba(225,50,66,.18);transform:scale(1.04)}
.pill-cnt{position:absolute;top:-2px;right:4px;background:var(--red);color:#fff;border-radius:999px;padding:1px 5px;font-size:9.5px;font-weight:800;line-height:1.2}
.hidden{display:none !important}
body.locked header,body.locked nav.tabs,body.locked .composer,body.locked section.stack,body.locked .kv-modal{display:none !important}
.stack{display:flex;flex-direction:column;gap:10px}
section.stack{animation:tabEnter .26s cubic-bezier(.2,.8,.2,1)}
@keyframes tabEnter{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
@keyframes cardGlow{0%,100%{box-shadow:inset 0 1px 0 var(--hi),0 14px 36px rgba(0,0,0,.28)}50%{box-shadow:inset 0 1px 0 rgba(225,50,66,.22),0 18px 44px rgba(225,50,66,.12)}}
@keyframes waveRing{0%{transform:scale(.88);opacity:.75}70%{transform:scale(1.22);opacity:.12}100%{transform:scale(1.28);opacity:0}}
small.sub{color:var(--mute);display:block;font-size:12px;margin-top:2px;word-break:break-word}
.sheet{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.65);backdrop-filter:blur(6px);display:flex;align-items:flex-end;justify-content:center;padding:16px}
.sheet-box{width:100%;max-width:480px;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;animation:tabEnter .22s ease-out}
.toast{position:fixed;bottom:126px;left:50%;transform:translateX(-50%);z-index:60;background:rgba(28,33,48,.96);backdrop-filter:blur(12px);border:1px solid var(--teal);color:var(--ink);padding:9px 16px;border-radius:999px;font-size:13px;font-weight:600;box-shadow:0 12px 30px rgba(0,0,0,.45);max-width:90vw;text-align:center}
.toast.err{border-color:var(--red);color:#fca5a5}
.msg.typing{opacity:.75;font-style:italic}
.btn-del{background:rgba(225,50,66,.12);color:#fca5a5;border:1px solid rgba(225,50,66,.35);font-size:11px;padding:4px 8px;border-radius:8px;flex-shrink:0}
.hud{background:linear-gradient(145deg,rgba(28,33,48,.95),rgba(19,24,38,.96));border:1px solid rgba(225,50,66,.28);border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:10px;animation:cardGlow 5.5s ease-in-out infinite}
.hud-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.hud-line{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:var(--ink);min-width:0}
.dot{width:9px;height:9px;border-radius:50%;flex-shrink:0;background:var(--teal);box-shadow:0 0 12px var(--teal);animation:orbPulse 2.4s ease-in-out infinite}
.dot.attention{background:var(--amber);box-shadow:0 0 12px var(--amber)}
.dot.alert{background:var(--red);box-shadow:0 0 14px var(--red)}
.hud-actions{display:flex;gap:8px}
.hud-actions button{flex:1;padding:9px 10px;font-size:12px}
.alert-strip{background:rgba(225,50,66,.14);border:1px solid rgba(225,50,66,.45);color:#fca5a5;border-radius:10px;padding:7px 10px;font-size:12px}
.score-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}
.score-box{background:linear-gradient(145deg,var(--card2),rgba(28,33,48,.8));border:1px solid var(--line);border-radius:14px;padding:10px 8px;text-align:center}
.score-box strong{display:block;font-size:22px;font-weight:800;line-height:1.1;background:linear-gradient(135deg,#fff,#14b8a6);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
.score-box span{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:var(--mute)}
.voice-modal{position:fixed;inset:0;z-index:70;background:radial-gradient(circle at 50% 36%,rgba(225,50,66,.22),rgba(14,17,26,.98) 64%);backdrop-filter:blur(22px);display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:42px 20px 36px;text-align:center}
.orb-wrap{position:relative;width:186px;height:186px;display:flex;align-items:center;justify-content:center;margin:16px 0;cursor:pointer}
.orb-ring{position:absolute;inset:0;border-radius:50%;border:2px solid rgba(225,50,66,.5);animation:waveRing 2.6s cubic-bezier(.2,.6,.4,1) infinite}
.orb-ring.r2{inset:12px;border-color:rgba(86,110,174,.55);animation-delay:.7s}
.orb-ring.r3{inset:24px;border-color:rgba(20,184,166,.45);animation-delay:1.4s}
.orb-core{width:112px;height:112px;border-radius:50%;background:radial-gradient(circle at 32% 28%,#ff6b78,#e13242 52%,#1c2130 100%);box-shadow:0 0 48px rgba(225,50,66,.65),inset 0 2px 14px rgba(255,255,255,.35);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-weight:800;letter-spacing:.08em;font-size:11px;color:#fff;transition:transform .25s,box-shadow .25s}
.orb-core img{width:40px;height:40px;border-radius:10px;border:1px solid rgba(255,255,255,.25)}
.voice-modal.listening .orb-core{transform:scale(1.1);box-shadow:0 0 68px rgba(225,50,66,.92)}
.voice-modal.thinking .orb-core{background:radial-gradient(circle at 32% 28%,#8ea6eb,#566eae 55%,#ae182b 100%);animation:orbPulse 1.1s ease-in-out infinite}
.voice-modal.speaking .orb-core{background:radial-gradient(circle at 32% 28%,#5eead4,#14b8a6 55%,#566eae 100%);box-shadow:0 0 62px rgba(20,184,166,.78)}
@keyframes orbPulse{0%,100%{transform:scale(.95);opacity:.7}50%{transform:scale(1.08);opacity:1}}
.kv-status{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#ff6b78;font-weight:800}
.kv-text{max-width:440px;font-size:15px;color:var(--ink);line-height:1.5;min-height:64px;white-space:pre-wrap}
</style>
</head>
<body>
<header>
  <div class="brand">
    <img src="/icon-192.png" alt="KMJ TECHNO">
    <div class="brand-txt">
      <strong>Kristi AI</strong>
      <span><i style="display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--teal)"></i>ONLINE · KMJ TECHNO</span>
    </div>
  </div>
  <div class="hdr-btns">
    <button class="btn-install" id="installBtn">Install</button>
    <button class="icon-btn" id="ttsBtn" title="Speak replies" aria-label="Voice replies"><svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg></button>
    <button class="icon-btn" id="syncBtn" title="Sync state" aria-label="Sync"><svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg></button>
    <button class="icon-btn" id="muteBtn" title="Mute alerts" aria-label="Mute"><svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg></button>
  </div>
</header>
<div id="toast" class="toast hidden"></div>

<div id="installSheet" class="sheet hidden">
  <div class="sheet-box stack">
    <h2>Install Kristi AI App</h2>
    <div style="font-size:14px;color:var(--ink)">
      Android Chrome mein upar right side ke <strong>&#8942; (3 dots)</strong> menu par tap karein aur <strong>"Install app"</strong> ya <strong>"Add to Home screen"</strong> chunein.
    </div>
    <small class="sub">iPhone Safari: Share button dabakar "Add to Home Screen" chunein.</small>
    <button class="btn-ok" id="closeSheet">OK</button>
  </div>
</div>

<div id="kristiVoiceModal" class="voice-modal hidden">
  <div class="stack" style="align-items:center">
    <div class="kv-status" id="kvStatus">KRISTI AI LIVE VOICE</div>
    <small class="sub" id="kvSub">Neural Indian Female Voice · Smart VAD &amp; Instant Barge-In</small>
    <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-top:4px">
      <select id="kvLangSel" style="background:var(--card2);color:var(--ink);border:1px solid var(--line);border-radius:999px;padding:4px 10px;font-size:12px">
        <option value="hi-IN">Hindi / Hinglish (India Best)</option>
        <option value="en-IN">India English</option>
      </select>
      <select id="kvPersonaSel" style="background:var(--card2);color:var(--ink);border:1px solid var(--line);border-radius:999px;padding:4px 10px;font-size:12px">
        <option value="swara">Swara Neural (Hindi Female)</option>
        <option value="neerja">Neerja Neural (India EN Female)</option>
        <option value="neerja_expressive">Neerja Expressive</option>
      </select>
    </div>
  </div>
  <div class="orb-wrap" id="kvOrbBtn">
    <div class="orb-ring"></div>
    <div class="orb-ring r2"></div>
    <div class="orb-ring r3"></div>
    <div class="orb-core" id="kvOrbCore"><img src="/icon-192.png" alt="KMJ"><span>KRISTI AI</span></div>
  </div>
  <div class="kv-text" id="kvText">Tap the orb or speak: "Briefing", "KMJTechno status", "SEO check", "Ruko", "Dobara bolo"</div>
  <div class="btn-row" style="width:100%;max-width:360px">
    <button class="btn-ok" id="kvListenBtn">Speak Now</button>
    <button class="btn-no" id="kvReplayBtn" style="flex:0.65" title="Replay last reply">Replay</button>
    <button class="btn-warn" id="kvStopBtn" style="flex:0.6">Stop</button>
    <button class="btn-no" id="kvCloseBtn" style="flex:0.55">Exit</button>
  </div>
</div>

<main>
  <section id="authCard" class="card hidden">
    <h2>Owner Access Key</h2>
    <form id="authForm" style="display:flex;gap:8px">
      <input id="tokInput" type="password" placeholder="Paste Kristi AI app access key" required>
      <button class="btn-ok" type="submit" style="flex:0">Unlock</button>
    </form>
  </section>

  <!-- TAB 1: CLEAN MOBILE AI ASSISTANT + LIVE VOICE -->
  <section id="tab-chat" class="stack">
    <div class="status-pill" id="kristiHud">
      <div class="status-pill-left"><span class="dot" id="hudDot"></span><span id="hudHeadline">Kristi AI ready</span></div>
      <div style="display:flex;gap:6px;align-items:center;flex-shrink:0">
        <button class="btn-chip" id="multiStepBtn" style="padding:3px 8px;font-size:11px" title="Multi-step Deep Agent">Deep: OFF</button>
        <button class="btn-chip" id="clearChatBtn" style="padding:3px 8px;font-size:11px">New</button>
      </div>
    </div>
    <div id="hudAlert" class="alert-strip hidden"></div>
    <div id="chatHero" class="chat-hero">
      <div class="hero-orb" id="kristiVoiceBtn" title="Start Kristi Live Voice">
        <img src="/icon-192.png" alt="Kristi AI">
      </div>
      <h2 class="hero-title" style="text-transform:none;letter-spacing:-.02em;color:var(--ink);font-size:21px;margin:0">Namaste! Main Kristi hoon</h2>
      <p class="hero-sub">Orb tap karke Live Voice bolo, ya niche type karo</p>
      <div class="sugg-grid">
        <button type="button" class="sugg-card" id="briefMeBtn"><strong>Live Briefing</strong><span>Server, site &amp; alerts</span></button>
        <button type="button" class="sugg-card" id="hudEcoBtn" data-q="ecosystem status"><strong>Ecosystem 8/8</strong><span>Scan all KMJ apps</span></button>
        <button type="button" class="sugg-card" id="hudSupremeBtn"><strong>Supreme Cycle</strong><span>Auto-observe &amp; heal</span></button>
        <button type="button" class="sugg-card" data-q="modelfabric status"><strong>ModelFabric AI</strong><span>Check free LLM pool</span></button>
      </div>
    </div>
    <div class="chat-box" id="chatLog"></div>
  </section>

  <!-- TAB 2: AUTONOMOUS GROWTH (SEO + GEO + MARKETING + KRISTI EMAIL) -->
  <section id="tab-growth" class="stack hidden">
    <div class="card">
      <h2>SEO &amp; GEO (AI Search) Intelligence <span id="growthUrlBadge" class="badge">kmjtechno.com</span></h2>
      <div class="score-grid">
        <div class="score-box"><strong id="gSeo">-</strong><span>SEO Score</span></div>
        <div class="score-box"><strong id="gGeo">-</strong><span>GEO Score</span></div>
        <div class="score-box"><strong id="gOverall">-</strong><span>Overall</span></div>
      </div>
      <div class="grid2">
        <button class="btn-ok" id="runGrowthAuditBtn">Run Live SEO/GEO Audit</button>
        <button class="btn-no" id="copyLlmsBtn">Copy /llms.txt Plan</button>
      </div>
      <div id="growthFixes" style="margin-top:10px"><span style="color:var(--mute)">Tap "Run Live SEO/GEO Audit" to scan kmjtechno.com.</span></div>
    </div>

    <div class="card">
      <h2>Autonomous Marketing Studio</h2>
      <form id="campaignForm" class="stack">
        <div style="display:flex;gap:6px">
          <input id="cmpTopic" placeholder="Campaign topic (e.g. KMJ OmniDesk Launch)" required style="flex:1">
          <select id="cmpChannel" style="width:118px">
            <option value="email">Email</option>
            <option value="linkedin">LinkedIn</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="blog">Blog</option>
            <option value="seo_landing">SEO Page</option>
          </select>
        </div>
        <button class="btn-ok" type="submit">Generate Marketing Draft</button>
      </form>
      <div id="campaignList" style="margin-top:10px"><span style="color:var(--mute)">No marketing campaigns drafted yet.</span></div>
    </div>

    <div class="card">
      <h2>Kristi Email Desk <span id="kristiEmailBadge" class="badge">kristi@kmjtechno.com</span></h2>
      <form id="mailQueueForm" class="stack">
        <input id="mailTo" type="email" placeholder="Recipient email (e.g. partner@company.com)" required>
        <input id="mailSubj" placeholder="Email subject" required>
        <textarea id="mailBody" rows="3" placeholder="Email message from Kristi AI (requires 1-tap approval before send)..." required></textarea>
        <button class="btn-ok" type="submit">Queue Email (1-Tap Approval)</button>
      </form>
      <div id="mailOutboxList" style="margin-top:10px"><span style="color:var(--mute)">Outbox empty.</span></div>
    </div>
  </section>

  <!-- TAB 2: CONTROL CENTER -->
  <section id="tab-control" class="stack hidden">
    <div class="kpis">
      <div class="kpi"><strong id="kDone">0</strong><span>Done</span></div>
      <div class="kpi"><strong id="kPend">0</strong><span>Approvals</span></div>
      <div class="kpi"><strong id="kDev">Online</strong><span>Fleet</span></div>
      <div class="kpi"><strong id="kAi">Cloud</strong><span>AI Route</span></div>
    </div>

    <div class="seg-bar" id="ctrlSegBar">
      <button type="button" class="active" data-csub-btn="live">Live</button>
      <button type="button" data-csub-btn="dev">Dev &amp; Jobs</button>
      <button type="button" data-csub-btn="ai">AI &amp; Voice</button>
      <button type="button" data-csub-btn="routines">Routines</button>
    </div>

    <div class="card" data-csub="live">
      <h2>Live Host Vitals <span style="display:flex;gap:6px;align-items:center"><span id="vHost" class="badge">KMJ-elite</span><span id="vVer" class="badge">${APP_VERSION}</span><button class="btn-chip" id="checkUpdBtn" style="padding:3px 8px;font-size:11px">Update</button><button class="btn-chip" id="lockBtn" style="padding:3px 8px;font-size:11px">Lock</button></span></h2>
      <div class="vitals">
        <div class="vital"><strong id="vLoad">-</strong><span>CPU Load</span></div>
        <div class="vital"><strong id="vMem">-</strong><span>RAM</span></div>
        <div class="vital"><strong id="vDisk">-</strong><span>Disk</span></div>
        <div class="vital"><strong id="vUp">-</strong><span>Uptime</span></div>
      </div>
      <div id="svcStrip" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px"></div>
      <div id="sparkBox" style="margin-top:10px;border-top:1px solid var(--line);padding-top:8px"></div>
    </div>

    <div class="card hidden" data-csub="ai">
      <h2>Kristi Voice Studio &amp; Controls <span id="voiceCapBadge" class="badge">Neural Swara</span></h2>
      <div class="stack" style="gap:8px">
        <div class="grid2">
          <div>
            <small class="sub">Voice Engine</small>
            <select id="vsEngineSel" style="width:100%;margin-top:3px;background:var(--card2);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:7px;font:inherit;font-size:12px">
              <option value="neural">Neural Cloud (Swara / Neerja)</option>
              <option value="browser">Device Voice (Offline Fallback)</option>
            </select>
          </div>
          <div>
            <small class="sub">Indian Female Voice</small>
            <select id="vsPersonaSel" style="width:100%;margin-top:3px;background:var(--card2);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:7px;font:inherit;font-size:12px">
              <option value="swara">Swara (Hindi &amp; Hinglish)</option>
              <option value="neerja">Neerja (India English)</option>
              <option value="neerja_expressive">Neerja Expressive</option>
            </select>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <small class="sub" style="min-width:86px">Speed: <strong id="vsSpeedVal">1.00x</strong></small>
          <input id="vsSpeedRange" type="range" min="0.85" max="1.25" step="0.05" value="1.00" style="flex:1;accent-color:var(--red)">
        </div>
        <div class="grid2">
          <button class="btn-no" id="vsAutoSpeakBtn">Auto-Speak: OFF</button>
          <button class="btn-no" id="vsHandsFreeBtn">Hands-Free: ON</button>
          <button class="btn-no" id="vsBargeInBtn">Barge-In: OFF</button>
          <button class="btn-ok" id="vsTestVoiceBtn">Test Kristi Voice</button>
        </div>
      </div>
    </div>

    <div class="card" data-csub="live">
      <h2>1-Tap Ecosystem Controls <span id="supremeBadge" class="badge">Supreme Ready</span></h2>
      <div class="grid2">
        <button class="btn-ok" id="actSupreme" style="grid-column:span 2">⚡ Run Supreme Cycle (Observe + Heal)</button>
        <button class="btn-no" id="actFleet">Queue Fleet Check</button>
        <button class="btn-no" id="actStatus">Queue Status Check</button>
        <button class="btn-warn" id="actRestart">Propose Service Restart</button>
        <button class="btn-warn" id="actDeploy">Propose Prod Activate</button>
      </div>
    </div>

    <div class="card" data-csub="live">
      <h2>KMJ Ecosystem Matrix <span style="display:flex;gap:6px;align-items:center"><span id="ecoHealthBadge" class="badge">- / 8</span><button class="btn-chip" id="ecoScanBtn" style="padding:3px 9px;font-size:11px">Scan All</button></span></h2>
      <div id="ecoMatrix"><span style="color:var(--mute)">Loading KMJ ecosystem...</span></div>
    </div>

    <div class="card hidden" id="llmPoolCard" data-csub="ai">
      <h2>13-Tier Free Cloud LLM Pool <span id="llmPoolBadge" class="badge">Zero-Cost</span></h2>
      <div id="llmPoolList"><span style="color:var(--mute)">Syncing ModelFabric &amp; free LLM providers...</span></div>
    </div>

    <div class="card hidden" data-csub="ai">
      <h2>OTel GenAI Telemetry <span id="otelBadge" class="badge">v5.1</span> <button class="btn-chip" id="otelRefreshBtn" style="padding:3px 9px;font-size:11px">Refresh</button></h2>
      <div id="otelDemotions" style="margin-bottom:8px"></div>
      <div id="otelSpans"><span style="color:var(--mute)">No GenAI spans recorded yet.</span></div>
    </div>

    <div class="card hidden" data-csub="dev">
      <h2>24x7 Autonomous Dev Engine <span id="autoBadge" class="badge">v8.0</span></h2>
      <div class="row" style="margin-bottom:10px;align-items:center">
        <div><strong id="autoStatusLine">24x7 CodeBridge Worker: Syncing...</strong><small class="sub" id="autoLedgerLine">Checking circuit breaker &amp; hash-chained audit ledger</small></div>
        <div style="display:flex;gap:6px;flex-shrink:0">
          <button class="btn-ok" id="actAutoTick" type="button" style="padding:6px 10px;font-size:12px">⚡ Run 24x7 Tick</button>
          <button class="btn-chip" id="actAutoRefresh" type="button" style="padding:6px 9px;font-size:11px">Refresh</button>
        </div>
      </div>
      <div id="autoAuditList" style="margin-bottom:10px"></div>
      <form id="devPlanForm" class="stack">
        <select id="devRepoSel" style="background:var(--card2);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:9px 10px;font:inherit">
          <option value="kmj-main-platform">kmj-main-platform (PHP / Nginx / Postgres)</option>
          <option value="kmj-kristi">kmj-kristi (Node 24 / SQLite / PWA)</option>
          <option value="kmj-codebridge">kmj-codebridge (Node MCP Gateway)</option>
          <option value="kmj-mail-engine">kmj-mail-engine (Python / Postfix / CI)</option>
          <option value="kmj-cloudos">kmj-cloudos (Python / libvirt)</option>
          <option value="kmj-omnidesk">kmj-omnidesk (Rust / Windows MSIX)</option>
          <option value="kmj-calibration-studio">kmj-calibration-studio (C++ / Qt / Python)</option>
          <option value="kmj-cinecore">kmj-cinecore (C++ / Qt Cinema)</option>
        </select>
        <input id="devGoalInput" placeholder="Engineering mission goal (e.g. audit CI, fix flaky test, harden route)..." required>
        <button class="btn-ok" type="submit">Launch Signed Dev Mission</button>
      </form>
      <div id="ciRepairList" style="margin-top:10px"><span style="color:var(--mute)">No CI self-heal events recorded yet.</span></div>
    </div>

    <div class="card hidden" data-csub="dev">
      <h2>Greenfield Project Factory <span class="badge">Tier-C</span></h2>
      <form id="factoryForm" class="stack">
        <input id="facName" placeholder="Repo slug (e.g. kmj-analytics-edge)" required>
        <select id="facBlueprint" style="background:var(--card2);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:9px 10px;font:inherit">
          <option value="node24-zero-dep-service">node24-zero-dep-service (Node 24 ESM)</option>
          <option value="php-main-platform-module">php-main-platform-module (PHP 8.3)</option>
          <option value="rust-desktop-app">rust-desktop-app (Rust + MSIX)</option>
          <option value="python-automation-worker">python-automation-worker (Python 3)</option>
        </select>
        <input id="facDesc" placeholder="Short project purpose for AGENTS.md &amp; CI..." required>
        <button class="btn-warn" type="submit">Propose New KMJ Project (1-Tap Approval)</button>
      </form>
    </div>

    <div class="card hidden" data-csub="routines">
      <h2>Lock-Screen Push & Dream Engine <span id="pushBadge" class="badge">0 devices</span></h2>
      <div class="grid2">
        <button class="btn-ok" id="pushEnableBtn">Enable Lock-Screen Push</button>
        <button class="btn-no" id="pushTestBtn">Send Test Alert</button>
        <button class="btn-no" id="pushBriefBtn">Push Briefing Now</button>
        <button class="btn-no" id="brainExportBtn">Brain Backup JSON</button>
        <button class="btn-no" id="brainRestoreBtn">Restore Brain JSON</button>
        <button class="btn-no" id="runDreamBtn">Run Dream Now</button>
      </div>
      <input type="file" id="brainFileInput" accept="application/json" class="hidden">
    </div>

    <div class="card hidden" data-csub="routines">
      <h2>Autonomous Recurring Routines</h2>
      <form id="routineForm" class="stack">
        <div style="display:flex;gap:6px">
          <select id="rtnAction" style="flex:1;background:var(--card2);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:8px;font:inherit">
            <option value="ecosystem.scan">ecosystem.scan (8 products)</option>
            <option value="supreme.cycle">supreme.cycle (Observe + Heal)</option>
            <option value="site.health">site.health</option>
            <option value="growth.audit">growth.audit (SEO &amp; GEO)</option>
            <option value="host.vitals">host.vitals</option>
            <option value="ssl.health">ssl.health</option>
            <option value="services.health">services.health</option>
            <option value="briefing.full">briefing.full</option>
            <option value="dream.consolidate">dream.consolidate</option>
            <option value="dev.ci_watch">dev.ci_watch (24x7 CI Watch)</option>
          </select>
          <input id="rtnMins" type="number" min="5" max="1440" value="30" style="width:84px" placeholder="Mins">
        </div>
        <button class="btn-ok" type="submit">Add Recurring Routine</button>
      </form>
      <div id="routineList" style="margin-top:10px"><span style="color:var(--mute)">No recurring routines yet.</span></div>
    </div>

    <div class="card hidden" data-csub="dev">
      <h2>Launch Custom Mission</h2>
      <form id="missionForm" class="stack">
        <input id="missionInput" placeholder="e.g. status | fleet.read_queue | ask explain today status" required>
        <button class="btn-ok" type="submit">Add to Mission Queue</button>
      </form>
    </div>

    <div class="card hidden" data-csub="dev">
      <h2>Missions & Jobs</h2>
      <div id="jobs"><span style="color:var(--mute)">No jobs yet.</span></div>
    </div>
  </section>

  <!-- TAB 3: APPROVALS & RECEIPTS -->
  <section id="tab-approvals" class="stack hidden">
    <div class="card">
      <h2>Pending 1-Tap Approvals</h2>
      <div id="approvals"><span style="color:var(--mute)">No pending approvals.</span></div>
    </div>
    <div class="card">
      <h2>Immutable Audit Receipts</h2>
      <div id="receipts"><span style="color:var(--mute)">No receipts yet.</span></div>
    </div>
    <div class="card">
      <h2>Append-Only Event Stream</h2>
      <div id="eventStream"><span style="color:var(--mute)">No events recorded yet.</span></div>
    </div>
  </section>

  <!-- TAB 4: MEMORY (FTS5) -->
  <section id="tab-memory" class="stack hidden">
    <div class="card">
      <h2>Frozen Memory Blocks <span id="blockMeta" class="badge">Prompt-Cached</span></h2>
      <form id="blockForm" class="stack">
        <select id="blockLabel" style="background:var(--card2);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:9px 10px;font:inherit">
          <option value="owner_profile">owner_profile (1,375 chars)</option>
          <option value="active_memory">active_memory (2,200 chars)</option>
        </select>
        <textarea id="blockVal" rows="3" placeholder="Frozen owner rules / active priorities..."></textarea>
        <button class="btn-ok" type="submit">Save Frozen Block</button>
      </form>
    </div>

    <div class="card">
      <h2>Search Kristi Memory (FTS5)</h2>
      <form id="memSearchForm" style="display:flex;gap:8px">
        <input id="memQuery" placeholder="Search saved facts, rules, notes...">
        <button class="btn-ok" type="submit" style="flex:0">Search</button>
      </form>
      <div id="memHits" style="margin-top:10px"></div>
    </div>

    <div class="card">
      <h2>Save Trusted Owner Memory</h2>
      <form id="memSaveForm" class="stack">
        <input id="memTitle" placeholder="Title (e.g. Deploy Rule)" required>
        <textarea id="memBody" rows="2" placeholder="Rule, preference, or fact Kristi should remember..." required></textarea>
        <button class="btn-ok" type="submit">Save to SQLite Memory</button>
      </form>
    </div>

    <div class="card">
      <h2>0-Token Standing Intents</h2>
      <form id="intentForm" class="stack">
        <input id="intentTrigger" placeholder="Trigger phrase (e.g. subah report)" required>
        <input id="intentAction" placeholder="Action text (e.g. run morning fleet check)" required>
        <button class="btn-ok" type="submit">Arm Standing Intent</button>
      </form>
      <div id="intentList" style="margin-top:10px"><span style="color:var(--mute)">No armed intents.</span></div>
    </div>

    <div class="card">
      <h2>Active Bi-Temporal Facts</h2>
      <div id="factsList"><span style="color:var(--mute)">No active facts yet.</span></div>
    </div>

    <div class="card">
      <h2>Recent Memories</h2>
      <div id="memList"><span style="color:var(--mute)">No memories saved yet.</span></div>
    </div>
  </section>
</main>

<div class="composer" id="composerBar">
  <form id="chatForm">
    <button type="button" class="btn-mic" id="micBtn" title="Voice Dictation" aria-label="Voice Mic"><svg viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg></button>
    <input id="msgInput" placeholder="Message Kristi AI..." autocomplete="off">
    <button type="button" class="btn-live" id="composerVoiceBtn" title="Kristi Live Voice" aria-label="Live Voice"><svg viewBox="0 0 24 24"><path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/></svg></button>
    <button class="btn-send hidden" id="sendBtn" type="submit" aria-label="Send"><svg viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></button>
  </form>
</div>

<nav class="tabs">
  <button class="active" data-tab="chat"><span class="ic-wrap"><svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></span><span>Chat</span></button>
  <button data-tab="growth"><span class="ic-wrap"><svg viewBox="0 0 24 24"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg></span><span>Growth</span></button>
  <button data-tab="control"><span class="ic-wrap"><svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></span><span>Control</span></button>
  <button data-tab="approvals"><span class="ic-wrap"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg><span id="navBadge" class="pill-cnt hidden">0</span></span><span>Approve</span></button>
  <button data-tab="memory"><span class="ic-wrap"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l2.5 2.5"/></svg></span><span>Brain</span></button>
</nav>

<script>
const APP_VER = '${APP_VERSION}';
let ACCESS = localStorage.getItem('kristi_token') || '';
let VOICE_OUT = localStorage.getItem('kristi_tts') === '1';
let deferredInstall = null;
let swReg = null;
let updatingApp = false;
const CHAT_KEY = 'kristi_chat_v1';
const WELCOME = 'Namaste! Main Kristi hoon. Niche Hinglish/English mein type ya Mic dabakar bolo, ya niche ke tabs se full Control Center chalao.';

async function applyAppUpdate(nextVer) {
  if (updatingApp) return;
  updatingApp = true;
  if (typeof showToast === 'function') showToast('Updating Kristi to ' + (nextVer || 'latest') + '...');
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
    if (swReg && swReg.waiting) swReg.waiting.postMessage('SKIP_WAITING');
  } catch {}
  setTimeout(() => location.reload(), 650);
}

async function checkAppUpdate(manual) {
  if (updatingApp) return;
  try {
    if (swReg) await swReg.update().catch(() => {});
    const res = await fetch('/api/version?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.version && data.version !== APP_VER) {
      await applyAppUpdate(data.version);
    } else if (manual && typeof showToast === 'function') {
      showToast('Kristi ' + APP_VER + ' up to date');
    }
  } catch {}
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
    swReg = reg;
    if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          nw.postMessage('SKIP_WAITING');
        }
      });
    });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updatingApp) { updatingApp = true; location.reload(); }
  });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkAppUpdate(false); });
setTimeout(() => checkAppUpdate(false), 4000);
setInterval(() => checkAppUpdate(false), 60000);

const installBtn = document.getElementById('installBtn');
const installSheet = document.getElementById('installSheet');
const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
if (isStandalone) installBtn.classList.add('hidden');

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstall = e;
  installBtn.classList.remove('hidden');
});
window.addEventListener('appinstalled', () => {
  deferredInstall = null;
  installBtn.classList.add('hidden');
});
installBtn.onclick = async () => {
  if (deferredInstall) {
    deferredInstall.prompt();
    await deferredInstall.userChoice.catch(()=>{});
    deferredInstall = null;
  } else {
    installSheet.classList.remove('hidden');
  }
};
document.getElementById('closeSheet').onclick = () => installSheet.classList.add('hidden');

const ttsBtn = document.getElementById('ttsBtn');
function syncTtsBtn() { ttsBtn.classList.toggle('on', VOICE_OUT); }
syncTtsBtn();
ttsBtn.onclick = () => { VOICE_OUT = !VOICE_OUT; localStorage.setItem('kristi_tts', VOICE_OUT ? '1' : '0'); syncTtsBtn(); };
function speakText(text) {
  if (!VOICE_OUT) return;
  try {
    speakClean(text);
  } catch {}
}

function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
let AUTH_OK = Boolean(ACCESS);
let MULTI_STEP = localStorage.getItem('kristi_multistep') === '1';
const hdrs = () => (ACCESS ? { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + ACCESS } : { 'Content-Type': 'application/json' });

async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', credentials: 'same-origin', headers: hdrs(), body: JSON.stringify(body) } : { credentials: 'same-origin', headers: hdrs() });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { AUTH_OK = false; document.body.classList.add('locked'); document.getElementById('authCard').classList.remove('hidden'); throw Error('AUTH'); }
  AUTH_OK = true;
  document.body.classList.remove('locked');
  document.getElementById('authCard').classList.add('hidden');
  if (!res.ok) throw Error(data.error || ('HTTP ' + res.status));
  return data;
}

function loadHistory() {
  try { const arr = JSON.parse(localStorage.getItem(CHAT_KEY) || '[]'); return Array.isArray(arr) ? arr : []; } catch { return []; }
}
function saveHistory(arr) {
  try { localStorage.setItem(CHAT_KEY, JSON.stringify(arr.slice(-40))); } catch {}
}
function renderChat() {
  const log = document.getElementById('chatLog');
  log.innerHTML = '';
  const hist = loadHistory();
  const hero = document.getElementById('chatHero');
  if (hero) hero.classList.toggle('hidden', hist.length > 0);
  if (!hist.length) return;
  for (const m of hist) {
    const d = document.createElement('div');
    d.className = 'msg' + (m.cls ? ' ' + m.cls : '');
    const txt = document.createElement('div');
    txt.textContent = m.text;
    d.appendChild(txt);
    if (!m.cls) {
      const sp = document.createElement('button');
      sp.type = 'button';
      sp.className = 'btn-chip msg-speak';
      sp.style.marginTop = '6px';
      sp.style.fontSize = '11px';
      sp.style.padding = '3px 9px';
      sp.textContent = 'Listen';
      sp.onclick = () => { unlockMobileAudio(); speakClean(m.text); };
      d.appendChild(sp);
    }
    log.appendChild(d);
  }
}
function addMsg(text, cls) {
  const hist = loadHistory();
  hist.push({ text: String(text), cls: cls || '' });
  saveHistory(hist);
  renderChat();
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.scrollTo({ top: mainEl.scrollHeight, behavior: 'smooth' });
}
document.getElementById('clearChatBtn').onclick = () => { localStorage.removeItem(CHAT_KEY); renderChat(); };

function switchControlSub(sub) {
  document.querySelectorAll('#tab-control [data-csub]').forEach(el => {
    el.classList.toggle('hidden', el.dataset.csub !== sub);
  });
  document.querySelectorAll('#ctrlSegBar [data-csub-btn]').forEach(b => {
    b.classList.toggle('active', b.dataset.csubBtn === sub);
  });
}
document.querySelectorAll('#ctrlSegBar [data-csub-btn]').forEach(b => {
  b.onclick = () => switchControlSub(b.dataset.csubBtn);
});

function switchTab(name) {
  ['chat','growth','control','approvals','memory'].forEach(t => {
    document.getElementById('tab-' + t).classList.toggle('hidden', t !== name);
  });
  document.getElementById('composerBar').classList.toggle('hidden', name !== 'chat');
  document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.scrollTo({ top: name === 'chat' ? mainEl.scrollHeight : 0, behavior: 'instant' });
}
document.querySelectorAll('nav.tabs button').forEach(b => b.onclick = () => switchTab(b.dataset.tab));

function fmtUptime(mins) {
  if (!Number.isFinite(mins)) return '-';
  const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
  return d ? (d + 'd ' + h + 'h') : (h ? (h + 'h ' + m + 'm') : (m + 'm'));
}

async function refresh() {
  try {
    const s = await api('/api/state');
    document.getElementById('kDone').textContent = s.jobs.filter(j => j.state === 'done').length;
    document.getElementById('kPend').textContent = s.approvals.length;
    document.getElementById('kDev').textContent = s.remote ? (s.remote.online + '/' + s.remote.devices) : 'Online';
    const poolReady = Array.isArray(s.llmPool13?.tiers) ? s.llmPool13.tiers.filter(t => t.ready || t.connected || t.status === 'ready' || t.status === 'connected' || t.status === 'active').length : 0;
    const poolTotal = Array.isArray(s.llmPool13?.tiers) ? s.llmPool13.tiers.length : 0;
    document.getElementById('kAi').textContent = poolTotal > 0 ? (poolReady + '/' + poolTotal + ' LLM') : (s.modelFabric?.ok ? ('MF (' + (s.modelFabric.readyModels || 0) + (((s.modelFabric.authAlerts || 0) + (s.modelFabric.expiringTokens || 0)) > 0 ? '!' : '') + ')') : (s.aiReady ? 'Cloud' : 'Local'));
    if (s.host) {
      document.getElementById('vHost').textContent = s.host.hostname || 'KMJ-elite';
      document.getElementById('vLoad').textContent = String(s.host.load1m);
      document.getElementById('vMem').textContent = s.host.memUsedPct + '%';
      document.getElementById('vDisk').textContent = s.host.diskUsedPct !== null && s.host.diskUsedPct !== undefined ? (s.host.diskUsedPct + '%') : '-';
      document.getElementById('vUp').textContent = fmtUptime(s.host.uptimeMin);
    }
    if (s.briefing) {
      document.getElementById('hudHeadline').textContent = s.briefing.headline || 'All systems nominal';
      const dot = document.getElementById('hudDot');
      dot.className = 'dot' + (s.briefing.health === 'alert' ? ' alert' : s.briefing.health === 'attention' ? ' attention' : '');
      const al = document.getElementById('hudAlert');
      if (s.briefing.alerts && s.briefing.alerts.length) {
        al.textContent = 'Alert: ' + s.briefing.alerts.map(a => a.message).join(' · ');
        al.classList.remove('hidden');
      } else {
        al.classList.add('hidden');
      }
    }
    const badge = document.getElementById('navBadge');
    badge.textContent = s.approvals.length;
    badge.classList.toggle('hidden', !s.approvals.length);

    const ap = document.getElementById('approvals');
    if (!s.approvals.length) {
      ap.innerHTML = '<span style="color:var(--mute)">No pending approvals.</span>';
    } else {
      ap.innerHTML = '';
      for (const a of s.approvals) {
        const box = document.createElement('div');
        box.className = 'approval';
        box.innerHTML = '<strong>Tier ' + esc(a.tier) + ' · ' + esc(a.action) + '</strong><small class="sub">' + esc(a.target) + (a.diff_summary ? ' — ' + esc(a.diff_summary) : '') + '</small>';
        const row = document.createElement('div'); row.className = 'btn-row';
        const ok = document.createElement('button'); ok.className = 'btn-ok'; ok.textContent = '1-Tap Approve';
        ok.onclick = async () => { try { const r = await api('/api/approve', { id: a.id, sig: a.sig }); addMsg(r.message, ''); refresh(); } catch(e){ addMsg(e.message, 'err'); } };
        const no = document.createElement('button'); no.className = 'btn-no'; no.textContent = 'Reject';
        no.onclick = async () => { try { const r = await api('/api/reject', { id: a.id }); addMsg(r.message, ''); refresh(); } catch(e){ addMsg(e.message, 'err'); } };
        row.append(ok, no); box.append(row); ap.append(box);
      }
    }

    const rc = document.getElementById('receipts');
    rc.innerHTML = (s.receipts || []).map(r => '<div class="row"><div><strong>' + esc(r.action) + '</strong><small class="sub">' + esc(r.target) + '</small></div><span class="st-' + esc(r.status) + '">' + esc(r.status) + '</span></div>').join('') || '<span style="color:var(--mute)">No receipts yet.</span>';

    const jb = document.getElementById('jobs');
    if (!s.jobs.length) {
      jb.innerHTML = '<span style="color:var(--mute)">No jobs yet.</span>';
    } else {
      jb.innerHTML = '';
      for (const j of s.jobs.slice(0, 15)) {
        const row = document.createElement('div'); row.className = 'row';
        const left = document.createElement('div');
        const preview = j.result ? String(j.result).slice(0, 120) : ('attempt ' + j.attempt);
        left.innerHTML = '<span>' + esc(j.id.slice(0, 18)) + '</span><small class="sub">' + esc(preview) + '</small>';
        const right = document.createElement('div'); right.style.display = 'flex'; right.style.gap = '6px'; right.style.alignItems = 'center';
        const st = document.createElement('span'); st.className = 'st-' + j.state; st.textContent = j.state;
        right.append(st);
        if (j.state === 'blocked' || j.state === 'failed' || j.state === 'held') {
          const rb = document.createElement('button'); rb.className = 'btn-chip'; rb.textContent = 'Resume';
          rb.onclick = async () => { await api('/api/mission/resume', { id: j.id }); refresh(); };
          right.append(rb);
        }
        row.append(left, right); jb.append(row);
      }
    }

    const ml = document.getElementById('memList');
    ml.innerHTML = '';
    if (!(s.memories || []).length) {
      ml.innerHTML = '<span style="color:var(--mute)">No memories saved yet.</span>';
    } else {
      for (const m of s.memories) {
        const row = document.createElement('div'); row.className = 'row';
        row.innerHTML = '<div><strong>' + esc(m.title) + '</strong><small class="sub">' + esc(m.body) + '</small></div>';
        const del = document.createElement('button'); del.className = 'btn-del'; del.textContent = 'Delete';
        del.onclick = async () => { try { await api('/api/memory/delete', { id: m.id }); showToast('Memory deleted'); refresh(); } catch(e){ showToast(e.message, true); } };
        row.append(del); ml.append(row);
      }
    }

    const il = document.getElementById('intentList');
    if (il) {
      il.innerHTML = '';
      if (!(s.intents || []).length) {
        il.innerHTML = '<span style="color:var(--mute)">No armed intents.</span>';
      } else {
        for (const it of s.intents) {
          const row = document.createElement('div'); row.className = 'row';
          row.innerHTML = '<div><strong>' + esc(it.trigger_pattern) + '</strong><small class="sub">' + esc(it.action) + ' · ' + it.fires + '/' + it.max_fires + '</small></div>';
          const can = document.createElement('button'); can.className = 'btn-del'; can.textContent = 'Cancel';
          can.onclick = async () => { try { await api('/api/intent/cancel', { id: it.id }); showToast('Intent cancelled'); refresh(); } catch(e){ showToast(e.message, true); } };
          row.append(can); il.append(row);
        }
      }
    }

    MUTED_UNTIL = Number(s.mutedUntil || 0);
    const mb = document.getElementById('muteBtn');
    const remMin = MUTED_UNTIL > Date.now() ? Math.ceil((MUTED_UNTIL - Date.now()) / 60000) : 0;
    mb.title = remMin > 0 ? ('Muted ' + remMin + 'm — tap to unmute') : 'Mute alerts 1h';
    mb.classList.toggle('on', remMin > 0);

    const pb = document.getElementById('pushBadge');
    if (pb) pb.textContent = (s.pushCount || 0) + ' device' + ((s.pushCount || 0) === 1 ? '' : 's');

    const ev = document.getElementById('eventStream');
    if (ev) {
      ev.innerHTML = (s.events || []).map(e => '<div class="row"><div><strong>' + esc(e.kind) + '</strong><small class="sub">' + esc(e.payload || '') + '</small></div><span style="color:var(--mute);font-size:11px">' + esc(e.actor || 'sys') + '</span></div>').join('') || '<span style="color:var(--mute)">No events recorded yet.</span>';
    }

    const ss = document.getElementById('svcStrip');
    if (ss) {
      const badges = [];
      for (const u of (s.briefing?.services?.units || [])) {
        badges.push('<span class="badge" style="color:' + (u.active ? 'var(--teal)' : 'var(--red)') + '">' + esc(u.unit.replace('.service', '')) + ': ' + esc(u.state) + '</span>');
      }
      if (s.briefing?.ssl && s.briefing.ssl.daysLeft !== null && s.briefing.ssl.daysLeft !== undefined) {
        badges.push('<span class="badge" style="color:' + (s.briefing.ssl.daysLeft < 14 ? 'var(--amber)' : 'var(--teal)') + '">SSL: ' + esc(s.briefing.ssl.daysLeft) + 'd</span>');
      }
      ss.innerHTML = badges.join('');
    }

    if (s.kristiEmail) {
      const keb = document.getElementById('kristiEmailBadge');
      if (keb) keb.textContent = s.kristiEmail;
    }
    const gLat = s.growth?.latest || null;
    if (gLat) {
      document.getElementById('gSeo').textContent = gLat.seoScore + '/100';
      document.getElementById('gGeo').textContent = gLat.geoScore + '/100';
      document.getElementById('gOverall').textContent = gLat.overallScore + '/100';
      const gf = document.getElementById('growthFixes');
      if (gf) {
        gf.innerHTML = (gLat.fixes || []).slice(0, 6).map(f => '<div class="row"><div><strong>[' + esc(f.area) + '] ' + esc(f.title) + '</strong><small class="sub">' + esc(f.action) + '</small></div><span class="badge">' + esc(f.priority) + '</span></div>').join('') || '<span style="color:var(--teal)">All SEO &amp; GEO checks passing!</span>';
      }
    }
    const cl = document.getElementById('campaignList');
    if (cl) {
      cl.innerHTML = '';
      const camps = s.growth?.campaigns || [];
      if (!camps.length) {
        cl.innerHTML = '<span style="color:var(--mute)">No marketing campaigns drafted yet.</span>';
      } else {
        for (const c of camps.slice(0, 6)) {
          const row = document.createElement('div'); row.className = 'row';
          row.innerHTML = '<div><strong>' + esc(c.title) + '</strong><small class="sub">' + esc(c.channel) + ' · ' + esc(c.status) + '</small></div>';
          const useBtn = document.createElement('button'); useBtn.className = 'btn-chip'; useBtn.textContent = 'Email';
          useBtn.onclick = () => {
            document.getElementById('mailSubj').value = c.title;
            document.getElementById('mailBody').value = c.copyText;
            showToast('Draft loaded into Kristi Email Desk');
          };
          row.append(useBtn); cl.append(row);
        }
      }
    }
    const ol = document.getElementById('mailOutboxList');
    if (ol) {
      const mails = s.mailOutbox || [];
      ol.innerHTML = mails.slice(0, 8).map(m => '<div class="row"><div><strong>' + esc(m.to) + '</strong><small class="sub">' + esc(m.subject) + (m.error ? (' — ' + esc(m.error)) : '') + '</small></div><span class="badge st-' + esc(m.status === 'sent' ? 'done' : m.status === 'failed' ? 'failed' : 'queued') + '">' + esc(m.status) + '</span></div>').join('') || '<span style="color:var(--mute)">Outbox empty.</span>';
    }
    const em = document.getElementById('ecoMatrix');
    const ehb = document.getElementById('ecoHealthBadge');
    if (ehb && s.ecosystem) {
      const hc = s.ecosystem.healthyCount ?? 0;
      const tc = s.ecosystem.totalCount ?? 8;
      ehb.textContent = hc + '/' + tc + ' Healthy';
      ehb.style.color = hc >= tc ? 'var(--teal)' : 'var(--amber)';
    }
    if (em && s.ecosystem?.items) {
      em.innerHTML = s.ecosystem.items.map(i => '<div class="row"><div><strong>' + esc(i.name) + '</strong><small class="sub">' + esc(i.role) + ' · ' + esc(i.detail) + '</small></div><span class="badge st-' + esc(i.status === 'online' ? 'done' : i.status === 'degraded' ? 'failed' : 'queued') + '" style="' + (i.status === 'tracked' ? 'color:#7dd3fc' : '') + '">' + esc(i.status) + '</span></div>').join('');
    }
    const sbBadge = document.getElementById('supremeBadge');
    if (sbBadge && s.supreme) {
      const lc = s.supreme.lastCycle;
      sbBadge.textContent = lc && typeof lc.healthScore === 'number'
        ? ('Health ' + lc.healthScore + '/100 · ' + (s.supreme.cyclesRun || 0) + ' cycles')
        : (s.supreme.running ? 'Running' : 'Supreme Ready');
    }
    const lpb = document.getElementById('llmPoolBadge');
    const lpl = document.getElementById('llmPoolList');
    if (lpl) {
      const tiers = Array.isArray(s.llmPool13?.tiers) ? s.llmPool13.tiers : (Array.isArray(s.llmPool?.providers) ? s.llmPool.providers : []);
      if (lpb) {
        const mfTxt = s.modelFabric?.ok ? (' · MF ' + (s.modelFabric.readyModels || 0)) : '';
        lpb.textContent = tiers.length ? (poolReady + '/' + tiers.length + ' Ready' + mfTxt) : 'Zero-Cost';
      }
      if (tiers.length) {
        lpl.innerHTML = tiers.slice(0, 13).map(t => {
          const ok = Boolean(t.ready || t.connected || t.status === 'ready' || t.status === 'connected' || t.status === 'active');
          const label = t.name || t.provider || t.id || 'Provider';
          const meta = [t.tier ? ('T' + t.tier) : '', t.quota || t.note || t.detail || ''].filter(Boolean).join(' · ');
          return '<div class="row"><div><strong>' + esc(label) + '</strong><small class="sub">' + esc(meta) + '</small></div><span class="badge st-' + (ok ? 'done' : 'queued') + '">' + esc(ok ? 'ready' : (t.status || 'standby')) + '</span></div>';
        }).join('');
      } else {
        lpl.innerHTML = '<span style="color:var(--mute)">ModelFabric v3 active · Zero-cost fallback armed.</span>';
      }
    }
    const drs = document.getElementById('devRepoSel');
    if (drs && Array.isArray(s.devEngine?.fleet) && s.devEngine.fleet.length) {
      const prev = drs.value;
      drs.innerHTML = s.devEngine.fleet.map(r => '<option value="' + esc(r.id) + '">' + esc(r.id) + ' (' + esc(r.host) + ' · ' + esc(r.stack) + ')</option>').join('');
      if (prev && s.devEngine.fleet.some(r => r.id === prev)) drs.value = prev;
    }
    const fbp = document.getElementById('facBlueprint');
    if (fbp && Array.isArray(s.devEngine?.blueprints) && s.devEngine.blueprints.length) {
      const prev = fbp.value;
      fbp.innerHTML = s.devEngine.blueprints.map(b => '<option value="' + esc(b.id) + '">' + esc(b.label || b.id) + '</option>').join('');
      if (prev && s.devEngine.blueprints.some(b => b.id === prev)) fbp.value = prev;
    }
    const osEl = document.getElementById('otelSpans');
    const odEl = document.getElementById('otelDemotions');
    if (osEl) {
      try {
        const ot = await api('/api/otel');
        const spans = ot.spans || [];
        const dems = ot.demotions || [];
        const ob = document.getElementById('otelBadge');
        if (ob) ob.textContent = spans.length + ' spans · ' + dems.length + ' demotions';
        if (odEl) {
          odEl.innerHTML = dems.length
            ? dems.map(d => '<div class="row"><div><strong>Tier-C Demoted: ' + esc(d.action) + '</strong><small class="sub">' + esc(d.reason || 'Blast-radius guard') + '</small></div><span class="badge st-failed">Tier-C</span></div>').join('')
            : '';
        }
        osEl.innerHTML = spans.slice(0, 8).map(sp => '<div class="row"><div><strong>' + esc(sp['gen_ai.operation.name'] || 'chat') + ' · ' + esc(sp['gen_ai.provider.name'] || 'local') + '</strong><small class="sub">' + esc(sp['gen_ai.request.model'] || '-') + ' · ' + esc(sp['gen_ai.usage.input_tokens'] || 0) + '→' + esc(sp['gen_ai.usage.output_tokens'] || 0) + ' tok</small></div><span class="badge st-' + esc(sp.status === 'ok' ? 'done' : 'failed') + '">' + esc(sp.latency_ms || 0) + 'ms</span></div>').join('') || '<span style="color:var(--mute)">No GenAI spans recorded yet.</span>';
      } catch {}
    }
    const cr = document.getElementById('ciRepairList');
    if (cr) {
      const reps = s.devEngine?.ciRepairs || [];
      cr.innerHTML = reps.slice(0, 8).map(r => '<div class="row"><div><strong>' + esc(r.repo) + ' #' + esc(r.pr_number) + '</strong><small class="sub">' + esc(r.head_sha.slice(0, 7)) + ' · attempts: ' + esc(r.attempts) + ' · ' + esc(r.last_conclusion) + '</small></div><span class="badge st-' + esc(r.status === 'green' ? 'done' : (r.status === 'escalated' || r.status === 'flaky_quarantine') ? 'failed' : 'queued') + '">' + esc(r.status) + '</span></div>').join('') || '<span style="color:var(--mute)">No CI self-heal events recorded yet.</span>';
    }

    const fl = document.getElementById('factsList');
    if (fl) {
      fl.innerHTML = (s.facts || []).map(f => '<div class="row"><div><strong>' + esc(f.src) + ' → ' + esc(f.rel) + '</strong><small class="sub">' + esc(f.dst) + '</small></div></div>').join('') || '<span style="color:var(--mute)">No active facts yet.</span>';
    }

    const sb = document.getElementById('sparkBox');
    if (sb) {
      const pts = s.telemetry || [];
      if (pts.length >= 2) {
        const w = 280, h = 44;
        const maxM = Math.max(100, ...pts.map(p => p.mem_pct || 0));
        const poly = pts.map((p, i) => ((i / (pts.length - 1)) * w).toFixed(1) + ',' + (h - ((p.mem_pct || 0) / maxM) * (h - 6) - 3).toFixed(1)).join(' ');
        const lat = pts[pts.length - 1].site_ms;
        sb.innerHTML = '<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--mute);margin-bottom:4px"><span>24h RAM Telemetry (' + pts.length + ' pts)</span><span>Latest Site: ' + (lat != null ? (lat + 'ms') : '-') + '</span></div><svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" style="display:block"><polyline fill="none" stroke="var(--teal)" stroke-width="2" points="' + poly + '"/></svg>';
      } else {
        sb.innerHTML = '<span style="font-size:11px;color:var(--mute)">24h telemetry warming up...</span>';
      }
    }

    const rl = document.getElementById('routineList');
    if (rl) {
      rl.innerHTML = '';
      if (!(s.routines || []).length) {
        rl.innerHTML = '<span style="color:var(--mute)">No recurring routines yet.</span>';
      } else {
        for (const r of s.routines) {
          const row = document.createElement('div'); row.className = 'row';
          row.innerHTML = '<div><strong>' + esc(r.name) + '</strong><small class="sub">' + esc(r.action) + ' · every ' + r.interval_min + 'm · runs: ' + r.run_count + '</small></div>';
          const right = document.createElement('div'); right.style.display = 'flex'; right.style.gap = '6px'; right.style.alignItems = 'center';
          const tog = document.createElement('button');
          tog.className = 'btn-chip' + (r.enabled ? ' on' : '');
          tog.style.padding = '4px 8px'; tog.style.fontSize = '11px';
          tog.textContent = r.enabled ? 'ON' : 'OFF';
          tog.onclick = async () => { try { await api('/api/routines/toggle', { id: r.id, enabled: !r.enabled }); showToast('Routine ' + (r.enabled ? 'paused' : 'enabled')); refresh(); } catch(e){ showToast(e.message, true); } };
          const del = document.createElement('button'); del.className = 'btn-del'; del.textContent = 'Delete';
          del.onclick = async () => { try { await api('/api/routines/remove', { id: r.id }); showToast('Routine deleted'); refresh(); } catch(e){ showToast(e.message, true); } };
          right.append(tog, del); row.append(right); rl.append(row);
        }
      }
    }

    if (Array.isArray(s.blocks)) {
      window._KRISTI_BLOCKS = s.blocks;
      const sel = document.getElementById('blockLabel');
      const ta = document.getElementById('blockVal');
      const meta = document.getElementById('blockMeta');
      if (sel && ta && document.activeElement !== ta) {
        const cur = s.blocks.find(b => b.label === sel.value);
        if (cur) {
          ta.value = cur.value || '';
          if (meta) meta.textContent = (cur.value || '').length + '/' + cur.max_chars + ' chars';
        }
      }
    }
  } catch {}
}

function b64urlToUint8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

document.getElementById('pushEnableBtn').onclick = async () => {
  try {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      showToast('Push not supported in this browser', true); return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { showToast('Notification permission denied', true); return; }
    const keyRes = await api('/api/push/key');
    if (!keyRes.publicKey) { showToast('VAPID key unavailable', true); return; }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToUint8(keyRes.publicKey) });
    const j = sub.toJSON();
    await api('/api/push/subscribe', { endpoint: j.endpoint, keys: j.keys });
    showToast('Lock-screen push enabled!');
    refresh();
  } catch (e) { showToast(e.message, true); }
};
document.getElementById('pushTestBtn').onclick = async () => {
  try {
    const r = await api('/api/push/test', {});
    showToast('Push sent: ' + (r.sent || 0) + ' ok, ' + (r.failed || 0) + ' failed');
  } catch (e) { showToast(e.message, true); }
};
document.getElementById('pushBriefBtn').onclick = async () => {
  try {
    const r = await api('/api/briefing/push', {});
    showToast('Briefing pushed: ' + (r.sent || 0) + ' device(s)');
  } catch (e) { showToast(e.message, true); }
};
document.getElementById('brainExportBtn').onclick = async () => {
  try {
    const data = await api('/api/brain/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'kristi-brain-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    showToast('Brain backup downloaded');
  } catch (e) { showToast(e.message, true); }
};
document.getElementById('brainRestoreBtn').onclick = () => document.getElementById('brainFileInput').click();
document.getElementById('brainFileInput').onchange = async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    const r = await api('/api/brain/restore', json);
    showToast('Restored: ' + (r.restored?.memories || 0) + ' mem, ' + (r.restored?.facts || 0) + ' facts');
    refresh();
  } catch (err) { showToast(err.message, true); }
  e.target.value = '';
};
document.getElementById('routineForm').onsubmit = async e => {
  e.preventDefault();
  try {
    const action = document.getElementById('rtnAction').value;
    const intervalMin = Number(document.getElementById('rtnMins').value || 30);
    await api('/api/routines/add', { name: action + ' (' + intervalMin + 'm)', action, intervalMin, notifyPush: false });
    showToast('Routine added');
    refresh();
  } catch (err) { showToast(err.message, true); }
};
document.getElementById('runDreamBtn').onclick = async () => {
  try {
    showToast('Running Dream consolidation...');
    const r = await api('/api/dream', {});
    showToast('Dream done: ' + (r.eventsProcessed || 0) + ' events');
    refresh();
  } catch (e) { showToast(e.message, true); }
};
document.getElementById('blockLabel').onchange = () => {
  const sel = document.getElementById('blockLabel');
  const ta = document.getElementById('blockVal');
  const meta = document.getElementById('blockMeta');
  const cur = (window._KRISTI_BLOCKS || []).find(b => b.label === sel.value);
  ta.value = cur ? (cur.value || '') : '';
  if (meta && cur) meta.textContent = (cur.value || '').length + '/' + cur.max_chars + ' chars';
};
document.getElementById('blockForm').onsubmit = async e => {
  e.preventDefault();
  try {
    const label = document.getElementById('blockLabel').value;
    const value = document.getElementById('blockVal').value;
    await api('/api/blocks', { label, value });
    showToast('Frozen block saved');
    refresh();
  } catch (err) { showToast(err.message, true); }
};

let MUTED_UNTIL = 0;
let toastTimer = null;
function showToast(msg, isErr) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = String(msg || '');
  el.classList.toggle('err', Boolean(isErr));
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

async function sendChat(q, fromVoice = false) {
  if (!q.trim()) return;
  const recentHistory = loadHistory().slice(-4).map(m => ({ role: m.cls === 'me' ? 'owner' : 'assistant', text: m.text }));
  addMsg(q, 'me');
  const log = document.getElementById('chatLog');
  const typing = document.createElement('div');
  typing.className = 'msg typing';
  typing.textContent = 'Kristi soch rahi hai...';
  log.appendChild(typing);
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.scrollTo({ top: mainEl.scrollHeight, behavior: 'smooth' });
  try {
    const r = await api('/api/chat', { text: q, history: recentHistory, fromVoice: Boolean(fromVoice || VOICE_OUT), multiStep: MULTI_STEP });
    typing.remove();
    const out = r.reply || r.text || r.message || r.error || 'No response received.';
    addMsg(out, r.error ? 'err' : '');
    if (!r.error) speakText(r.spokenReply || out);
    if (r.proposal && r.proposal.status === 'pending') {
      addMsg('Tier ' + r.proposal.tier + ' approval created! Open Approve tab to 1-tap confirm.', '');
      showToast('Approval waiting in Approve tab');
    }
    refresh();
  } catch (e) {
    typing.remove();
    if (e.message !== 'AUTH') addMsg('Error: ' + e.message, 'err');
  }
}

document.getElementById('authForm').onsubmit = async e => {
  e.preventDefault();
  ACCESS = document.getElementById('tokInput').value.trim();
  localStorage.setItem('kristi_token', ACCESS);
  try { await fetch('/api/auth/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: ACCESS }) }); } catch {}
  showToast('Kristi unlocked');
  refresh();
};
const msgInputEl = document.getElementById('msgInput');
const sendBtnEl = document.getElementById('sendBtn');
const compVoiceBtnEl = document.getElementById('composerVoiceBtn');
function syncComposerBtns() {
  const hasText = !!(msgInputEl && msgInputEl.value.trim());
  if (sendBtnEl) sendBtnEl.classList.toggle('hidden', !hasText);
  if (compVoiceBtnEl) compVoiceBtnEl.classList.toggle('hidden', hasText);
}
if (msgInputEl) msgInputEl.addEventListener('input', syncComposerBtns);
syncComposerBtns();
document.getElementById('chatForm').onsubmit = e => { e.preventDefault(); const f = document.getElementById('msgInput'); sendChat(f.value); f.value = ''; syncComposerBtns(); };
document.getElementById('syncBtn').onclick = () => { refresh(); showToast('Synced'); };
document.getElementById('muteBtn').onclick = async () => {
  try {
    const isMuted = MUTED_UNTIL > Date.now();
    const r = await api('/api/mute', { minutes: isMuted ? 0 : 60 });
    showToast(r.message);
    refresh();
  } catch(e){ showToast(e.message, true); }
};
document.getElementById('checkUpdBtn').onclick = () => checkAppUpdate(true);
document.getElementById('lockBtn').onclick = async () => {
  ACCESS = '';
  localStorage.removeItem('kristi_token');
  document.getElementById('tokInput').value = '';
  document.body.classList.add('locked');
  document.getElementById('authCard').classList.remove('hidden');
  try { await fetch('/api/auth/logout', { method: 'POST' }); } catch {}
  showToast('App locked');
  location.reload();
};
document.querySelectorAll('.sugg-card[data-q]:not(#hudEcoBtn), .btn-chip[data-q]').forEach(b => b.onclick = () => sendChat(b.dataset.q));

// Control Center & Full Power HUD actions
async function triggerSupremeCycle() {
  showToast('Running Supreme Cycle (observe + self-heal)...');
  try {
    const r = await api('/api/supreme/cycle', {});
    const c = r.cycle || {};
    const msg = 'Supreme Cycle: Health ' + (c.healthScore ?? 0) + '/100 · ' + (c.autoHealed?.length ?? 0) + ' auto-healed · ' + (c.escalations?.length ?? 0) + ' escalations';
    addMsg(msg, '');
    showToast(msg);
    refresh();
  } catch (e) { showToast(e.message, true); }
}
const msBtn = document.getElementById('multiStepBtn');
function syncMultiStepBtn() {
  if (!msBtn) return;
  msBtn.textContent = MULTI_STEP ? 'Deep: ON' : 'Deep: OFF';
  msBtn.classList.toggle('on', MULTI_STEP);
}
syncMultiStepBtn();
if (msBtn) msBtn.onclick = () => {
  MULTI_STEP = !MULTI_STEP;
  localStorage.setItem('kristi_multistep', MULTI_STEP ? '1' : '0');
  syncMultiStepBtn();
  showToast(MULTI_STEP ? 'Multi-step ReAct Deep Agent enabled' : 'Standard fast mode enabled');
};
document.getElementById('hudSupremeBtn')?.addEventListener('click', triggerSupremeCycle);
document.getElementById('actSupreme')?.addEventListener('click', triggerSupremeCycle);
async function refreshAutonomousStatus() {
  const stEl = document.getElementById('autoStatusLine');
  const lgEl = document.getElementById('autoLedgerLine');
  const bdEl = document.getElementById('autoBadge');
  const listEl = document.getElementById('autoAuditList');
  if (!stEl) return;
  try {
    const r = await api('/api/autonomous/status');
    const en = Boolean(r && r.enabled);
    const br = r?.breaker?.state || (en ? 'CLOSED' : 'OFF');
    const lg = r?.ledgerIntegrity;
    if (bdEl) bdEl.textContent = en ? ('24x7 ' + br) : 'OFF';
    stEl.textContent = en ? ('24x7 CodeBridge Worker: ACTIVE (' + br + ')') : '24x7 CodeBridge Worker: Disabled';
    if (lgEl) lgEl.textContent = lg ? ('Audit Ledger: ' + (lg.valid ? 'VALID' : 'TAMPERED') + ' (' + (lg.total || 0) + ' entries)') : 'No ledger entries yet';
    if (listEl) {
      const rows = Array.isArray(r?.recentAudit) ? r.recentAudit.slice(0, 5) : [];
      listEl.innerHTML = rows.map(a => '<div class="row"><div><strong>' + esc(a.project || 'fleet') + ' · ' + esc(a.event || '') + '</strong><small class="sub">' + new Date(a.ts_ms || Date.now()).toLocaleTimeString() + '</small></div></div>').join('') || '';
    }
  } catch {}
}
document.getElementById('actAutoRefresh')?.addEventListener('click', refreshAutonomousStatus);
document.getElementById('actAutoTick')?.addEventListener('click', async () => {
  showToast('Running 24x7 CodeBridge autonomous cycle...');
  try {
    const r = await api('/api/autonomous/tick', {});
    const t = r?.tick || {};
    showToast('24x7 Cycle: ' + (t.status || 'OK') + (t.project ? ' (' + t.project + ')' : ''));
    refreshAutonomousStatus();
  } catch (e) { showToast(e.message, true); }
});
setTimeout(refreshAutonomousStatus, 1200);
document.getElementById('hudEcoBtn')?.addEventListener('click', async () => {
  showToast('Scanning all 8 KMJ ecosystem projects...');
  try {
    const r = await api('/api/ecosystem/scan', {});
    const eco = r.ecosystem || {};
    const msg = 'Ecosystem Scan: ' + (eco.healthyCount ?? 0) + '/' + (eco.totalCount ?? 8) + ' healthy';
    addMsg(msg, '');
    showToast(msg);
    refresh();
  } catch (e) { showToast(e.message, true); }
});
document.getElementById('actFleet').onclick = async () => { try { const r = await api('/api/mission/add', { input: 'fleet.read_queue' }); showToast('Fleet check queued'); refresh(); } catch(e){ showToast(e.message, true); } };
document.getElementById('actStatus').onclick = async () => { try { const r = await api('/api/mission/add', { input: 'status' }); showToast('Status check queued'); refresh(); } catch(e){ showToast(e.message, true); } };
document.getElementById('actRestart').onclick = async () => { try { await api('/api/propose', { tier: 'C', action: 'service.restart', target: 'kristi-service', diffSummary: 'Owner mobile requested Kristi service restart' }); switchTab('approvals'); showToast('Approval ready'); refresh(); } catch(e){ showToast(e.message, true); } };
document.getElementById('actDeploy').onclick = async () => { try { await api('/api/propose', { tier: 'C', action: 'prod.activate', target: 'kmj-main-platform', diffSummary: 'Owner mobile requested guarded release check' }); switchTab('approvals'); showToast('Approval ready'); refresh(); } catch(e){ showToast(e.message, true); } };
document.getElementById('missionForm').onsubmit = async e => {
  e.preventDefault();
  const inp = document.getElementById('missionInput');
  try { await api('/api/mission/add', { input: inp.value.trim() }); inp.value = ''; showToast('Mission queued'); refresh(); } catch(err){ showToast(err.message, true); }
};

// Memory FTS5 & Standing Intents actions
document.getElementById('memSearchForm').onsubmit = async e => {
  e.preventDefault();
  const q = document.getElementById('memQuery').value.trim();
  if (!q) return;
  try {
    const r = await api('/api/memory', { query: q });
    document.getElementById('memHits').innerHTML = (r.hits || []).map(h => '<div class="row"><div><strong>' + esc(h.title) + '</strong><small class="sub">' + esc(h.body) + '</small></div></div>').join('') || '<span style="color:var(--mute)">No matching memories.</span>';
  } catch(err){ showToast(err.message, true); }
};
document.getElementById('memSaveForm').onsubmit = async e => {
  e.preventDefault();
  const title = document.getElementById('memTitle').value.trim();
  const body = document.getElementById('memBody').value.trim();
  try {
    await api('/api/memory', { title, body, kind: 'semantic' });
    document.getElementById('memTitle').value = '';
    document.getElementById('memBody').value = '';
    showToast('Memory saved');
    refresh();
  } catch(err){ showToast(err.message, true); }
};
document.getElementById('intentForm').onsubmit = async e => {
  e.preventDefault();
  const trigger = document.getElementById('intentTrigger').value.trim();
  const action = document.getElementById('intentAction').value.trim();
  try {
    await api('/api/intent/add', { trigger, action });
    document.getElementById('intentTrigger').value = '';
    document.getElementById('intentAction').value = '';
    showToast('Standing intent armed');
    refresh();
  } catch(err){ showToast(err.message, true); }
};

// Growth SEO/GEO, Marketing Studio & Kristi Email Desk actions
document.getElementById('ecoScanBtn').onclick = async () => {
  showToast('Scanning all 8 KMJ ecosystem projects...');
  try {
    await api('/api/ecosystem/scan', {});
    showToast('KMJ Ecosystem refreshed');
    refresh();
  } catch(e){ showToast(e.message, true); }
};
const otelBtn = document.getElementById('otelRefreshBtn');
if (otelBtn) otelBtn.onclick = () => { showToast('Refreshing OTel GenAI telemetry...'); refresh(); };
document.getElementById('devPlanForm').onsubmit = async e => {
  e.preventDefault();
  const repo = document.getElementById('devRepoSel').value;
  const goal = document.getElementById('devGoalInput').value.trim();
  if (!goal) return;
  try {
    const r = await api('/api/dev/plan', { repo, goal });
    document.getElementById('devGoalInput').value = '';
    showToast('Signed mission queued for ' + r.repo.id);
    refresh();
  } catch(err){ showToast(err.message, true); }
};
document.getElementById('factoryForm').onsubmit = async e => {
  e.preventDefault();
  const name = document.getElementById('facName').value.trim();
  const blueprint = document.getElementById('facBlueprint').value;
  const description = document.getElementById('facDesc').value.trim();
  try {
    const r = await api('/api/factory/propose', { name, blueprint, description });
    document.getElementById('facName').value = '';
    document.getElementById('facDesc').value = '';
    showToast('Tier-C proposal ready for ' + r.plan.repository + ' (' + r.plan.fileList.length + ' files)');
    switchTab('approvals');
    refresh();
  } catch(err){ showToast(err.message, true); }
};
document.getElementById('runGrowthAuditBtn').onclick = async () => {
  showToast('Scanning kmjtechno.com SEO & GEO...');
  try {
    const r = await api('/api/growth/audit', { url: 'https://kmjtechno.com' });
    showToast('SEO ' + r.audit.seoScore + '/100 · GEO ' + r.audit.geoScore + '/100');
    refresh();
  } catch(e){ showToast(e.message, true); }
};
document.getElementById('copyLlmsBtn').onclick = async () => {
  try {
    const r = await api('/api/growth/llms-proposal');
    if (navigator.clipboard) await navigator.clipboard.writeText(r.llmsTxt || '');
    showToast('/llms.txt plan copied to clipboard!');
  } catch(e){ showToast(e.message, true); }
};
document.getElementById('campaignForm').onsubmit = async e => {
  e.preventDefault();
  const topic = document.getElementById('cmpTopic').value.trim();
  const channel = document.getElementById('cmpChannel').value;
  showToast('Generating marketing campaign...');
  try {
    const r = await api('/api/growth/campaign', { topic, channel });
    document.getElementById('cmpTopic').value = '';
    if (r.campaign) {
      document.getElementById('mailSubj').value = r.campaign.title;
      document.getElementById('mailBody').value = r.campaign.copyText;
    }
    showToast('Campaign drafted & ready in Email Desk');
    refresh();
  } catch(err){ showToast(err.message, true); }
};
document.getElementById('mailQueueForm').onsubmit = async e => {
  e.preventDefault();
  const to = document.getElementById('mailTo').value.trim();
  const subject = document.getElementById('mailSubj').value.trim();
  const body = document.getElementById('mailBody').value.trim();
  try {
    await api('/api/mail/queue', { to, subject, body });
    document.getElementById('mailTo').value = '';
    document.getElementById('mailSubj').value = '';
    document.getElementById('mailBody').value = '';
    showToast('Email queued! 1-tap Approve in Approve tab.');
    switchTab('approvals');
    refresh();
  } catch(err){ showToast(err.message, true); }
};

// Hinglish Voice Intelligence: Smart Indian Voice Picker, Clean Chunked TTS & Live Interim STT
const micBtn = document.getElementById('micBtn');
const kvLangSel = document.getElementById('kvLangSel');
if (!localStorage.getItem('kristi_voice_v2_in_fem')) {
  localStorage.setItem('kristi_voice_lang', 'hi-IN');
  localStorage.setItem('kristi_voice_v2_in_fem', '1');
}
let VOICE_LANG = localStorage.getItem('kristi_voice_lang') || 'hi-IN';
if (kvLangSel) {
  kvLangSel.value = VOICE_LANG;
  kvLangSel.onchange = () => {
    VOICE_LANG = kvLangSel.value || 'hi-IN';
    localStorage.setItem('kristi_voice_lang', VOICE_LANG);
    showToast('Voice language: ' + (VOICE_LANG === 'hi-IN' ? 'Hindi / Hinglish (India Best)' : 'India English'));
  };
}

let CACHED_VOICES = [];
function loadTtsVoices() {
  if (!('speechSynthesis' in window)) return [];
  const v = window.speechSynthesis.getVoices() || [];
  if (v.length) CACHED_VOICES = v;
  return CACHED_VOICES;
}
if ('speechSynthesis' in window) {
  loadTtsVoices();
  window.speechSynthesis.onvoiceschanged = loadTtsVoices;
}

function cleanSpeechText(raw, targetLang = 'hi-IN') {
  let s = String(raw || '');
  const isHi = targetLang === 'hi-IN';
  s = s.replace(/https?:\\/\\/([a-z0-9.-]+)(?:\\/[^\\s)]*)?/gi, (_, h) => h.replace(/\\./g, isHi ? ' डॉट ' : ' dot '));
  s = s.replace(/\\x60\\x60\\x60[\\s\\S]*?\\x60\\x60\\x60/g, ' code snippet ').replace(/\\x60([^\\x60]+)\\x60/g, '$1');
  s = s.replace(/\\b[a-f0-9]{12,40}\\b/gi, '');
  s = s.replace(/[•*#_~>|[\\]{}]/g, ' ').replace(/[·→←✅❌🚀⚡🛡️🧠💬]/g, ', ');
  if (isHi) {
    s = s.replace(/\\bkmj\\s*[-_]?\\s*techno\\b/gi, 'के एम जे टेक्नो')
         .replace(/\\bkmj\\s*[-_]?\\s*elite\\b/gi, 'के एम जे एलीट')
         .replace(/\\bkmj(?=[-_\\s]|$)/gi, 'के एम जे')
         .replace(/\\bkristi\\b/gi, 'क्रिस्टी')
         .replace(/\\bcode\\s*[-_]?\\s*bridge\\b/gi, 'कोड ब्रिज')
         .replace(/\\bomni\\s*[-_]?\\s*desk\\b/gi, 'ओमनी डेस्क')
         .replace(/\\bcine\\s*[-_]?\\s*core\\b/gi, 'सिने कोर')
         .replace(/\\bcloud\\s*[-_]?\\s*os\\b/gi, 'क्लाउड ओ एस')
         .replace(/\\bmodel\\s*[-_]?\\s*fabric\\b/gi, 'मॉडल फैब्रिक')
         .replace(/\\bSEO\\b/g, 'एस ई ओ').replace(/\\bGEO\\b/g, 'जी ई ओ')
         .replace(/\\bSSL\\b/g, 'एस एस एल').replace(/\\bCPU\\b/g, 'सी पी यू')
         .replace(/\\bRAM\\b/g, 'रैम').replace(/\\bAPI\\b/g, 'ए पी आई')
         .replace(/\\bVPS\\b/g, 'वी पी एस').replace(/\\bPWA\\b/g, 'पी डब्ल्यू ए')
         .replace(/\\bCI\\b/g, 'सी आई').replace(/\\bPR\\b/g, 'पी आर')
         .replace(/\\bAI\\b/g, 'ए आई').replace(/\\bdot\\s+com\\b/gi, 'डॉट कॉम')
         .replace(/\\b(\\d+)\\s*ms\\b/gi, '$1 मिलीसेकंड').replace(/(\\d+)\\s*%/g, '$1 प्रतिशत')
         .replace(/\\b(\\d+)\\s*\\/\\s*100\\b/g, '$1 में से 100');
  } else {
    s = s.replace(/\\bkmj\\s*[-_]?\\s*techno\\b/gi, 'K M J Techno')
         .replace(/\\bkmj\\s*[-_]?\\s*elite\\b/gi, 'K M J Elite')
         .replace(/\\bkmj(?=[-_\\s]|$)/gi, 'K M J')
         .replace(/\\bcode\\s*[-_]?\\s*bridge\\b/gi, 'Code Bridge')
         .replace(/\\bomni\\s*[-_]?\\s*desk\\b/gi, 'Omni Desk')
         .replace(/\\bcine\\s*[-_]?\\s*core\\b/gi, 'Cine Core')
         .replace(/\\bcloud\\s*[-_]?\\s*os\\b/gi, 'Cloud O S')
         .replace(/\\bmodel\\s*[-_]?\\s*fabric\\b/gi, 'Model Fabric')
         .replace(/\\bSEO\\b/g, 'S E O').replace(/\\bGEO\\b/g, 'G E O')
         .replace(/\\bSSL\\b/g, 'S S L').replace(/\\bCPU\\b/g, 'C P U').replace(/\\bAPI\\b/g, 'A P I')
         .replace(/\\bVPS\\b/g, 'V P S').replace(/\\bCI\\b/g, 'C I').replace(/\\bPR\\b/g, 'P R')
         .replace(/\\b(\\d+)\\s*ms\\b/gi, '$1 milliseconds').replace(/(\\d+)\\s*%/g, '$1 percent')
         .replace(/\\b(\\d+)\\s*\\/\\s*100\\b/g, '$1 out of 100');
  }
  s = s.replace(/([a-zA-Z0-9])[-_]+([a-zA-Z0-9])/g, '$1 $2');
  const sents = s.split(/(?<=[.!?।])\\s+|\\n+/).map(p => p.replace(/\\s+/g, ' ').replace(/^[,;:\\s-]+|[,;:\\s-]+$/g, '').trim()).filter(Boolean);
  const chunks = [];
  let total = 0;
  for (const sent of sents) {
    if (total >= 420) break;
    let piece = sent;
    if (piece.length > (420 - total)) {
      const cut = piece.slice(0, 420 - total);
      const sp = cut.lastIndexOf(' ');
      piece = (sp > 20 ? cut.slice(0, sp) : cut).trim();
    }
    while (piece.length > 160) {
      const sub = piece.slice(0, 160);
      const brk = Math.max(sub.lastIndexOf(', '), sub.lastIndexOf(' '));
      const head = (brk > 40 ? piece.slice(0, brk) : sub).trim();
      if (head) chunks.push(head);
      piece = piece.slice(head.length).replace(/^[\\s,]+/, '').trim();
    }
    if (piece) chunks.push(piece);
    total += sent.length + 1;
  }
  return chunks;
}

function pickBestIndianVoice(text) {
  const voices = loadTtsVoices();
  const dev = (String(text || '').match(/[\\u0900-\\u097F]/g) || []).length;
  const lat = (String(text || '').match(/[A-Za-z]/g) || []).length;
  const targetLang = (dev >= 3 || VOICE_LANG === 'hi-IN' || dev > lat) ? 'hi-IN' : 'en-IN';
  const norm = v => (v.lang || '').toLowerCase().replace('_', '-');
  const maleRe = /\\b(male|man|boy|ravi|prabhat|hemant|madhur|rishi|arjun|kabir|rohan|rehaan|dev|aaditya|amit|raj|david|mark|george|daniel|alex|fred|aaron)\\b|-x-(hid|hie|end|ene)-/i;
  const femRe = /\\b(swara|neerja|heera|kalpana|lekha|veena|aditi|kajal|raveena|isha|sangeeta|kavya|ananya|meera|priya|aashi|female|woman)\\b|-x-(hia|hic|hif|ena|enc)-|google\\s*(हिन्दी|hindi|english\\s*\\(india\\))/i;
  const qualRe = /natural|neural|online|google|microsoft/i;
  const exact = voices.filter(v => norm(v) === targetLang.toLowerCase());
  const anyIndian = voices.filter(v => norm(v) === 'en-in' || norm(v) === 'hi-in');
  const fam = voices.filter(v => norm(v).startsWith(targetLang.slice(0, 2)));
  const pickFrom = pool =>
    pool.find(v => !maleRe.test(v.name) && femRe.test(v.name) && qualRe.test(v.name))
    || pool.find(v => !maleRe.test(v.name) && femRe.test(v.name))
    || pool.find(v => !maleRe.test(v.name) && qualRe.test(v.name))
    || pool.find(v => !maleRe.test(v.name))
    || null;
  const pick = pickFrom(exact)
    || pickFrom(anyIndian)
    || pickFrom(fam)
    || voices.find(v => !maleRe.test(v.name) && /female|woman|zira|samantha|aria|jenny|ava|emma/i.test(v.name))
    || exact[0]
    || anyIndian[0]
    || null;
  const resolvedLang = pick?.lang ? (norm(pick) === 'hi-in' ? 'hi-IN' : (norm(pick) === 'en-in' ? 'en-IN' : targetLang)) : targetLang;
  return { voice: pick, lang: resolvedLang };
}

let VOICE_ENGINE = localStorage.getItem('kristi_voice_engine') || 'neural';
let VOICE_PERSONA = localStorage.getItem('kristi_voice_persona') || 'swara';
let VOICE_SPEED = Number(localStorage.getItem('kristi_voice_speed')) || 1.0;
let VOICE_HANDSFREE = localStorage.getItem('kristi_voice_handsfree') !== '0';
let VOICE_BARGEIN = localStorage.getItem('kristi_voice_bargein') === '1';
let VOICE_CAP = { neuralTts: true, neuralStt: false, sttProvider: 'browser-fallback', ttsProvider: 'edge-neural' };
let ACTIVE_AUDIO = null;
let ACTIVE_AUDIO_URL = null;
let SHARED_AUDIO = null;
let AUDIO_UNLOCKED = false;
let TTS_GEN = 0;
let TTS_ABORTS = [];
let ACTIVE_VAD_STOP = null;
let LAST_SPOKEN_REPLY = '';
let LAST_DISPLAY_REPLY = '';
const SILENT_WAV_URI = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function getSharedAudio() {
  if (!SHARED_AUDIO && typeof Audio !== 'undefined') {
    SHARED_AUDIO = new Audio();
    SHARED_AUDIO.playsInline = true;
    SHARED_AUDIO.preload = 'auto';
  }
  return SHARED_AUDIO;
}

function unlockMobileAudio() {
  if (AUDIO_UNLOCKED) return;
  try {
    const a = getSharedAudio();
    if (!a) return;
    a.muted = true;
    a.src = SILENT_WAV_URI;
    const p = a.play();
    if (p && typeof p.then === 'function') {
      p.then(() => { a.pause(); a.muted = false; AUDIO_UNLOCKED = true; }).catch(() => { a.muted = false; });
    } else {
      a.muted = false;
      AUDIO_UNLOCKED = true;
    }
  } catch {}
}

function splitNeuralTtsChunks(raw) {
  const s = String(raw || '').replace(/\\s+/g, ' ').trim();
  if (!s) return [];
  if (s.length <= 155) return [s];
  const parts = s.split(/(?<=[.!?।])\\s+/).map(p => p.trim()).filter(Boolean);
  const chunks = [];
  let cur = '';
  for (const p of parts) {
    if (cur && (cur.length + p.length + 1) > 155) {
      chunks.push(cur);
      cur = p;
    } else {
      cur = cur ? (cur + ' ' + p) : p;
    }
    if (chunks.length >= 3) break;
  }
  if (cur && chunks.length < 4) chunks.push(cur.slice(0, 180));
  return chunks.length ? chunks : [s.slice(0, 180)];
}

function matchLocalVoiceShortcut(spoken) {
  const norm = String(spoken || '').toLowerCase().replace(/[^a-z\\u0900-\\u097f\\s]/g, ' ').replace(/\\s+/g, ' ').trim();
  if (!norm) return null;
  if (/^(stop|chup|chup raho|ruko|band karo|quiet|shant|bas karo|चुप|चुप रहो|रुको|बंद करो)$/.test(norm)) {
    return { action: 'stop' };
  }
  if (/^(repeat|dobara bolo|dobara|phir se bolo|fir se bolo|ek baar aur|say again|दोबारा बोलो|फिर से बोलो)$/.test(norm)) {
    return { action: 'repeat' };
  }
  return null;
}

function setOrbLevel(level) {
  const core = document.getElementById('kvOrbCore');
  if (!core) return;
  if (!level || level <= 0.02) {
    core.style.transform = '';
    core.style.boxShadow = '';
    return;
  }
  const scale = (1.05 + Math.min(1, level) * 0.24).toFixed(3);
  const glow = Math.round(52 + Math.min(1, level) * 44);
  core.style.transform = 'scale(' + scale + ')';
  core.style.boxShadow = '0 0 ' + glow + 'px rgba(225,50,66,.95),inset 0 2px 14px rgba(255,255,255,.45)';
}

function syncVoiceStudioUi() {
  const eng = document.getElementById('vsEngineSel'); if (eng) eng.value = VOICE_ENGINE;
  const per = document.getElementById('vsPersonaSel'); if (per) per.value = VOICE_PERSONA;
  const kper = document.getElementById('kvPersonaSel'); if (kper) kper.value = VOICE_PERSONA;
  const spd = document.getElementById('vsSpeedRange'); if (spd) spd.value = VOICE_SPEED.toFixed(2);
  const spv = document.getElementById('vsSpeedVal'); if (spv) spv.textContent = VOICE_SPEED.toFixed(2) + 'x';
  const asb = document.getElementById('vsAutoSpeakBtn'); if (asb) { asb.textContent = 'Auto-Speak: ' + (VOICE_OUT ? 'ON' : 'OFF'); asb.className = VOICE_OUT ? 'btn-ok' : 'btn-no'; }
  const hfb = document.getElementById('vsHandsFreeBtn'); if (hfb) { hfb.textContent = 'Hands-Free: ' + (VOICE_HANDSFREE ? 'ON' : 'OFF'); hfb.className = VOICE_HANDSFREE ? 'btn-ok' : 'btn-no'; }
  const bib = document.getElementById('vsBargeInBtn'); if (bib) { bib.textContent = 'Barge-In: ' + (VOICE_BARGEIN ? 'ON' : 'OFF'); bib.className = VOICE_BARGEIN ? 'btn-ok' : 'btn-no'; }
  const neuralReady = Boolean(VOICE_CAP.neuralStt && Date.now() >= (typeof NEURAL_STT_COOL_UNTIL === 'number' ? NEURAL_STT_COOL_UNTIL : 0));
  const badge = document.getElementById('voiceCapBadge');
  if (badge) badge.textContent = (VOICE_ENGINE === 'neural' ? 'Neural ' + VOICE_PERSONA : 'Device TTS') + ' · ' + (neuralReady ? 'Whisper STT' : 'Smart Mic');
  const sub = document.getElementById('kvSub');
  if (sub) sub.textContent = (VOICE_ENGINE === 'neural' ? 'Neural ' + VOICE_PERSONA + ' Voice' : 'Device Indian Voice') + ' · ' + (neuralReady ? 'Whisper Neural Hearing' : 'Smart Mic') + (VOICE_BARGEIN ? ' · Barge-In' : '');
}
syncVoiceStudioUi();

async function loadVoiceConfig() {
  try {
    const cfg = await api('/api/voice/config');
    if (cfg) { VOICE_CAP = cfg; syncVoiceStudioUi(); }
  } catch {}
}

document.getElementById('vsEngineSel')?.addEventListener('change', e => { VOICE_ENGINE = e.target.value; localStorage.setItem('kristi_voice_engine', VOICE_ENGINE); syncVoiceStudioUi(); showToast('Voice engine: ' + VOICE_ENGINE); });
document.getElementById('vsPersonaSel')?.addEventListener('change', e => { VOICE_PERSONA = e.target.value; localStorage.setItem('kristi_voice_persona', VOICE_PERSONA); syncVoiceStudioUi(); showToast('Voice persona: ' + VOICE_PERSONA); });
document.getElementById('kvPersonaSel')?.addEventListener('change', e => { VOICE_PERSONA = e.target.value; localStorage.setItem('kristi_voice_persona', VOICE_PERSONA); syncVoiceStudioUi(); });
document.getElementById('vsSpeedRange')?.addEventListener('input', e => { VOICE_SPEED = Number(e.target.value) || 1.0; localStorage.setItem('kristi_voice_speed', String(VOICE_SPEED)); syncVoiceStudioUi(); });
document.getElementById('vsAutoSpeakBtn')?.addEventListener('click', () => { VOICE_OUT = !VOICE_OUT; localStorage.setItem('kristi_tts', VOICE_OUT ? '1' : '0'); syncTtsBtn(); syncVoiceStudioUi(); });
document.getElementById('vsHandsFreeBtn')?.addEventListener('click', () => { VOICE_HANDSFREE = !VOICE_HANDSFREE; localStorage.setItem('kristi_voice_handsfree', VOICE_HANDSFREE ? '1' : '0'); syncVoiceStudioUi(); });
document.getElementById('vsBargeInBtn')?.addEventListener('click', () => { VOICE_BARGEIN = !VOICE_BARGEIN; localStorage.setItem('kristi_voice_bargein', VOICE_BARGEIN ? '1' : '0'); syncVoiceStudioUi(); });
document.getElementById('vsTestVoiceBtn')?.addEventListener('click', () => {
  unlockMobileAudio();
  const sample = VOICE_PERSONA === 'neerja' || VOICE_PERSONA === 'neerja_expressive'
    ? 'Namaste! I am Kristi, your KMJ TECHNO neural voice assistant. All systems are healthy.'
    : 'नमस्ते! मैं क्रिस्टी हूँ, के एम जे टेक्नो की न्यूरल ए आई असिस्टेंट। सब सिस्टम बिल्कुल ठीक चल रहे हैं।';
  speakClean(sample);
});

function stopAllSpeech() {
  if (typeof stopBargeInMonitor === 'function') stopBargeInMonitor();
  TTS_GEN++;
  for (const c of TTS_ABORTS) { try { c.abort(); } catch {} }
  TTS_ABORTS = [];
  if (ACTIVE_AUDIO) {
    try { ACTIVE_AUDIO.onended = null; ACTIVE_AUDIO.onerror = null; ACTIVE_AUDIO.pause(); } catch {}
    ACTIVE_AUDIO = null;
  }
  if (ACTIVE_AUDIO_URL) {
    try { URL.revokeObjectURL(ACTIVE_AUDIO_URL); } catch {}
    ACTIVE_AUDIO_URL = null;
  }
  try { window.speechSynthesis?.cancel(); } catch {}
}

function speakBrowserFallback(text, onDone) {
  if (!('speechSynthesis' in window)) { if (onDone) onDone(); return; }
  window.speechSynthesis.cancel();
  const { voice, lang } = pickBestIndianVoice(text);
  const chunks = cleanSpeechText(text, lang);
  if (!chunks.length) { if (onDone) onDone(); return; }
  let idx = 0;
  const next = () => {
    if (idx >= chunks.length) { if (onDone) onDone(); return; }
    const u = new SpeechSynthesisUtterance(chunks[idx++]);
    u.lang = lang;
    if (voice) u.voice = voice;
    u.rate = Math.max(0.85, Math.min(1.25, VOICE_SPEED * 0.96));
    u.pitch = 1.04;
    u.onend = next;
    u.onerror = () => { if (onDone) onDone(true); };
    window.speechSynthesis.speak(u);
  };
  next();
}

async function fetchNeuralTtsBlob(chunkText, gen) {
  const ctrl = new AbortController();
  TTS_ABORTS.push(ctrl);
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch('/api/voice/tts', {
      method: 'POST',
      credentials: 'same-origin',
      headers: hdrs(),
      body: JSON.stringify({ text: chunkText, persona: VOICE_PERSONA, lang: VOICE_LANG, rate: VOICE_SPEED }),
      signal: ctrl.signal,
    });
    if (gen !== TTS_GEN || ctrl.signal.aborted) return null;
    if (!res.ok || !(res.headers.get('content-type') || '').includes('audio/')) return null;
    const blob = await res.blob();
    if (gen !== TTS_GEN || ctrl.signal.aborted) return null;
    return blob;
  } finally {
    clearTimeout(timer);
  }
}

function playAudioBlob(blob, gen) {
  return new Promise((resolve, reject) => {
    if (gen !== TTS_GEN) { resolve(false); return; }
    const url = URL.createObjectURL(blob);
    if (ACTIVE_AUDIO_URL) { try { URL.revokeObjectURL(ACTIVE_AUDIO_URL); } catch {} }
    ACTIVE_AUDIO_URL = url;
    const audio = getSharedAudio() || new Audio();
    ACTIVE_AUDIO = audio;
    audio.muted = false;
    audio.src = url;
    audio.onended = () => {
      if (ACTIVE_AUDIO_URL === url) { try { URL.revokeObjectURL(url); } catch {} ACTIVE_AUDIO_URL = null; }
      if (ACTIVE_AUDIO === audio) ACTIVE_AUDIO = null;
      resolve(true);
    };
    audio.onerror = () => {
      if (ACTIVE_AUDIO_URL === url) { try { URL.revokeObjectURL(url); } catch {} ACTIVE_AUDIO_URL = null; }
      if (ACTIVE_AUDIO === audio) ACTIVE_AUDIO = null;
      reject(new Error('AUDIO_PLAY_ERROR'));
    };
    const p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.catch(err => reject(err));
    }
  });
}

async function speakClean(text, onDone) {
  stopAllSpeech();
  const raw = String(text || '').trim();
  if (!raw) { if (onDone) onDone(); return; }
  const gen = TTS_GEN;
  if (VOICE_ENGINE === 'neural' && (AUTH_OK || ACCESS)) {
    const chunks = splitNeuralTtsChunks(raw);
    try {
      let nextPromise = fetchNeuralTtsBlob(chunks[0], gen);
      let playedAny = false;
      for (let i = 0; i < chunks.length; i++) {
        if (gen !== TTS_GEN) return;
        const blob = await nextPromise;
        if (gen !== TTS_GEN) return;
        if (!blob) {
          if (i === 0) break;
          continue;
        }
        nextPromise = (i + 1 < chunks.length) ? fetchNeuralTtsBlob(chunks[i + 1], gen).catch(() => null) : null;
        await playAudioBlob(blob, gen);
        playedAny = true;
      }
      if (gen === TTS_GEN) {
        if (playedAny) {
          if (onDone) onDone();
          return;
        }
      } else {
        return;
      }
    } catch (err) {
      if (gen !== TTS_GEN || err?.name === 'AbortError') return;
    }
  }
  if (gen === TTS_GEN) speakBrowserFallback(raw, onDone);
}

function stopVadRecorder() {
  setOrbLevel(0);
  if (ACTIVE_VAD_STOP) {
    const fn = ACTIVE_VAD_STOP;
    ACTIVE_VAD_STOP = null;
    try { fn(); } catch {}
  }
}

async function startVadRecorder(onBlob, onStatus, onError, onLevel) {
  stopVadRecorder();
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    if (onError) onError('NO_MEDIA_RECORDER');
    return false;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');
    const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const chunks = [];
    let stopped = false;
    let spoke = false;
    let silenceStart = 0;
    let noiseSum = 0;
    let noiseCount = 0;
    const startedAt = Date.now();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = AudioCtx ? new AudioCtx() : null;
    const analyser = ctx ? ctx.createAnalyser() : null;
    if (ctx && analyser) {
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
    }
    const dataArr = analyser ? new Float32Array(analyser.fftSize) : null;
    let rafId = 0;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (onLevel) onLevel(0);
      try { stream.getTracks().forEach(t => t.stop()); } catch {}
      try { ctx?.close(); } catch {}
    };

    const finish = (sendAudio) => {
      if (stopped) return;
      stopped = true;
      ACTIVE_VAD_STOP = null;
      if (recorder.state !== 'inactive') {
        recorder.onstop = () => {
          cleanup();
          if (sendAudio && chunks.length) onBlob(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
        };
        try { recorder.stop(); } catch { cleanup(); }
      } else {
        cleanup();
      }
    };

    ACTIVE_VAD_STOP = () => finish(false);
    recorder.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
    recorder.start(250);
    if (onStatus) onStatus('LISTENING (NEURAL MIC)... BOLIYE');

    const tick = () => {
      if (stopped) return;
      const now = Date.now();
      if (now - startedAt > 14000) { finish(spoke); return; }
      if (analyser && dataArr) {
        analyser.getFloatTimeDomainData(dataArr);
        let sum = 0;
        for (let i = 0; i < dataArr.length; i++) sum += dataArr[i] * dataArr[i];
        const rms = Math.sqrt(sum / dataArr.length);
        if (onLevel) onLevel(Math.min(1, rms / 0.12));
        if (now - startedAt < 350) {
          noiseSum += rms;
          noiseCount++;
        } else {
          const floor = noiseCount ? (noiseSum / noiseCount) : 0.005;
          const thresh = Math.max(0.011, Math.min(0.030, floor * 2.3));
          if (rms > thresh) {
            if (!spoke && onStatus) onStatus('HEARING YOU...');
            spoke = true;
            silenceStart = 0;
          } else if (spoke) {
            if (!silenceStart) silenceStart = now;
            else if (now - silenceStart > 1200) { finish(true); return; }
          } else if (now - startedAt > 8500) {
            finish(false);
            if (onError) onError('NO_SPEECH');
            return;
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return true;
  } catch (err) {
    if (onError) onError(err?.message || 'MIC_DENIED');
    return false;
  }
}

function pickBestWebTranscript(result) {
  const kmjRe = /\\b(kristi|kmj|kmjtechno|codebridge|omnidesk|cinecore|server|status|briefing|ecosystem|seo|dev|fleet|project|yaad|approvals|email|ssl)\\b/i;
  let best = '';
  let bestScore = -1;
  for (let i = 0; i < (result?.length || 0); i++) {
    const t = String(result[i]?.transcript || '').trim();
    if (!t) continue;
    const conf = result[i]?.confidence > 0 ? result[i].confidence : 0.7;
    const score = conf + (kmjRe.test(t) ? 0.2 : 0);
    if (score > bestScore) { bestScore = score; best = t; }
  }
  return best;
}

let NEURAL_STT_COOL_UNTIL = 0;
function canUseNeuralStt() {
  return Boolean(VOICE_CAP.neuralStt && (AUTH_OK || ACCESS) && Date.now() >= NEURAL_STT_COOL_UNTIL);
}
function coolDownNeuralStt() {
  NEURAL_STT_COOL_UNTIL = Date.now() + 180000;
  syncVoiceStudioUi();
}

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SpeechRec && !navigator.mediaDevices?.getUserMedia) { micBtn.style.display = 'none'; }
else {
  const rec = SpeechRec ? new SpeechRec() : null;
  let recLastInterim = '';
  let recGotFinal = false;
  if (rec) {
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.onstart = () => { recLastInterim = ''; recGotFinal = false; micBtn.classList.add('rec'); };
    rec.onend = () => {
      micBtn.classList.remove('rec');
      if (!recGotFinal && recLastInterim.trim().length >= 2) {
        const recovered = recLastInterim.trim();
        recLastInterim = '';
        sendChat(recovered, true);
        document.getElementById('msgInput').value = '';
      }
    };
    rec.onresult = e => {
      const res = e.results?.[e.results.length - 1];
      const t = pickBestWebTranscript(res);
      if (t) { recLastInterim = t; document.getElementById('msgInput').value = t; }
      if (res?.isFinal && t) { recGotFinal = true; recLastInterim = ''; sendChat(t, true); document.getElementById('msgInput').value = ''; }
    };
  }
  const startChatBrowserMic = () => {
    if (rec) { try { rec.lang = VOICE_LANG; rec.start(); return true; } catch {} }
    return false;
  };
  micBtn.onclick = async () => {
    unlockMobileAudio();
    stopAllSpeech();
    if (startChatBrowserMic()) return;
    if (canUseNeuralStt()) {
      micBtn.classList.add('rec');
      const ok = await startVadRecorder(async blob => {
        micBtn.classList.remove('rec');
        try {
          const sttHdrs = ACCESS ? { 'Authorization': 'Bearer ' + ACCESS, 'Content-Type': blob.type || 'audio/webm' } : { 'Content-Type': blob.type || 'audio/webm' };
          const res = await fetch('/api/voice/stt?lang=' + encodeURIComponent(VOICE_LANG), {
            method: 'POST',
            credentials: 'same-origin',
            headers: sttHdrs,
            body: blob,
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.text) { sendChat(data.text, true); return; }
          if (res.status === 503 || data.fallback) coolDownNeuralStt();
        } catch {
          coolDownNeuralStt();
        }
        showToast('Mic retry karein', true);
      }, null, () => {
        micBtn.classList.remove('rec');
        showToast('Mic permission check karein', true);
      });
      if (ok) return;
      micBtn.classList.remove('rec');
    }
    showToast('Mic available nahi hai', true);
  };
}

document.getElementById('briefMeBtn').onclick = async () => {
  unlockMobileAudio();
  showToast('Fetching live briefing...');
  try {
    const b = await api('/api/briefing');
    addMsg(b.summary, '');
    LAST_SPOKEN_REPLY = b.spokenReply || b.summary;
    LAST_DISPLAY_REPLY = b.summary;
    speakClean(LAST_SPOKEN_REPLY);
    refresh();
  } catch (e) { if (e.message !== 'AUTH') showToast(e.message, true); }
};

const kvModal = document.getElementById('kristiVoiceModal');
const kvStatus = document.getElementById('kvStatus');
const kvText = document.getElementById('kvText');
let kvActive = false;
let kvRec = null;

function setKvState(mode, label, text) {
  kvModal.classList.remove('listening', 'thinking', 'speaking');
  if (mode) kvModal.classList.add(mode);
  if (mode !== 'listening') setOrbLevel(0);
  if (label) kvStatus.textContent = label;
  if (text !== undefined) kvText.textContent = text;
}

async function handleVoiceUtterance(spoken) {
  if (!spoken || !kvActive) return;
  const shortcut = matchLocalVoiceShortcut(spoken);
  if (shortcut) {
    if (shortcut.action === 'stop') {
      stopAllSpeech();
      setKvState('', 'PAUSED — TAP ORB TO SPEAK', 'Theek hai, main ruk gayi. Jab bolna ho orb par tap karein.');
      return;
    }
    if (shortcut.action === 'repeat') {
      if (LAST_SPOKEN_REPLY) {
        kvSpeakAndLoop(LAST_SPOKEN_REPLY, LAST_DISPLAY_REPLY || LAST_SPOKEN_REPLY);
      } else {
        setKvState('', 'TAP ORB TO SPEAK', 'Abhi tak koi pichla jawab nahi hai.');
      }
      return;
    }
  }
  setKvState('thinking', 'KRISTI AI THINKING...', '"' + spoken + '"');
  const recentHistory = loadHistory().slice(-4).map(m => ({ role: m.cls === 'me' ? 'owner' : 'assistant', text: m.text }));
  addMsg(spoken, 'me');
  try {
    const r = await api('/api/chat', { text: spoken, history: recentHistory, fromVoice: true });
    const out = r.reply || r.text || r.message || 'Done.';
    const toSpeak = r.spokenReply || out;
    LAST_SPOKEN_REPLY = toSpeak;
    LAST_DISPLAY_REPLY = out;
    addMsg(out, '');
    refresh();
    kvSpeakAndLoop(toSpeak, out);
  } catch (err) {
    setKvState('', 'ERROR', err.message);
  }
}

let ACTIVE_BARGE_STOP = null;
function stopBargeInMonitor() {
  if (ACTIVE_BARGE_STOP) {
    const fn = ACTIVE_BARGE_STOP;
    ACTIVE_BARGE_STOP = null;
    try { fn(); } catch {}
  }
}

async function startBargeInMonitor(onInterrupt) {
  stopBargeInMonitor();
  if (!VOICE_BARGEIN || !navigator.mediaDevices?.getUserMedia) return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    const ctx = new AudioCtx();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let stopped = false;
    let hotFrames = 0;
    let rafId = 0;
    const startedAt = Date.now();
    const cleanup = () => {
      if (stopped) return;
      stopped = true;
      if (rafId) cancelAnimationFrame(rafId);
      try { stream.getTracks().forEach(t => t.stop()); } catch {}
      try { ctx.close(); } catch {}
    };
    ACTIVE_BARGE_STOP = cleanup;
    const tick = () => {
      if (stopped) return;
      if (Date.now() - startedAt > 600) {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        if (rms > 0.068) {
          hotFrames++;
          if (hotFrames >= 5) {
            stopBargeInMonitor();
            if (onInterrupt) onInterrupt();
            return;
          }
        } else {
          hotFrames = 0;
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  } catch {}
}

function kvSpeakAndLoop(spokenText, displayText) {
  if (!kvActive) return;
  setKvState('speaking', 'KRISTI AI SPEAKING...', displayText || spokenText);
  if (VOICE_BARGEIN) {
    startBargeInMonitor(() => {
      if (!kvActive) return;
      stopAllSpeech();
      startKvListen();
    });
  }
  speakClean(spokenText, err => {
    stopBargeInMonitor();
    if (!kvActive) return;
    if (err || !VOICE_HANDSFREE) { setKvState('', 'TAP ORB TO SPEAK'); return; }
    setTimeout(() => { if (kvActive && !ACTIVE_AUDIO && !window.speechSynthesis?.speaking) startKvListen(); }, 450);
  });
}

function startBrowserKvListen(customStatus) {
  if (!kvActive) return;
  if (!SpeechRec) {
    setKvState('', 'VOICE MIC NOT SUPPORTED', 'Is browser mein mic API available nahi hai. Chrome Android use karein.');
    return;
  }
  try {
    if (kvRec) { try { kvRec.abort(); } catch {} }
    let lastInterim = '';
    let gotFinal = false;
    kvRec = new SpeechRec();
    kvRec.lang = VOICE_LANG;
    kvRec.interimResults = true;
    kvRec.maxAlternatives = 3;
    kvRec.onstart = () => {
      lastInterim = '';
      gotFinal = false;
      setKvState('listening', customStatus || ('LISTENING (' + VOICE_LANG + ')... BOLIYE'));
    };
    kvRec.onerror = ev => {
      if (!kvActive) return;
      const code = ev?.error || '';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setKvState('', 'MIC PERMISSION BLOCKED', 'Chrome site settings mein Microphone allow karein.');
      } else if (code === 'no-speech') {
        setKvState('', 'KUCH SUNAI NAHI DIYA — THODA PAAS BOLIYE YA TAP ORB');
      } else if (code !== 'aborted') {
        setKvState('', 'TAP ORB TO SPEAK');
      }
    };
    kvRec.onresult = async e => {
      const res = e.results?.[e.results.length - 1];
      const spoken = pickBestWebTranscript(res);
      if (!spoken || !kvActive) return;
      lastInterim = spoken;
      if (!res?.isFinal) {
        setKvState('listening', 'HEARING...', '"' + spoken + '"');
        return;
      }
      gotFinal = true;
      lastInterim = '';
      await handleVoiceUtterance(spoken);
    };
    kvRec.onend = () => {
      if (!kvActive || gotFinal) return;
      if (lastInterim.trim().length >= 2) {
        const recovered = lastInterim.trim();
        lastInterim = '';
        gotFinal = true;
        handleVoiceUtterance(recovered);
      }
    };
    kvRec.start();
  } catch {
    setKvState('', 'TAP ORB TO SPEAK');
  }
}

async function startKvListen() {
  if (!kvActive) return;
  stopAllSpeech();
  stopVadRecorder();
  if (kvRec) { try { kvRec.abort(); } catch {} }

  if (SpeechRec) {
    startBrowserKvListen();
    return;
  }

  if (canUseNeuralStt()) {
    const ok = await startVadRecorder(
      async blob => {
        if (!kvActive) return;
        setKvState('thinking', 'TRANSCRIBING (NEURAL WHISPER)...');
        try {
          const sttHdrs = ACCESS ? { 'Authorization': 'Bearer ' + ACCESS, 'Content-Type': blob.type || 'audio/webm' } : { 'Content-Type': blob.type || 'audio/webm' };
          const res = await fetch('/api/voice/stt?lang=' + encodeURIComponent(VOICE_LANG), {
            method: 'POST',
            credentials: 'same-origin',
            headers: sttHdrs,
            body: blob,
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.text) {
            await handleVoiceUtterance(data.text);
            return;
          }
          if (res.status === 503 || data.fallback) coolDownNeuralStt();
          setKvState('', 'KUCH SUNAI NAHI DIYA — TAP ORB');
        } catch {
          coolDownNeuralStt();
          setKvState('', 'TAP ORB TO SPEAK');
        }
      },
      st => setKvState('listening', st),
      err => {
        if (!kvActive) return;
        if (err === 'NO_SPEECH') setKvState('', 'KUCH SUNAI NAHI DIYA — THODA PAAS BOLIYE YA TAP ORB');
        else setKvState('', 'TAP ORB TO SPEAK');
      },
      lvl => { if (kvActive) setOrbLevel(lvl); }
    );
    if (ok) return;
  }

  setKvState('', 'MIC SUPPORTED NAHI HAI — TYPE KAREIN');
}

function openLiveVoice() {
  unlockMobileAudio();
  kvActive = true;
  kvModal.classList.remove('hidden');
  loadVoiceConfig().finally(() => startKvListen());
}
document.getElementById('kristiVoiceBtn').onclick = openLiveVoice;
document.getElementById('composerVoiceBtn')?.addEventListener('click', openLiveVoice);
document.getElementById('kvOrbBtn').onclick = () => { unlockMobileAudio(); if (kvActive) startKvListen(); };
document.getElementById('kvListenBtn').onclick = () => { unlockMobileAudio(); if (kvActive) startKvListen(); };
document.getElementById('kvReplayBtn')?.addEventListener('click', () => {
  unlockMobileAudio();
  if (!kvActive) return;
  if (LAST_SPOKEN_REPLY) kvSpeakAndLoop(LAST_SPOKEN_REPLY, LAST_DISPLAY_REPLY || LAST_SPOKEN_REPLY);
  else showToast('Abhi koi pichla reply nahi hai');
});
document.getElementById('kvStopBtn')?.addEventListener('click', () => {
  stopAllSpeech();
  stopVadRecorder();
  try { kvRec?.abort(); } catch {}
  setKvState('', 'STOPPED — TAP ORB TO SPEAK');
});
document.getElementById('kvCloseBtn').onclick = () => {
  kvActive = false;
  stopAllSpeech();
  stopVadRecorder();
  try { kvRec?.abort(); } catch {}
  kvModal.classList.add('hidden');
};

renderChat();
refresh();
loadVoiceConfig();
setInterval(refresh, 10000);
try {
  const launchMode = new URLSearchParams(location.search).get('mode');
  if (launchMode === 'voice') {
    kvActive = true;
    kvModal.classList.remove('hidden');
    setKvState('', 'TAP ORB TO SPEAK', 'Kristi Live Voice ready! Orb par tap karein aur boliye.');
  } else if (launchMode === 'briefing' && ACCESS) {
    setTimeout(() => document.getElementById('briefMeBtn')?.click(), 600);
  }
} catch {}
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

async function readBinary(req, limit = 4 * 1024 * 1024) {
  const parts = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > limit) throw Error('AUDIO_TOO_LARGE')
    parts.push(buf)
  }
  return Buffer.concat(parts)
}

function isAllowedOrigin(origin) {
  if (!origin) return true
  const s = String(origin).trim()
  return s === 'https://kristi.kmjtechno.com' || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(s)
}

const LOCKED_GATE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="theme-color" content="#12151f">
<title>Kristi AI · Private Super Admin Only · KMJ TECHNO</title>
<style>
:root{--bg:#0d1018;--card:#151a27;--line:rgba(255,255,255,.09);--ink:#f4f6fb;--mute:#9aa4bd;--red:#e13242;--red2:#b91c2b}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at 20% 0%,rgba(225,50,66,.16),transparent 45%),var(--bg);color:var(--ink);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.gate{width:100%;max-width:420px;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:26px 22px;box-shadow:0 24px 60px rgba(0,0,0,.5);text-align:center}
.gate img{width:64px;height:64px;border-radius:16px;margin-bottom:12px;border:1px solid var(--line)}
.pill{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;padding:4px 10px;border-radius:999px;background:rgba(225,50,66,.16);color:#fca5a5;border:1px solid rgba(225,50,66,.4);margin-bottom:10px}
h1{margin:0 0 8px;font-size:21px;font-weight:800}
p{margin:0 0 18px;font-size:13.5px;line-height:1.5;color:var(--mute)}
.btn-admin{display:block;width:100%;padding:12px 16px;border-radius:12px;background:linear-gradient(145deg,var(--red),var(--red2));color:#fff;font-weight:700;font-size:14px;text-decoration:none;border:0;cursor:pointer}
details{margin-top:16px;text-align:left;border-top:1px solid var(--line);padding-top:14px}
summary{cursor:pointer;font-size:12.5px;color:var(--mute);font-weight:600;list-style:none;text-align:center}
form{display:flex;gap:8px;margin-top:12px}
input{flex:1;background:#0e121c;border:1px solid var(--line);border-radius:10px;color:var(--ink);padding:10px 12px;font-size:13.5px}
button.unlock{background:#232b40;color:#fff;border:1px solid var(--line);border-radius:10px;padding:10px 14px;font-weight:700;cursor:pointer}
#err{margin-top:10px;font-size:12px;color:#fca5a5;text-align:center;min-height:16px}
</style>
</head>
<body>
<main class="gate">
  <img src="/icon-192.png" alt="KMJ TECHNO">
  <div><span class="pill">Super Admin Restricted</span></div>
  <h1>Kristi AI Private Console</h1>
  <p>Public access is disabled. All Kristi AI controls, approvals, and ecosystem operations are restricted to KMJ TECHNO Super Admin.</p>
  <a class="btn-admin" href="https://kmjtechno.com/operator/kristi">Open Super Admin Portal</a>
  <details>
    <summary>Owner Mobile PWA Unlock</summary>
    <form id="gateForm">
      <input id="gateTok" type="password" autocomplete="current-password" placeholder="Owner Access Key" required>
      <button class="unlock" type="submit">Unlock</button>
    </form>
    <div id="err"></div>
  </details>
</main>
<script>
document.getElementById('gateForm').onsubmit = async e => {
  e.preventDefault();
  const tok = document.getElementById('gateTok').value.trim();
  const err = document.getElementById('err');
  err.textContent = '';
  try {
    const r = await fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tok }),
    });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      err.textContent = d.error === 'RATE_LIMITED' ? 'Too many attempts. Try later.' : 'Invalid Super Admin key.';
      return;
    }
    try { localStorage.setItem('kristi_token', tok); } catch {}
    location.replace('/');
  } catch {
    err.textContent = 'Connection failed.';
  }
};
</script>
</body>
</html>`

export function createKristiMobileApp({ appToken, queue, memory, gate, registry, heartbeat, currentRemote = () => null, answerFn = null, aiReady = false, hostVitals = () => null, watchdog = null, probeSite = probePublicSite, webPush = null, dream = null, protocols = null, routines = null, telemetry = null, growth = null, mailBridge = null, ecosystem = null, ciHeal = null, supreme = null, mcpBridge = null, autonomousWorker = null, projectsDir = null, modelFabricHealth = () => null, probeModelFabricHealth = null, fetchFleetOverview = null, strictAdminGate = null, voiceTtsFn = synthesizeBestTts, voiceSttFn = transcribeAudio, aiKey = process.env.MODELFABRIC_API_KEY || process.env.KRISTI_AI_KEY || process.env.KMJ_AI_KEY || '', aiEndpoint = process.env.KRISTI_AI_ENDPOINT || '', groqKey = process.env.GROQ_API_KEY || '', localWhisperUrl = process.env.LOCAL_WHISPER_URL || '' }) {
  if (!appToken || String(appToken).length < 16) throw Error('appToken >=16 chars required')
  const ciHealLoop = ciHeal || (queue?.db ? new CiSelfHealLoop(queue.db) : null)
  const workflowJournal = queue?.db ? new WorkflowJournal(queue.db) : null
  const authFails = new Map()
  const AUTH_WINDOW_MS = 5 * 60000
  const AUTH_MAX_FAILS = 10
  const SESSION_COOKIE_NAME = 'kristi_owner_session'
  const sessionCookieSig = createHmac('sha256', String(appToken)).update('kristi-owner-session-v1').digest('hex')

  const getCookieValue = (req, name) => {
    const raw = String(req.headers.cookie || '')
    for (const part of raw.split(';')) {
      const idx = part.indexOf('=')
      if (idx > 0 && part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim())
    }
    return ''
  }
  const hasValidAuth = req => {
    const bearer = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '').trim()
    if (bearer && safeEqualToken(bearer, appToken)) return true
    const xToken = String(req.headers['x-kristi-token'] ?? '').trim()
    if (xToken && safeEqualToken(xToken, appToken)) return true
    const cookieSig = getCookieValue(req, SESSION_COOKIE_NAME)
    return Boolean(cookieSig && safeEqualToken(cookieSig, sessionCookieSig))
  }
  const isPublicExternalHost = req => {
    if (strictAdminGate === true || process.env.KRISTI_STRICT_ADMIN_GATE === '1') return true
    if (strictAdminGate === false) return false
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase()
    const host = rawHost.replace(/:\d+$/, '')
    return Boolean(host && host !== '127.0.0.1' && host !== 'localhost' && host !== '[::1]')
  }

  const getClientIp = req => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim()
  const isRateLimited = ip => {
    const rec = authFails.get(ip)
    if (!rec) return false
    if (Date.now() > rec.resetAt) { authFails.delete(ip); return false }
    return rec.count >= AUTH_MAX_FAILS
  }
  const recordAuthFail = ip => {
    const now = Date.now()
    const rec = authFails.get(ip)
    if (!rec || now > rec.resetAt) {
      if (authFails.size > 200) authFails.clear()
      authFails.set(ip, { count: 1, resetAt: now + AUTH_WINDOW_MS })
    } else {
      rec.count++
    }
  }

  const sendJson = (res, status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }

  return createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=()')

    if (req.method === 'POST' && url.pathname === '/api/auth/session') {
      if (req.headers.origin && !isAllowedOrigin(req.headers.origin)) {
        sendJson(res, 403, { error: 'FORBIDDEN_ORIGIN' }); return
      }
      const clientIp = getClientIp(req)
      if (isRateLimited(clientIp)) {
        sendJson(res, 429, { error: 'RATE_LIMITED' }); return
      }
      const body = await readJson(req, 4096).catch(() => ({}))
      const tok = String(body?.token || req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim()
      if (!safeEqualToken(tok, appToken)) {
        recordAuthFail(clientIp)
        sendJson(res, 401, { error: 'UNAUTHORIZED' }); return
      }
      authFails.delete(clientIp)
      const isHttps = String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https'
      const cookie = `${SESSION_COOKIE_NAME}=${sessionCookieSig}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${isHttps ? '; Secure' : ''}`
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': cookie })
      res.end(JSON.stringify({ ok: true, superAdminPortal: 'https://kmjtechno.com/operator/kristi' }))
      return
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
      const isHttps = String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https'
      const cookie = `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${isHttps ? '; Secure' : ''}`
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': cookie })
      res.end(JSON.stringify({ ok: true }))
      return
    }

    if (req.method === 'GET' && url.pathname === '/') {
      const locked = isPublicExternalHost(req) && !hasValidAuth(req)
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store, private',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
        'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'",
      })
      res.end(locked ? LOCKED_GATE_HTML : APP_HTML); return
    }
    if (req.method === 'GET' && url.pathname === '/manifest.json') {
      res.writeHead(200, { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' })
      res.end(MANIFEST_JSON); return
    }
    if (req.method === 'GET' && url.pathname === '/sw.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' })
      res.end(SERVICE_WORKER_JS); return
    }
    if (req.method === 'GET' && url.pathname === '/icon.svg') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' })
      res.end(ICON_SVG); return
    }
    if (req.method === 'GET' && url.pathname === '/icon-192.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' })
      res.end(ICON_192); return
    }
    if (req.method === 'GET' && url.pathname === '/icon-512.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' })
      res.end(ICON_512); return
    }
    if (req.method === 'GET' && (url.pathname === '/icon.png' || url.pathname === '/apple-touch-icon.png')) {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' })
      res.end(ICON_PNG); return
    }

    if (req.method === 'GET' && url.pathname === '/api/version') {
      sendJson(res, 200, { version: APP_VERSION, ts: Date.now() })
      return
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/robots.txt') {
      const body = isPublicExternalHost(req)
        ? 'User-agent: *\nDisallow: /\n'
        : 'User-agent: *\nDisallow: /api/\nDisallow: /mcp\nDisallow: /a2a/\nAllow: /.well-known/agent-card.json\nAllow: /llms.txt\n'
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'Content-Length': Buffer.byteLength(body) })
      res.end(req.method === 'HEAD' ? undefined : body)
      return
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/llms.txt') {
      const body = buildLlmsTxtProposal() + '\n'
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'Content-Length': Buffer.byteLength(body) })
      res.end(req.method === 'HEAD' ? undefined : body)
      return
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/.well-known/agent-card.json') {
      if (!protocols) { sendJson(res, 404, { error: 'A2A_NOT_ENABLED' }); return }
      if (req.method === 'HEAD') {
        const body = JSON.stringify(protocols.agentCard())
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) })
        res.end()
        return
      }
      sendJson(res, 200, protocols.agentCard())
      return
    }

    if (url.pathname === '/mcp' || url.pathname.startsWith('/a2a/')) {
      const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '').trim()
      if (!safeEqualToken(auth, appToken)) {
        sendJson(res, 401, { error: 'UNAUTHORIZED' }); return
      }
      if (!protocols) {
        sendJson(res, 503, { error: 'PROTOCOLS_NOT_ENABLED' }); return
      }
      const jarvisDeps = { queue, gate, memory, remote: currentRemote(), hostVitals, probeSite, alerts: watchdog?.activeAlerts || [] }
      try {
        if (req.method === 'POST' && url.pathname === '/mcp') {
          if (req.headers.origin && !validateMcpOrigin(req.headers.origin).allowed) {
            sendJson(res, 403, { error: 'FORBIDDEN_ORIGIN' }); return
          }
          const body = await readJson(req, 32768)
          const hdr = validateMcpHeaders(req.headers, body?.method, body?.params?.name)
          if (!hdr.valid) {
            sendJson(res, hdr.status || 400, { error: hdr.reason }); return
          }
          const out = await protocols.handleMcpRpc(body, {
            registry,
            gate,
            executeTool: (name, args) => executeTierATool(name, args, jarvisDeps),
          })
          sendJson(res, 200, out)
          return
        }
        if (req.method === 'POST' && url.pathname === '/a2a/message:send') {
          const body = await readJson(req, 32768)
          const out = await protocols.a2aSendMessage(body, {
            executeBriefing: async text => (await tryJarvisInstantAction(text, jarvisDeps))?.reply || (await executeTierATool('briefing.full', {}, jarvisDeps)),
          })
          sendJson(res, 200, out)
          return
        }
        if (req.method === 'GET' && url.pathname === '/a2a/tasks') {
          sendJson(res, 200, { tasks: protocols.a2aListTasks() })
          return
        }
        const cancelMatch = req.method === 'POST' && url.pathname.match(/^\/a2a\/tasks\/([^/]+):cancel$/)
        if (cancelMatch) {
          const out = protocols.a2aCancelTask(decodeURIComponent(cancelMatch[1]))
          if (!out) { sendJson(res, 404, { error: 'TASK_NOT_FOUND' }); return }
          sendJson(res, 200, out)
          return
        }
        const getMatch = req.method === 'GET' && url.pathname.match(/^\/a2a\/tasks\/([^/]+)$/)
        if (getMatch) {
          const out = protocols.a2aGetTask(decodeURIComponent(getMatch[1]))
          if (!out) { sendJson(res, 404, { error: 'TASK_NOT_FOUND' }); return }
          sendJson(res, 200, out)
          return
        }
      } catch (err) {
        sendJson(res, 400, { error: err.message })
        return
      }
      res.writeHead(404); res.end('Not found'); return
    }

    if (url.pathname.startsWith('/api/')) {
      if (req.headers.origin && !isAllowedOrigin(req.headers.origin)) {
        sendJson(res, 403, { error: 'FORBIDDEN_ORIGIN' }); return
      }
      const clientIp = getClientIp(req)
      if (isRateLimited(clientIp)) {
        sendJson(res, 429, { error: 'RATE_LIMITED' }); return
      }
      if (!hasValidAuth(req)) {
        recordAuthFail(clientIp)
        sendJson(res, 401, { error: 'UNAUTHORIZED' }); return
      }
      authFails.delete(clientIp)
      try {
        if (req.method === 'GET' && url.pathname === '/api/status') {
          const pendingCount = gate ? gate.db.prepare(
            "SELECT COUNT(*) AS c FROM pending_approvals WHERE status='pending' AND expires_ms > ?"
          ).get(Date.now())?.c || 0 : 0
          const mf = typeof modelFabricHealth === 'function' ? modelFabricHealth() : null
          const rawHost = typeof hostVitals === 'function' ? hostVitals() : {}
          sendJson(res, 200, {
            ok: true,
            version: APP_VERSION,
            host: {
              load1m: rawHost?.load1m ?? rawHost?.load ?? '--',
              ramPct: rawHost?.ramPct ?? rawHost?.memPct ?? '--',
              diskPct: rawHost?.diskPct ?? '--',
              uptime: rawHost?.uptime ?? '--',
            },
            site: watchdog?.lastSite || { up: true },
            modelFabric: mf || { status: 'ModelFabric Ready' },
            alerts: watchdog?.activeAlerts || [],
            alertsCount: Array.isArray(watchdog?.activeAlerts) ? watchdog.activeAlerts.length : 0,
            pendingApprovals: pendingCount,
            mutedUntil: heartbeat ? heartbeat.mutedUntil() : '',
          })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/approvals') {
          const pending = gate ? gate.db.prepare(
            "SELECT id, tier, action, target, target_hash, payload_hash, diff_summary, expires_ms FROM pending_approvals WHERE status='pending' AND expires_ms > ? ORDER BY created_ms DESC LIMIT 20"
          ).all(Date.now()).map(r => ({
            id: r.id,
            tier: r.tier,
            action: r.action,
            target: r.target,
            summary: r.diff_summary,
            diff_summary: r.diff_summary,
            expires_ms: r.expires_ms,
            sig: gate.sign(r.id, r.action, r.target_hash, r.payload_hash, r.expires_ms),
          })) : []
          sendJson(res, 200, { ok: true, pending, approvals: pending })
          return
        }
        const approvalMatch = url.pathname.match(/^\/api\/approvals\/([^/]+)\/(approve|reject)$/)
        if (req.method === 'POST' && approvalMatch) {
          const approvalId = decodeURIComponent(approvalMatch[1])
          const op = approvalMatch[2]
          if (!gate) throw Error('APPROVAL_GATE_DISABLED')
          if (op === 'reject') {
            gate.reject(approvalId)
            sendJson(res, 200, { ok: true, message: 'Rejected' })
            return
          }
          const row = gate.db.prepare(
            "SELECT id, action, target_hash, payload_hash, expires_ms FROM pending_approvals WHERE id = ? AND status = 'pending'"
          ).get(approvalId)
          if (!row) { sendJson(res, 404, { error: 'APPROVAL_NOT_FOUND' }); return }
          const sig = gate.sign(row.id, row.action, row.target_hash, row.payload_hash, row.expires_ms)
          const approved = gate.approve(row.id, sig, null)
          const execution = await executeApprovedAction(approved, {
            queue, memory, gate, dream, webPush, answerFn, remote: currentRemote(),
            hostVitals, watchdog, mailBridge, growth, ciHealer: ciHealLoop, mcpBridge, projectsDir,
          })
          sendJson(res, 200, { ok: true, execution, message: 'Approved & Executed' })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/ecosystem/status') {
          const snap = ecosystem ? ecosystem.latest() : null
          const list = Array.isArray(snap?.products) ? snap.products : (Array.isArray(snap?.items) ? snap.items : [])
          const products = list.map((p, i) => ({
            id: p.id || String(i),
            name: p.name || p.id || 'KMJ Service',
            status: p.status || (p.ok === false ? 'WARN' : 'ONLINE'),
            host: p.host || 'KMJ-elite',
            summary: p.summary || p.role || p.url || '',
            ok: p.ok !== false,
          }))
          sendJson(res, 200, { ok: true, products, ecosystem: snap })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/state') {
          const jobs = queue.db.prepare(
            'SELECT id, state, attempt, substr(result, 1, 200) AS result FROM jobs ORDER BY rowid DESC LIMIT 20'
          ).all()
          const approvals = gate ? gate.db.prepare(
            "SELECT id, tier, action, target, target_hash, payload_hash, diff_summary, expires_ms FROM pending_approvals WHERE status='pending' AND expires_ms > ? ORDER BY created_ms DESC LIMIT 20"
          ).all(Date.now()).map(r => ({
            id: r.id, tier: r.tier, action: r.action, target: r.target, diff_summary: r.diff_summary, expires_ms: r.expires_ms,
            sig: gate.sign(r.id, r.action, r.target_hash, r.payload_hash, r.expires_ms),
          })) : []
          const receipts = gate ? gate.db.prepare(
            'SELECT id, approval_id, tier, action, target, status, ts_ms FROM action_receipts ORDER BY id DESC LIMIT 20'
          ).all() : []
          const memories = memory ? memory.db.prepare(
            'SELECT id, kind, title, body, importance, created_ms FROM jarvis_memories WHERE superseded_by IS NULL ORDER BY id DESC LIMIT 15'
          ).all() : []
          const intents = memory ? memory.listIntents(20) : []
          const briefing = await collectLiveBriefing({
            queue,
            gate,
            memory,
            remote: currentRemote(),
            hostVitals,
            siteProbe: watchdog?.lastSite || null,
            services: watchdog?.lastServices || null,
            ssl: watchdog?.lastSsl || null,
            alerts: watchdog?.activeAlerts || [],
          })
          sendJson(res, 200, {
            version: APP_VERSION,
            jobs,
            approvals,
            receipts,
            memories,
            intents,
            briefing,
            pushCount: webPush ? webPush.count() : 0,
            blocks: dream ? dream.getBlocks() : [],
            facts: dream ? dream.activeFacts(null, 20) : [],
            events: dream ? dream.listEvents(15) : [],
            routines: routines ? routines.list(30) : [],
            telemetry: telemetry ? telemetry.recent(48) : [],
            growth: growth ? { latest: growth.latestAudit(), audits: growth.listAudits(8), campaigns: growth.listCampaigns(12) } : null,
            mailOutbox: mailBridge ? mailBridge.list(15) : [],
            kristiEmail: mailBridge ? mailBridge.fromEmail : DEFAULT_KRISTI_EMAIL,
            ecosystem: ecosystem ? ecosystem.latest() : null,
            devEngine: {
              fleet: KMJ_REPO_FLEET,
              blueprints: PROJECT_BLUEPRINTS,
              ciRepairs: ciHealLoop ? ciHealLoop.summary(15) : [],
            },
            mutedUntil: heartbeat ? heartbeat.mutedUntil() : 0,
            remote: currentRemote(),
            host: hostVitals(),
            aiReady: Boolean(aiReady || typeof answerFn === 'function'),
            modelFabric: typeof modelFabricHealth === 'function' ? modelFabricHealth() : null,
            llmPool: getFreeLlmPoolStatus(),
            llmPool13: getExtendedFreeLlmPoolStatus(),
            supreme: supreme ? supreme.status() : null,
            ts: Date.now(),
          })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/supreme/cycle') {
          if (!supreme) throw Error('SUPREME_ORCHESTRATOR_DISABLED')
          const fleetOverview = typeof fetchFleetOverview === 'function' ? await fetchFleetOverview().catch(() => null) : null
          const cycle = await supreme.runCycle({
            ecosystem,
            queue,
            gate,
            dream,
            remote: currentRemote(),
            fleetOverview,
            modelFabricStatus: probeModelFabricHealth || modelFabricHealth,
            hostVitals,
            watchdog,
            ciHeal: ciHealLoop,
          })
          sendJson(res, 200, { ok: true, cycle })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/dev/fleet') {
          sendJson(res, 200, { ok: true, fleet: KMJ_REPO_FLEET, ciRepairs: ciHealLoop ? ciHealLoop.summary(20) : [] })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/dev/plan') {
          const body = await readJson(req)
          const repo = findFleetRepo(body.repo)
          if (!repo) throw Error('UNKNOWN_FLEET_REPO')
          const capsule = createIntentCapsule({
            goal: body.goal,
            allowedRepos: [repo.repo],
            maxDiffLines: body.maxDiffLines || 600,
            secret: appToken,
          })
          const jobId = queue.add(`ask [dev.plan_mission:${repo.id}] ${capsule.payload.goal}`)
          dream?.recordEvent('dev_mission_planned', { jobId, repo: repo.id, missionId: capsule.payload.missionId }, 'owner')
          sendJson(res, 200, { ok: true, repo, capsule, jobId })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/dev/ci-event') {
          if (!ciHealLoop) throw Error('CI_HEAL_DISABLED')
          const body = await readJson(req)
          const decision = ciHealLoop.evaluate({
            repo: body.repo,
            prNumber: body.prNumber,
            headSha: body.headSha,
            conclusion: body.conclusion,
            commitMessage: body.commitMessage || '',
          })
          dream?.recordEvent('dev_ci_event', { repo: body.repo, prNumber: body.prNumber, action: decision.action, status: decision.status }, 'ci')
          if (decision.action === 'ESCALATE_TO_OWNER' || decision.action === 'QUARANTINE_FLAKY') {
            webPush?.sendAll({
              title: `Kristi CI ${decision.status === 'flaky_quarantine' ? 'Flake Quarantine' : 'Escalation'}`,
              body: `${body.repo} #${body.prNumber}: ${decision.reason || decision.action}`,
              urgency: 'high',
            }).catch(() => {})
          }
          sendJson(res, 200, { ok: true, decision })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/factory/blueprints') {
          sendJson(res, 200, { ok: true, blueprints: PROJECT_BLUEPRINTS })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/factory/propose') {
          if (!gate) throw Error('APPROVAL_GATE_REQUIRED')
          const body = await readJson(req)
          const { plan, proposal } = proposeNewProject(gate, {
            name: body.name,
            blueprint: body.blueprint || 'node24-zero-dep-service',
            description: body.description || body.summary || '',
            origin: 'owner',
          })
          if (proposal?.status === 'pending') {
            webPush?.sendAll({
              title: 'Kristi Project Factory Proposal',
              body: `Approve new repo ${plan.repository} (${plan.blueprint}, ${plan.fileList.length} files)`,
              urgency: 'high',
            }).catch(() => {})
          }
          dream?.recordEvent('factory_proposed', { repo: plan.repository, blueprint: plan.blueprint, proposalId: proposal.id }, 'owner')
          sendJson(res, 200, {
            ok: true,
            plan: { name: plan.name, repository: plan.repository, blueprint: plan.blueprint, fileList: plan.fileList, manifestHash: plan.manifestHash },
            proposal,
          })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/ecosystem') {
          sendJson(res, 200, { ok: true, ecosystem: ecosystem ? ecosystem.latest() : null })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/ecosystem/scan') {
          if (!ecosystem) throw Error('ECOSYSTEM_DISABLED')
          const fleetOverview = typeof fetchFleetOverview === 'function' ? await fetchFleetOverview().catch(() => null) : null
          const snap = await ecosystem.scan({ remote: currentRemote(), fleetOverview, services: watchdog?.lastServices || null })
          dream?.recordEvent('ecosystem_scan', { healthy: snap.healthyCount, total: snap.totalCount }, 'owner')
          sendJson(res, 200, { ok: true, ecosystem: snap })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/growth/audit') {
          if (!growth) throw Error('GROWTH_DISABLED')
          const body = await readJson(req)
          const audit = await growth.runAudit({ url: body.url || 'https://kmjtechno.com' })
          dream?.recordEvent('growth_audit', { url: audit.url, seo: audit.seoScore, geo: audit.geoScore }, 'owner')
          sendJson(res, 200, { ok: true, audit })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/growth/campaign') {
          if (!growth) throw Error('GROWTH_DISABLED')
          const body = await readJson(req)
          const campaign = await growth.draftCampaign({
            topic: body.topic,
            channel: body.channel || 'email',
            goal: body.goal || 'Lead generation & brand visibility',
            targetEmail: body.targetEmail || null,
            answerFn,
          })
          dream?.recordEvent('campaign_drafted', { id: campaign.id, channel: campaign.channel, title: campaign.title }, 'owner')
          sendJson(res, 200, { ok: true, campaign })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/growth/llms-proposal') {
          sendJson(res, 200, { ok: true, llmsTxt: buildLlmsTxtProposal() })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/mail/queue') {
          if (!mailBridge) throw Error('MAIL_BRIDGE_DISABLED')
          const body = await readJson(req, 16384)
          const out = mailBridge.queueEmail({
            to: body.to,
            subject: body.subject,
            body: body.body,
            campaignId: body.campaignId || null,
            gate,
          })
          if (out.approval?.status === 'pending') {
            webPush?.sendAll({
              title: 'Kristi Email Ready for Approval',
              body: `To ${out.mail.to}: ${out.mail.subject.slice(0, 80)}`,
              urgency: 'high',
            }).catch(() => {})
          }
          dream?.recordEvent('mail_queued', { id: out.mail.id, to: out.mail.to, approvalId: out.approval?.id || null }, 'owner')
          sendJson(res, 200, { ok: true, ...out })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/telemetry') {
          sendJson(res, 200, { points: telemetry ? telemetry.recent(120) : [] })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/routines') {
          sendJson(res, 200, { ok: true, routines: routines ? routines.list(30) : [] })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/routines/add') {
          if (!routines) throw Error('ROUTINES_DISABLED')
          const body = await readJson(req)
          const r = routines.add({
            name: body.name,
            action: body.action || body.command,
            intervalMin: body.intervalMin ?? body.intervalMinutes,
            notifyPush: Boolean(body.notifyPush),
          })
          dream?.recordEvent('routine_added', { id: r.id, action: r.action, intervalMin: r.intervalMin }, 'owner')
          sendJson(res, 200, { ok: true, routine: r })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/routines/toggle') {
          if (!routines) throw Error('ROUTINES_DISABLED')
          const body = await readJson(req)
          const ok = routines.toggle(body.id, Boolean(body.enabled))
          sendJson(res, 200, { ok })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/routines/remove') {
          if (!routines) throw Error('ROUTINES_DISABLED')
          const body = await readJson(req)
          const ok = routines.remove(body.id)
          sendJson(res, 200, { ok })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/brain/restore') {
          const body = await readJson(req, 131072)
          const restored = { blocks: 0, memories: 0, facts: 0, intents: 0 }
          for (const b of (Array.isArray(body.blocks) ? body.blocks.slice(0, 10) : [])) {
            if (!dream || !b?.label) continue
            const scan = scanSkillSafety(String(b.value || ''))
            if (!scan.safe) throw Error(`UNSAFE_RESTORE_BLOCK: ${scan.reasons.join(', ')}`)
            dream.updateBlock(String(b.label), String(b.value || ''))
            restored.blocks++
          }
          for (const m of (Array.isArray(body.memories) ? body.memories.slice(0, 100) : [])) {
            if (!memory || !m?.title || !m?.body) continue
            const scan = scanSkillSafety(`${m.title}\n${m.body}`)
            if (!scan.safe) throw Error(`UNSAFE_RESTORE_MEMORY: ${scan.reasons.join(', ')}`)
            memory.save({ kind: m.kind || 'semantic', title: String(m.title), body: String(m.body), origin: 'owner', importance: Number(m.importance ?? 0.7) })
            restored.memories++
          }
          for (const f of (Array.isArray(body.facts) ? body.facts.slice(0, 100) : [])) {
            if (!dream || !f?.src || !f?.rel || !f?.dst) continue
            const scan = scanSkillSafety(`${f.src} ${f.rel} ${f.dst}`)
            if (!scan.safe) throw Error(`UNSAFE_RESTORE_FACT: ${scan.reasons.join(', ')}`)
            dream.assertFact({ src: String(f.src), rel: String(f.rel), dst: String(f.dst), factText: f.fact_text ? String(f.fact_text) : undefined })
            restored.facts++
          }
          for (const it of (Array.isArray(body.intents) ? body.intents.slice(0, 50) : [])) {
            if (!memory || !it?.trigger_pattern || !it?.action) continue
            const scan = scanSkillSafety(`${it.trigger_pattern}\n${it.action}`)
            if (!scan.safe) throw Error(`UNSAFE_RESTORE_INTENT: ${scan.reasons.join(', ')}`)
            memory.addIntent({ id: 'int-' + Date.now().toString(36) + '-' + restored.intents, triggerPattern: String(it.trigger_pattern), action: String(it.action) })
            restored.intents++
          }
          dream?.recordEvent('brain_restored', restored, 'owner')
          sendJson(res, 200, { ok: true, restored })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/briefing') {
          const siteProbe = await probeSite('https://kmjtechno.com')
          if (watchdog) watchdog.lastSite = siteProbe
          const briefing = await collectLiveBriefing({
            queue,
            gate,
            memory,
            remote: currentRemote(),
            hostVitals,
            siteProbe,
            services: watchdog?.lastServices || null,
            ssl: watchdog?.lastSsl || null,
            alerts: watchdog?.activeAlerts || [],
          })
          sendJson(res, 200, { ...briefing, spokenReply: buildSpokenReply(briefing.summary, 'briefing') })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/briefing/push') {
          const siteProbe = await probeSite('https://kmjtechno.com')
          if (watchdog) watchdog.lastSite = siteProbe
          const briefing = await collectLiveBriefing({
            queue,
            gate,
            memory,
            remote: currentRemote(),
            hostVitals,
            siteProbe,
            services: watchdog?.lastServices || null,
            ssl: watchdog?.lastSsl || null,
            alerts: watchdog?.activeAlerts || [],
          })
          const pushRes = webPush
            ? await webPush.sendAll({ title: 'Kristi Live Briefing', body: briefing.headline, url: '/', urgency: 'high' })
            : { sent: 0, failed: 0 }
          dream?.recordEvent('briefing_pushed', { headline: briefing.headline, sent: pushRes.sent }, 'owner')
          sendJson(res, 200, { ok: true, headline: briefing.headline, ...pushRes })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/brain/export') {
          const memories = memory ? memory.db.prepare(
            'SELECT id, kind, title, body, importance, created_ms FROM jarvis_memories WHERE superseded_by IS NULL ORDER BY id DESC LIMIT 200'
          ).all() : []
          const intents = memory ? memory.listIntents(100) : []
          const receipts = gate ? gate.db.prepare(
            'SELECT id, approval_id, tier, action, target, status, ts_ms FROM action_receipts ORDER BY id DESC LIMIT 100'
          ).all() : []
          sendJson(res, 200, {
            version: APP_VERSION,
            exportedAt: new Date().toISOString(),
            blocks: dream ? dream.getBlocks() : [],
            facts: dream ? dream.activeFacts() : [],
            events: dream ? dream.listEvents(100) : [],
            memories,
            intents,
            receipts,
          })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/voice/config') {
          sendJson(res, 200, getVoiceConfig({ aiKey, groqKey, localWhisperUrl }))
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/voice/tts') {
          const body = await readJson(req, 16384)
          const text = String(body.text || '').trim().slice(0, 1000)
          if (!text) { sendJson(res, 400, { error: 'text required', fallback: true }); return }
          const out = await voiceTtsFn({
            text,
            persona: body.persona || 'swara',
            lang: body.lang || 'hi-IN',
            rate: body.rate ?? 1.0,
            pitch: body.pitch ?? 1.0,
          })
          if (out?.ok && out.audio?.length) {
            res.writeHead(200, {
              'Content-Type': out.contentType || 'audio/mpeg',
              'Content-Length': String(out.audio.length),
              'Cache-Control': 'no-store',
              'X-Kristi-Voice': String(out.voice || 'hi-IN-SwaraNeural'),
              'X-Kristi-Voice-Provider': String(out.provider || 'edge-neural'),
            })
            res.end(out.audio)
            return
          }
          sendJson(res, 503, { ok: false, fallback: true, error: out?.error || 'TTS_UNAVAILABLE' })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/voice/stt') {
          const audioBuffer = await readBinary(req, 4 * 1024 * 1024)
          if (!audioBuffer.length) { sendJson(res, 400, { error: 'empty audio', fallback: true }); return }
          const mimeType = String(req.headers['content-type'] || 'audio/webm').split(';')[0].trim()
          const lang = String(url.searchParams.get('lang') || 'hi-IN')
          const out = await voiceSttFn({ audioBuffer, mimeType, lang, aiKey, aiEndpoint, groqKey, localWhisperUrl })
          if (out?.ok) {
            sendJson(res, 200, { ok: true, text: out.text, normalized: out.normalized, provider: out.provider })
            return
          }
          sendJson(res, out?.fallback ? 503 : 200, { ok: false, fallback: Boolean(out?.fallback), error: out?.error || 'STT_FAILED' })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/android/latest') {
          const relDir = join(HERE, 'android', 'releases')
          const metaPath = join(relDir, 'release.json')
          const apkPath = join(relDir, 'kristi-latest.apk')
          let meta = {
            versionCode: 700,
            versionName: '7.0.0',
            releaseNotes: 'v7.0.0: Exact Locked KMJ Theme & Logo, 3-Tier Hindi/Hinglish Voice Fix, 5-Tab Super Admin Control Plane, Private In-App OTA Auto-Updater.',
            sha256: '',
            sizeBytes: 0,
          }
          if (existsSync(metaPath)) {
            try {
              const parsed = JSON.parse(readFileSync(metaPath, 'utf8'))
              meta = { ...meta, ...parsed }
            } catch {}
          }
          const apkReady = existsSync(apkPath)
          if (apkReady) {
            try {
              const st = statSync(apkPath)
              meta.sizeBytes = st.size
              if (!meta.sha256) {
                meta.sha256 = createHash('sha256').update(readFileSync(apkPath)).digest('hex')
              }
            } catch {}
          }
          sendJson(res, 200, { ok: true, ...meta, apkReady, downloadPath: '/api/android/apk' })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/android/apk') {
          const apkPath = join(HERE, 'android', 'releases', 'kristi-latest.apk')
          if (!existsSync(apkPath)) {
            sendJson(res, 404, { ok: false, error: 'OTA_APK_NOT_STAGED' })
            return
          }
          const buf = readFileSync(apkPath)
          res.writeHead(200, {
            'Content-Type': 'application/vnd.android.package-archive',
            'Content-Disposition': 'attachment; filename="Kristi-AI-latest.apk"',
            'Content-Length': String(buf.length),
            'Cache-Control': 'no-store',
          })
          res.end(buf)
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/chat') {
          const body = await readJson(req)
          dream?.recordEvent('chat', { text: String(body.text || '').slice(0, 140) }, 'owner')
          const remote = currentRemote()
          const kristiDeps = { queue, gate, memory, dream, routines, growth, mailBridge, ecosystem, ciHeal: ciHealLoop, answerFn, remote, hostVitals, probeSite, alerts: watchdog?.activeAlerts || [], services: watchdog?.lastServices || null, modelFabricHealth, probeModelFabricHealth, fetchFleetOverview, autonomousWorker, supreme, mcpBridge }
          const instant = await tryJarvisInstantAction(body.text, kristiDeps)
          if (instant) {
            sendJson(res, 200, { mode: 'instant', route: instant.route, reply: instant.reply, spokenReply: buildSpokenReply(instant.reply, instant.route) })
            return
          }
          const routed = routeOwnerMessage(body.text, { queue, remote, memory, gate, registry, heartbeat })
          if (!routed.llmRequired) {
            sendJson(res, 200, { mode: 'deterministic', route: routed.route, reply: routed.text, spokenReply: buildSpokenReply(routed.text, routed.route) })
            return
          }
          const execChatTool = async (name, args, target = 'ecosystem') => {
            const tierAOut = await executeTierATool(name, args, kristiDeps)
            if (tierAOut) return tierAOut
            const execRes = await executeApprovedAction(
              { action: name, target, payload: args || {} },
              { queue, memory, gate, dream, webPush, answerFn, remote, hostVitals, watchdog, mailBridge, growth, ciHealer: ciHealLoop, mcpBridge, autonomousWorker }
            ).catch(err => ({ executed: false, detail: `Tool error: ${err?.message || 'failed'}` }))
            return execRes?.detail || null
          }
          const t0 = Date.now()
          const planned = body.multiStep
            ? await runReActAgentLoop({
                query: routed.query,
                memories: routed.memories,
                tools: routed.tools,
                frozenMemory: dream ? dream.frozenPromptSection() : '',
                history: Array.isArray(body.history) ? body.history.slice(-4) : [],
                answerFn,
                executeTool: (name, args) => execChatTool(name, args),
                gate,
                journal: workflowJournal,
                runId: body.runId ? String(body.runId).slice(0, 64) : null,
                context: { remote, jobs: queue.list(), approvals: gate ? gate.listPending() : [] },
              })
            : await planWithModelFabric({
                query: routed.query,
                memories: routed.memories,
                tools: routed.tools,
                frozenMemory: dream ? dream.frozenPromptSection() : '',
                history: Array.isArray(body.history) ? body.history.slice(-4) : [],
                answerFn,
                gate,
                fromVoice: Boolean(body.fromVoice),
                context: { remote, jobs: queue.list(), approvals: gate ? gate.listPending() : [] },
              })
          dream?.recordGenAiSpan?.({
            operation: body.multiStep ? 'react_loop' : 'chat',
            provider: 'modelfabric',
            model: 'modelfabric-auto',
            inputTokens: Math.ceil(String(routed.query || '').length / 4),
            outputTokens: Math.ceil(String(planned?.reply || '').length / 4),
            latencyMs: Date.now() - t0,
            status: planned?.status === 'LOCAL_FALLBACK' ? 'fallback' : 'ok',
          })
          if (!body.multiStep && planned.status === 'AUTO_APPROVED' && (planned.tool?.tier === 'A' || planned.tool?.tier === 'B')) {
            const liveOut = await execChatTool(planned.tool.name, planned.tool.args, planned.tool.target)
            if (liveOut) planned.reply = `${planned.reply}\n\n${liveOut}`
          }
          sendJson(res, 200, { mode: 'planner', ...planned, spokenReply: buildSpokenReply(planned?.reply || '', 'planner') })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/chat/stream') {
          const body = await readJson(req)
          dream?.recordEvent('chat_stream', { text: String(body.text || '').slice(0, 140) }, 'owner')
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no',
          })
          const emit = (eventName, payload) => {
            if (!res.writableEnded) {
              res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`)
            }
          }
          try {
            emit('status', { phase: 'routing', label: 'Analyzing command & live tools...' })
            const remote = currentRemote()
            const kristiDeps = { queue, gate, memory, dream, routines, growth, mailBridge, ecosystem, ciHeal: ciHealLoop, answerFn, remote, hostVitals, probeSite, alerts: watchdog?.activeAlerts || [], services: watchdog?.lastServices || null, modelFabricHealth, probeModelFabricHealth, fetchFleetOverview, autonomousWorker, supreme, mcpBridge }
            const instant = await tryJarvisInstantAction(body.text, kristiDeps)
            if (instant) {
              emit('step', { phase: 'instant', label: `Executed instant command: ${instant.route}` })
              emit('done', { mode: 'instant', route: instant.route, reply: instant.reply, spokenReply: buildSpokenReply(instant.reply, instant.route) })
              res.end()
              return
            }
            const routed = routeOwnerMessage(body.text, { queue, remote, memory, gate, registry, heartbeat })
            if (!routed.llmRequired) {
              emit('step', { phase: 'deterministic', label: `Resolved locally: ${routed.route}` })
              emit('done', { mode: 'deterministic', route: routed.route, reply: routed.text, spokenReply: buildSpokenReply(routed.text, routed.route) })
              res.end()
              return
            }
            const execStreamTool = async (name, args, target = 'ecosystem') => {
              emit('step', { phase: 'tool', label: `Executing live tool: ${name}` })
              const tierAOut = await executeTierATool(name, args, kristiDeps)
              if (tierAOut) return tierAOut
              const execRes = await executeApprovedAction(
                { action: name, target, payload: args || {} },
                { queue, memory, gate, dream, webPush, answerFn, remote, hostVitals, watchdog, mailBridge, growth, ciHealer: ciHealLoop, mcpBridge, autonomousWorker }
              ).catch(err => ({ executed: false, detail: `Tool error: ${err?.message || 'failed'}` }))
              return execRes?.detail || null
            }
            emit('status', {
              phase: 'planning',
              label: body.multiStep ? 'Running multi-step ReAct loop...' : 'Consulting ModelFabric & Kristi Brain...',
            })
            const t0 = Date.now()
            const planned = body.multiStep
              ? await runReActAgentLoop({
                  query: routed.query,
                  memories: routed.memories,
                  tools: routed.tools,
                  frozenMemory: dream ? dream.frozenPromptSection() : '',
                  history: Array.isArray(body.history) ? body.history.slice(-4) : [],
                  answerFn,
                  executeTool: (name, args) => execStreamTool(name, args),
                  gate,
                  journal: workflowJournal,
                  runId: body.runId ? String(body.runId).slice(0, 64) : null,
                  context: { remote, jobs: queue.list(), approvals: gate ? gate.listPending() : [] },
                })
              : await planWithModelFabric({
                  query: routed.query,
                  memories: routed.memories,
                  tools: routed.tools,
                  frozenMemory: dream ? dream.frozenPromptSection() : '',
                  history: Array.isArray(body.history) ? body.history.slice(-4) : [],
                  answerFn,
                  gate,
                  fromVoice: Boolean(body.fromVoice),
                  context: { remote, jobs: queue.list(), approvals: gate ? gate.listPending() : [] },
                })
            dream?.recordGenAiSpan?.({
              operation: body.multiStep ? 'react_loop_stream' : 'chat_stream',
              provider: 'modelfabric',
              model: 'modelfabric-auto',
              inputTokens: Math.ceil(String(routed.query || '').length / 4),
              outputTokens: Math.ceil(String(planned?.reply || '').length / 4),
              latencyMs: Date.now() - t0,
              status: planned?.status === 'LOCAL_FALLBACK' ? 'fallback' : 'ok',
            })
            if (!body.multiStep && planned.status === 'AUTO_APPROVED' && (planned.tool?.tier === 'A' || planned.tool?.tier === 'B')) {
              const liveOut = await execStreamTool(planned.tool.name, planned.tool.args, planned.tool.target)
              if (liveOut) planned.reply = `${planned.reply}\n\n${liveOut}`
            }
            emit('done', { mode: 'planner', ...planned, spokenReply: buildSpokenReply(planned?.reply || '', 'planner') })
          } catch (streamErr) {
            emit('error', { error: streamErr?.message || 'STREAM_FAILED' })
          }
          if (!res.writableEnded) res.end()
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/autonomous/status') {
          sendJson(res, 200, {
            ok: true,
            enabled: Boolean(autonomousWorker),
            breaker: autonomousWorker?.breaker ? {
              state: autonomousWorker.breaker.state,
              openReason: autonomousWorker.breaker.openReason,
              noProgressCount: autonomousWorker.breaker.noProgressCount,
              sameErrorCount: autonomousWorker.breaker.sameErrorCount,
            } : null,
            ledgerIntegrity: autonomousWorker?.ledger ? autonomousWorker.ledger.verifyIntegrity() : null,
            recentAudit: autonomousWorker?.ledger ? autonomousWorker.ledger.tail(15) : [],
          })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/autonomous/tick') {
          if (!autonomousWorker) { sendJson(res, 503, { ok: false, error: 'AUTONOMOUS_WORKER_DISABLED' }); return }
          const body = await readJson(req).catch(() => ({}))
          const fleetOverview = typeof fetchFleetOverview === 'function' ? await fetchFleetOverview().catch(() => null) : null
          const tick = await autonomousWorker.runOnce({
            fleetOverview,
            targetProject: body?.project ? String(body.project).trim() : null,
          })
          dream?.recordEvent('autonomous_tick_manual', { status: tick.status, project: tick.project || null }, 'owner')
          sendJson(res, 200, { ok: true, tick })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/otel') {
          sendJson(res, 200, {
            spans: dream?.listGenAiSpans ? dream.listGenAiSpans(25) : [],
            demotions: supreme?.listDemotions ? supreme.listDemotions() : [],
          })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/mission/add') {
          const body = await readJson(req)
          const id = queue.add(String(body.input ?? ''))
          dream?.recordEvent('mission_added', { id, input: String(body.input || '').slice(0, 100) }, 'owner')
          sendJson(res, 200, { ok: true, id })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/mission/resume') {
          const body = await readJson(req)
          const changes = queue.resume(String(body.id ?? ''))
          sendJson(res, 200, { ok: changes > 0, changes })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/propose') {
          const body = await readJson(req)
          const proposal = gate.propose({
            tier: body.tier || 'C',
            action: String(body.action || 'service.restart'),
            target: String(body.target || 'ecosystem'),
            payload: body.payload && typeof body.payload === 'object' ? body.payload : {},
            diffSummary: String(body.diffSummary || 'Owner mobile action'),
            origin: 'owner',
          })
          if (proposal.status === 'pending') {
            dream?.recordEvent('approval_proposed', { id: proposal.id, tier: proposal.tier, action: body.action }, 'owner')
            webPush?.sendAll({
              title: 'Kristi Approval Waiting',
              body: `Tier ${proposal.tier}: ${body.action || 'action'} on ${body.target || 'ecosystem'}`,
              urgency: 'high',
            }).catch(() => {})
          }
          sendJson(res, 200, { ok: true, proposal })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/approve') {
          const body = await readJson(req)
          const approved = gate.approve(body.id, body.sig ?? body.token, body.currentTargetHash ?? null)
          const execution = await executeApprovedAction(approved, {
            queue,
            memory,
            gate,
            dream,
            webPush,
            answerFn,
            remote: currentRemote(),
            hostVitals,
            watchdog,
            mailBridge,
            growth,
            ciHealer: ciHealLoop,
            mcpBridge,
            autonomousWorker,
            projectsDir,
          })
          dream?.recordEvent('approval_executed', { id: body.id, action: approved.action, target: approved.target, executed: execution.executed }, 'owner')
          sendJson(res, 200, {
            ok: true,
            approved,
            execution,
            message: execution.executed ? execution.detail : `Approved ${approved.action} on ${approved.target}`,
          })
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
            sendJson(res, 200, { hits: memory.recall(body.query, { limit: 8, trustedOnly: true }) })
          } else {
            const scan = scanSkillSafety(`${body.title || ''}\n${body.body || ''}`)
            if (!scan.safe) throw Error(`UNSAFE_CONTENT: ${scan.reasons.join(', ')}`)
            const id = memory.save({ kind: body.kind || 'semantic', title: body.title, body: body.body, origin: 'owner', importance: body.importance ?? 0.7 })
            dream?.recordEvent('memory_saved', { id, title: String(body.title || '').slice(0, 80) }, 'owner')
            sendJson(res, 200, { ok: true, id })
          }
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/memory/delete') {
          const body = await readJson(req)
          const ok = memory.remove(body.id)
          sendJson(res, 200, { ok })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/intent/add') {
          const body = await readJson(req)
          const scan = scanSkillSafety(`${body.trigger || ''}\n${body.action || ''}`)
          if (!scan.safe) throw Error(`UNSAFE_CONTENT: ${scan.reasons.join(', ')}`)
          const id = 'int-' + Date.now().toString(36)
          memory.addIntent({
            id,
            triggerPattern: String(body.trigger ?? '').trim(),
            action: String(body.action ?? '').trim(),
          })
          sendJson(res, 200, { ok: true, id })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/intent/cancel') {
          const body = await readJson(req)
          const ok = memory.cancelIntent(body.id)
          sendJson(res, 200, { ok })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/mute') {
          const body = await readJson(req)
          if (Number(body.minutes) === 0) {
            heartbeat.unmute()
            sendJson(res, 200, { ok: true, until: 0, message: 'Alerts unmuted.' })
          } else {
            const mins = Number(body.minutes ?? 60)
            const until = heartbeat.mute(mins)
            sendJson(res, 200, { ok: true, until, message: `Non-P0 alerts muted for ${mins} min.` })
          }
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/push/key') {
          sendJson(res, 200, { publicKey: webPush ? webPush.publicKey() : '', count: webPush ? webPush.count() : 0 })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/push/subscribe') {
          if (!webPush) throw Error('WEB_PUSH_DISABLED')
          const body = await readJson(req)
          const out = webPush.subscribe({ endpoint: body.endpoint, keys: body.keys, ua: req.headers['user-agent'] || '' })
          sendJson(res, 200, { ok: true, ...out })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/push/test') {
          if (!webPush) throw Error('WEB_PUSH_DISABLED')
          const out = await webPush.sendAll({ title: 'Kristi Test Alert', body: 'Lock-screen push notifications are active!', urgency: 'high' })
          sendJson(res, 200, { ok: true, ...out })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/blocks') {
          sendJson(res, 200, { blocks: dream ? dream.getBlocks() : [] })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/blocks') {
          if (!dream) throw Error('DREAM_DISABLED')
          const body = await readJson(req)
          const out = dream.updateBlock(body.label, body.value)
          sendJson(res, 200, { ok: true, ...out })
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/dream') {
          if (!dream) throw Error('DREAM_DISABLED')
          const out = await dream.runDream({ memory, answerFn })
          sendJson(res, 200, { ok: true, ...out })
          return
        }
        if (req.method === 'GET' && url.pathname === '/api/events') {
          sendJson(res, 200, { events: dream ? dream.listEvents(30) : [] })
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
