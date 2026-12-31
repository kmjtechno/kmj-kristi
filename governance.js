// Tier A-D Cryptographic Approval Gate (ADR-005 + CaMeL Rule-of-Two) & StuckDetector.
// Zero external dependencies; uses Node.js 24 node:crypto + node:sqlite.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const TIERS = Object.freeze({
  A: 'A', // Auto read-only / local pure
  B: 'B', // Auto bounded reversible sandbox (worktree / draft)
  C: 'C', // 1-tap HMAC approval required (PR merge, deploy, customer send, service restart)
  D: 'D', // Hard-locked irreversible / financial / security mutation
})

function sha256(value) {
  return createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value ?? null)).digest('hex')
}

export class ApprovalGate {
  constructor(db, secret) {
    if (!secret || String(secret).length < 16) throw Error('HMAC secret >=16 chars required')
    this.db = db
    this.secret = String(secret)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS pending_approvals(
        id TEXT PRIMARY KEY,
        tier TEXT NOT NULL CHECK(tier IN ('A','B','C','D')),
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        target_hash TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        payload_json TEXT,
        diff_summary TEXT NOT NULL,
        origin TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','expired','auto')),
        expires_ms INTEGER NOT NULL,
        created_ms INTEGER NOT NULL,
        decided_ms INTEGER
      );
      CREATE TABLE IF NOT EXISTS action_receipts(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        approval_id TEXT NOT NULL,
        tier TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        status TEXT NOT NULL,
        rollback_ref TEXT,
        ts_ms INTEGER NOT NULL
      );
    `)
    const cols = this.db.prepare('PRAGMA table_info(pending_approvals)').all()
    if (!cols.some(c => c.name === 'payload_json')) {
      this.db.exec('ALTER TABLE pending_approvals ADD COLUMN payload_json TEXT')
    }
  }

  sign(id, action, targetHash, payloadHash, expiresMs) {
    return createHmac('sha256', this.secret)
      .update(`${id}|${action}|${targetHash}|${payloadHash}|${expiresMs}`)
      .digest('hex')
      .slice(0, 32)
  }

  propose({ tier, action, target, targetHash = '', payload = {}, diffSummary = '', origin = 'owner', tainted = false, fromVoice = false, ttlMs = 600000, now = Date.now() }) {
    if (!TIERS[tier]) throw Error('Unknown governance tier')
    // Structural CaMeL / Rule-of-Two defense: untrusted or tainted context can never propose Tier C/D mutations.
    if ((origin === 'untrusted' || tainted) && (tier === 'C' || tier === 'D')) {
      throw Error('UNTRUSTED_TAINT_BLOCKED')
    }
    // Never allow Tier D execution from raw voice or non-owner origin.
    if (tier === 'D' && (fromVoice || origin !== 'owner')) {
      throw Error('TIER_D_HARD_LOCKED')
    }
    const id = randomBytes(4).toString('hex')
    const tHash = String(targetHash || sha256(target))
    const pHash = sha256(payload)
    const rawPayload = typeof payload === 'string' ? payload : JSON.stringify(payload ?? {})
    const storedPayload = rawPayload.length <= 32768 ? rawPayload : null
    const expiresMs = now + Math.max(30000, Math.min(900000, Number(ttlMs) || 600000))
    const auto = tier === 'A' || tier === 'B'
    const status = auto ? 'auto' : 'pending'
    this.db.prepare(
      `INSERT INTO pending_approvals(id, tier, action, target, target_hash, payload_hash, payload_json, diff_summary, origin, status, expires_ms, created_ms, decided_ms)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(id, tier, action, target, tHash, pHash, storedPayload, String(diffSummary).slice(0, 500), origin, status, expiresMs, now, auto ? now : null)

    if (auto) {
      this.recordReceipt({ approvalId: id, tier, action, target, status: 'auto_approved', rollbackRef: null, now })
      return { id, tier, status: 'auto', callbackData: null, token: null }
    }
    const token = this.sign(id, action, tHash, pHash, expiresMs)
    // Telegram callback_data is strictly <= 64 bytes: "ok:<8hex>:<32hex>" = 44 bytes.
    return { id, tier, status: 'pending', token, callbackData: `ok:${id}:${token}`, expiresMs }
  }

