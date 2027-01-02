// Kristi AI v8.0 24x7 Multi-Repo Autonomous Dev Orchestrator (Zero npm dependencies).
// Implements OWASP ASI01 Intent Capsules, OpenHands V1 5-Pattern CodingStuckDetector, and bounded 3-attempt CI Self-Heal Loop.
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { redactSecrets, truncateBoundedOutput } from './adapters.js'

export const KMJ_REPO_FLEET = Object.freeze([
  { id: 'kmj-main-platform', repo: 'kmjtechno/kmj-main-platform', device: 'kmj-elite-main-platform', host: 'KMJ-elite', stack: 'php-nginx-postgres', githubBridge: true, autonomousCapable: true },
  { id: 'kmj-kristi', repo: 'kmjtechno/kmj-kristi', device: 'kmj-kristi-kmj-elite', host: 'KMJ-elite', stack: 'node24-sqlite-esm', githubBridge: true, autonomousCapable: true },
  { id: 'kmj-codebridge', repo: 'kmjtechno/kmj-codebridge', device: 'kmj-codebridge-elite', host: 'KMJ-elite', stack: 'node-mcp-gateway', githubBridge: true, autonomousCapable: true },
  { id: 'kmj-mail-engine', repo: 'kmjtechno/kmj-mail-engine', device: 'kmj-mail-engine-kmj-elite', host: 'KMJ-elite', stack: 'python-postfix-ci', githubBridge: true, autonomousCapable: true },
  { id: 'kmj-cloudos', repo: 'kmjtechno/kmj-cloudos', device: 'kmj-elite-cloudos', host: 'KMJ-elite', stack: 'python-libvirt', githubBridge: true, autonomousCapable: true },
  { id: 'kmj-omnidesk', repo: 'kmjtechno/kmj-omnidesk', device: 'kmj-kmj-omnidesk-desktop-5fvjmet', host: 'desktop-5fvjmet', stack: 'rust-windows-msix', githubBridge: true, autonomousCapable: true },
  { id: 'kmj-calibration-studio', repo: 'kmjtechno/kmj-calibration-studio', device: 'kmj-kmj-calibration-studio-desktop-5fvjmet', host: 'desktop-5fvjmet', stack: 'cpp-qt-python', githubBridge: true, autonomousCapable: true },
  { id: 'kmj-cinecore', repo: 'kmjtechno/kmj-cinecore', device: 'kmj-kmj-cinecore-desktop-5fvjmet', host: 'desktop-5fvjmet', stack: 'cpp-qt-cinema', githubBridge: true, autonomousCapable: true },
])

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function sha256(value) {
  return createHash('sha256').update(typeof value === 'string' ? value : canonical(value)).digest('hex')
}

// OWASP ASI01: Cryptographically signed Intent Capsule binding goal, allowed repos, and diff bounds.
export function createIntentCapsule({
  missionId = randomUUID(),
  goal,
  allowedRepos = [],
  maxDiffLines = 600,
  maxCiAttempts = 3,
  ttlMs = 4 * 3600000,
  secret,
  now = Date.now(),
}) {
  if (!secret || String(secret).length < 16) throw Error('CAPSULE_SECRET_TOO_SHORT')
  const cleanGoal = String(goal ?? '').trim().slice(0, 400)
  if (!cleanGoal) throw Error('CAPSULE_GOAL_REQUIRED')
  const repos = [...new Set((Array.isArray(allowedRepos) ? allowedRepos : []).map(r => String(r).trim()).filter(Boolean))].sort()
  if (!repos.length) throw Error('CAPSULE_ALLOWED_REPOS_REQUIRED')

  const payload = {
    missionId: String(missionId),
    goal: cleanGoal,
    allowedRepos: repos,
    maxDiffLines: Math.max(20, Math.min(2000, Number(maxDiffLines) || 600)),
    maxCiAttempts: Math.max(1, Math.min(5, Number(maxCiAttempts) || 3)),
    createdMs: now,
    expiresMs: now + Math.max(60000, Math.min(24 * 3600000, Number(ttlMs) || 4 * 3600000)),
  }
  const signature = createHmac('sha256', String(secret)).update(canonical(payload)).digest('hex')
  return { payload, signature }
}

