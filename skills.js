import {parse} from './core.js'

// Skills are versioned read-only recipes derived from successful observations.
export class Skills {
  constructor(queue) {
    this.queue=queue
    this.db=queue.db
    this.db.exec(`CREATE TABLE IF NOT EXISTS recipes(
      version INTEGER PRIMARY KEY, name TEXT NOT NULL, source TEXT NOT NULL,
      input TEXT NOT NULL, created INTEGER DEFAULT(unixepoch()), approved INTEGER,
      UNIQUE(name,source));
      CREATE TABLE IF NOT EXISTS current_recipe(name TEXT PRIMARY KEY,version INTEGER)`)
  }
  propose(name,id) {
    if(!/^[a-z][a-z0-9-]{0,47}$/.test(name)) throw Error('Invalid skill name')
    const job=this.queue.get(id)
    if(job?.state!=='done') throw Error('Expected completed source')
    const {action,params}=JSON.parse(job.input)
    if(!['capacity','job','fleet.read_queue','status'].includes(action)) throw Error('Read-only recipes only')
    const input=[action,...Object.values(params)].join(' ')
    if(JSON.stringify(parse(input))!==job.input) throw Error('Invalid source')
    this.db.prepare('INSERT OR IGNORE INTO recipes(name,source,input) VALUES(?,?,?)').run(name,id,input)
    return this.db.prepare('SELECT * FROM recipes WHERE name=? AND source=?').get(name,id)
  }
  inspect(name) {
    return this.db.prepare(`SELECT r.*, c.version IS NOT NULL AS active FROM recipes r
      LEFT JOIN current_recipe c USING(name,version) WHERE r.name=? ORDER BY version DESC`).all(name)
  }
  select(name,version,approve=false) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const row=this.db.prepare('SELECT * FROM recipes WHERE name=? AND version=?').get(name,version)
      if(!row || (!approve && row.approved===null)) throw Error('Unapproved version')
      if(approve) this.db.prepare('UPDATE recipes SET approved=coalesce(approved,unixepoch()) WHERE version=?').run(version)
      this.db.prepare('INSERT OR REPLACE INTO current_recipe VALUES(?,?)').run(name,version)
      this.db.exec('COMMIT')
    } catch(e) {this.db.exec('ROLLBACK');throw e}
  }
  run(name,id) {
    const row=this.inspect(name).find(r=>r.active && r.approved!==null)
    if(!row || !id || parse(row.input).action==='ask') throw Error('Approved read and mission ID required')
    return this.queue.add(row.input,id)
  }
}
