import {randomUUID} from 'node:crypto'
import {actions} from './core.js'

// Wire-level DLP secret redaction (OWASP ASI02/ASI03 + aegis-mcp pattern).
const DLP_PATTERNS = [
  /gh[pousr]_[A-Za-z0-9_]{20,}/g,
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /(?:sk-or-v1-|sk-proj-|sk-|gsk_)[A-Za-z0-9_-]{16,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /\b\d{8,12}:[A-Za-z0-9_-]{30,}\b/g,
  /(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
]

export function redactSecrets(input) {
  if (input === null || input === undefined) return ''
  let text = typeof input === 'string' ? input : JSON.stringify(input)
  for (const re of DLP_PATTERNS) {
    text = text.replace(re, (m, prefix) => (prefix ? `${prefix}[REDACTED]` : '[REDACTED]'))
  }
  return text
}

// 2026 Token-Economics Guard: cap noisy shell/CI outputs at 8k chars with explicit recovery notice.
export function truncateBoundedOutput(text, maxChars = 8000) {
  const cap = Math.max(256, Math.min(32768, Number(maxChars) || 8000))
  const clean = redactSecrets(String(text ?? ''))
  if (clean.length <= cap) return clean
  const head = clean.slice(0, Math.floor(cap * 0.65))
  const tail = clean.slice(-Math.floor(cap * 0.25))
  const omitted = clean.length - head.length - tail.length
  return `${head}\n[System: truncated ${omitted} chars to preserve token budget; inspect full log via read_file_range/github_actions_job_log if needed]\n${tail}`
}

// Inject the reviewed CodeBridge native generator from a trusted host.
export function modelFabric(createNativeModelFabricGeneration, config, consent) {
  const client=createNativeModelFabricGeneration(config)
  return async question=>{
    const authorizeRequest=()=>consent(question)===true
    if (!authorizeRequest()) throw Error('Transfer denied')
    const response=await client.generate({
      model:'modelfabric-auto',prompt:question,authorizeRequest
    })
    if (response.outputIsUntrusted!==true || !response.response?.trim()) throw Error('Bad answer')
    return {text:response.response,untrusted:true}
  }
}

// Tiered KMJ CodeBridge MCP allowlist (Kristi v8.0 24x7 Autonomous CodeBridge Engine).
// Fail-closed: only explicitly allowlisted CodeBridge tools can ever be invoked via bridge().
export const CODEBRIDGE_MCP_ALLOWLIST = Object.freeze({
  A: Object.freeze([
    'list_devices',
    'fleet_overview',
    'execution_capacity',
    'get_job_status',
    'mission_status',
    'autopilot_status',
    'project_progress',
    'git_status',
    'git_diff',
    'git_log',
    'git_show',
    'read_file',
    'read_file_range',
    'read_file_tail',
    'read_files_batch',
    'search_code',
    'list_directory',
    'project_snapshot',
    'project_tree',
    'repo_map',
    'repo_intelligence',
    'inspect_project',
    'list_project_commands',
    'list_project_jobs',
    'verification_plan',
    'policy_catalog',
    'worktree_lane_status',
    'chat_lane_status',
    'coordination_list',
    'audit_status',
    'audit_tail',
    'github_pull_requests',
    'github_pull_request',
    'github_pull_request_ci',
    'github_pull_request_files',
    'github_pull_request_reviews',
    'github_actions_runs',
    'github_actions_run_jobs',
    'github_actions_job_log',
    'github_actions_failed_job_triage',
    'github_issue',
    'github_issue_comments',
    'supervisor_elite_server_diagnostics',
    'supervisor_main_platform_production_status',
    'supervisor_main_platform_backup_inventory',
    'supervisor_main_platform_mail_health',
    'supervisor_main_platform_maintenance_status',
  ]),
  B: Object.freeze([
    'worktree_lane_prepare',
    'run_quality_gate',
    'run_project_command',
    'browser_fast_probe',
    'autopilot_claim',
    'autopilot_checkpoint',
    'autopilot_complete',
    'autopilot_wait',
    'autopilot_resume',
    'chat_lane_reserve',
    'chat_lane_release',
    'checkpoint_create',
    'edit_file',
    'write_file',
    'write_files_atomic',
    'mission_evidence',
    'coordination_post',
    'github_create_branch',
    'github_create_file',
    'github_update_file',
    'github_create_pull_request',
    'github_comment_issue',
    'github_reply_review_comment',
  ]),
  C: Object.freeze([
    'mission_compile',
    'autopilot_enqueue',
    'github_merge_pull_request',
    'worktree_lane_cleanup',
    'supervisor_restart',
    'supervisor_main_platform_production_activate',
  ]),
})

export function isAllowedCodeBridgeTool(name) {
  const clean = String(name ?? '').trim()
  if (!clean) return false
  if ([...actions.values()].some(([tool]) => tool && tool === clean)) return true
  return CODEBRIDGE_MCP_ALLOWLIST.A.includes(clean)
    || CODEBRIDGE_MCP_ALLOWLIST.B.includes(clean)
    || CODEBRIDGE_MCP_ALLOWLIST.C.includes(clean)
}

export function bridge(tokenOrProvider, request=fetch, { persistentSession = true, timeoutMs = 30000 } = {}) {
  let sessionId = null
  let protocolVersion = null
  let initialized = false

  function resetSession() {
    sessionId = null
    protocolVersion = null
    initialized = false
  }

  async function resolveToken(forceRefresh = false) {
    if (typeof tokenOrProvider === 'string') return tokenOrProvider
    if (typeof tokenOrProvider === 'function') return await tokenOrProvider({ forceRefresh })
    if (tokenOrProvider && typeof tokenOrProvider.getToken === 'function') {
      return await tokenOrProvider.getToken({ forceRefresh })
    }
    return ''
  }

  async function invokeOnce(name, args, activeToken) {
    const headers={'Content-Type':'application/json',Accept:'application/json, text/event-stream',
      Authorization:'Bearer '+activeToken}
    if (persistentSession && sessionId) headers['Mcp-Session-Id'] = sessionId
    if (persistentSession && protocolVersion) headers['MCP-Protocol-Version'] = protocolVersion
    const signal=AbortSignal.timeout(Math.max(5000, Math.min(120000, Number(timeoutMs) || 30000)))
    async function rpc(method,params,notify=false) {
      const id=notify?undefined:randomUUID()
      const res=await request('https://kmjtechno.com/mcp',{method:'POST',headers:{...headers},
        body:JSON.stringify({jsonrpc:'2.0',method,params,id}),signal,redirect:'error'})
      if (!res.ok) {
        const err = Object.assign(Error('Transport'),{
          status: res.status,
          retryable:[502,503,504].includes(res.status),
          authExpired: res.status === 401,
          sessionExpired: res.status === 404 || res.status === 400,
        })
        throw err
      }
      if (notify) { await res.body?.cancel(); return }
      const session=res.headers.get('mcp-session-id')
      if (session) {
        headers['Mcp-Session-Id']=session
        if (persistentSession) sessionId = session
      }
      let raw='',bytes=0
      const stream=res.headers.get('content-type')?.includes('text/event-stream')
      for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
        bytes+=Buffer.byteLength(chunk)
        raw+=chunk
        if(bytes>262144) throw Error('Oversize')
        if(stream && /\r?\n\r?\n/.test(raw) && raw.includes('data:')) {
          const blocks=raw.split(/\r?\n\r?\n/)
          raw=blocks.pop()
          for(const block of blocks) {
            const data=block.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5)).join('\n')
            if(data && JSON.parse(data).id===id) return check(JSON.parse(data))
          }
        }
      }
      return check(JSON.parse(raw))
      function check(msg) {
        if(msg.id!==id || msg.jsonrpc!=='2.0' || msg.error || !msg.result || msg.result.isError) throw Error('RPC failed')
        return msg.result
      }
    }
    if (!persistentSession || !initialized) {
      const init=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'kmj-kristi',version:'8.0.0'}})
      if(!['2025-06-18','2025-11-25','2025-03-26'].includes(init.protocolVersion)) throw Error('Protocol')
      headers['MCP-Protocol-Version']=init.protocolVersion
      if (persistentSession) {
        protocolVersion = init.protocolVersion
        initialized = true
      }
      await rpc('notifications/initialized',{},true)
    }
    const result=await rpc('tools/call',{name,arguments:args})
    if (!Array.isArray(result.content) && !result.structuredContent) throw Error('Missing evidence')
    if(result.structuredContent) return result.structuredContent
    if(result.content.length===1 && result.content[0]?.type==='text'){
      try{return JSON.parse(result.content[0].text)}catch{}
    }
    return result.content
  }

  return async (name,args={})=>{
    if (!isAllowedCodeBridgeTool(name)) throw Error('Denied')
    const activeToken = await resolveToken(false)
    if (!activeToken) throw Error('Denied')
    try {
      return await invokeOnce(name, args, activeToken)
    } catch (err) {
      if (err?.authExpired && typeof tokenOrProvider !== 'string') {
        resetSession()
        const refreshed = await resolveToken(true)
        if (!refreshed) throw err
        return await invokeOnce(name, args, refreshed)
      }
      if (persistentSession && initialized && err?.sessionExpired) {
        resetSession()
        return await invokeOnce(name, args, activeToken)
      }
      throw err
    }
  }
}