export function verifyIntentCapsule(capsule, { secret, targetRepo = null, diffLines = 0, now = Date.now() } = {}) {
  if (!capsule?.payload || !capsule?.signature || !secret) {
    return { valid: false, reason: 'CAPSULE_MISSING' }
  }
  const expected = Buffer.from(createHmac('sha256', String(secret)).update(canonical(capsule.payload)).digest('hex'), 'utf8')
  const provided = Buffer.from(String(capsule.signature), 'utf8')
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return { valid: false, reason: 'CAPSULE_SIGNATURE_INVALID' }
  }
  if (now > capsule.payload.expiresMs) {
    return { valid: false, reason: 'CAPSULE_EXPIRED' }
  }
  if (targetRepo && !capsule.payload.allowedRepos.includes(targetRepo)) {
    return { valid: false, reason: 'REPO_OUT_OF_SCOPE' }
  }
  if (Number(diffLines) > capsule.payload.maxDiffLines) {
    return { valid: false, reason: 'DIFF_LIMIT_EXCEEDED' }
  }
  return { valid: true, reason: 'OK', payload: capsule.payload }
}

// OpenHands V1 5-Pattern CodingStuckDetector:
// 1) Repeating action-observation (4+), 2) Repeating action-error (3+), 3) Agent monologue (3+),
// 4) Alternating ping-pong loop (6+), 5) Context overflow guard + bounded consecutive-read guard (default 6).
export class CodingStuckDetector {
  constructor({
    maxSteps = 20,
    maxRepeats = 4,
    maxErrorRepeats = 3,
    maxMonologue = 3,
    maxAlternating = 6,
    maxConsecutiveReads = 6,
    maxContextTokens = 120000,
  } = {}) {
    this.maxSteps = maxSteps
    this.maxRepeats = maxRepeats
    this.maxErrorRepeats = maxErrorRepeats
    this.maxMonologue = maxMonologue
    this.maxAlternating = maxAlternating
    this.maxConsecutiveReads = maxConsecutiveReads
    this.maxContextTokens = maxContextTokens
    this.steps = 0
    this.consecutiveReads = 0
    this.consecutiveMonologue = 0
    this.seen = new Map()
    this.seenErrors = new Map()
    this.history = []
  }

  record({ tool, args = {}, outcome = '', kind = 'write', error = null, contextTokens = 0 }) {
    this.steps++
    if (this.steps > this.maxSteps) return { stuck: true, reason: 'MAX_CODING_STEPS_EXCEEDED' }
    if (Number(contextTokens) > this.maxContextTokens) {
      return { stuck: true, reason: 'CONTEXT_OVERFLOW_GUARD' }
    }

    if (kind === 'monologue') {
      this.consecutiveMonologue++
      if (this.consecutiveMonologue >= this.maxMonologue) {
        return { stuck: true, reason: 'AGENT_MONOLOGUE_LOOP' }
      }
    } else {
      this.consecutiveMonologue = 0
    }

    if (kind === 'read') {
      this.consecutiveReads++
      if (this.consecutiveReads > this.maxConsecutiveReads) {
        return { stuck: true, reason: 'FORCE_PATCH_AFTER_CONSECUTIVE_READS' }
      }
    } else if (kind !== 'monologue') {
      this.consecutiveReads = 0
    }

    if (error) {
      const errSig = sha256({ tool, error: String(error).slice(0, 300) })
      const errCount = (this.seenErrors.get(errSig) ?? 0) + 1
      this.seenErrors.set(errSig, errCount)
      if (errCount >= this.maxErrorRepeats) {
        return { stuck: true, reason: 'REPEATED_ACTION_ERROR' }
      }
    }

    const sig = sha256({ tool, args, outcome })
    const count = (this.seen.get(sig) ?? 0) + 1
    this.seen.set(sig, count)
    if (count >= this.maxRepeats) return { stuck: true, reason: 'REPEATED_ACTION_OBSERVATION' }

