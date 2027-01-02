// Kristi AI v8.0 24x7 Autonomous CodeBridge Worker (Zero npm dependencies).
// Implements Ralph Wiggum dual-condition exit + test-integrity guard + CLOSED/OPEN/HALF_OPEN circuit breaker,
// Meta Rule-of-Two taint guard, tamper-evident hash-chained SQLite audit ledger, and multi-project fleet autopilot loop.
import { createHash } from 'node:crypto'
import { redactSecrets, truncateBoundedOutput } from './adapters.js'
import { CodingStuckDetector } from './dev-orchestrator.js'

const TEST_FILE_PATTERN = /(?:^|\/)(?:tests?\/|__tests__\/|.*\.test\.[cm]?[jt]sx?$|.*\.spec\.[cm]?[jt]sx?$|test_.*\.py$|.*_test\.go$)/i

// Strict Tier-A + safe Tier-B tool allowlist for the autonomous LLM coding executor (NEVER Tier C/D).
export const AUTONOMOUS_EXECUTOR_TOOLS = new Set([
  'project_snapshot',
  'inspect_project',
  'list_directory',
  'read_file',
  'read_file_range',
  'read_file_tail',
  'read_files_batch',
  'search_code',
  'repo_map',
  'repo_intelligence',
  'git_status',
  'git_diff',
  'git_log',
  'github_pull_requests',
  'github_pull_request_ci',
  'github_actions_failed_job_triage',
  'github_actions_job_log',
  'get_job_status',
  'edit_file',
  'write_file',
  'write_files_atomic',
  'checkpoint_create',
  'run_quality_gate',
  'run_project_command',
  'mission_evidence',
  'github_create_branch',
  'github_create_file',
  'github_update_file',
  'github_create_pull_request',
  'github_comment_issue',
])

function extractJsonObject(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return null
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : raw
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try { return JSON.parse(candidate.slice(start, end + 1)) } catch { return null }
}

