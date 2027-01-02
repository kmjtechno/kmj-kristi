import { createHash, randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const DEFAULT_OAUTH_ISSUER = 'https://kmjtechno.com'
export const DEFAULT_OAUTH_RESOURCE = 'https://kmjtechno.com/mcp'
export const DEFAULT_OAUTH_SCOPES = 'codebridge:read codebridge:write codebridge:execute offline_access'

function base64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function createPkcePair() {
  const verifier = base64Url(randomBytes(48))
  const challenge = base64Url(createHash('sha256').update(verifier).digest())
  return { verifier, challenge }
}

export function buildAuthorizeUrl({
  issuer = DEFAULT_OAUTH_ISSUER,
  clientId,
  redirectUri,
  codeChallenge,
  state,
  scope = DEFAULT_OAUTH_SCOPES,
  resource = DEFAULT_OAUTH_RESOURCE,
}) {
  const url = new URL('/oauth/authorize', issuer)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('scope', scope)
  url.searchParams.set('resource', resource)
  url.searchParams.set('code_challenge', codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')
  if (state) url.searchParams.set('state', state)
  return url.toString()
}

export function saveOAuthStateAtomic(stateFile, data) {
  const dir = dirname(stateFile)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const tmp = `${stateFile}.tmp.${process.pid}.${Date.now()}`
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 })
  try { chmodSync(tmp, 0o600) } catch {}
  renameSync(tmp, stateFile)
  try { chmodSync(stateFile, 0o600) } catch {}
}

export function readOAuthState(stateFile) {
  if (!stateFile || !existsSync(stateFile)) return null
  try {
    const parsed = JSON.parse(readFileSync(stateFile, 'utf8'))
    if (!parsed || typeof parsed !== 'object') return null
    return parsed
  } catch {
    return null
  }
}

/**
 * 24x7 OAuth 2.1 rotating-refresh-token provider for KMJ CodeBridge MCP.
 * - Serializes refreshes with a single-flight lock so concurrent MCP calls never
 *   trigger rotating refresh-token reuse revocation on OAuthServer.
 * - Persists rotated refresh_token atomically (0600) before returning the new JWT.
 * - Falls back cleanly to a static KRISTI_MCP_TOKEN if no OAuth state file exists.
 */
export function createOAuthTokenProvider({
  stateFile = '',
  staticToken = '',
  tokenEndpoint = `${DEFAULT_OAUTH_ISSUER}/oauth/token`,
  request = fetch,
  refreshSkewSec = 120,
  nowSec = () => Math.floor(Date.now() / 1000),
} = {}) {
  let inflightRefresh = null

  function loadState() {
    return readOAuthState(stateFile)
  }

  function hasCredentials() {
    const st = loadState()
    if (st && (st.refresh_token || st.access_token) && st.client_id) return true
    return Boolean(staticToken && String(staticToken).trim())
  }

  function status() {
    const st = loadState()
    if (st && st.client_id && (st.refresh_token || st.access_token)) {
      const exp = Number(st.expires_at || 0)
      return {
        mode: 'oauth',
        hasRefreshToken: Boolean(st.refresh_token),
        expiresInSec: Math.max(0, exp - nowSec()),
        clientIdPrefix: String(st.client_id).slice(0, 10),
        scope: st.scope || '',
      }
    }
    if (staticToken && String(staticToken).trim()) {
      return { mode: 'static', hasRefreshToken: false, expiresInSec: null, clientIdPrefix: null, scope: '' }
    }
    return { mode: 'none', hasRefreshToken: false, expiresInSec: 0, clientIdPrefix: null, scope: '' }
  }

  async function refreshNow() {
    if (inflightRefresh) return inflightRefresh
    inflightRefresh = (async () => {
      const st = loadState()
      if (!st || !st.refresh_token || !st.client_id) {
        if (staticToken) return String(staticToken).trim()
        throw new Error('MCP OAuth refresh_token unavailable')
      }
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: String(st.refresh_token),
        client_id: String(st.client_id),
      })
      const res = await request(tokenEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString(),
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
      })
      if (!res.ok) {
        throw Object.assign(new Error(`MCP OAuth refresh failed (${res.status})`), { status: res.status })
      }
      const json = await res.json()
      if (!json || typeof json.access_token !== 'string' || !json.access_token) {
        throw new Error('MCP OAuth refresh returned invalid payload')
      }
      const ttl = Math.max(60, Number(json.expires_in) || 900)
      const nextState = {
        ...st,
        access_token: json.access_token,
        refresh_token: typeof json.refresh_token === 'string' && json.refresh_token ? json.refresh_token : st.refresh_token,
        scope: typeof json.scope === 'string' && json.scope ? json.scope : (st.scope || ''),
        expires_at: nowSec() + ttl,
        updated_at: new Date(nowSec() * 1000).toISOString(),
      }
      saveOAuthStateAtomic(stateFile, nextState)
      return nextState.access_token
    })()
    try {
      return await inflightRefresh
    } finally {
      inflightRefresh = null
    }
  }

  async function getToken({ forceRefresh = false } = {}) {
    const st = loadState()
    if (st && st.client_id) {
      const exp = Number(st.expires_at || 0)
      const fresh = Boolean(st.access_token) && (exp - nowSec() > refreshSkewSec)
      if (!forceRefresh && fresh) return st.access_token
      if (st.refresh_token) return await refreshNow()
      if (st.access_token) return st.access_token
    }
    if (staticToken && String(staticToken).trim()) return String(staticToken).trim()
    throw new Error('MCP credentials not configured')
  }

  return { hasCredentials, getToken, status }
}
