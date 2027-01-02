import test from 'node:test'
import assert from 'node:assert/strict'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { DreamEngine } from './dream-engine.js'
import { RoutineEngine } from './routines.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v8.1 super-jarvis: POST /api/chat/stream emits SSE status/step/done events, enforces auth, and GET /api/routines + POST /api/dream work', async () => {
  const queue = new Missions(':memory:')
  const memory = new JarvisMemory(queue.db)
  const gate = new ApprovalGate(queue.db, 'super-secret-hmac-key-v81-0001')
  const registry = new ToolRegistry(queue.db)
  const heartbeat = new Heartbeat(queue.db)
  const dream = new DreamEngine(queue.db)
  const routines = new RoutineEngine(queue.db)

  const addedRoutine = routines.add({
    name: 'Hourly Site Pulse',
    action: 'site.health',
    intervalMin: 60,
    notifyPush: true,
  })
  memory.save({ kind: 'semantic', title: 'Founder Goal', body: 'Maximize mobile command for Kristi', origin: 'owner' })

  const secretKey = 'v81-test-session-secret-0123456789abcdef'
  const srv = createKristiMobileApp({
    appToken: secretKey,
    queue,
    memory,
    gate,
    registry,
    heartbeat,
    dream,
    routines,
    answerFn: async () => JSON.stringify({
      reply: 'Namaste! Kristi v8.1 live stream active hai.',
      tool: null,
    }),
    probeSite: async url => ({ url, ok: true, status: 200, latencyMs: 22 }),
  })

  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const { port } = srv.address()
  const base = `http://127.0.0.1:${port}`
  const auth = { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' }

  try {
    // 1) Auth guard on /api/chat/stream
    const unauth = await fetch(`${base}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'server status batao' }),
    })
    assert.equal(unauth.status, 401)

    // 2) Authenticated SSE stream returns status, step, and done events
    const streamRes = await fetch(`${base}/api/chat/stream`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ text: 'kmjtechno.com health check karo', fromVoice: true }),
    })
    assert.equal(streamRes.status, 200)
    assert.match(streamRes.headers.get('content-type') || '', /text\/event-stream/)
    assert.equal(streamRes.headers.get('x-accel-buffering'), 'no')

    const sseBody = await streamRes.text()
    assert.ok(sseBody.includes('event: status\n'), 'Must emit status event')
    assert.ok(sseBody.includes('event: done\n'), 'Must emit done event')

    const doneMatch = sseBody.match(/event: done\ndata: (.+)\n/)
    assert.ok(doneMatch, 'Must contain done JSON payload')
    const donePayload = JSON.parse(doneMatch[1])
    assert.ok(typeof donePayload.reply === 'string' && donePayload.reply.length > 0)
    assert.ok(typeof donePayload.spokenReply === 'string' && donePayload.spokenReply.length > 0)

    // 3) GET /api/routines & toggle
    const routinesRes = await fetch(`${base}/api/routines`, { headers: auth })
    assert.equal(routinesRes.status, 200)
    const routinesData = await routinesRes.json()
    assert.equal(routinesData.ok, true)
    assert.equal(routinesData.routines.length, 1)
    assert.equal(routinesData.routines[0].id, addedRoutine.id)

    const toggleRes = await fetch(`${base}/api/routines/toggle`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ id: addedRoutine.id, enabled: false }),
    })
    assert.equal(toggleRes.status, 200)
    const afterToggle = await (await fetch(`${base}/api/routines`, { headers: auth })).json()
    assert.equal(afterToggle.routines[0].enabled, 0)

    // 4) POST /api/dream
    const dreamRes = await fetch(`${base}/api/dream`, {
      method: 'POST',
      headers: auth,
      body: '{}',
    })
    assert.equal(dreamRes.status, 200)
    const dreamData = await dreamRes.json()
    assert.equal(dreamData.ok, true)
  } finally {
    srv.close()
    queue.db.close()
  }
})