    this.history.push(sig)
    if (this.history.length >= this.maxAlternating) {
      const tail = this.history.slice(-this.maxAlternating)
      const isPingPong = tail[0] !== tail[1] && tail.every((s, idx) => s === tail[idx % 2])
      if (isPingPong) return { stuck: true, reason: 'ALTERNATING_PING_PONG_LOOP' }
    }
    return {
      stuck: false,
      steps: this.steps,
      consecutiveReads: this.consecutiveReads,
      consecutiveMonologue: this.consecutiveMonologue,
    }
  }
}

// Bounded 3-attempt CI Self-Heal Loop with [ci-auto-fix] self-trigger guard, same-SHA flake detection, and live CodeBridge log triage.
export class CiSelfHealLoop {
  constructor(db, { maxAttempts = 3 } = {}) {
    this.db = db
    this.maxAttempts = Math.max(1, Math.min(5, Number(maxAttempts) || 3))
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS dev_ci_repairs(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        repo TEXT NOT NULL,
        pr_number INTEGER NOT NULL,
        head_sha TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_conclusion TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('repairing','green','flaky_quarantine','escalated')),
        updated_ms INTEGER NOT NULL,
        UNIQUE(repo, pr_number)
      );
      CREATE TABLE IF NOT EXISTS dev_ci_observations(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        repo TEXT NOT NULL,
        pr_number INTEGER NOT NULL,
        head_sha TEXT NOT NULL,
        conclusion TEXT NOT NULL,
        ts_ms INTEGER NOT NULL
      );
    `)
  }

  evaluate({ repo, prNumber, headSha, conclusion, commitMessage = '', now = Date.now() }) {
    const cleanRepo = String(repo ?? '').trim()
    const pr = Number(prNumber)
    const sha = String(headSha ?? '').trim()
    const res = String(conclusion ?? '').trim().toLowerCase()
    if (!cleanRepo || !Number.isInteger(pr) || pr <= 0 || !sha) throw Error('INVALID_CI_EVENT')

    // Prevent infinite self-triggering CI loops on auto-fix commits
    const isAutoFixCommit = /\[ci-auto-fix\]/i.test(String(commitMessage))

    const priorOnSameSha = this.db.prepare(
      'SELECT DISTINCT conclusion FROM dev_ci_observations WHERE repo=? AND pr_number=? AND head_sha=?'
    ).all(cleanRepo, pr, sha).map(r => r.conclusion)

    this.db.prepare(
      'INSERT INTO dev_ci_observations(repo, pr_number, head_sha, conclusion, ts_ms) VALUES(?,?,?,?,?)'
    ).run(cleanRepo, pr, sha, res, now)

    const existing = this.db.prepare(
      'SELECT * FROM dev_ci_repairs WHERE repo=? AND pr_number=?'
    ).get(cleanRepo, pr)

    // Same commit SHA failed and later passed => flaky test, never blindly auto-merge!
    if (res === 'success' && priorOnSameSha.includes('failure')) {
      this.db.prepare(
        `INSERT INTO dev_ci_repairs(repo, pr_number, head_sha, attempts, last_conclusion, status, updated_ms)
         VALUES(?,?,?,0,?,'flaky_quarantine',?)
         ON CONFLICT(repo, pr_number) DO UPDATE SET head_sha=excluded.head_sha, last_conclusion=excluded.last_conclusion, status='flaky_quarantine', updated_ms=excluded.updated_ms`
      ).run(cleanRepo, pr, sha, res, now)
      return { action: 'QUARANTINE_FLAKY', status: 'flaky_quarantine', attempts: existing?.attempts ?? 0, reason: 'SAME_SHA_FAIL_AND_PASS' }
    }

    if (res === 'success') {
      this.db.prepare(
        `INSERT INTO dev_ci_repairs(repo, pr_number, head_sha, attempts, last_conclusion, status, updated_ms)
         VALUES(?,?,?,0,?,'green',?)
         ON CONFLICT(repo, pr_number) DO UPDATE SET head_sha=excluded.head_sha, last_conclusion=excluded.last_conclusion, status='green', updated_ms=excluded.updated_ms`
      ).run(cleanRepo, pr, sha, res, now)
      return { action: 'READY_FOR_MERGE_GATE', status: 'green', attempts: existing?.attempts ?? 0 }
    }

    const nextAttempts = (existing?.attempts ?? 0) + 1
    if (nextAttempts > this.maxAttempts || (isAutoFixCommit && nextAttempts >= this.maxAttempts)) {
      this.db.prepare(
        `INSERT INTO dev_ci_repairs(repo, pr_number, head_sha, attempts, last_conclusion, status, updated_ms)
         VALUES(?,?,?,?,?,'escalated',?)
         ON CONFLICT(repo, pr_number) DO UPDATE SET head_sha=excluded.head_sha, attempts=excluded.attempts, last_conclusion=excluded.last_conclusion, status='escalated', updated_ms=excluded.updated_ms`
      ).run(cleanRepo, pr, sha, nextAttempts, res, now)
      return { action: 'ESCALATE_TO_OWNER', status: 'escalated', attempts: nextAttempts, reason: 'MAX_CI_REPAIR_ATTEMPTS_REACHED' }
    }

    this.db.prepare(
      `INSERT INTO dev_ci_repairs(repo, pr_number, head_sha, attempts, last_conclusion, status, updated_ms)
       VALUES(?,?,?,?,?,'repairing',?)
       ON CONFLICT(repo, pr_number) DO UPDATE SET head_sha=excluded.head_sha, attempts=excluded.attempts, last_conclusion=excluded.last_conclusion, status='repairing', updated_ms=excluded.updated_ms`
    ).run(cleanRepo, pr, sha, nextAttempts, res, now)

    return {
      action: 'DISPATCH_WORKTREE_REPAIR',
      status: 'repairing',
      attempts: nextAttempts,
      remaining: this.maxAttempts - nextAttempts,
      commitTag: '[ci-auto-fix]',
    }
  }

  async triageAndPlanRepair({
    mcpBridge,
    repo,
    prNumber,
    headSha,
    jobId = null,
    conclusion = 'failure',
    commitMessage = '',
    now = Date.now(),
  }) {
    const decision = this.evaluate({ repo, prNumber, headSha, conclusion, commitMessage, now })
    if (decision.action !== 'DISPATCH_WORKTREE_REPAIR' || typeof mcpBridge !== 'function') {
      return { decision, logExcerpt: null, untrusted: true }
    }
    let rawLog = ''
    try {
      if (jobId) {
        const res = await mcpBridge('github_actions_failed_job_triage', {
          repository: repo,
          pullNumber: Number(prNumber),
          jobId: Number(jobId),
        })
        rawLog = typeof res === 'string' ? res : JSON.stringify(res)
      } else {
        const ci = await mcpBridge('github_pull_request_ci', {
          repository: repo,
          number: Number(prNumber),
        })
        rawLog = typeof ci === 'string' ? ci : JSON.stringify(ci)
      }
    } catch (err) {
      rawLog = `CI_TRIAGE_ERROR: ${err?.message || 'unknown'}`
    }
    return {
      decision,
      logExcerpt: truncateBoundedOutput(redactSecrets(rawLog), 8000),
      untrusted: true,
    }
  }

  summary(limit = 20) {
    return this.db.prepare(
      'SELECT repo, pr_number, head_sha, attempts, last_conclusion, status, updated_ms FROM dev_ci_repairs ORDER BY updated_ms DESC LIMIT ?'
    ).all(Math.max(1, Math.min(50, Number(limit) || 20)))
  }
}

export function findFleetRepo(idOrSlug) {
  const q = String(idOrSlug ?? '').trim().toLowerCase()
  return KMJ_REPO_FLEET.find(r => r.id === q || r.repo.toLowerCase() === q) || null
}
