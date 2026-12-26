import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'

export const actions = new Map([
  ['fleet.read_queue', ['list_devices', []]],
  ['capacity', ['execution_capacity', ['device','project']]],
  ['job', ['get_job_status', ['device','project','job']]],
  ['ask', [null, ['question']]],
  ['status', [null, []]]
])
const aliases = new Map([
  ['स्थिति','status'], ['काम बताओ','status'], ['kaam batao','status'],
  ['devices','fleet.read_queue'], ['pc dikhao','fleet.read_queue']
])
export function parse(input) {
  const [word,...args] = input.trim().split(/\s+/)
  const action = aliases.get(input.trim().toLowerCase()) ?? word.toLowerCase()
  if (action === 'ask') {
    const question = args.join(' ')
    if (!question || question.length > 4000) throw Error('Invalid question')
    return {action, params:{question}}
  }
  const keys = actions.get(action)?.[1]
  if (!keys || keys.length !== (aliases.has(input.trim().toLowerCase()) ? 0 : args.length)
      || args.some(x => keys.length && !/^[\w.-]{1,128}$/.test(x))) throw Error('Unsupported command or arguments')
  return {action,params:Object.fromEntries(keys.map((k,i)=>[k,args[i]]))}
}

export class Missions {
  constructor(path) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      PRAGMA busy_timeout=5000;
      PRAGMA auto_vacuum=INCREMENTAL;
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS jobs(
        id TEXT PRIMARY KEY, input TEXT NOT NULL, state TEXT NOT NULL,
        attempt INTEGER DEFAULT 0, due INTEGER DEFAULT 0, lease TEXT,
        fence_token INTEGER NOT NULL DEFAULT 0, result TEXT);
      CREATE TABLE IF NOT EXISTS events(
        id TEXT, state TEXT, at INTEGER DEFAULT(unixepoch()));
      CREATE TRIGGER IF NOT EXISTS submitted AFTER INSERT ON jobs BEGIN
        INSERT INTO events(id,state) VALUES(new.id,new.state); END;
      CREATE TRIGGER IF NOT EXISTS moved AFTER UPDATE OF state ON jobs BEGIN
        INSERT INTO events(id,state) VALUES(new.id,new.state); END;
      CREATE TABLE IF NOT EXISTS model_pause(id INTEGER PRIMARY KEY CHECK(id=1),until_ms INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS provider_cooldowns(
        provider TEXT PRIMARY KEY,
        until_ms INTEGER NOT NULL,
        reason TEXT NOT NULL DEFAULT '429'
      );
      CREATE TABLE IF NOT EXISTS memory(k TEXT PRIMARY KEY, value TEXT NOT NULL);
    `)
    try {
      this.db.exec('ALTER TABLE jobs ADD COLUMN fence_token INTEGER NOT NULL DEFAULT 0')
    } catch {
      // Column already exists on upgraded databases
    }
  }
  remember(key, value) {
    if (!/^[\w.-]{1,64}$/.test(key) || !value || value.length>4096) throw Error('Invalid note')
    this.db.prepare('INSERT OR REPLACE INTO memory VALUES(?,?)').run(key,value)
  }
  recall(key) { return this.db.prepare('SELECT value FROM memory WHERE k=?').get(key)?.value ?? null }
  setProviderCooldown(provider, untilMs, reason = '429') {
    const p = String(provider ?? '').trim().toLowerCase()
    if (!p || !Number.isFinite(untilMs)) return false
    this.db.prepare(
      'INSERT INTO provider_cooldowns(provider, until_ms, reason) VALUES(?,?,?) ON CONFLICT(provider) DO UPDATE SET until_ms=max(until_ms, excluded.until_ms), reason=excluded.reason'
    ).run(p, Math.floor(untilMs), String(reason).slice(0, 64))
    return true
  }
  isProviderCoolingDown(provider, now = Date.now()) {
    const p = String(provider ?? '').trim().toLowerCase()
    if (!p) return false
    const row = this.db.prepare('SELECT until_ms FROM provider_cooldowns WHERE provider=?').get(p)
    return Boolean(row && row.until_ms > now)
  }
  clearProviderCooldown(provider) {
    return this.db.prepare('DELETE FROM provider_cooldowns WHERE provider=?').run(String(provider ?? '').trim().toLowerCase()).changes > 0
  }
  add(input,id=randomUUID()) {
    if (!/^[\w.-]{1,100}$/.test(id)) throw Error('Invalid ID')
    const data=JSON.stringify(parse(input))
    this.db.prepare("INSERT OR IGNORE INTO jobs(id,input,state) VALUES(?,?,'queued')").run(id,data)
    if (this.get(id).input !== data) throw Error('ID conflict')
    return id
  }
  get(id) { return this.db.prepare('SELECT * FROM jobs WHERE id=?').get(id) }
  list() { return this.db.prepare('SELECT id,state,attempt,fence_token FROM jobs ORDER BY rowid DESC LIMIT 50').all() }
  resume(id) {
    return this.db.prepare("UPDATE jobs SET state='queued',due=0,attempt=0 WHERE id=? AND state IN ('blocked','failed')").run(id).changes
  }
  // Observe the native transport without reading credentials, prompts or response bodies.
  guardedAnswer(answer,request=fetch) {
    const pause=this.db.prepare("INSERT INTO model_pause VALUES(1,?) ON CONFLICT(id) DO UPDATE SET until_ms=max(until_ms,excluded.until_ms)")
    return async question=>{
      let limited=false
      try {
        return await answer(question,undefined,async(url,options)=>{
          const response=await request(url,options)
          if(response.status===429){
            limited=true
            const now=Date.now()
            const retry=response.headers.get('retry-after')?.trim()??''
            const deadline=/^[0-9]+$/.test(retry)?now+Number(retry)*1000:Date.parse(retry)
            pause.run(Math.max(now+120000,Number.isSafeInteger(deadline)?deadline:0))
          }
          return response
        })
      } catch(error) {
        if(limited)throw Object.assign(Error('Rate limited'),{modelLimited:true})
        throw error
      }
    }
  }
  claim() {
    // Never auto-replay a model submission after an ambiguous crash.
    this.db.exec(`UPDATE jobs SET state='blocked',lease=NULL WHERE state='running'
      AND due<=unixepoch() AND (json_extract(input,'$.action')='ask' OR attempt>=3)`)
    return this.db.prepare(`UPDATE jobs SET state='running',lease=?,fence_token=fence_token+1,due=unixepoch()+180,attempt=attempt+1
      WHERE rowid=(SELECT rowid FROM jobs WHERE state IN ('queued','running') AND due<=unixepoch()
      AND attempt<3 AND (state='queued' OR json_extract(input,'$.action')!='ask')
      AND (json_extract(input,'$.action')!='ask' OR (
        NOT EXISTS(SELECT 1 FROM model_pause WHERE until_ms>unixepoch()*1000)
        AND NOT EXISTS(SELECT 1 FROM jobs active WHERE active.state='running'
          AND json_extract(active.input,'$.action')='ask')))
      ORDER BY rowid LIMIT 1) RETURNING *`).get(randomUUID())
  }
  finish(job,state,result) {
    if (Number.isInteger(job?.fence_token)) {
      return this.db.prepare(`UPDATE jobs SET state=?,result=?,lease=NULL,due=unixepoch()+?
        WHERE id=? AND lease=? AND fence_token=? AND state='running'`).run(state,JSON.stringify(result),2**job.attempt,job.id,job.lease,job.fence_token).changes
    }
    return this.db.prepare(`UPDATE jobs SET state=?,result=?,lease=NULL,due=unixepoch()+?
      WHERE id=? AND lease=? AND state='running'`).run(state,JSON.stringify(result),2**job.attempt,job.id,job.lease).changes
  }
  async step(host={}) {
    const job=this.claim()
    if (!job) return false
    const {action,params}=JSON.parse(job.input)
    try {
      let result
      if (action==='status') result=this.list()
      else if (action==='ask') {
        if (!host.answer) throw Error('No verified route')
        result=await host.answer(params.question)
      } else {
        const [tool,keys]=actions.get(action)
        if (!tool || !host.read || Object.keys(params).length!==keys.length ||
            !keys.every(k=>typeof params[k]==='string')) throw Error('Unavailable')
        result=await host.read(tool,params)
      }
      if (result==null || JSON.stringify(result).length>262144) throw Error('Invalid response')
      this.finish(job,'done',result)
    } catch (e) {
      const retry=action!=='ask' && e.retryable===true
      this.finish(job,retry ? (job.attempt<3?'queued':'failed'):'blocked',
        action==='ask'?(e?.modelLimited?'MODEL_RATE_LIMITED':'MODEL_ADMISSION_OR_RESPONSE_FAILED'):'READ_UNAVAILABLE')
    }
    return true
  }
  async drain(host) {
    await Promise.all(Array.from({length:4},async()=>{while(await this.step(host)) {} }))
  }
}
