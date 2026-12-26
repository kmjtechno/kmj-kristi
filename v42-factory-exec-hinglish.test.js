// Kristi AI v4.2 Phase 3 Tests: Real 1-Tap factory.create_project materialization + 0-Token Hinglish Dev/Factory commands.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { DreamEngine } from './dream-engine.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v4.2 Phase 3: Hinglish 0-token Dev/Factory commands + 1-Tap HMAC Approval materializes greenfield KMJ project on disk', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v42-'))
  const projectsDir = join(dir, 'projects')
  try {
    const queue = new Missions(join(dir, 'missions.db'))
    const memory = new JarvisMemory(queue.db)
    const gate = new ApprovalGate(queue.db, 'phase3-approval-secret-2026-kmj')
    const registry = new ToolRegistry(queue.db)
    const heartbeat = new Heartbeat(queue.db)
    const dream = new DreamEngine(queue.db)

    const appToken = 'phase3-app-token-1234567890'
    const server = createKristiMobileApp({ appToken, queue, memory, gate, registry, heartbeat, dream, projectsDir })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    const base = `http://127.0.0.1:${port}`
    const auth = { Authorization: `Bearer ${appToken}`, 'Content-Type': 'application/json' }

    try {
      // 1. Hinglish 0-token "dev fleet"
      const fleetChat = await (await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ text: 'dev fleet' }),
      })).json()
      assert.equal(fleetChat.mode, 'instant')
      assert.equal(fleetChat.route, 'kristi_dev_fleet')
      assert.match(fleetChat.reply, /kmj-main-platform/)
      assert.match(fleetChat.reply, /kmj-omnidesk/)

      // 2. Hinglish 0-token "factory blueprints"
      const bpChat = await (await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ text: 'factory blueprints' }),
      })).json()
      assert.equal(bpChat.mode, 'instant')
      assert.equal(bpChat.route, 'kristi_factory_blueprints')
      assert.match(bpChat.reply, /node24-zero-dep-service/)
      assert.match(bpChat.reply, /rust-desktop-app/)

      // 3. Hinglish 0-token "naya project banao kmj-voice-hub node24-zero-dep-service"
      const propChat = await (await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ text: 'naya project banao kmj-voice-hub node24-zero-dep-service' }),
      })).json()
      assert.equal(propChat.mode, 'instant')
      assert.equal(propChat.route, 'kristi_factory_propose')
      assert.match(propChat.reply, /kmjtechno\/kmj-voice-hub/)

      // 4. Fetch pending Tier-C approval from /api/state and 1-tap Approve via /api/approve
      const state = await (await fetch(`${base}/api/state`, { headers: auth })).json()
      const pend = state.approvals.find(a => a.action === 'factory.create_project')
      assert.ok(pend)

      const appRes = await (await fetch(`${base}/api/approve`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ id: pend.id, sig: pend.sig }),
      })).json()
      assert.equal(appRes.ok, true)
      assert.equal(appRes.execution.executed, true)
      assert.equal(appRes.execution.status, 'EXECUTED')

      // 5. Verify real files materialized on disk inside projectsDir/kmj-voice-hub
      const projPath = join(projectsDir, 'kmj-voice-hub')
      assert.equal(existsSync(join(projPath, 'AGENTS.md')), true)
      assert.equal(existsSync(join(projPath, 'CLAUDE.md')), true)
      assert.equal(existsSync(join(projPath, 'SECURITY.md')), true)
      assert.equal(existsSync(join(projPath, 'CODEOWNERS')), true)
      assert.equal(existsSync(join(projPath, 'features.json')), true)
      assert.equal(existsSync(join(projPath, '.github/workflows/ci.yml')), true)
      assert.equal(existsSync(join(projPath, 'src/index.js')), true)
      assert.equal(existsSync(join(projPath, 'tests/health.test.js')), true)
      const ciYml = readFileSync(join(projPath, '.github/workflows/ci.yml'), 'utf8')
      assert.match(ciYml, /gitleaks\/gitleaks-action@v3/)
    } finally {
      await new Promise(resolve => server.close(resolve))
      queue.db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
