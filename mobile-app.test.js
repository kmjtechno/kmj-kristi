import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate, TIERS } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { planWithModelFabric, localFallbackReply, createModelFabricAnswerFn, buildCachedPrompt } from './planner.js'
import { createKristiMobileApp } from './mobile-app.js'
import { registerDefaultTools, readHostVitals } from './telegram-daemon.js'

const TEST_HMAC = ['kmj', 'unit', 'hmac', '0123456789abcdef'].join('-')

test('planner: graceful Hinglish localFallbackReply, chat history prompt, and 429 single-shot retry failover', async () => {
  const hi = localFallbackReply('Hello', { jobs: [{ state: 'done' }], approvals: [] })
  assert.match(hi, /Namaste/i)
  assert.doesNotMatch(hi, /^Done$/)

  const built = buildCachedPrompt({
    query: 'Aur batao',
    history: [{ role: 'owner', text: 'KMJ status?' }, { role: 'assistant', text: 'Sab online hai.' }],
  })
  assert.match(built.user, /Recent chat context:/)
  assert.match(built.user, /KMJ status\?/)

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

test('mobile-app: serves 4-tab UI, PWA icons, host vitals, missions, approvals, memory CRUD, standing intents, and mute toggle', async () => {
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
    probeSite: async url => ({ url, ok: true, status: 200, latencyMs: 35, checkedAt: Date.now() }),
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`

  try {
    const html = await (await fetch(base + '/')).text()
    assert.ok(html.includes('tab-control'))
    assert.ok(html.includes('tab-memory'))
    assert.ok(html.includes('intentForm'))
    assert.ok(html.includes('actSupreme'))
    assert.ok(html.includes('llmPoolCard'))
    assert.ok(html.includes('ecoHealthBadge'))
    assert.ok(html.includes('multiStepBtn'))
    assert.ok(html.includes('hudSupremeBtn'))
    assert.ok(html.includes('ctrlSegBar'))
    assert.ok(html.includes('ic-wrap'))
    assert.ok(html.includes('chatHero'))
    assert.ok(html.includes('composerVoiceBtn'))
    assert.equal((await fetch(base + '/icon-192.png')).status, 200)
    assert.equal((await fetch(base + '/icon-512.png')).status, 200)
    assert.equal((await fetch(base + '/manifest.json')).status, 200)
    const ver = await (await fetch(base + '/api/version')).json()
    assert.match(ver.version, /^v\d+\.\d+\.\d+/)
    assert.equal((await fetch(base + '/api/state')).status, 401)

    const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${access}` }
    const state = await (await fetch(base + '/api/state', { headers: auth })).json()
    assert.equal(state.version, ver.version)
    assert.equal(state.approvals.length, 1)
    assert.ok(Array.isArray(state.receipts))
    assert.ok(Array.isArray(state.memories))
    assert.ok(Array.isArray(state.intents))
    assert.equal(state.mutedUntil, 0)
    assert.equal(typeof state.host.memUsedPct, 'number')

    // Mute and unmute toggle
    const muted = await (await fetch(base + '/api/mute', { method: 'POST', headers: auth, body: JSON.stringify({ minutes: 30 }) })).json()
    assert.ok(muted.until > Date.now())
    const unmuted = await (await fetch(base + '/api/mute', { method: 'POST', headers: auth, body: JSON.stringify({ minutes: 0 }) })).json()
    assert.equal(unmuted.until, 0)

    // Memory save + delete
    const savedMem = await (await fetch(base + '/api/memory', {
      method: 'POST', headers: auth, body: JSON.stringify({ title: 'Rule', body: 'Always test first' }),
    })).json()
    assert.equal(savedMem.ok, true)
    const delMem = await (await fetch(base + '/api/memory/delete', {
      method: 'POST', headers: auth, body: JSON.stringify({ id: savedMem.id }),
    })).json()
    assert.equal(delMem.ok, true)

    // Standing intent add + trigger + cancel
    const addInt = await (await fetch(base + '/api/intent/add', {
      method: 'POST', headers: auth, body: JSON.stringify({ trigger: 'subah report', action: 'run morning check' }),
    })).json()
    assert.equal(addInt.ok, true)
    const cancelInt = await (await fetch(base + '/api/intent/cancel', {
      method: 'POST', headers: auth, body: JSON.stringify({ id: addInt.id }),
    })).json()
    assert.equal(cancelInt.ok, true)

    // Chat greeting + mission queue + approval
    const greet = await (await fetch(base + '/api/chat', {
      method: 'POST', headers: auth, body: JSON.stringify({ text: 'Hi', history: [] }),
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

    // Jarvis Briefing + Natural Hinglish instant actions ("yaad rakho", "server health", "site check")
    const br = await (await fetch(base + '/api/briefing', { headers: auth })).json()
    assert.ok(br.summary.includes('Kristi'))
    assert.ok(['nominal', 'attention', 'alert'].includes(br.health))

    const rem = await (await fetch(base + '/api/chat', {
      method: 'POST', headers: auth, body: JSON.stringify({ text: 'yaad rakho kal 10 baje backup check karna hai' }),
    })).json()
    assert.equal(rem.route, 'jarvis_remember')
    assert.match(rem.reply, /Yaad rakh liya/i)

    const vit = await (await fetch(base + '/api/chat', {
      method: 'POST', headers: auth, body: JSON.stringify({ text: 'server health' }),
    })).json()
    assert.equal(vit.route, 'jarvis_vitals')
    assert.match(vit.reply, /RAM/i)
  } finally {
    server.close()
    q.db.close()
  }
})
