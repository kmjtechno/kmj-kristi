#!/usr/bin/env node
import { randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import {
  DEFAULT_OAUTH_ISSUER,
  DEFAULT_OAUTH_RESOURCE,
  DEFAULT_OAUTH_SCOPES,
  buildAuthorizeUrl,
  createPkcePair,
  saveOAuthStateAtomic,
} from './mcp-oauth.js'
import { bridge } from './adapters.js'

const REDIRECT_URI = 'http://127.0.0.1:18799/kristi-oauth-callback'

async function main() {
  process.umask(0o077)
  const home = process.env.KRISTI_HOME || join(homedir(), '.kmj-kristi')
  const stateFile = process.env.KRISTI_MCP_OAUTH_FILE || join(home, 'mcp-oauth.json')
  const issuer = process.env.KRISTI_MCP_ISSUER || DEFAULT_OAUTH_ISSUER
  const resource = process.env.KRISTI_MCP_RESOURCE || DEFAULT_OAUTH_RESOURCE

  console.log('1/3 Registering KMJ Kristi 24x7 OAuth 2.1 client...')
  const regRes = await fetch(new URL('/oauth/register', issuer), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_name: 'KMJ Kristi 24x7 Autonomous Worker',
      redirect_uris: [REDIRECT_URI],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  })
  if (!regRes.ok) {
    console.error(`Client registration failed (HTTP ${regRes.status})`)
    process.exit(1)
  }
  const reg = await regRes.json()
  const clientId = reg.client_id
  if (!clientId) {
    console.error('Client registration did not return client_id')
    process.exit(1)
  }

  const { verifier, challenge } = createPkcePair()
  const state = randomBytes(24).toString('hex')
  const authUrl = buildAuthorizeUrl({
    issuer,
    clientId,
    redirectUri: REDIRECT_URI,
    codeChallenge: challenge,
    state,
    scope: DEFAULT_OAUTH_SCOPES,
    resource,
  })

  console.log('\n2/3 Open this URL in your browser (logged in as KMJ owner) and click Approve:\n')
  console.log(authUrl)
  console.log('\nAfter clicking Approve, your browser will redirect to http://127.0.0.1:18799/kristi-oauth-callback?code=...')
  console.log('(A "This site can\'t be reached" page is expected — copy the FULL URL from your browser address bar.)\n')

  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const rawInput = (await rl.question('Paste the full redirect URL (or just the code): ')).trim()
  rl.close()

  let code = rawInput
  if (rawInput.includes('://') || rawInput.includes('code=')) {
    const parsed = new URL(rawInput.includes('://') ? rawInput : `http://127.0.0.1/?${rawInput.replace(/^\?/, '')}`)
    const returnedState = parsed.searchParams.get('state')
    if (returnedState && returnedState !== state) {
      console.error('OAuth state mismatch — aborting for safety.')
      process.exit(1)
    }
    code = parsed.searchParams.get('code') || ''
  }
  if (!code) {
    console.error('No authorization code found.')
    process.exit(1)
  }

  console.log('\n3/3 Exchanging authorization code for rotating 24x7 tokens...')
  const tokRes = await fetch(new URL('/oauth/token', issuer), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
      resource,
    }).toString(),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  })
  if (!tokRes.ok) {
    console.error(`Token exchange failed (HTTP ${tokRes.status})`)
    process.exit(1)
  }
  const tok = await tokRes.json()
  if (!tok.access_token || !tok.refresh_token) {
    console.error('Token response missing access_token or refresh_token.')
    process.exit(1)
  }

  const now = Math.floor(Date.now() / 1000)
  saveOAuthStateAtomic(stateFile, {
    client_id: clientId,
    resource,
    scope: tok.scope || DEFAULT_OAUTH_SCOPES,
    access_token: tok.access_token,
    refresh_token: tok.refresh_token,
    expires_at: now + (Number(tok.expires_in) || 900),
    updated_at: new Date().toISOString(),
  })
  console.log(`Saved rotating OAuth state (chmod 600) to: ${stateFile}`)

  try {
    const mcp = bridge(tok.access_token)
    const dev = await mcp('list_devices', {})
    const count = Array.isArray(dev?.devices) ? dev.devices.length : 0
    console.log(`VERIFIED: Connected to KMJ CodeBridge MCP (${count} devices visible).`)
  } catch (err) {
    console.error(`Saved tokens, but live MCP probe returned: ${err?.message || 'error'}`)
  }
}

main().catch(err => {
  console.error(err?.message || 'OAuth setup failed')
  process.exit(1)
})