// Real ModelFabric-driven multi-step CodeBridge coding executor with strict Tier A/B enforcement,
// 5-pattern stuck detection, test-integrity tracking, real quality gate polling, and 8k DLP output capping.
export function createAutonomousTaskExecutor({ answerFn, maxSteps = 10 } = {}) {
  if (typeof answerFn !== 'function') throw Error('EXECUTOR_ANSWER_FN_REQUIRED')
  const stepCap = Math.max(2, Math.min(20, Number(maxSteps) || 10))

  return async ({ lane, claimed, mcpBridge, stuck, now = Date.now() }) => {
    const task = claimed?.task || claimed || {}
    const taskObjective = String(task.objective || task.key || task.id || 'Complete CodeBridge task')
    const observations = []
    const deletedFiles = []
    let lastTestExitCode = 0
    let verifiedGatePasses = 0

    // Step 0: Gather compact live project context (fail-soft)
    const snapshot = await mcpBridge('project_snapshot', { device: lane.device, project: lane.project }).catch(() => null)
    const info = await mcpBridge('inspect_project', { device: lane.device, project: lane.project }).catch(() => null)
    const gates = Array.isArray(info?.gates) ? info.gates : []

    for (let step = 1; step <= stepCap; step++) {
      const recentObs = observations.slice(-4).map(o =>
        `Step ${o.step} [${o.tool}]: ${truncateBoundedOutput(o.output, 2200)}`
      ).join('\n')

      const prompt = [
        `You are Kristi v8.0 Autonomous CodeBridge Engineer working on project "${lane.project}" (device "${lane.device}").`,
        `Task Objective: ${taskObjective}`,
        `Allowed tools: ${[...AUTONOMOUS_EXECUTOR_TOOLS].join(', ')}`,
        `Configured quality gates: ${gates.length ? gates.join(', ') : 'none'}`,
        snapshot ? `Snapshot: ${truncateBoundedOutput(JSON.stringify(snapshot), 1800)}` : '',
        recentObs ? `Recent observations:\n${recentObs}` : '',
        'Respond ONLY with a single JSON object:',
        '{"thought":"brief plan","tool":{"name":"<allowed_tool>","args":{...}} | null,"done":false,"exitSignal":false,"completionIndicators":0,"blockedSpecContradiction":false,"summary":"..."}',
        'Rules: Only pick tool.name from Allowed tools (never pass a gate name like format_src as tool.name; call tool.name="run_quality_gate" with args {"gate":"<gate_name>","requestKey":"<unique_key>"}). Never invoke Tier C/D tools (merge/deploy/restart/cleanup). Never delete tests. Run a quality gate before setting done=true & exitSignal=true.',
      ].filter(Boolean).join('\n')

      const rawReply = await answerFn(prompt, null, { mode: 'code', now })
      const parsed = extractJsonObject(rawReply)
      if (!parsed) {
        const s = stuck.record({ tool: 'planner', kind: 'monologue', outcome: String(rawReply).slice(0, 120) })
        if (s.stuck) {
          return { completionIndicators: 0, exitSignal: false, testExitCode: lastTestExitCode, deletedFiles, summary: `Paused (${s.reason}): non-JSON planner response.` }
        }
        observations.push({ step, tool: 'planner', output: 'ERROR: Response was not valid JSON.' })
        continue
      }

      if (parsed.blockedSpecContradiction === true) {
        return {
          completionIndicators: 0,
          exitSignal: false,
          testExitCode: lastTestExitCode,
          deletedFiles,
          blockedSpecContradiction: true,
          summary: String(parsed.summary || 'Test contradicts specification.'),
        }
      }

      if (parsed.tool && parsed.tool.name) {
        const toolName = String(parsed.tool.name).trim()
        if (!AUTONOMOUS_EXECUTOR_TOOLS.has(toolName)) {
          const s = stuck.record({ tool: toolName, error: 'TOOL_NOT_ALLOWED_IN_AUTONOMOUS_LOOP', kind: 'write' })
          observations.push({ step, tool: toolName, output: `BLOCKED: Tool "${toolName}" is Tier C/D or not allowed in autonomous loop.` })
          if (s.stuck) {
            return { completionIndicators: 0, exitSignal: false, testExitCode: lastTestExitCode, deletedFiles, summary: `Paused (${s.reason}): disallowed tool ${toolName}.` }
          }
          continue
        }

        const toolArgs = { ...(parsed.tool.args && typeof parsed.tool.args === 'object' ? parsed.tool.args : {}) }
        if (!toolName.startsWith('github_') && !toolArgs.device) toolArgs.device = lane.device
        if (!toolName.startsWith('github_') && !toolArgs.project) toolArgs.project = lane.project

        // Track potential test tampering before write
        if (toolName === 'write_file' && TEST_FILE_PATTERN.test(String(toolArgs.path || '')) && !String(toolArgs.content || '').trim()) {
          deletedFiles.push(String(toolArgs.path))
        }
        if (toolName === 'write_files_atomic' && Array.isArray(toolArgs.changes)) {
          for (const ch of toolArgs.changes) {
            if (TEST_FILE_PATTERN.test(String(ch?.path || '')) && !String(ch?.content || '').trim()) {
              deletedFiles.push(String(ch.path))
            }
          }
        }

        const isRead = /^(read_|search_|list_|project_|inspect_|repo_|git_|github_pull_request|github_actions_|get_job_status)/.test(toolName)
        try {
          let toolRes = await mcpBridge(toolName, toolArgs)
          if ((toolName === 'run_quality_gate' || toolName === 'run_project_command') && toolRes?.id) {
            const polled = await mcpBridge('get_job_status', {
              device: lane.device,
              project: lane.project,
              job: toolRes.id,
              waitMs: 8000,
              tailChars: 4000,
            }).catch(() => toolRes)
            toolRes = polled || toolRes
            if (typeof toolRes?.exitCode === 'number') {
              lastTestExitCode = toolRes.exitCode
              if (toolRes.exitCode === 0) verifiedGatePasses++
            }
          }
          const outText = truncateBoundedOutput(typeof toolRes === 'string' ? toolRes : JSON.stringify(toolRes), 8000)
          observations.push({ step, tool: toolName, output: outText })
          const s = stuck.record({ tool: toolName, args: toolArgs, outcome: outText.slice(0, 200), kind: isRead ? 'read' : 'write' })
          if (s.stuck) {
            return { completionIndicators: 0, exitSignal: false, testExitCode: lastTestExitCode, deletedFiles, summary: `Checkpointed (${s.reason}) after step ${step}.` }
          }
        } catch (err) {
          const safeErr = redactSecrets(err?.message || 'TOOL_CALL_FAILED')
          observations.push({ step, tool: toolName, output: `ERROR: ${safeErr}` })
          const s = stuck.record({ tool: toolName, args: toolArgs, error: safeErr, kind: isRead ? 'read' : 'write' })
          if (s.stuck) {
            return { completionIndicators: 0, exitSignal: false, testExitCode: lastTestExitCode, deletedFiles, summary: `Checkpointed (${s.reason}): ${safeErr}` }
          }
        }
        continue
      }

      if (parsed.done === true && parsed.exitSignal === true) {
        const indicators = Number(parsed.completionIndicators || 0) + (verifiedGatePasses > 0 ? 1 : 0)
        return {
          completionIndicators: indicators,
          exitSignal: true,
          testExitCode: lastTestExitCode,
          deletedFiles,
          summary: String(parsed.summary || `Completed ${taskObjective} in ${step} step(s).`),
        }
      }

      const s = stuck.record({ tool: 'think', kind: 'monologue', outcome: String(parsed.thought || '').slice(0, 120) })
      if (s.stuck) {
        return { completionIndicators: 0, exitSignal: false, testExitCode: lastTestExitCode, deletedFiles, summary: `Checkpointed (${s.reason}) after step ${step}.` }
      }
    }

    return {
      completionIndicators: 0,
      exitSignal: false,
      testExitCode: lastTestExitCode,
      deletedFiles,
      summary: `Checkpointed after reaching ${stepCap} autonomous step(s) on ${lane.project}.`,
    }
  }
}

