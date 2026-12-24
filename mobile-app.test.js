import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate, TIERS } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { planWithModelFabric, localFallbackReply, createModelFabricAnswerFn } from './planner.js'
import { createKristiMobileApp } from './mobile-app.js'
import { registerDefaultTools, readHostVitals } from './telegram-daemon.js'

const TEST_HMAC = ['kmj', 'unit', 'hmac', '0123456789abcdef'].join('-')

test('planner: graceful Hinglish localFallbackReply and 429 single-shot retry failover', async () => {
  const hi = localFallbackReply('Hello', { jobs: [{ state: 'done' }], approvals: [] })
  assert.match(hi, /Namaste/i)
  assert.doesNotMatch(hi, /^Done$/)

  let calls = 0
  const answer = createModelFabricAnswerFn({
    endpoint: 'https://example.invalid/chat',
    key: ['unit', 'test', 'demo', '012345'].join('-'),
    fetchImpl: async () => {
      calls++
      if (calls === 1) return new Response('rate limited', { status: 429 })
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"Failover OK","tool":null}' } }] }), { status: 200 })
    },
  })
  const out = await planWithModelFabric({ query: 'Hi', answerFn: answer })
  assert.equal(calls, 2)
  assert.equal(out.reply, 'Failover OK')
})

test('mobile-app: serves 4-tab UI, host vitals, mission execution, proposals, memory, greetings, and 1-tap approval', async () => {
  const q = new Missions(':memory:')
  const mem = new JarvisMemory(q.db)
  const gate = new ApprovalGate(q.db, TEST_HMAC)
  const reg = new ToolRegistry(q.db)
  const hb = new Heartbeat(q.db)
  registerDefaultTools(reg)

  const prop = gate.propose({ tier: TIERS.C, action: 'prod.activate', target: 'kmj-main-platform@c65aa24d' })
  const access = ['kmj', 'test', 'pwa', '0123456789abcdef'].join('-')
  const server = createKristiMobileApp({
    appToken: access, queue: q, memory: mem, gate, registry: reg, heartbeat: hb,
    hostVitals: () => readHostVitals(false),
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`

  try {
    const html = await (await fetch(base + '/')).text()
    assert.ok(html.includes('tab-control'))
    assert.ok(html.includes('tab-memory'))
    assert.equal((await fetch(base + '/icon.png')).status, 200)
    assert.equal((await fetch(base + '/api/state')).status, 401)

    const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${access}` }
    const state = await (await fetch(base + '/api/state', { headers: auth })).json()
    assert.equal(state.approvals.length, 1)
    assert.ok(Array.isArray(state.receipts))
    assert.ok(Array.isArray(state.memories))
    assert.equal(typeof state.host.memUsedPct, 'number')

    const greet = await (await fetch(base + '/api/chat', {
      method: 'POST', headers: auth, body: JSON.stringify({ text: 'Hi' }),
    })).json()
    assert.match(greet.reply, /Namaste/i)

    const added = await (await fetch(base + '/api/mission/add', {
      method: 'POST', headers: auth, body: JSON.stringify({ input: 'status' }),
    })).json()
    assert.equal(added.ok, true)
    await q.step({})
    const state2 = await (await fetch(base + '/api/state', { headers: auth })).json()
    assert.equal(state2.jobs[0].state, 'done')

    const proposed = await (await fetch(base + '/api/propose', {
      method: 'POST', headers: auth, body: JSON.stringify({ tier: 'C', action: 'service.restart', target: 'kmj-kristi-jarvis.service' }),
    })).json()
    assert.equal(proposed.ok, true)
    assert.equal(proposed.proposal.status, 'pending')

    const ok = await (await fetch(base + '/api/approve', {
      method: 'POST', headers: auth, body: JSON.stringify({ id: prop.id, sig: state.approvals[0].sig }),
    })).json()
    assert.equal(ok.ok, true)
  } finally {
    server.close()
    q.db.close()
  }
})
