// Dedicated Kristi AI Email Bridge (kristi@kmjtechno.com) — Zero npm dependencies.
// Strictly header-injection safe, secret-scanned via scanSkillSafety, and 1-tap Tier-C HMAC approval gated before sendmail dispatch.
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { scanSkillSafety } from './dream-engine.js'

export const DEFAULT_KRISTI_EMAIL = 'kristi@kmjtechno.com'
const EMAIL_RE = /^[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{1,190}\.[a-zA-Z]{2,24}$/

export function validateEmailAddress(addr) {
  const clean = String(addr ?? '').trim()
  if (!clean || /[\r\n<>]/.test(clean) || !EMAIL_RE.test(clean)) return null
  return clean.toLowerCase()
}

export function sanitizeHeaderValue(val, maxLen = 180) {
  return String(val ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen)
}

export function buildRfc5322Message({ from, to, subject, body, messageId, now = Date.now() }) {
  const cleanFrom = validateEmailAddress(from) || DEFAULT_KRISTI_EMAIL
  const cleanTo = validateEmailAddress(to)
  if (!cleanTo) throw Error('INVALID_RECIPIENT_EMAIL')
  const cleanSubject = sanitizeHeaderValue(subject, 180) || 'Message from Kristi AI — KMJ TECHNO'
  const msgId = messageId || `<${randomUUID()}@kmjtechno.com>`
  const dateHdr = new Date(now).toUTCString()
  const cleanBody = String(body ?? '').replace(/\r\n/g, '\n').trim()
  const lines = [
    `From: Kristi AI <${cleanFrom}>`,
    `Reply-To: ${cleanFrom}`,
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    `Date: ${dateHdr}`,
    `Message-ID: ${msgId}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'X-Mailer: Kristi-AI-MailBridge/3.0',
    '',
    cleanBody,
    '',
  ]
  return { raw: lines.join('\r\n'), messageId: msgId }
}

export async function sendmailTransport({ from, raw }) {
  const cleanFrom = validateEmailAddress(from) || DEFAULT_KRISTI_EMAIL
  return new Promise((resolve, reject) => {
    const child = spawn('/usr/sbin/sendmail', ['-t', '-i', '-f', cleanFrom], {
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stderr = ''
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') } catch {}
      reject(Error('SENDMAIL_TIMEOUT'))
    }, 10000)
    child.stderr.on('data', chunk => { stderr += String(chunk).slice(0, 300) })
    child.on('error', err => {
      clearTimeout(timer)
      reject(Error(`SENDMAIL_EXEC_ERR: ${err.code || err.message}`))
    })
    child.on('close', code => {
      clearTimeout(timer)
      if (code === 0) resolve({ accepted: true })
      else reject(Error(`SENDMAIL_EXIT_${code}: ${stderr.trim() || 'rejected'}`))
    })
    child.stdin.end(raw)
  })
}

export class MailBridge {
  constructor(db, { fromEmail = process.env.KRISTI_EMAIL || DEFAULT_KRISTI_EMAIL, transport = sendmailTransport } = {}) {
    this.db = db
    this.fromEmail = validateEmailAddress(fromEmail) || DEFAULT_KRISTI_EMAIL
    this.transport = transport
    db.exec(`
      CREATE TABLE IF NOT EXISTS kristi_mail_outbox (
        id TEXT PRIMARY KEY,
        from_addr TEXT NOT NULL,
        to_addr TEXT NOT NULL,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        campaign_id TEXT,
        status TEXT NOT NULL CHECK(status IN ('draft','pending_approval','sent','failed','rejected')),
        approval_id TEXT,
        message_id TEXT,
        error TEXT,
        created_ms INTEGER NOT NULL,
        sent_ms INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_kristi_mail_ts ON kristi_mail_outbox(created_ms DESC);
    `)
  }

  queueEmail({ to, subject, body, campaignId = null, gate = null, now = Date.now() }) {
    const cleanTo = validateEmailAddress(to)
    if (!cleanTo) throw Error('INVALID_RECIPIENT_EMAIL')
    const cleanSubject = sanitizeHeaderValue(subject, 180)
    const cleanBody = String(body ?? '').trim().slice(0, 8000)
    if (!cleanSubject || !cleanBody) throw Error('SUBJECT_AND_BODY_REQUIRED')

    const scan = scanSkillSafety(`${cleanSubject}\n${cleanBody}`)
    if (!scan.safe) {
      const reasons = Array.isArray(scan.reasons) ? scan.reasons : Array.isArray(scan.findings) ? scan.findings : ['blocked']
      throw Error(`UNSAFE_EMAIL_CONTENT: ${reasons.join(', ')}`)
    }

    const id = 'mail-' + randomUUID().slice(0, 8)
    let approval = null
    if (gate) {
      approval = gate.propose({
        tier: 'C',
        action: 'mail.send_kristi',
        target: cleanTo,
        payload: { mailId: id, from: this.fromEmail, to: cleanTo, subject: cleanSubject },
        diffSummary: `Send email from ${this.fromEmail} to ${cleanTo}: "${cleanSubject.slice(0, 70)}"`,
        origin: 'owner',
        now,
      })
    }

    const status = approval ? 'pending_approval' : 'draft'
    this.db.prepare(`
      INSERT INTO kristi_mail_outbox(id, from_addr, to_addr, subject, body, campaign_id, status, approval_id, message_id, error, created_ms, sent_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL)
    `).run(id, this.fromEmail, cleanTo, cleanSubject, cleanBody, campaignId, status, approval?.id || null, now)

    return { mail: this.get(id), approval }
  }

  get(id) {
    const r = this.db.prepare('SELECT * FROM kristi_mail_outbox WHERE id=?').get(String(id ?? ''))
    return r ? this.#hydrate(r) : null
  }

  getByApprovalId(approvalId) {
    const r = this.db.prepare('SELECT * FROM kristi_mail_outbox WHERE approval_id=?').get(String(approvalId ?? ''))
    return r ? this.#hydrate(r) : null
  }

  list(limit = 20) {
    return this.db.prepare('SELECT * FROM kristi_mail_outbox ORDER BY created_ms DESC LIMIT ?')
      .all(Math.max(1, Math.min(50, Number(limit) || 20)))
      .map(r => this.#hydrate(r))
  }

  async sendApproved(mailId, { transport = this.transport, now = Date.now() } = {}) {
    const item = this.get(mailId)
    if (!item) return { ok: false, status: 'NOT_FOUND', error: 'Mail item not found.' }
    if (item.status === 'sent') return { ok: true, status: 'ALREADY_SENT', messageId: item.messageId }

    const { raw, messageId } = buildRfc5322Message({
      from: item.from,
      to: item.to,
      subject: item.subject,
      body: item.body,
      now,
    })

    try {
      await transport({ from: item.from, to: item.to, subject: item.subject, raw })
      this.db.prepare(
        "UPDATE kristi_mail_outbox SET status='sent', message_id=?, error=NULL, sent_ms=? WHERE id=?"
      ).run(messageId, now, item.id)
      return { ok: true, status: 'SENT', mailId: item.id, from: item.from, to: item.to, messageId }
    } catch (err) {
      const msg = String(err?.message || 'send_failed').slice(0, 240)
      this.db.prepare(
        "UPDATE kristi_mail_outbox SET status='failed', error=? WHERE id=?"
      ).run(msg, item.id)
      return { ok: false, status: 'SEND_FAILED', mailId: item.id, error: msg }
    }
  }

  #hydrate(r) {
    return {
      id: r.id,
      from: r.from_addr,
      to: r.to_addr,
      subject: r.subject,
      body: r.body,
      campaignId: r.campaign_id,
      status: r.status,
      approvalId: r.approval_id,
      messageId: r.message_id,
      error: r.error,
      createdMs: r.created_ms,
      sentMs: r.sent_ms,
    }
  }
}