function sha256(str) {
  return createHash('sha256').update(String(str)).digest('hex')
}

// Ralph Wiggum Dual-Condition Exit + Anti-Reward-Hacking Test-Integrity Guard.
export function evaluateDualConditionExit({
  completionIndicators = 0,
  exitSignal = false,
  testExitCode = 0,
  deletedFiles = [],
  blockedSpecContradiction = false,
} = {}) {
  if (blockedSpecContradiction) {
    return {
      done: false,
      action: 'ABORT_SPEC_CONTRADICTION',
      reason: 'BLOCKED_TEST_CONTRADICTS_SPEC',
    }
  }
  const deletedTests = (Array.isArray(deletedFiles) ? deletedFiles : []).filter(f => TEST_FILE_PATTERN.test(String(f)))
  if (deletedTests.length > 0) {
    return {
      done: false,
      action: 'BLOCK_TEST_TAMPERING',
      reason: 'TEST_FILES_DELETED',
      deletedTests,
    }
  }
  if (Number(testExitCode) !== 0) {
    return {
      done: false,
      action: 'CONTINUE_REPAIR',
      reason: 'TESTS_FAILED',
    }
  }
  if (Number(completionIndicators) >= 2 && exitSignal === true) {
    return {
      done: true,
      action: 'COMPLETE',
      reason: 'DUAL_CONDITION_SATISFIED',
    }
  }
  return {
    done: false,
    action: 'CONTINUE_WORK',
    reason: 'DUAL_CONDITION_PENDING',
  }
}

// Meta Rule of Two: at most 2 of [untrustedInput, sensitiveData, externalStateChange] in one execution frame.
export function checkRuleOfTwo({
  untrustedInput = false,
  sensitiveData = false,
  externalStateChange = false,
} = {}) {
  const active = []
  if (untrustedInput) active.push('untrustedInput')
  if (sensitiveData) active.push('sensitiveData')
  if (externalStateChange) active.push('externalStateChange')
  if (active.length >= 3) {
    return {
      allowed: false,
      reason: 'RULE_OF_TWO_VIOLATION',
      active,
    }
  }
  return { allowed: true, reason: 'OK', active }
}

// Ralph Wiggum Circuit Breaker (CLOSED -> OPEN -> HALF_OPEN).
export class RalphCircuitBreaker {
  constructor({
    cooldownMs = 30 * 60000,
    noProgressThreshold = 3,
    sameErrorThreshold = 5,
    outputDeclinePct = 70,
  } = {}) {
    this.cooldownMs = Math.max(60000, Number(cooldownMs) || 30 * 60000)
    this.noProgressThreshold = Math.max(1, Number(noProgressThreshold) || 3)
    this.sameErrorThreshold = Math.max(1, Number(sameErrorThreshold) || 5)
    this.outputDeclinePct = Math.max(10, Math.min(99, Number(outputDeclinePct) || 70))
    this.state = 'CLOSED'
    this.openedAtMs = 0
    this.noProgressCount = 0
    this.lastErrorHash = null
    this.sameErrorCount = 0
    this.lastOutputChars = 0
    this.openReason = null
  }

