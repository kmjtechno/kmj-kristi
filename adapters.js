import {randomUUID} from 'node:crypto'
import {actions} from './core.js'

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

// Tiered KMJ CodeBridge MCP allowlist (Kristi v5.0 Supreme Ecosystem OS).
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
    'github_pull_requests',
    'github_pull_request_ci',
    'github_actions_failed_job_triage',
    'supervisor_elite_server_diagnostics',
    'supervisor_main_platform_production_status',
    'supervisor_main_platform_backup_inventory',
    'supervisor_main_platform_mail_health',
    'supervisor_main_platform_maintenance_status',
  ]),
  B: Object.freeze([
    'worktree_lane_prepare',
    'run_quality_gate',
    'browser_fast_probe',
  ]),
  C: Object.freeze([
    'mission_compile',
    'autopilot_enqueue',
    'github_merge_pull_request',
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

export function bridge(token, request=fetch) {
  return async (name,args={})=>{
    if (!token || !isAllowedCodeBridgeTool(name)) throw Error('Denied')
    const headers={'Content-Type':'application/json',Accept:'application/json, text/event-stream',
      Authorization:'Bearer '+token}
    const signal=AbortSignal.timeout(30000)
    async function rpc(method,params,notify=false) {
      const id=notify?undefined:randomUUID()
      const res=await request('https://kmjtechno.com/mcp',{method:'POST',headers:{...headers},
        body:JSON.stringify({jsonrpc:'2.0',method,params,id}),signal,redirect:'error'})
      if (!res.ok) throw Object.assign(Error('Transport'),{retryable:[502,503,504].includes(res.status)})
      if (notify) { await res.body?.cancel(); return }
      const session=res.headers.get('mcp-session-id')
      if (session) headers['Mcp-Session-Id']=session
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
    const init=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'kmj-kristi',version:'0.5.0'}})
    if(!['2025-06-18','2025-11-25','2025-03-26'].includes(init.protocolVersion)) throw Error('Protocol')
    headers['MCP-Protocol-Version']=init.protocolVersion
    await rpc('notifications/initialized',{},true)
    const result=await rpc('tools/call',{name,arguments:args})
    if (!Array.isArray(result.content) && !result.structuredContent) throw Error('Missing evidence')
    if(result.structuredContent) return result.structuredContent
    if(result.content.length===1 && result.content[0]?.type==='text'){
      try{return JSON.parse(result.content[0].text)}catch{}
    }
    return result.content
  }
}
