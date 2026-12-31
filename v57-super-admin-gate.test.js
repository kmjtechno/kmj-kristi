import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v5.7: public kristi.kmjtechno.com hides all controls behind server-side Super Admin Gate until authenticated', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v57-gate-'))
  const queue = new Missions(join(dir, 'm.db'))
  const memory = new JarvisMemory(queue.db)
  const gate = new ApprovalGate(queue.db, 'test-secret-v57-123456')
  const registry = new ToolRegistry(queue.db)
  const heartbeat = new Heartbeat(queue.db)
  const token = 'kristi-v57-super-admin-token-123456'

  const srv = createKristiMobileApp({
    appToken: token,
    queue,
    memory,
    gate,
    registry,
    heartbeat,
    aiReady: true,
  })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${srv.address().port}`
  try {
    // 1. Public request via X-Forwarded-Host: kristi.kmjtechno.com MUST NOT expose any admin tabs or controls
    const pubRes = await fetch(`${base}/`, { headers: { 'X-Forwarded-Host': 'kristi.kmjtechno.com' } })
    assert.equal(pubRes.status, 200)
    assert.match(String(pubRes.headers.get('x-robots-tag') || ''), /noindex/i)
    const pubHtml = await pubRes.text()
    assert.match(pubHtml, /Super Admin Restricted/i)
    assert.match(pubHtml, /https:\/\/kmjtechno\.com\/operator\/kristi/)
    assert.doesNotMatch(pubHtml, /id="tab-control"/)
    assert.doesNotMatch(pubHtml, /id="tab-approvals"/)
    assert.doesNotMatch(pubHtml, /id="actRestart"/)
    assert.doesNotMatch(pubHtml, /id="actDeploy"/)

    // 2. Public robots.txt disallows all crawling on kristi.kmjtechno.com
    const robRes = await fetch(`${base}/robots.txt`, { headers: { 'X-Forwarded-Host': 'kristi.kmjtechno.com' } })
    assert.equal(await robRes.text(), 'User-agent: *\nDisallow: /\n')

    // 3. Invalid login returns 401
    const badLogin = await fetch(`${base}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-Host': 'kristi.kmjtechno.com' },
      body: JSON.stringify({ token: 'wrong-key' }),
    })
    assert.equal(badLogin.status, 401)

    // 4. Valid login sets HttpOnly SameSite=Strict cookie and unlocks full PWA + /api/state
    const goodLogin = await fetch(`${base}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-Host': 'kristi.kmjtechno.com', 'X-Forwarded-Proto': 'https' },
      body: JSON.stringify({ token }),
    })
    assert.equal(goodLogin.status, 200)
    const setCookie = String(goodLogin.headers.get('set-cookie') || '')
    assert.match(setCookie, /kristi_owner_session=/)
    assert.match(setCookie, /HttpOnly/i)
    assert.match(setCookie, /SameSite=Strict/i)
    assert.match(setCookie, /Secure/i)
    const cookiePair = setCookie.split(';')[0]

    const authedHome = await fetch(`${base}/`, { headers: { 'X-Forwarded-Host': 'kristi.kmjtechno.com', Cookie: cookiePair } })
    const authedHtml = await authedHome.text()
    assert.match(authedHtml, /id="tab-control"/)
    assert.match(authedHtml, /id="tab-approvals"/)

    const authedState = await fetch(`${base}/api/state`, { headers: { 'X-Forwarded-Host': 'kristi.kmjtechno.com', Cookie: cookiePair } })
    assert.equal(authedState.status, 200)

    // 5. Logout clears session cookie
    const outRes = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { Cookie: cookiePair } })
    assert.equal(outRes.status, 200)
    assert.match(String(outRes.headers.get('set-cookie') || ''), /Max-Age=0/i)
  } finally {
    await new Promise(r => srv.close(r))
    queue.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