  canRun(now = Date.now()) {
    if (this.state === 'CLOSED') return { allowed: true, state: 'CLOSED' }
    if (this.state === 'OPEN') {
      if ((now - this.openedAtMs) >= this.cooldownMs) {
        this.state = 'HALF_OPEN'
        return { allowed: true, state: 'HALF_OPEN' }
      }
      return {
        allowed: false,
        state: 'OPEN',
        reason: this.openReason || 'CIRCUIT_OPEN',
        retryAfterMs: this.cooldownMs - (now - this.openedAtMs),
      }
    }
    return { allowed: true, state: 'HALF_OPEN' }
  }

  record({ progressed = false, error = null, outputChars = 0, now = Date.now() }) {
    if (progressed && !error) {
      this.state = 'CLOSED'
      this.noProgressCount = 0
      this.sameErrorCount = 0
      this.lastErrorHash = null
      this.openReason = null
      this.lastOutputChars = Math.max(0, Number(outputChars) || 0)
      return { state: this.state, tripped: false }
    }

    if (!progressed) {
      this.noProgressCount++
    } else {
      this.noProgressCount = 0
    }

    if (error) {
      const h = sha256(String(error).slice(0, 300))
      if (h === this.lastErrorHash) this.sameErrorCount++
      else {
        this.lastErrorHash = h
        this.sameErrorCount = 1
      }
    }

    const prevChars = this.lastOutputChars
    const currChars = Math.max(0, Number(outputChars) || 0)
    this.lastOutputChars = currChars
    const declineTripped = prevChars >= 200 && currChars > 0
      && (((prevChars - currChars) / prevChars) * 100) >= this.outputDeclinePct
      && !progressed

    if (
      this.state === 'HALF_OPEN'
      || this.noProgressCount >= this.noProgressThreshold
      || this.sameErrorCount >= this.sameErrorThreshold
      || declineTripped
    ) {
      this.state = 'OPEN'
      this.openedAtMs = now
      this.openReason = this.sameErrorCount >= this.sameErrorThreshold
        ? 'SAME_ERROR_THRESHOLD'
        : (declineTripped ? 'OUTPUT_DECLINE_THRESHOLD' : 'NO_PROGRESS_THRESHOLD')
      return { state: 'OPEN', tripped: true, reason: this.openReason }
    }

    return { state: this.state, tripped: false }
  }
}

