// Zero-Dependency Recurring Autonomous Routine Engine for Kristi v2.3.
// Strictly allowlisted Tier-A actions with minimum 5-minute interval guard to prevent runaway loops.
import { randomUUID } from 'node:crypto'

export const ALLOWED_ROUTINE_ACTIONS = Object.freeze([
  'briefing.full',
  'host.vitals',
  'site.health',
  'ssl.health',
  'services.health',
  'dream.consolidate',
  'growth.audit',
  'dev.ci_watch',
  'ecosystem.scan',
  'supreme.cycle',
])

export class RoutineEngine {
  constructor(db) {
    this.db = db
    db.exec(`CREATE TABLE IF NOT EXISTS jarvis_routines (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      action TEXT NOT NULL,
      interval_min INTEGER NOT NULL,
      notify_push INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      run_count INTEGER NOT NULL DEFAULT 0,
      last_run_ms INTEGER,
      next_run_ms INTEGER NOT NULL,
      last_result TEXT,
      created_ms INTEGER NOT NULL
    )`)
  }

  add({ name, action, intervalMin = 60, notifyPush = false, now = Date.now() }) {
    const cleanAction = String(action ?? '').trim().toLowerCase()
    if (!ALLOWED_ROUTINE_ACTIONS.includes(cleanAction)) {
      throw Error(`UNSUPPORTED_ROUTINE_ACTION: ${cleanAction}`)
    }
    const mins = Math.max(5, Math.min(1440, Math.round(Number(intervalMin) || 60)))
    const cleanName = String(name ?? cleanAction).trim().slice(0, 80) || cleanAction
    const id = 'rtn-' + randomUUID().slice(0, 8)
    const nextRun = now + mins * 60000
    this.db.prepare(`
      INSERT INTO jarvis_routines(id, name, action, interval_min, notify_push, enabled, run_count, last_run_ms, next_run_ms, last_result, created_ms)
      VALUES (?, ?, ?, ?, ?, 1, 0, NULL, ?, NULL, ?)
    `).run(id, cleanName, cleanAction, mins, notifyPush ? 1 : 0, nextRun, now)
    return { id, name: cleanName, action: cleanAction, intervalMin: mins, notifyPush: Boolean(notifyPush), nextRunMs: nextRun }
  }

  list(limit = 30) {
    return this.db.prepare(
      'SELECT id, name, action, interval_min, notify_push, enabled, run_count, last_run_ms, next_run_ms, last_result, created_ms FROM jarvis_routines ORDER BY created_ms DESC LIMIT ?'
    ).all(limit)
  }

  toggle(id, enabled) {
    const val = enabled ? 1 : 0
    return this.db.prepare('UPDATE jarvis_routines SET enabled=? WHERE id=?').run(val, String(id ?? '')).changes > 0
  }

  remove(id) {
    return this.db.prepare('DELETE FROM jarvis_routines WHERE id=?').run(String(id ?? '')).changes > 0
  }

  async runDue({ executeAction, onNotify = null, now = Date.now() }) {
    const due = this.db.prepare(
      'SELECT * FROM jarvis_routines WHERE enabled=1 AND next_run_ms <= ? ORDER BY next_run_ms ASC LIMIT 10'
    ).all(now)
    const ran = []
    for (const r of due) {
      let out = ''
      let failed = false
      try {
        out = String(await executeAction(r.action) ?? 'OK').slice(0, 300)
      } catch (err) {
        failed = true
        out = `ERROR: ${err?.message || 'failed'}`.slice(0, 300)
      }
      const nextMs = now + r.interval_min * 60000
      this.db.prepare(
        'UPDATE jarvis_routines SET run_count = run_count + 1, last_run_ms=?, next_run_ms=?, last_result=? WHERE id=?'
      ).run(now, nextMs, out, r.id)
      const entry = { id: r.id, name: r.name, action: r.action, result: out, failed, nextRunMs: nextMs }
      ran.push(entry)
      if ((r.notify_push || failed) && typeof onNotify === 'function') {
        await Promise.resolve(onNotify(entry)).catch(() => {})
      }
    }
    return ran
  }
}
