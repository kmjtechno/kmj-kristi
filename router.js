// Deterministic-first Jarvis Router, Dynamic Top-K FTS5 Tool Registry, and Alertmanager-style Heartbeat.
// Consumes 0 LLM tokens for known commands, standing intents, approvals, and deduplicated alerts.
import { answer as readOnlyAnswer } from './assistant.js'
import { normalizeSpokenText } from './voice-engine.js'

function ftsTokens(raw) {
  const tokens = String(raw ?? '')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 10)
  return tokens.length ? tokens.map(t => '"' + t.replace(/"/g, '""') + '"').join(' OR ') : null
}

export class ToolRegistry {
  constructor(db) {
    this.db = db
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS jarvis_tools(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        tier TEXT NOT NULL CHECK(tier IN ('A','B','C','D')),
        description TEXT NOT NULL,
        keywords TEXT NOT NULL DEFAULT '',
        schema_json TEXT NOT NULL
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS jarvis_tools_fts USING fts5(
        name, description, keywords, content='jarvis_tools', content_rowid='id', tokenize='porter unicode61'
      );
      CREATE TRIGGER IF NOT EXISTS jt_ai AFTER INSERT ON jarvis_tools BEGIN
        INSERT INTO jarvis_tools_fts(rowid, name, description, keywords) VALUES(new.id, new.name, new.description, new.keywords);
      END;
      CREATE TRIGGER IF NOT EXISTS jt_au AFTER UPDATE ON jarvis_tools BEGIN
        INSERT INTO jarvis_tools_fts(jarvis_tools_fts, rowid, name, description, keywords) VALUES('delete', old.id, old.name, old.description, old.keywords);
        INSERT INTO jarvis_tools_fts(rowid, name, description, keywords) VALUES(new.id, new.name, new.description, new.keywords);
      END;
    `)
  }

  register({ name, tier = 'A', description, keywords = '', schema = {} }) {
    this.db.prepare(
      `INSERT INTO jarvis_tools(name, tier, description, keywords, schema_json)
       VALUES(?,?,?,?,?)
       ON CONFLICT(name) DO UPDATE SET tier=excluded.tier, description=excluded.description,
         keywords=excluded.keywords, schema_json=excluded.schema_json`
    ).run(name, tier, description, keywords, JSON.stringify(schema))
  }

  // RAG-MCP pattern: retrieve only top-K (<=5) relevant schemas so prompts stay <20% of 8K TPM.
  select(query, limit = 5) {
    const q = ftsTokens(query)
    if (!q) return []
    const cap = Math.max(1, Math.min(5, Number(limit) || 5))
    return this.db.prepare(`
      SELECT t.name, t.tier, t.description, t.schema_json
      FROM jarvis_tools_fts f
      JOIN jarvis_tools t ON t.id = f.rowid
      WHERE jarvis_tools_fts MATCH ?
      ORDER BY bm25(jarvis_tools_fts, 3.0, 1.5, 2.0) ASC
      LIMIT ?
    `).all(q, cap).map(r => ({
      name: r.name,
      tier: r.tier,
      description: r.description,
      schema: JSON.parse(r.schema_json),
    }))
  }
}

export class Heartbeat {
  constructor(db, { repeatIntervalMs = 4 * 3600000, quietStartHourIst = 22, quietEndHourIst = 7 } = {}) {
    this.db = db
    this.repeatIntervalMs = repeatIntervalMs
    this.quietStartHourIst = quietStartHourIst
    this.quietEndHourIst = quietEndHourIst
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS alert_state(
        fingerprint TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        check_name TEXT NOT NULL,
        entity TEXT NOT NULL,
        severity TEXT NOT NULL CHECK(severity IN ('P0','P1','P2')),
        first_seen_ms INTEGER NOT NULL,
        last_notified_ms INTEGER NOT NULL DEFAULT 0,
        count INTEGER NOT NULL DEFAULT 1,
        active INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS alert_silences(
        id INTEGER PRIMARY KEY CHECK(id=1),
        until_ms INTEGER NOT NULL
      );
    `)
  }

  mute(minutes, now = Date.now()) {
    const until = now + Math.max(1, Number(minutes) || 60) * 60000
    this.db.prepare('INSERT OR REPLACE INTO alert_silences(id, until_ms) VALUES(1, ?)').run(until)
    return until
  }

  unmute() {
    this.db.prepare('DELETE FROM alert_silences WHERE id=1').run()
    return 0
  }

  mutedUntil(now = Date.now()) {
    const until = this.db.prepare('SELECT until_ms FROM alert_silences WHERE id=1').get()?.until_ms ?? 0
    return until > now ? until : 0
  }

  isQuietHoursIst(now = Date.now()) {
    const istMinutes = Math.floor((now + 5.5 * 3600000) / 60000) % 1440
    const hour = Math.floor(istMinutes / 60)
    const min = istMinutes % 60
    // Quiet window: 22:30 to 07:30 IST
    if (hour > this.quietStartHourIst || (hour === this.quietStartHourIst && min >= 30)) return true
    if (hour < this.quietEndHourIst || (hour === this.quietEndHourIst && min < 30)) return true
    return false
  }

  evaluate({ source, checkName, entity, severity = 'P1', rootCauseChecks = ['vps_unreachable', 'db_down'], now = Date.now() }) {
    const fp = `${source}:${checkName}:${entity}:${severity}`
    const existing = this.db.prepare('SELECT * FROM alert_state WHERE fingerprint=?').get(fp)
    if (!existing) {
      this.db.prepare(
        'INSERT INTO alert_state(fingerprint, source, check_name, entity, severity, first_seen_ms, last_notified_ms, count, active) VALUES(?,?,?,?,?,?,0,1,1)'
      ).run(fp, source, checkName, entity, severity, now)
    } else {
      this.db.prepare('UPDATE alert_state SET count=count+1, active=1 WHERE fingerprint=?').run(fp)
    }

    // Global mute silence (P0 still bypasses if needed; here global mute suppresses P1/P2).
    const silence = this.db.prepare('SELECT until_ms FROM alert_silences WHERE id=1').get()?.until_ms ?? 0
    if (severity !== 'P0' && now < silence) return { notify: false, reason: 'SILENCED' }

    // Inhibition rule: suppress symptom alerts when a root-cause alert is active on the same entity.
    if (!rootCauseChecks.includes(checkName)) {
      const rootActive = this.db.prepare(
        `SELECT 1 FROM alert_state WHERE entity=? AND active=1 AND check_name IN (${rootCauseChecks.map(() => '?').join(',')}) LIMIT 1`
      ).get(entity, ...rootCauseChecks)
      if (rootActive) return { notify: false, reason: 'INHIBITED_BY_ROOT_CAUSE' }
    }

    // Quiet hours: only P0 bypasses 22:30-07:30 IST.
    if (severity !== 'P0' && this.isQuietHoursIst(now)) {
      return { notify: false, reason: 'QUEUED_FOR_MORNING_DIGEST' }
    }

    // Deduplication / repeat_interval check.
    const lastNotified = existing?.last_notified_ms ?? 0
    if (lastNotified && (now - lastNotified) < this.repeatIntervalMs) {
      return { notify: false, reason: 'DEDUPLICATED_REPEAT_WINDOW' }
    }

    this.db.prepare('UPDATE alert_state SET last_notified_ms=? WHERE fingerprint=?').run(now, fp)
    return { notify: true, fingerprint: fp, severity }
  }

  resolve(source, checkName, entity, severity = 'P1') {
    const fp = `${source}:${checkName}:${entity}:${severity}`
    this.db.prepare('UPDATE alert_state SET active=0 WHERE fingerprint=?').run(fp)
  }
}

export function routeOwnerMessage(input, { queue, remote = null, memory = null, gate = null, registry = null, heartbeat = null, now = Date.now() }) {
  const rawOriginal = String(input ?? '').trim()
  const raw = rawOriginal.startsWith('/') ? rawOriginal : normalizeSpokenText(rawOriginal)
  if (!raw) return { llmRequired: false, route: 'empty', text: 'Send a command or question.' }

  // 1. 0-token governance commands (/pending, /approve, /reject, /mute)
  if (gate && /^\/pending$/i.test(raw)) {
    const items = gate.listPending(now)
    return { llmRequired: false, route: 'pending', items, text: items.length ? `${items.length} pending approvals.` : 'No pending approvals.' }
  }
  const approveMatch = gate && raw.match(/^\/approve\s+([a-f0-9]{8})\s+([a-f0-9]{32})$/i)
  if (approveMatch) {
    const res = gate.approve(approveMatch[1], approveMatch[2], null, now)
    return { llmRequired: false, route: 'approve', result: res, text: `Approved ${res.action} on ${res.target}.` }
  }
  const rejectMatch = gate && raw.match(/^\/reject\s+([a-f0-9]{8})$/i)
  if (rejectMatch) {
    const ok = gate.reject(rejectMatch[1], now)
    return { llmRequired: false, route: 'reject', ok, text: ok ? `Rejected ${rejectMatch[1]}.` : 'Approval not found or already closed.' }
  }
  const muteMatch = heartbeat && raw.match(/^\/mute\s+(\d{1,4})$/i)
  if (muteMatch) {
    const until = heartbeat.mute(Number(muteMatch[1]), now)
    return { llmRequired: false, route: 'mute', until, text: `Non-P0 alerts muted for ${muteMatch[1]} minutes.` }
  }

  // 2. 0-token memory commands (/remember title :: body, /recall query)
  const remMatch = memory && raw.match(/^\/remember\s+([^:]{1,160})::\s*(.+)$/i)
  if (remMatch) {
    const id = memory.save({ kind: 'semantic', title: remMatch[1].trim(), body: remMatch[2].trim(), origin: 'owner', importance: 0.8, now })
    return { llmRequired: false, route: 'remember', id, text: `Saved memory #${id}.` }
  }
  const recMatch = memory && raw.match(/^\/recall\s+(.+)$/i)
  if (recMatch) {
    const hits = memory.recall(recMatch[1], { limit: 3, trustedOnly: true, now })
    return { llmRequired: false, route: 'recall', hits, text: hits.length ? hits.map(h => `${h.title}: ${h.body}`).join('\n') : 'No matching memories.' }
  }

  // 3. 0-token compiled standing intents
  if (memory) {
    const intent = memory.matchIntent(raw, now)
    if (intent) return { llmRequired: false, route: 'standing_intent', intent, text: `Triggered standing intent: ${intent.action}` }
  }

  // 4. Existing 0-token Hindi/Hinglish/English read-only owner queries
  const known = readOnlyAnswer(raw, queue, remote)
  const fallbackHints = ['Try status, blockers, mission, or job followed by its ID.', 'काम बताओ, रुकावट, मिशन या काम के साथ उसकी ID लिखें।']
  if (!fallbackHints.includes(known.text)) {
    return { llmRequired: false, route: 'deterministic_readonly', ...known }
  }

  // 5. Escalate to $0 LLM with bounded top-3 memories and top-5 relevant tool schemas
  const memories = memory ? memory.recall(raw, { limit: 3, trustedOnly: true, now }) : []
  const tools = registry ? registry.select(raw, 5) : []
  return { llmRequired: true, route: 'llm_escalate', query: raw, memories, tools }
}
