// Kristi AI v4.0 24x7 Multi-Repo Autonomous Dev Orchestrator (Zero npm dependencies).
// Implements OWASP ASI01 Intent Capsules, OpenHands-style CodingStuckDetector, and bounded 3-attempt CI Self-Heal Loop.
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'

export const KMJ_REPO_FLEET = Object.freeze([
  { id: 'kmj-main-platform', repo: 'kmjtechno/kmj-main-platform', device: 'kmj-elite-main-platform', host: 'KMJ-elite', stack: 'php-nginx-postgres', githubBridge: true },
  { id: 'kmj-kristi', repo: 'kmjtechno/kmj-kristi', device: 'kmj-kristi-kmj-elite', host: 'KMJ-elite', stack: 'node24-sqlite-esm', githubBridge: false },
  { id: 'kmj-codebridge', repo: 'kmjtechno/kmj-codebridge', device: 'kmj-codebridge-elite', host: 'KMJ-elite', stack: 'node-mcp-gateway', githubBridge: true },
  { id: 'kmj-mail-engine', repo: 'kmjtechno/kmj-mail-engine', device: 'kmj-mail-engine-kmj-elite', host: 'KMJ-elite', stack: 'python-postfix-ci', githubBridge: true },
  { id: 'kmj-cloudos', repo: 'kmjtechno/kmj-cloudos', device: 'kmj-elite-cloudos', host: 'KMJ-elite', stack: 'python-libvirt', githubBridge: false },
  { id: 'kmj-omnidesk', repo: 'kmjtechno/kmj-omnidesk', device: 'kmj-kmj-omnidesk-desktop-5fvjmet', host: 'desktop-5fvjmet', stack: 'rust-windows-msix', githubBridge: false },
  { id: 'kmj-calibration-studio', repo: 'kmjtechno/kmj-calibration-studio', device: 'kmj-kmj-calibration-studio-desktop-5fvjmet', host: 'desktop-5fvjmet', stack: 'cpp-qt-python', githubBridge: false },
  { id: 'kmj-cinecore', repo: 'kmjtechno/kmj-cinecore', device: 'kmj-kmj-cinecore-desktop-5fvjmet', host: 'desktop-5fvjmet', stack: 'cpp-qt-cinema', githubBridge: false },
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

// OpenHands-inspired dual-profile CodingStuckDetector (20 steps, 4 repeats, 6-cycle ping-pong, read-only paralysis guard).
export class CodingStuckDetector {
  constructor({ maxSteps = 20, maxRepeats = 4, maxAlternating = 6, maxConsecutiveReads = 2 } = {}) {
    this.maxSteps = maxSteps
    this.maxRepeats = maxRepeats
    this.maxAlternating = maxAlternating
    this.maxConsecutiveReads = maxConsecutiveReads
    this.steps = 0
    this.consecutiveReads = 0
    this.seen = new Map()
    this.history = []
  }

  record({ tool, args = {}, outcome = '', kind = 'write' }) {
    this.steps++
    if (this.steps > this.maxSteps) return { stuck: true, reason: 'MAX_CODING_STEPS_EXCEEDED' }

    if (kind === 'read') {
      this.consecutiveReads++
      if (this.consecutiveReads > this.maxConsecutiveReads) {
        return { stuck: true, reason: 'FORCE_PATCH_AFTER_CONSECUTIVE_READS' }
      }
    } else {
      this.consecutiveReads = 0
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
    return { stuck: false, steps: this.steps, consecutiveReads: this.consecutiveReads }
  }
}

// Bounded 3-attempt CI Self-Heal Loop with [ci-auto-fix] self-trigger guard and same-SHA flake detection.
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
