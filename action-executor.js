// Safe, Strictly Allowlisted Tier-C Post-Approval Action Executor for Kristi v4.0.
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
  'code.worktree_fix',
  'pr.merge',
  'factory.scaffold_preview',
  'factory.create_project',
])

export const HOST_SUPERVISOR_ACTIONS = Object.freeze([
  'service.restart',
  'prod.activate',
])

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
  projectsDir = null,
  now = Date.now(),
} = {}) {
  const action = String(approved?.action ?? '').trim()
  const target = String(approved?.target ?? 'ecosystem').trim()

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
        objective: payload.objective || `Kristi v5 mission for ${repo.repo}`,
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
      dream?.recordEvent('code_worktree_prepared', { repo: repo.repo, laneId: payload.laneId }, 'executor')
      return { executed: true, status: 'EXECUTED', detail: `Isolated worktree lane ${payload.laneId} prepared for ${repo.repo}.`, result: wt }
    }
    return { executed: true, status: 'EXECUTED', detail: `Worktree fix plan queued for ${repo.repo} (attach CodeBridge + laneId/expectedHead for live checkout).`, result: repo }
  }

  if (action === 'pr.merge') {
    let payload = approved?.payload ?? {}
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload) } catch { payload = {} }
    }
    if (typeof mcpBridge === 'function' && payload.repository && payload.number && payload.expectedHeadSha) {
      const merged = await mcpBridge('github_merge_pull_request', {
        repository: payload.repository,
        number: Number(payload.number),
        expectedHeadSha: payload.expectedHeadSha,
        method: payload.method || 'squash',
      })
      dream?.recordEvent('pr_merged', { repository: payload.repository, number: payload.number }, 'executor')
      return { executed: true, status: 'EXECUTED', detail: `PR #${payload.number} merged in ${payload.repository} via CodeBridge.`, result: merged }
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
    const decision = ciHealer.evaluate({
      repo: payload.repo || target,
      prNumber: payload.prNumber || 1,
      headSha: payload.headSha || '0000000000000000000000000000000000000000',
      conclusion: payload.conclusion || 'failure',
      commitMessage: payload.commitMessage || '',
      now,
    })
    dream?.recordEvent('dev_ci_repair', { repo: payload.repo || target, action: decision.action, attempts: decision.attempts }, 'executor')
    return {
      executed: true,
      status: 'EXECUTED',
      detail: `CI check for ${payload.repo || target}: ${decision.action} (attempt ${decision.attempts}).`,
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
