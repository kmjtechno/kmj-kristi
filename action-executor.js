// Safe, Strictly Allowlisted Tier-C Post-Approval Action Executor for Kristi v8.0.
// Zero external dependencies, zero shell execution; privileged host actions remain receipt-gated for the root supervisor.
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { collectLiveBriefing } from './jarvis-core.js'
import { findFleetRepo } from './dev-orchestrator.js'
import { generateProjectPlan } from './project-factory.js'

export const SAFE_LOCAL_ACTIONS = Object.freeze([
  'dream.consolidate',
  'briefing.push',
  'queue.retry_blocked',
  'memory.prune_stale',
  'growth.audit',
  'mail.send_kristi',
  'mail.send_reply',
  'dev.plan_mission',
  'dev.orchestrate',
  'dev.ci_repair_check',
  'dev.autonomous_cycle',
  'code.worktree_fix',
  'pr.merge',
  'factory.scaffold_preview',
  'factory.create_project',
])

export const HOST_SUPERVISOR_ACTIONS = Object.freeze([
  'service.restart',
  'prod.activate',
])

function isCiPayloadGreen(ci) {
  if (!ci || typeof ci !== 'object') return false
  const checks = Array.isArray(ci.checkRuns)
    ? ci.checkRuns
    : (Array.isArray(ci.checks) ? ci.checks : (Array.isArray(ci.workflowRuns) ? ci.workflowRuns : null))
  if (!checks || checks.length === 0) return Boolean(ci.allGreen || ci.green || ci.conclusion === 'success')
  return checks.every(c => {
    const status = String(c?.status ?? 'completed').toLowerCase()
    const conclusion = String(c?.conclusion ?? '').toLowerCase()
    return status === 'completed' && (conclusion === 'success' || conclusion === 'skipped' || conclusion === 'neutral')
  })
}