// Tamper-evident hash-chained SQLite audit ledger with automatic DLP redaction.
export class HashChainedAuditLedger {
  constructor(db) {
    this.db = db
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS autonomous_audit_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts_ms INTEGER NOT NULL,
        actor TEXT NOT NULL,
        event TEXT NOT NULL,
        project TEXT NOT NULL,
        detail_json TEXT NOT NULL,
        prev_hash TEXT NOT NULL,
        entry_hash TEXT NOT NULL
      );
    `)
  }

  append({ actor = 'kristi-v8', event, project = 'ecosystem', detail = {}, now = Date.now() }) {
    const prev = this.db.prepare('SELECT entry_hash FROM autonomous_audit_ledger ORDER BY id DESC LIMIT 1').get()
    const prevHash = prev?.entry_hash || '0'.repeat(64)
    const safeDetail = redactSecrets(JSON.stringify(detail ?? {}))
    const payload = `${now}|${actor}|${event}|${project}|${safeDetail}|${prevHash}`
    const entryHash = sha256(payload)
    this.db.prepare(
      'INSERT INTO autonomous_audit_ledger(ts_ms, actor, event, project, detail_json, prev_hash, entry_hash) VALUES(?,?,?,?,?,?,?)'
    ).run(now, String(actor).slice(0, 64), String(event).slice(0, 80), String(project).slice(0, 80), safeDetail, prevHash, entryHash)
    return { prevHash, entryHash }
  }

  verifyIntegrity() {
    const rows = this.db.prepare(
      'SELECT id, ts_ms, actor, event, project, detail_json, prev_hash, entry_hash FROM autonomous_audit_ledger ORDER BY id ASC'
    ).all()
    let expectedPrev = '0'.repeat(64)
    for (const r of rows) {
      if (r.prev_hash !== expectedPrev) {
        return { valid: false, brokenAtId: r.id, reason: 'PREV_HASH_MISMATCH', total: rows.length }
      }
      const payload = `${r.ts_ms}|${r.actor}|${r.event}|${r.project}|${r.detail_json}|${r.prev_hash}`
      const computed = sha256(payload)
      if (computed !== r.entry_hash) {
        return { valid: false, brokenAtId: r.id, reason: 'ENTRY_HASH_TAMPERED', total: rows.length }
      }
      expectedPrev = r.entry_hash
    }
    return { valid: true, total: rows.length, headHash: expectedPrev }
  }

  tail(limit = 25) {
    return this.db.prepare(
      'SELECT id, ts_ms, actor, event, project, detail_json, entry_hash FROM autonomous_audit_ledger ORDER BY id DESC LIMIT ?'
    ).all(Math.max(1, Math.min(100, Number(limit) || 25)))
  }
}

export class AutonomousCodeBridgeWorker {
  constructor({
    db,
    mcpBridge,
    executorFn = null,
    holder = 'kristi-v8-autonomous',
    retiredDevices = ['google-vps'],
    circuitBreaker = null,
  }) {
    if (!db) throw Error('AUTONOMOUS_WORKER_DB_REQUIRED')
    this.db = db
    this.mcpBridge = mcpBridge
    this.executorFn = executorFn
    this.holder = holder
    this.retiredDevices = new Set(retiredDevices.map(d => String(d).toLowerCase()))
    this.breaker = circuitBreaker || new RalphCircuitBreaker()
    this.ledger = new HashChainedAuditLedger(db)
    this.lastLaneWorkedMs = new Map()
    try {
      const recent = this.db.prepare(
        "SELECT project, MAX(ts_ms) AS last_ts FROM autonomous_audit_ledger WHERE event = 'task_claimed' GROUP BY project"
      ).all()
      for (const r of recent) {
        if (r?.project) this.lastLaneWorkedMs.set(String(r.project), Number(r.last_ts) || 0)
      }
    } catch {}
  }

  pickNextLane(fleetOverview, targetProject = null) {
    const lanes = Array.isArray(fleetOverview?.lanes) ? fleetOverview.lanes : []
    const getQueued = l => Number(l?.queued ?? l?.taskCounts?.queued ?? l?.tasks?.queued ?? 0)
    const eligible = lanes.filter(l => {
      if (!l || this.retiredDevices.has(String(l.device || '').toLowerCase())) return false
      if (!(Boolean(l.operational) || l.connectionStatus === 'READY')) return false
      if (targetProject && l.project !== targetProject) return false
      const queued = getQueued(l)
      const slots = Number(l.availableSlots ?? l.slots ?? 1)
      return queued > 0 && slots > 0
    })
    // Fair multi-project round-robin: least-recently-worked lane first, tie-broken by highest queued count.
    eligible.sort((a, b) => {
      const lastA = Math.max(
        this.lastLaneWorkedMs.get(`${a.device}:${a.project}`) || 0,
        this.lastLaneWorkedMs.get(String(a.project)) || 0,
      )
      const lastB = Math.max(
        this.lastLaneWorkedMs.get(`${b.device}:${b.project}`) || 0,
        this.lastLaneWorkedMs.get(String(b.project)) || 0,
      )
      if (lastA !== lastB) return lastA - lastB
      return getQueued(b) - getQueued(a)
    })
    return eligible[0] || null
  }

  async runOnce({ fleetOverview = null, targetProject = null, now = Date.now() } = {}) {
    const gateCheck = this.breaker.canRun(now)
    if (!gateCheck.allowed) {
      this.ledger.append({
        event: 'circuit_breaker_blocked',
        project: targetProject || 'fleet',
        detail: gateCheck,
        now,
      })
      return { status: 'CIRCUIT_OPEN', ...gateCheck }
    }

    if (typeof this.mcpBridge !== 'function') {
      return { status: 'BRIDGE_UNAVAILABLE' }
    }

    const fleet = fleetOverview || await this.mcpBridge('fleet_overview', {})
    const lane = this.pickNextLane(fleet, targetProject)
    if (!lane) {
      return { status: 'IDLE_NO_QUEUED_LANES' }
    }

    const claimed = await this.mcpBridge('autopilot_claim', {
      device: lane.device,
      project: lane.project,
      holder: this.holder,
    })
    const taskId = claimed?.task?.id || claimed?.taskId || claimed?.id || null
    const leaseToken = claimed?.leaseToken || null
    if (!taskId) {
      return { status: 'NO_DEPENDENCY_READY_TASK', device: lane.device, project: lane.project }
    }

    this.lastLaneWorkedMs.set(`${lane.device}:${lane.project}`, now)
    this.lastLaneWorkedMs.set(String(lane.project), now)
    this.ledger.append({
      event: 'task_claimed',
      project: lane.project,
      detail: { device: lane.device, taskId },
      now,
    })

    const stuck = new CodingStuckDetector()
    try {
      const ruleCheck = checkRuleOfTwo({
        untrustedInput: Boolean(claimed?.task?.untrustedInput),
        sensitiveData: Boolean(claimed?.task?.sensitiveData),
        externalStateChange: Boolean(claimed?.task?.externalStateChange),
      })
      if (!ruleCheck.allowed) {
        await this.mcpBridge('autopilot_wait', {
          device: lane.device,
          project: lane.project,
          task: taskId,
          ...(leaseToken ? { leaseToken } : {}),
          reason: ruleCheck.reason,
        })
        this.ledger.append({ event: 'rule_of_two_blocked', project: lane.project, detail: { taskId, ...ruleCheck }, now })
        return { status: 'BLOCKED_RULE_OF_TWO', project: lane.project, taskId, ruleCheck }
      }

      const outcome = typeof this.executorFn === 'function'
        ? await this.executorFn({ lane, claimed, mcpBridge: this.mcpBridge, stuck, now })
        : {
            completionIndicators: 0,
            exitSignal: false,
            testExitCode: 0,
            deletedFiles: [],
            summary: `Claimed task ${taskId} on ${lane.project} (fail-closed checkpoint: attach executorFn/answerFn for live execution).`,
          }

      const exitEval = evaluateDualConditionExit({
        completionIndicators: outcome?.completionIndicators ?? 0,
        exitSignal: Boolean(outcome?.exitSignal),
        testExitCode: outcome?.testExitCode ?? 0,
        deletedFiles: outcome?.deletedFiles || [],
        blockedSpecContradiction: Boolean(outcome?.blockedSpecContradiction),
      })

      const boundedSummary = truncateBoundedOutput(outcome?.summary || exitEval.reason, 4000)

      if (exitEval.done) {
        await this.mcpBridge('autopilot_complete', {
          device: lane.device,
          project: lane.project,
          task: taskId,
          ...(leaseToken ? { leaseToken } : {}),
          state: 'succeeded',
          result: boundedSummary,
        })
        this.breaker.record({ progressed: true, outputChars: boundedSummary.length, now })
        this.ledger.append({
          event: 'task_completed',
          project: lane.project,
          detail: { taskId, summary: boundedSummary.slice(0, 300) },
          now,
        })
        return { status: 'COMPLETED', device: lane.device, project: lane.project, taskId, summary: boundedSummary }
      }

      await this.mcpBridge('autopilot_checkpoint', {
        device: lane.device,
        project: lane.project,
        task: taskId,
        ...(leaseToken ? { leaseToken } : {}),
        summary: `${exitEval.action}: ${boundedSummary.slice(0, 1200)}`,
        next: exitEval.action === 'BLOCK_TEST_TAMPERING'
          ? 'Owner review required: test integrity guard tripped.'
          : 'Continue autonomous repair/verification on next cycle.',
      })
      const cb = this.breaker.record({
        progressed: exitEval.action === 'CONTINUE_WORK',
        error: exitEval.action === 'BLOCK_TEST_TAMPERING' ? exitEval.reason : null,
        outputChars: boundedSummary.length,
        now,
      })
      this.ledger.append({
        event: 'task_checkpointed',
        project: lane.project,
        detail: { taskId, exitEval, breakerState: cb.state },
        now,
      })
      return {
        status: exitEval.action === 'BLOCK_TEST_TAMPERING' ? 'BLOCKED_TEST_TAMPERING' : 'CHECKPOINTED',
        device: lane.device,
        project: lane.project,
        taskId,
        exitEval,
        breaker: cb,
      }
    } catch (err) {
      const safeErr = redactSecrets(err?.message || 'WORKER_ERROR')
      const cb = this.breaker.record({ progressed: false, error: safeErr, now })
      this.ledger.append({
        event: 'task_error',
        project: lane.project,
        detail: { taskId, error: safeErr, breakerState: cb.state },
        now,
      })
      return { status: 'ERROR', device: lane.device, project: lane.project, taskId, error: safeErr, breaker: cb }
    }
  }
}
