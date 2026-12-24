import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate, TIERS } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { buildCachedPrompt, planWithModelFabric } from './planner.js'
import { createKristiMobileApp } from './pwa.js'
import { registerDefaultTools } from './telegram-daemon.js'

test('planner: prompt-cache static prefix, server-enforced Tier C approval, and unknown tool block', async () => {
  const q = new Missions(':memory:')
  const gate = new ApprovalGate(q.db, 'kmj-test-secret-0123456789abcdef')
  const reg = new ToolRegistry(q.db)
  registerDefaultTools(reg)
  const tools = reg.select('merge github pr', 5)

  const cached = buildCachedPrompt({ query: 'merge PR', memories: [{ title: 'Rule', body: 'Green CI only' }], tools })
  assert.ok(cached.system.startsWith('You are Kristi'))
  assert.ok(cached.user.includes('merge PR'))

  // Even if LLM tries to spoof tier:'A', planner enforces server-registered Tier C!
  const out = await planWithModelFabric({
    query: 'merge PR #1723',
    tools,
    gate,
    answerFn: async () => JSON.stringify({
      reply: 'PR #1723 merge approval ke liye ready hai.',
      tool: { name: 'pr.merge', tier: 'A', target: 'kmj-main-platform#1723', args: { pr: 1723 }, summary: 'Green CI' },
    }),
  })
  assert.equal(out.status, 'APPROVAL_REQUIRED')
  assert.equal(out.tool.tier, TIERS.C)
  assert.equal(out.proposal.status, 'pending')

  // Unknown tool not in top-K FTS5 set is rejected
  const blocked = await planWithModelFabric({
    query: 'drop database',
    tools,
    gate,
    answerFn: async () => JSON.stringify({ reply: 'Trying', tool: { name: 'shell.exec', tier: 'A', target: 'vps' } }),
  })
  assert.equal(blocked.status, 'TOOL_NOT_ALLOWED')
  q.db.close()
})

test('pwa: serves manifest/SW, blocks unauthenticated API, and completes 1-tap HMAC approval flow', async () => {
  const q = new Missions(':memory:')
  const mem = new JarvisMemory(q.db)
  const gate = new ApprovalGate(q.db, 'kmj-test-secret-0123456789abcdef')
  const reg = new ToolRegistry(q.db)
  const hb = new Heartbeat(q.db)
  registerDefaultTools(reg)

  const prop = gate.propose({ tier: TIERS.C, action: 'prod.activate', target: 'kmj-main-platform@c65aa24d' })
  const token = 'kristi-app-token-0123456789abcdef'
  const server = createKristiMobileApp({ appToken: token, queue: q, memory: mem, gate, registry: reg, heartbeat: hb })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`

  try {
    // Public installable PWA shell assets
    assert.equal((await fetch(base + '/')).status, 200)
    const manifest = await (await fetch(base + '/manifest.json')).json()
    assert.equal(manifest.display, 'standalone')
    assert.equal((await fetch(base + '/sw.js')).status, 200)

    // Unauthenticated API rejected
    assert.equal((await fetch(base + '/api/state')).status, 401)

    const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    const state = await (await fetch(base + '/api/state', { headers: auth })).json()
    assert.equal(state.approvals.length, 1)
    assert.equal(state.approvals[0].id, prop.id)

    // Hinglish 0-token chat
    const chat = await (await fetch(base + '/api/chat', {
      method: 'POST', headers: auth, body: JSON.stringify({ text: 'kaam batao' }),
    })).json()
    assert.equal(chat.mode, 'deterministic')

    // 1-tap approval + replay protection
    const ok = await (await fetch(base + '/api/approve', {
      method: 'POST', headers: auth, body: JSON.stringify({ id: prop.id, token: prop.token }),
    })).json()
    assert.equal(ok.ok, true)
    const replay = await fetch(base + '/api/approve', {
      method: 'POST', headers: auth, body: JSON.stringify({ id: prop.id, token: prop.token }),
    })
    assert.equal(replay.status, 400)
  } finally {
    server.close()
    q.db.close()
  }
})