export async function executeApprovedAction(approved, {
  queue = null,
  memory = null,
  gate = null,
  dream = null,
  webPush = null,
  answerFn = null,
  remote = null,
  hostVitals = null,
  watchdog = null,
  mailBridge = null,
  growth = null,
  ciHealer = null,
  mcpBridge = null,
  autonomousWorker = null,
  projectsDir = null,
  now = Date.now(),
} = {}) {
  const action = String(approved?.action ?? '').trim()
  const target = String(approved?.target ?? 'ecosystem').trim()

  if (action === 'dev.autonomous_cycle') {
    if (!autonomousWorker || typeof autonomousWorker.runOnce !== 'function') {
      return { executed: false, status: 'AUTONOMOUS_WORKER_UNAVAILABLE', detail: 'AutonomousCodeBridgeWorker is not attached.' }
    }
    let payload = approved?.payload ?? {}
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload) } catch { payload = {} }
    }
    const tick = await autonomousWorker.runOnce({
      fleetOverview: payload.fleetOverview || null,
      targetProject: target !== 'ecosystem' ? target : null,
      now,
    })
    dream?.recordEvent('dev_autonomous_cycle', { status: tick.status, project: tick.project || null, taskId: tick.taskId || null }, 'executor')
    return {
      executed: true,
      status: 'EXECUTED',
      detail: `Autonomous CodeBridge cycle completed (${tick.status}${tick.project ? ` on ${tick.project}` : ''}).`,
      result: tick,
    }
  }

  if (action === 'dev.plan_mission' || action === 'dev.orchestrate') {
    const repo = findFleetRepo(target)
    if (!repo) return { executed: false, status: 'UNKNOWN_FLEET_REPO', detail: `Repo "${target}" is not registered in KMJ_REPO_FLEET.` }
    let payload = approved?.payload ?? {}
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload) } catch { payload = {} }
    }
    let bridgeResult = null
    if (typeof mcpBridge === 'function' && payload.missionKey) {
      bridgeResult = await mcpBridge('mission_compile', {
        device: repo.device,
        project: repo.project || repo.id,
        key: payload.missionKey,
        objective: payload.objective || `Kristi v8 mission for ${repo.repo}`,
        acceptanceCriteria: Array.isArray(payload.acceptanceCriteria) ? payload.acceptanceCriteria : ['Quality gates pass'],
        definitionOfDone: payload.definitionOfDone || 'All tasks and gates green.',
        requirements: payload.requirements || { security: [], reliability: [], performance: [], documentation: [] },
        tasks: Array.isArray(payload.tasks) ? payload.tasks : [{ key: 't1', objective: payload.objective || 'Execute mission' }],
      })
    }
    dream?.recordEvent('dev_mission_planned', { repo: repo.repo, device: repo.device, host: repo.host, dispatched: Boolean(bridgeResult) }, 'executor')
    return {
      executed: true,
      status: 'EXECUTED',
      detail: bridgeResult
        ? `Mission compiled via CodeBridge for ${repo.repo} on ${repo.device}.`
        : `Mission route prepared for ${repo.repo} on ${repo.device} (${repo.host}, stack: ${repo.stack}).`,
      result: bridgeResult ? { repo, bridgeResult } : repo,
    }
  }

  if (action === 'code.worktree_fix') {
    const repo = findFleetRepo(target)
    if (!repo) return { executed: false, status: 'UNKNOWN_FLEET_REPO', detail: `Repo "${target}" is not registered in KMJ_REPO_FLEET.` }
    let payload = approved?.payload ?? {}
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload) } catch { payload = {} }
    }
    if (typeof mcpBridge === 'function' && payload.laneId && payload.expectedHead) {
      const wt = await mcpBridge('worktree_lane_prepare', {
        device: repo.device,
        project: repo.project || repo.id,
        laneId: payload.laneId,
        expectedHead: payload.expectedHead,
        approveLocalGitCheckout: true,
      })
      const steps = { worktree: wt, write: null, gate: null, pr: null }
      if (Array.isArray(payload.changes) && payload.changes.length > 0) {
        steps.write = await mcpBridge('write_files_atomic', {
          device: repo.device,
          project: repo.project || repo.id,
          changes: payload.changes,
          ...(payload.leaseToken ? { leaseToken: payload.leaseToken } : {}),
        })
      }
      if (payload.gate) {
        steps.gate = await mcpBridge('run_quality_gate', {
          device: repo.device,
          project: repo.project || repo.id,
          gate: payload.gate,
          laneId: payload.laneId,
          requestKey: payload.requestKey || `kristi-wt-${payload.laneId}-${now}`,
        })
      }
      if (payload.pr && payload.pr.head && payload.pr.base && payload.pr.title) {
        steps.pr = await mcpBridge('github_create_pull_request', {
          repository: repo.repo,
          title: payload.pr.title,
          head: payload.pr.head,
          base: payload.pr.base,
          body: payload.pr.body || 'Autonomous Kristi v8 CodeBridge PR',
          draft: payload.pr.draft !== false,
        })
      }
      dream?.recordEvent('code_worktree_prepared', {
        repo: repo.repo,
        laneId: payload.laneId,
        wrote: Boolean(steps.write),
        gated: Boolean(steps.gate),
        prOpened: Boolean(steps.pr),
      }, 'executor')
      return {
        executed: true,
        status: 'EXECUTED',
        detail: `Isolated worktree lane ${payload.laneId} executed for ${repo.repo}${steps.gate ? ` (gate: ${payload.gate})` : ''}.`,
        result: steps.write || steps.gate || steps.pr ? steps : wt,
      }
    }
    return { executed: true, status: 'EXECUTED', detail: `Worktree fix plan queued for ${repo.repo} (attach CodeBridge + laneId/expectedHead for live checkout).`, result: repo }
  }

  if (action === 'pr.merge') {
    let payload = approved?.payload ?? {}
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload) } catch { payload = {} }
    }
    if (typeof mcpBridge === 'function' && payload.repository && payload.number && payload.expectedHeadSha) {
      if (payload.verifyCi === true || payload.requireCiGreen === true) {
        const ci = await mcpBridge('github_pull_request_ci', {
          repository: payload.repository,
          number: Number(payload.number),
        })
        if (!isCiPayloadGreen(ci)) {
          return {
            executed: false,
            status: 'PR_CI_NOT_GREEN',
            detail: `Refused to merge PR #${payload.number} in ${payload.repository}: required CI checks are not all green.`,
            result: ci,
          }
        }
      }
      try {
        const merged = await mcpBridge('github_merge_pull_request', {
          repository: payload.repository,
          number: Number(payload.number),
          expectedHeadSha: payload.expectedHeadSha,
          method: payload.method || 'squash',
        })
        dream?.recordEvent('pr_merged', { repository: payload.repository, number: payload.number }, 'executor')
        return { executed: true, status: 'EXECUTED', detail: `PR #${payload.number} merged in ${payload.repository} via CodeBridge.`, result: merged }
      } catch (err) {
        const msg = String(err?.message || '')
        const isConflict = err?.status === 409 || /409|conflict|head.*mismatch|sha/i.test(msg)
        return {
          executed: false,
          status: isConflict ? 'PR_MERGE_CONFLICT_RETRY' : 'PR_MERGE_FAILED',
          retryable: isConflict,
          detail: isConflict
            ? `PR #${payload.number} merge blocked by head SHA drift/conflict (409); re-verify CI before retrying.`
            : `PR #${payload.number} merge failed: ${msg || 'unknown error'}`,
        }
      }
    }
    return { executed: false, status: 'PR_MERGE_ARGS_OR_BRIDGE_MISSING', detail: 'pr.merge requires CodeBridge plus repository, number, and expectedHeadSha.' }
  }

  if (action === 'mail.send_reply') {
    if (!mailBridge) return { executed: false, status: 'MAIL_UNAVAILABLE', detail: 'Kristi MailBridge is not attached.' }
    let payload = approved?.payload ?? null
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload) } catch { payload = null }
    }
    const mailId = payload?.mailId || (approved?.id && typeof mailBridge.getByApprovalId === 'function' ? mailBridge.getByApprovalId(approved.id)?.id : null)
    if (!mailId) return { executed: false, status: 'MAIL_ID_MISSING', detail: 'Approval payload missing mailId.' }
    const res = await mailBridge.sendApproved(mailId, { now })
    return res.ok
      ? { executed: true, status: 'EXECUTED', detail: `Reply sent from ${res.from} to ${res.to} (${res.messageId}).`, result: res }
      : { executed: false, status: res.status || 'SEND_FAILED', detail: `Reply dispatch failed: ${res.error || 'unknown error'}`, result: res }
  }

  if (action === 'dev.ci_repair_check') {
    if (!ciHealer) return { executed: false, status: 'CI_HEALER_UNAVAILABLE', detail: 'CI Self-Heal loop is not attached.' }
    let payload = approved?.payload ?? {}
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload) } catch { payload = {} }
    }
    const repoSlug = payload.repo || target
    if (typeof mcpBridge === 'function' && payload.fetchLogs === true && typeof ciHealer.triageAndPlanRepair === 'function') {
      const triaged = await ciHealer.triageAndPlanRepair({
        mcpBridge,
        repo: repoSlug,
        prNumber: payload.prNumber || 1,
        headSha: payload.headSha || '0000000000000000000000000000000000000000',
        jobId: payload.jobId || null,
        conclusion: payload.conclusion || 'failure',
        commitMessage: payload.commitMessage || '',
        now,
      })
      dream?.recordEvent('dev_ci_repair', { repo: repoSlug, action: triaged.decision.action, attempts: triaged.decision.attempts, triaged: true }, 'executor')
      return {
        executed: true,
        status: 'EXECUTED',
        detail: `CI triage for ${repoSlug}: ${triaged.decision.action} (attempt ${triaged.decision.attempts}).`,
        result: triaged,
      }
    }
    const decision = ciHealer.evaluate({
      repo: repoSlug,
      prNumber: payload.prNumber || 1,
      headSha: payload.headSha || '0000000000000000000000000000000000000000',
      conclusion: payload.conclusion || 'failure',
      commitMessage: payload.commitMessage || '',
      now,
    })
    dream?.recordEvent('dev_ci_repair', { repo: repoSlug, action: decision.action, attempts: decision.attempts }, 'executor')
    return {
      executed: true,
      status: 'EXECUTED',
      detail: `CI check for ${repoSlug}: ${decision.action} (attempt ${decision.attempts}).`,
      result: decision,
    }
  }

  if (action === 'factory.scaffold_preview') {
    let payload = approved?.payload ?? {}
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload) } catch { payload = {} }
    }
    const plan = generateProjectPlan({
      name: payload.name || target,
      blueprint: payload.blueprint || 'node24-zero-dep-service',
      description: payload.description || 'KMJ TECHNO project',
    })
    dream?.recordEvent('factory_scaffold_preview', { repo: plan.repository, blueprint: plan.blueprint, files: plan.fileList.length }, 'executor')
    return {
      executed: true,
      status: 'EXECUTED',
      detail: `Scaffold verified for ${plan.repository} (${plan.blueprint}, ${plan.fileList.length} files, sha256 ${plan.manifestHash.slice(0, 12)}).`,
      result: { repository: plan.repository, blueprint: plan.blueprint, fileList: plan.fileList, manifestHash: plan.manifestHash },
    }
  }

  if (action === 'factory.create_project') {
    let payload = approved?.payload ?? {}
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload) } catch { payload = {} }
    }
    const rawName = payload.name || target.replace(/^kmjtechno\//i, '')
    const plan = generateProjectPlan({
      name: rawName,
      blueprint: payload.blueprint || 'node24-zero-dep-service',
      description: payload.description || 'KMJ TECHNO autonomous project',
    })
    const baseRoot = resolve(projectsDir || join(process.env.KRISTI_HOME || join(homedir(), '.kmj-kristi'), 'projects'))
    const dest = resolve(baseRoot, plan.name)
    if (!dest.startsWith(baseRoot + sep)) {
      return { executed: false, status: 'INVALID_PROJECT_PATH', detail: 'Refused unsafe project directory path.' }
    }
    mkdirSync(dest, { recursive: true, mode: 0o700 })
    for (const [relPath, content] of Object.entries(plan.files)) {
      const full = resolve(dest, relPath)
      if (!full.startsWith(dest + sep)) {
        return { executed: false, status: 'INVALID_FILE_PATH', detail: `Refused unsafe file path: ${relPath}` }
      }
      mkdirSync(dirname(full), { recursive: true, mode: 0o700 })
      writeFileSync(full, content, { encoding: 'utf8', mode: 0o600 })
    }
    dream?.recordEvent('factory_project_materialized', { repo: plan.repository, blueprint: plan.blueprint, files: plan.fileList.length, manifestHash: plan.manifestHash }, 'executor')
    return {
      executed: true,
      status: 'EXECUTED',
      detail: `Greenfield project ${plan.repository} (${plan.blueprint}) materialized: ${plan.fileList.length} files written (sha256 ${plan.manifestHash.slice(0, 12)}).`,
      result: { repository: plan.repository, blueprint: plan.blueprint, fileList: plan.fileList, manifestHash: plan.manifestHash, dir: dest },
    }
  }

  if (action === 'mail.send_kristi') {
    if (!mailBridge) return { executed: false, status: 'MAIL_UNAVAILABLE', detail: 'Kristi MailBridge is not attached.' }
    let payload = approved?.payload ?? null
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload) } catch { payload = null }
    }
    const mailId = payload?.mailId || (approved?.id && typeof mailBridge.getByApprovalId === 'function' ? mailBridge.getByApprovalId(approved.id)?.id : null)
    if (!mailId) return { executed: false, status: 'MAIL_ID_MISSING', detail: 'Approval payload missing mailId.' }
    const res = await mailBridge.sendApproved(mailId, { now })
    if (res.ok) {
      const item = mailBridge.get(mailId)
      if (item?.campaignId && growth) growth.updateCampaignStatus(item.campaignId, 'sent')
      dream?.recordEvent('mail_sent', { mailId, to: res.to, from: res.from }, 'executor')
      return {
        executed: true,
        status: 'EXECUTED',
        detail: `Email sent from ${res.from} to ${res.to} (${res.messageId}).`,
        result: res,
      }
    }
    dream?.recordEvent('mail_failed', { mailId, error: res.error }, 'executor')
    return {
      executed: false,
      status: res.status || 'SEND_FAILED',
      detail: `Email dispatch failed: ${res.error || 'unknown error'}`,
      result: res,
    }
  }

  if (action === 'growth.audit') {
    if (!growth) return { executed: false, status: 'GROWTH_UNAVAILABLE', detail: 'Growth engine is not attached.' }
    const report = await growth.runAudit({ url: target.startsWith('https://') ? target : 'https://kmjtechno.com', now })
    dream?.recordEvent('growth_audit', { url: report.url, seo: report.seoScore, geo: report.geoScore }, 'executor')
    return {
      executed: true,
      status: 'EXECUTED',
      detail: `SEO ${report.seoScore}/100 · GEO ${report.geoScore}/100 on ${report.url} (${report.fixes.length} fixes queued).`,
      result: report,
    }
  }

  if (action === 'dream.consolidate') {
    if (!dream) return { executed: false, status: 'DREAM_UNAVAILABLE', detail: 'Dream engine is not attached.' }
    const res = await dream.runDream({ memory, answerFn, now })
    dream.recordEvent('action_executed', { action, target, eventsProcessed: res.eventsProcessed }, 'executor')
    return {
      executed: true,
      status: 'EXECUTED',
      detail: `Dream consolidation complete (${res.eventsProcessed} events processed).`,
      result: res,
    }
  }

  if (action === 'briefing.push') {
    const b = await collectLiveBriefing({
      queue,
      gate,
      memory,
      remote,
      hostVitals: hostVitals || undefined,
      siteProbe: watchdog?.lastSite || null,
      services: watchdog?.lastServices || null,
      ssl: watchdog?.lastSsl || null,
      alerts: watchdog?.activeAlerts || [],
      now,
    })
    const pushRes = webPush
      ? await webPush.sendAll({ title: 'Kristi Approved Briefing', body: b.headline, url: '/', urgency: 'high' })
      : { sent: 0, failed: 0 }
    dream?.recordEvent('action_executed', { action, target, sent: pushRes.sent }, 'executor')
    return {
      executed: true,
      status: 'EXECUTED',
      detail: `Live briefing pushed (${pushRes.sent} device(s)): ${b.headline}`,
      result: { headline: b.headline, ...pushRes },
    }
  }

  if (action === 'queue.retry_blocked') {
    if (!queue) return { executed: false, status: 'QUEUE_UNAVAILABLE', detail: 'Mission queue is not attached.' }
    const stuck = queue.list().filter(j => j.state === 'blocked' || j.state === 'failed')
    let resumed = 0
    for (const job of stuck) {
      resumed += queue.resume(job.id)
    }
    dream?.recordEvent('action_executed', { action, target, resumed }, 'executor')
    return {
      executed: true,
      status: 'EXECUTED',
      detail: resumed > 0 ? `Resumed ${resumed} blocked/failed mission(s).` : 'No blocked or failed missions found.',
      result: { resumed },
    }
  }

  if (action === 'memory.prune_stale') {
    if (!gate?.db) return { executed: false, status: 'GATE_UNAVAILABLE', detail: 'Approval gate DB is not attached.' }
    const changes = gate.db.prepare(
      "UPDATE pending_approvals SET status='expired' WHERE status='pending' AND expires_ms < ?"
    ).run(now).changes
    dream?.recordEvent('action_executed', { action, target, expiredPruned: changes }, 'executor')
    return {
      executed: true,
      status: 'EXECUTED',
      detail: `Pruned ${changes} expired approval(s).`,
      result: { expiredPruned: changes },
    }
  }

  if (HOST_SUPERVISOR_ACTIONS.includes(action)) {
    dream?.recordEvent('action_receipt_recorded', { action, target, mode: 'host_supervisor' }, 'executor')
    return {
      executed: false,
      status: 'APPROVED_FOR_HOST_SUPERVISOR',
      detail: `Cryptographic receipt recorded for ${action} on ${target}. Host root supervisor handles privileged execution.`,
    }
  }

  return {
    executed: false,
    status: 'UNSUPPORTED_ACTION',
    detail: `Action "${action}" is not in the local allowlist; approval receipt saved only.`,
  }
}
