// Strict plan only. No prompt, source, request digest or admission ticket.
import { createInterface } from 'node:readline'

const policy = 'strict-free-cloud'
const endpoint = 'https://kmjtechno.com/api/modelfabric/v1/models'

export async function inspectPlan(token, request = fetch) {
  if (typeof token !== 'string' || !/^kmjmf_[a-zA-Z0-9]{48}$/.test(token)) return 'INVALID_TOKEN_FORMAT'
  try {
    const res = await request(endpoint, {
      method: 'GET', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + token, 'X-ModelFabric-Policy': policy }
    })
    if (!res.ok) {
      await res.body?.cancel()
      return ({401:'TOKEN_REJECTED',403:'SCOPE_OR_ACCESS_DENIED',429:'RATE_LIMITED'})[res.status] ?? 'HTTP_UNAVAILABLE'
    }
    if (!res.body) return 'INVALID_PLAN'
    let raw = ''
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      raw += chunk
      if (raw.length > 65536) return 'INVALID_PLAN'
    }
    let body
    try { body = JSON.parse(raw) } catch { return 'INVALID_PLAN' }
    const plan = body?.modelfabric
    if (body?.object !== 'list' || plan?.scope !== 'private-source-coding' ||
        plan.policy !== policy || !Number.isSafeInteger(plan.routes) ||
        plan.routes < 0 || plan.free_routes !== plan.routes) return 'INVALID_PLAN'
    if (plan.routes === 0 && plan.status === 'NO_FREE_ROUTE_AVAILABLE') return 'NO_STRICT_CODING_ROUTE'
    if (plan.routes > 0 && plan.status === 'ROUTE_AVAILABLE') return 'PLAN_ONLY_ADMISSION_UNVERIFIED'
    return 'INVALID_PLAN'
  } catch {
    return 'TRANSPORT_UNAVAILABLE'
  }
}

if (import.meta.main) {
  const lines = createInterface({ input: process.stdin })
  let status
  try {
    const { value } = await lines[Symbol.asyncIterator]().next()
    status = await inspectPlan(value)
  } catch { status = 'INPUT_FAILED' } finally { lines.close() }
  console.log('KRISTI_MODELFABRIC_PLAN=' + status)
  if (status !== 'PLAN_ONLY_ADMISSION_UNVERIFIED') process.exitCode = 1
}