  approve(id, token, currentTargetHash = null, now = Date.now()) {
    const row = this.db.prepare('SELECT * FROM pending_approvals WHERE id=?').get(id)
    if (!row) throw Error('APPROVAL_NOT_FOUND')
    if (row.status !== 'pending') throw Error('APPROVAL_ALREADY_CONSUMED')
    if (now > row.expires_ms) {
      this.db.prepare("UPDATE pending_approvals SET status='expired', decided_ms=? WHERE id=?").run(now, id)
      throw Error('APPROVAL_EXPIRED')
    }
    if (currentTargetHash !== null && currentTargetHash !== row.target_hash) {
      throw Error('TARGET_DRIFT_ABORT')
    }
    const expected = Buffer.from(this.sign(row.id, row.action, row.target_hash, row.payload_hash, row.expires_ms), 'utf8')
    const provided = Buffer.from(String(token ?? ''), 'utf8')
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
      throw Error('INVALID_APPROVAL_TOKEN')
    }
    let payload = {}
    if (row.payload_json !== null && row.payload_json !== undefined) {
      let parsed = row.payload_json
      try { parsed = JSON.parse(row.payload_json) } catch {}
      if (sha256(parsed) !== row.payload_hash && sha256(row.payload_json) !== row.payload_hash) {
        throw Error('PAYLOAD_INTEGRITY_MISMATCH')
      }
      payload = parsed
    }
    const changed = this.db.prepare(
      "UPDATE pending_approvals SET status='approved', decided_ms=? WHERE id=? AND status='pending'"
    ).run(now, id).changes
    if (changed !== 1) throw Error('APPROVAL_RACE_REJECTED')
    this.recordReceipt({ approvalId: id, tier: row.tier, action: row.action, target: row.target, status: 'approved', rollbackRef: null, now })
    return { id: row.id, tier: row.tier, action: row.action, target: row.target, status: 'approved', payload }
  }

  reject(id, now = Date.now()) {
    const changed = this.db.prepare(
      "UPDATE pending_approvals SET status='rejected', decided_ms=? WHERE id=? AND status='pending'"
    ).run(now, id).changes
    if (changed === 1) {
      const row = this.db.prepare('SELECT tier, action, target FROM pending_approvals WHERE id=?').get(id)
      this.recordReceipt({ approvalId: id, tier: row.tier, action: row.action, target: row.target, status: 'rejected', rollbackRef: null, now })
    }
    return changed === 1
  }

  listPending(now = Date.now()) {
    return this.db.prepare(
      "SELECT id, tier, action, target, diff_summary, expires_ms FROM pending_approvals WHERE status='pending' AND expires_ms > ? ORDER BY created_ms DESC LIMIT 20"
    ).all(now)
  }

  recordReceipt({ approvalId, tier, action, target, status, rollbackRef = null, now = Date.now() }) {
    this.db.prepare(
      'INSERT INTO action_receipts(approval_id, tier, action, target, status, rollback_ref, ts_ms) VALUES(?,?,?,?,?,?,?)'
    ).run(approvalId, tier, action, target, status, rollbackRef, now)
  }
}

// OpenHands-inspired StuckDetector: halts runaway tool loops before burning $0 Groq/OpenRouter daily quota.
export class StuckDetector {
  constructor(maxRepeats = 4, maxSteps = 6) {
    this.maxRepeats = maxRepeats
    this.maxSteps = maxSteps
    this.seen = new Map()
    this.steps = 0
  }

  record(tool, args, outcome = '') {
    this.steps++
    if (this.steps > this.maxSteps) return { stuck: true, reason: 'MAX_STEPS_EXCEEDED' }
    const sig = sha256({ tool, args, outcome })
    const count = (this.seen.get(sig) ?? 0) + 1
    this.seen.set(sig, count)
    if (count >= this.maxRepeats) return { stuck: true, reason: 'REPEATED_ACTION_OBSERVATION' }
    return { stuck: false, count, steps: this.steps }
  }
}
