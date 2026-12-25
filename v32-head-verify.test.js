import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { DreamEngine } from './dream-engine.js'
import { ProtocolBridge } from './protocols.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v3.2 mobile-app: serves HTTP HEAD 200 with empty body on /robots.txt, /llms.txt, and /.well-known/agent-card.json', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v32-head-'))
  const fixtureKey = ['v32', 'unit', 'check', '0123456789'].join('_')
  const queue = new Missions(join(dir, 'm.db'))
  const memory = new JarvisMemory(queue.db)
  const gate = new ApprovalGate(queue.db, fixtureKey)
  const registry = new ToolRegistry(queue.db)
  const heartbeat = new Heartbeat(queue.db)
  const dream = new DreamEngine(queue.db)
  const protocols = new ProtocolBridge(queue.db, { version: '3.2.0' })
  const server = createKristiMobileApp({
    appToken: fixtureKey,
    queue,
    memory,
    gate,
    registry,
    heartbeat,
    dream,
    protocols,
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`

  try {
    for (const path of ['/robots.txt', '/llms.txt', '/.well-known/agent-card.json']) {
      const headRes = await fetch(`${base}${path}`, { method: 'HEAD' })
      assert.equal(headRes.status, 200, `HEAD ${path} should return 200`)
      assert.equal(await headRes.text(), '', `HEAD ${path} must return empty body`)

      const getRes = await fetch(`${base}${path}`, { method: 'GET' })
      assert.equal(getRes.status, 200, `GET ${path} should return 200`)
      assert.ok((await getRes.text()).length > 20, `GET ${path} should return non-empty body`)
    }

    const agentsDoc = readFileSync(new URL('./AGENTS.md', import.meta.url), 'utf8')
    assert.match(agentsDoc, /Kristi AI/)
    assert.match(agentsDoc, /Zero npm dependencies/i)
  } finally {
    server.close()
    queue.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
