// Zero-dependency Web Push Engine (RFC 8292 VAPID ES256 + RFC 8291 aes128gcm) in pure Node.js 24 node:crypto.
// Sends high-urgency lock-screen push notifications directly to Android Chrome / FCM / Mozilla / Apple Push endpoints ($0/mo).
import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign,
} from 'node:crypto'

const b64u = buf => Buffer.from(buf).toString('base64url')
const fromB64u = str => Buffer.from(String(str ?? ''), 'base64url')

export function generateVapidKeys() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const pubJwk = publicKey.export({ format: 'jwk' })
  const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' })
  const rawPub = Buffer.concat([Buffer.from([0x04]), fromB64u(pubJwk.x), fromB64u(pubJwk.y)])
  return { publicKey: b64u(rawPub), privateKeyPem: String(privPem) }
}

export function buildVapidJwt({ audience, subject = 'mailto:kristi@kmjtechno.com', privateKeyPem, ttlSec = 43200, nowSec = Math.floor(Date.now() / 1000) }) {
  const header = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  const payload = b64u(JSON.stringify({ aud: audience, exp: nowSec + ttlSec, sub: subject }))
  const unsigned = `${header}.${payload}`
  const key = createPrivateKey(privateKeyPem)
  const sig = sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' })
  return `${unsigned}.${b64u(sig)}`
}

// RFC 8291 aes128gcm Web Push payload encryption (max 3993 bytes plaintext)
export function encryptWebPushPayload(plaintext, { p256dh, auth }) {
  const uaPublic = fromB64u(p256dh)
  const authSecret = fromB64u(auth)
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) throw Error('INVALID_P256DH_KEY')
  if (authSecret.length !== 16) throw Error('INVALID_AUTH_SECRET')

  const plainBuf = Buffer.from(String(plaintext ?? ''), 'utf8')
  if (plainBuf.length > 3900) throw Error('PUSH_PAYLOAD_TOO_LARGE')

  const asEcdh = createECDH('prime256v1')
  asEcdh.generateKeys()
  const asPublic = asEcdh.getPublicKey()
  const ecdhSecret = asEcdh.computeSecret(uaPublic)
  const salt = randomBytes(16)

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPublic, asPublic])
  const ikm = Buffer.from(hkdfSync('sha256', ecdhSecret, authSecret, keyInfo, 32))
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16))
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12))

  const padded = Buffer.concat([plainBuf, Buffer.from([0x02])])
  const cipher = createCipheriv('aes-128-gcm', cek, nonce)
  const encrypted = Buffer.concat([cipher.update(padded), cipher.final(), cipher.getAuthTag()])

  const rs = Buffer.alloc(4)
  rs.writeUInt32BE(4096, 0)
  const header = Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic])
  return Buffer.concat([header, encrypted])
}

export class WebPushManager {
  constructor(db, { subject = 'mailto:kristi@kmjtechno.com', fetchImpl = fetch } = {}) {
    this.db = db
    this.subject = subject
    this.fetchImpl = fetchImpl
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS vapid_keys(
        id INTEGER PRIMARY KEY CHECK(id=1),
        public_key TEXT NOT NULL,
        private_key_pem TEXT NOT NULL,
        created_ms INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS push_subscriptions(
        endpoint TEXT PRIMARY KEY,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        ua TEXT NOT NULL DEFAULT '',
        created_ms INTEGER NOT NULL
      );
    `)
    this.keys = this._ensureKeys()
  }

  _ensureKeys() {
    const row = this.db.prepare('SELECT public_key, private_key_pem FROM vapid_keys WHERE id=1').get()
    if (row) return { publicKey: row.public_key, privateKeyPem: row.private_key_pem }
    const gen = generateVapidKeys()
    this.db.prepare('INSERT INTO vapid_keys(id, public_key, private_key_pem, created_ms) VALUES(1,?,?,?)')
      .run(gen.publicKey, gen.privateKeyPem, Date.now())
    return gen
  }

  publicKey() {
    return this.keys.publicKey
  }

  subscribe({ endpoint, keys, ua = '' }) {
    const ep = String(endpoint ?? '').trim()
    if (!/^https:\/\//i.test(ep)) throw Error('INVALID_PUSH_ENDPOINT')
    if (!keys?.p256dh || !keys?.auth) throw Error('MISSING_PUSH_KEYS')
    this.db.prepare(
      'INSERT OR REPLACE INTO push_subscriptions(endpoint, p256dh, auth, ua, created_ms) VALUES(?,?,?,?,?)'
    ).run(ep, String(keys.p256dh), String(keys.auth), String(ua).slice(0, 120), Date.now())
    return { ok: true, count: this.count() }
  }

  unsubscribe(endpoint) {
    return this.db.prepare('DELETE FROM push_subscriptions WHERE endpoint=?').run(String(endpoint ?? '')).changes === 1
  }

  count() {
    return this.db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').get()?.n ?? 0
  }

  async sendAll({ title = 'Kristi', body = '', url = '/', urgency = 'high', ttl = 3600 } = {}) {
    const subs = this.db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions').all()
    if (!subs.length) return { sent: 0, failed: 0, pruned: 0 }
    const payload = JSON.stringify({ title: String(title).slice(0, 80), body: String(body).slice(0, 240), url })
    let sent = 0, failed = 0, pruned = 0
    for (const sub of subs) {
      try {
        const origin = new URL(sub.endpoint).origin
        const jwt = buildVapidJwt({ audience: origin, subject: this.subject, privateKeyPem: this.keys.privateKeyPem })
        const bodyBuf = encryptWebPushPayload(payload, sub)
        const res = await this.fetchImpl(sub.endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Encoding': 'aes128gcm',
            TTL: String(ttl),
            Urgency: urgency,
            Authorization: `vapid t=${jwt}, k=${this.keys.publicKey}`,
          },
          body: bodyBuf,
          signal: AbortSignal.timeout(8000),
        })
        if (res.status >= 200 && res.status < 300) {
          sent++
        } else if (res.status === 404 || res.status === 410) {
          this.unsubscribe(sub.endpoint)
          pruned++
        } else {
          failed++
        }
      } catch {
        failed++
      }
    }
    return { sent, failed, pruned }
  }
}
