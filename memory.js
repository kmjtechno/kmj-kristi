// CoALA-structured pure-SQLite memory with FTS5 BM25 recall, provenance, entity graph, and 0-token standing intents.
// Zero external dependencies; designed for Node.js 24 built-in node:sqlite under <20 MB RAM.

const KINDS = new Set(['episodic', 'semantic', 'procedural'])
const ORIGINS = new Set(['owner', 'agent', 'untrusted', 'system'])

function sanitizeFtsQuery(raw) {
  const tokens = String(raw ?? '')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(t => t.length > 0)
    .slice(0, 12)
  if (!tokens.length) return null
  return tokens.map(t => '"' + t.replace(/"/g, '""') + '"').join(' OR ')
}

export class JarvisMemory {
  constructor(db) {
    this.db = db
    this.db.exec(`
      PRAGMA cache_size=-4000;
      CREATE TABLE IF NOT EXISTS jarvis_memories(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL CHECK(kind IN ('episodic','semantic','procedural')),
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        origin TEXT NOT NULL CHECK(origin IN ('owner','agent','untrusted','system')),
        importance REAL NOT NULL DEFAULT 0.5 CHECK(importance >= 0.0 AND importance <= 1.0),
        source_uri TEXT,
        created_ms INTEGER NOT NULL,
        accessed_ms INTEGER NOT NULL,
        access_count INTEGER NOT NULL DEFAULT 0,
        superseded_by INTEGER REFERENCES jarvis_memories(id)
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS jarvis_memories_fts USING fts5(
        title, body, content='jarvis_memories', content_rowid='id', tokenize='porter unicode61'
      );
      CREATE TRIGGER IF NOT EXISTS jm_ai AFTER INSERT ON jarvis_memories BEGIN
        INSERT INTO jarvis_memories_fts(rowid, title, body) VALUES(new.id, new.title, new.body);
      END;
      CREATE TRIGGER IF NOT EXISTS jm_ad AFTER DELETE ON jarvis_memories BEGIN
        INSERT INTO jarvis_memories_fts(jarvis_memories_fts, rowid, title, body) VALUES('delete', old.id, old.title, old.body);
      END;
      CREATE TRIGGER IF NOT EXISTS jm_au AFTER UPDATE ON jarvis_memories BEGIN
        INSERT INTO jarvis_memories_fts(jarvis_memories_fts, rowid, title, body) VALUES('delete', old.id, old.title, old.body);
        INSERT INTO jarvis_memories_fts(rowid, title, body) VALUES(new.id, new.title, new.body);
      END;
      CREATE TABLE IF NOT EXISTS jarvis_entities(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        canonical_key TEXT NOT NULL UNIQUE
      );
      CREATE TABLE IF NOT EXISTS jarvis_edges(
        src_id INTEGER NOT NULL REFERENCES jarvis_entities(id),
        rel TEXT NOT NULL,
        dst_id INTEGER NOT NULL REFERENCES jarvis_entities(id),
        weight REAL NOT NULL DEFAULT 1.0,
        source_memory_id INTEGER REFERENCES jarvis_memories(id),
        PRIMARY KEY(src_id, rel, dst_id)
      );
      CREATE TABLE IF NOT EXISTS jarvis_intents(
        id TEXT PRIMARY KEY,
        trigger_pattern TEXT NOT NULL,
        action TEXT NOT NULL,
        cooldown_sec INTEGER NOT NULL DEFAULT 86400,
        max_fires INTEGER NOT NULL DEFAULT 3,
        fires INTEGER NOT NULL DEFAULT 0,
        last_fired_ms INTEGER NOT NULL DEFAULT 0,
        expires_ms INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'armed' CHECK(status IN ('armed','done','cancelled','expired'))
      );
    `)
  }

  save({ kind = 'semantic', title, body, origin = 'owner', importance = 0.5, sourceUri = null, now = Date.now() }) {
    if (!KINDS.has(kind)) throw Error('Invalid memory kind')
    if (!ORIGINS.has(origin)) throw Error('Invalid memory origin')
    // OWASP ASI06: Untrusted external content can never write procedural rules.
    if (origin === 'untrusted' && kind === 'procedural') {
      throw Error('UNTRUSTED_PROCEDURAL_MEMORY_FORBIDDEN')
    }
    const t = String(title ?? '').trim()
    const b = String(body ?? '').trim()
    if (!t || t.length > 160 || !b || b.length > 4096) throw Error('Invalid memory bounds')
    const imp = Math.max(0, Math.min(1, Number(importance) || 0.5))
    const info = this.db.prepare(
      `INSERT INTO jarvis_memories(kind, title, body, origin, importance, source_uri, created_ms, accessed_ms)
       VALUES(?,?,?,?,?,?,?,?)`
    ).run(kind, t, b, origin, imp, sourceUri, now, now)
    return Number(info.lastInsertRowid)
  }

  supersede(oldId, entry) {
    const newId = this.save(entry)
    this.db.prepare('UPDATE jarvis_memories SET superseded_by=? WHERE id=?').run(newId, oldId)
    return newId
  }

  remove(id) {
    const num = Number(id)
    if (!Number.isInteger(num) || num <= 0) return false
    return this.db.prepare('DELETE FROM jarvis_memories WHERE id=?').run(num).changes === 1
  }

  listIntents(limit = 20) {
    return this.db.prepare(
      "SELECT id, trigger_pattern, action, cooldown_sec, max_fires, fires, expires_ms, status FROM jarvis_intents WHERE status='armed' ORDER BY expires_ms DESC LIMIT ?"
    ).all(Math.max(1, Math.min(50, Number(limit) || 20)))
  }

  cancelIntent(id) {
    return this.db.prepare("UPDATE jarvis_intents SET status='cancelled' WHERE id=? AND status='armed'").run(String(id ?? '')).changes === 1
  }

  recall(query, { limit = 3, trustedOnly = true, kind = null, now = Date.now() } = {}) {
    const fts = sanitizeFtsQuery(query)
    if (!fts) return []
    const cap = Math.max(1, Math.min(10, Number(limit) || 3))
    const rows = this.db.prepare(`
      SELECT m.id, m.kind, m.title, m.body, m.origin, m.importance, m.accessed_ms,
             bm25(jarvis_memories_fts, 2.0, 1.0) AS rank
      FROM jarvis_memories_fts f
      JOIN jarvis_memories m ON m.id = f.rowid
      WHERE jarvis_memories_fts MATCH ?
        AND m.superseded_by IS NULL
        AND (? = 0 OR m.origin != 'untrusted')
        AND (? IS NULL OR m.kind = ?)
      ORDER BY rank ASC
      LIMIT ?
    `).all(fts, trustedOnly ? 1 : 0, kind, kind, cap * 4)

    if (!rows.length) return []
    const bestAbs = Math.max(...rows.map(r => Math.abs(Number(r.rank) || 0)), 1e-6)
    const scored = rows.map(r => {
      // SQLite FTS5 bm25() returns negative floats (more negative = better match).
      const rel = Math.min(1, Math.abs(Number(r.rank) || 0) / bestAbs)
      const hours = Math.max(0, (now - r.accessed_ms) / 3600000)
      const rec = Math.pow(0.995, hours)
      const score = 0.45 * rel + 0.30 * rec + 0.25 * r.importance
      return { ...r, score: Number(score.toFixed(4)) }
    }).sort((a, b) => b.score - a.score).slice(0, cap)

    const touch = this.db.prepare('UPDATE jarvis_memories SET accessed_ms=?, access_count=access_count+1 WHERE id=?')
    for (const row of scored) touch.run(now, row.id)
    return scored
  }

  link(src, rel, dst, sourceMemoryId = null) {
    const upsert = this.db.prepare(
      'INSERT INTO jarvis_entities(type, name, canonical_key) VALUES(?,?,?) ON CONFLICT(canonical_key) DO UPDATE SET name=excluded.name RETURNING id'
    )
    const srcId = upsert.get(src.type, src.name, src.key).id
    const dstId = upsert.get(dst.type, dst.name, dst.key).id
    this.db.prepare(
      'INSERT OR REPLACE INTO jarvis_edges(src_id, rel, dst_id, source_memory_id) VALUES(?,?,?,?)'
    ).run(srcId, String(rel), dstId, sourceMemoryId)
    return { srcId, dstId }
  }

  neighbors(canonicalKey) {
    return this.db.prepare(`
      SELECT e.rel, d.type, d.name, d.canonical_key
      FROM jarvis_entities s
      JOIN jarvis_edges e ON e.src_id = s.id
      JOIN jarvis_entities d ON d.id = e.dst_id
      WHERE s.canonical_key = ?
      ORDER BY e.weight DESC, d.name ASC
    `).all(canonicalKey)
  }

  addIntent({ id, triggerPattern, action, cooldownSec = 86400, maxFires = 3, ttlDays = 90, now = Date.now() }) {
    if (!id || !triggerPattern || !action) throw Error('Invalid standing intent')
    const expiresMs = now + ttlDays * 86400000
    this.db.prepare(
      `INSERT OR REPLACE INTO jarvis_intents(id, trigger_pattern, action, cooldown_sec, max_fires, fires, last_fired_ms, expires_ms, status)
       VALUES(?,?,?,?,?,0,0,?,'armed')`
    ).run(id, String(triggerPattern).toLowerCase(), action, cooldownSec, maxFires, expiresMs)
    return id
  }

  matchIntent(text, now = Date.now()) {
    const normalized = String(text ?? '').toLowerCase()
    const armed = this.db.prepare("SELECT * FROM jarvis_intents WHERE status='armed'").all()
    for (const intent of armed) {
      if (now >= intent.expires_ms) {
        this.db.prepare("UPDATE jarvis_intents SET status='expired' WHERE id=?").run(intent.id)
        continue
      }
      if (intent.fires >= intent.max_fires) {
        this.db.prepare("UPDATE jarvis_intents SET status='done' WHERE id=?").run(intent.id)
        continue
      }
      if (intent.last_fired_ms && (now - intent.last_fired_ms) < intent.cooldown_sec * 1000) continue
      if (normalized.includes(intent.trigger_pattern)) {
        const nextFires = intent.fires + 1
        const nextStatus = nextFires >= intent.max_fires ? 'done' : 'armed'
        this.db.prepare(
          'UPDATE jarvis_intents SET fires=?, last_fired_ms=?, status=? WHERE id=?'
        ).run(nextFires, now, nextStatus, intent.id)
        return { id: intent.id, action: intent.action, fires: nextFires }
      }
    }
    return null
  }
}
