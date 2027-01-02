// Unified Kristi v1.0 daemon: Full-Control Mobile App (PWA) + Background Mission Worker + Telegram 1-Tap Bot.
// Configure via protected env file (never commit secrets).
import { mkdirSync } from 'node:fs'
import { freemem, homedir, hostname, loadavg, totalmem, uptime } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { TelegramJarvis } from './telegram.js'
import { createKristiMobileApp, APP_VERSION } from './mobile-app.js'
import { createModelFabricAnswerFn } from './planner.js'
import { BriefingScheduler, ProactiveWatchdog, VitalsTelemetry, collectLiveBriefing, executeTierATool, probeSslCert, probeSystemdServices, readDetailedHostVitals } from './jarvis-core.js'
import { WebPushManager } from './web-push.js'
import { DreamEngine } from './dream-engine.js'
import { ProtocolBridge } from './protocols.js'
import { RoutineEngine } from './routines.js'
import { GrowthEngine } from './growth-engine.js'
import { MailBridge, DEFAULT_KRISTI_EMAIL } from './mail-bridge.js'
import { EcosystemCoordinator } from './ecosystem.js'
import { CiSelfHealLoop } from './dev-orchestrator.js'
import { SupremeOrchestrator } from './supreme-orchestrator.js'
import { AutonomousCodeBridgeWorker, createAutonomousTaskExecutor } from './autonomous-worker.js'
import { bridge } from './adapters.js'
import { createOAuthTokenProvider } from './mcp-oauth.js'
import { monitor } from './monitor.js'

export function registerDefaultTools(registry) {
  const defaults = [
    { name: 'briefing.full', tier: 'A', description: 'Run full live Kristi briefing across server vitals, kmjtechno.com, services, missions, and alerts', keywords: 'briefing daily report morning status sab kaisa hai kristi' },
    { name: 'system.audit', tier: 'A', description: 'Run full parallel KMJ system audit across server vitals, sites, SSL, systemd services, ModelFabric, 8-product ecosystem, CI, and audit ledger to find bugs', keywords: 'full system audit bug find scan check health diagnostics issues' },
    { name: 'system.audit_fix', tier: 'B', description: 'Run full KMJ system audit, find bugs, auto-resume blocked jobs, run Tier-B self-heal, and trigger autonomous CodeBridge bug-fix cycle', keywords: 'full system audit bugs find fix repair heal auto fix troubleshoot' },
    { name: 'growth.audit', tier: 'A', description: 'Run live SEO & GEO (AI Search) audit for kmjtechno.com with prioritized fixes', keywords: 'seo geo marketing growth audit website ranking llms' },
    { name: 'host.vitals', tier: 'A', description: 'Read live KMJ-elite CPU load, RAM, disk usage, and uptime', keywords: 'server host cpu ram disk storage memory vitals health' },
    { name: 'site.health', tier: 'A', description: 'Probe live HTTPS status and response latency of kmjtechno.com', keywords: 'website site kmjtechno ping live up down latency' },
    { name: 'ssl.health', tier: 'A', description: 'Check live TLS SSL certificate expiry days for kmjtechno.com and kristi.kmjtechno.com', keywords: 'ssl cert certificate tls expiry valid https' },
    { name: 'services.health', tier: 'A', description: 'Check read-only systemd health of nginx, postgresql, and kmj-kristi-jarvis', keywords: 'services systemd nginx postgres postgresql daemon health' },
    { name: 'modelfabric.health', tier: 'A', description: 'Check live ModelFabric v3 ready model count, auth alerts, and expiring token warnings', keywords: 'modelfabric ai models health token expiry alerts' },
    { name: 'fleet.status', tier: 'A', description: 'Read CodeBridge fleet online status and queue counts', keywords: 'fleet devices pc online queue status' },
    { name: 'platform.business', tier: 'A', description: 'Read Main Platform revenue, orders, and license counts', keywords: 'vyapar kamai revenue orders licenses business' },
    { name: 'code.worktree_fix', tier: 'B', description: 'Create isolated git worktree fix and run tests', keywords: 'bug fix code patch test pr worktree' },
    { name: 'pr.merge', tier: 'C', description: 'Merge a green verified GitHub pull request', keywords: 'pr merge github ci release' },
    { name: 'service.restart', tier: 'C', description: 'Restart an allowlisted KMJ systemd service', keywords: 'restart service daemon health' },
    { name: 'prod.activate', tier: 'C', description: 'Activate a pre-approved Main Platform release', keywords: 'deploy production activate release' },
    { name: 'mail.send_kristi', tier: 'C', description: 'Send an owner-approved email from kristi@kmjtechno.com', keywords: 'email mail send kristi outreach marketing reply' },
    { name: 'mail.send_reply', tier: 'C', description: 'Send a drafted customer email reply', keywords: 'email mail reply send customer support' },
    { name: 'dev.orchestrate', tier: 'B', description: 'Plan and dispatch bounded 24x7 multi-repo engineering missions across all 8 KMJ repos', keywords: 'dev code repo mission pr ci self heal worktree' },
    { name: 'dev.autonomous_cycle', tier: 'B', description: 'Run one bounded 24x7 CodeBridge fleet autopilot claim-execute-complete cycle with Ralph guardrails', keywords: 'autonomous 24x7 codebridge autopilot fleet worker tick' },
    { name: 'factory.create_project', tier: 'C', description: 'Scaffold a new zero-dependency KMJ TECHNO repository with Day-1 CI and security gates', keywords: 'new project scaffold factory repo blueprint create' },
  ]
  for (const t of defaults) registry.register(t)
}

export function loadConfig(env = process.env) {
  return {
    home: env.KRISTI_HOME || join(homedir(), '.kmj-kristi'),
    approvalSecret: env.KRISTI_APPROVAL_SECRET || '',
    appToken: env.KRISTI_APP_TOKEN || '',
    appPort: Number(env.KRISTI_APP_PORT || 18744),
    appHost: env.KRISTI_APP_HOST || '127.0.0.1',
    tgToken: env.TELEGRAM_BOT_TOKEN || '',
    tgOwnerId: env.TELEGRAM_OWNER_CHAT_ID || '',
    groqKey: env.GROQ_API_KEY || '',
    aiKey: env.MODELFABRIC_API_KEY || env.KRISTI_AI_KEY || env.KMJ_AI_KEY || '',
    aiEndpoint: env.KRISTI_AI_ENDPOINT || 'https://kmjtechno.com/api/modelfabric/v1/chat/completions',
    mcpToken: env.KRISTI_MCP_TOKEN || '',
  }
}

export function readHostVitals(tgActive = false) {
  return readDetailedHostVitals(tgActive)
}

if (import.meta.main) {
  process.umask(0o077)
  const cfg = loadConfig()
  if (cfg.approvalSecret.length < 16) {
    console.error('KRISTI_APPROVAL_SECRET (>=16 chars) is required')
    process.exit(1)
  }
  mkdirSync(cfg.home, { recursive: true, mode: 0o700 })
  const queue = new Missions(join(cfg.home, 'missions.db'))
  const memory = new JarvisMemory(queue.db)
  const gate = new ApprovalGate(queue.db, cfg.approvalSecret)
  const registry = new ToolRegistry(queue.db)
  const heartbeat = new Heartbeat(queue.db)
  registerDefaultTools(registry)

  const mcpOAuthFile = process.env.KRISTI_MCP_OAUTH_FILE || join(cfg.home, 'mcp-oauth.json')
  const mcpAuth = createOAuthTokenProvider({ stateFile: mcpOAuthFile, staticToken: cfg.mcpToken })
  const mcpRead = mcpAuth.hasCredentials() ? bridge(mcpAuth) : null
  const feed = mcpRead ? monitor(mcpRead) : null
  const currentRemote = feed ? feed.current : () => null
  const answerFn = createModelFabricAnswerFn({
    endpoint: cfg.aiEndpoint,
    key: cfg.aiKey,
    groqKey: cfg.groqKey || process.env.GROQ_API_KEY || '',
    cloudflareAccountId: process.env.CLOUDFLARE_ACCOUNT_ID || '',
    cloudflareToken: process.env.CLOUDFLARE_API_TOKEN || '',
    openRouterKey: process.env.OPENROUTER_API_KEY || '',
    geminiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '',
    nvidiaKey: process.env.NVIDIA_API_KEY || '',
    cerebrasKey: process.env.CEREBRAS_API_KEY || '',
    sambanovaKey: process.env.SAMBANOVA_API_KEY || '',
    mistralKey: process.env.MISTRAL_API_KEY || '',
    cohereKey: process.env.COHERE_API_KEY || '',
    githubModelsToken: process.env.GITHUB_MODELS_TOKEN || '',
    huggingfaceToken: process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY || '',
    ollamaUrl: process.env.OLLAMA_URL || process.env.KRISTI_LOCAL_AI_ENDPOINT || '',
    cooldownStore: queue,
  })
  const aiReady = Boolean(answerFn)
  const tgActive = Boolean(cfg.tgToken && cfg.tgOwnerId)

  const watchdog = new ProactiveWatchdog({
    queue,
    gate,
    heartbeat,
    hostVitals: () => readHostVitals(tgActive),
    probeServices: probeSystemdServices,
    probeSsl: probeSslCert,
  })
  const webPush = new WebPushManager(queue.db)
  const dream = new DreamEngine(queue.db)
  const protocols = new ProtocolBridge(queue.db, { version: APP_VERSION })
  const briefingScheduler = new BriefingScheduler(queue.db)
  const routines = new RoutineEngine(queue.db)
  const telemetry = new VitalsTelemetry(queue.db)
  const growth = new GrowthEngine(queue.db)
  const mailBridge = new MailBridge(queue.db, { fromEmail: process.env.KRISTI_EMAIL || DEFAULT_KRISTI_EMAIL })
  const ecosystem = new EcosystemCoordinator(queue.db)
  const ciHeal = new CiSelfHealLoop(queue.db)
  const supreme = new SupremeOrchestrator(queue.db)
  const autonomousWorker = mcpRead
    ? new AutonomousCodeBridgeWorker({
        db: queue.db,
        mcpBridge: mcpRead,
        executorFn: answerFn ? createAutonomousTaskExecutor({ answerFn, maxSteps: 10 }) : null,
      })
    : null
  let lastSupremeRunMs = 0
  let lastModelFabricHealth = null
  let watchdogRunning = false

  const fetchFleetOverview = async () => {
    if (!mcpRead) return null
    try {
      const raw = await mcpRead('fleet_overview', { maxProjects: 12 })
      return raw && typeof raw === 'object' ? raw : null
    } catch {
      return null
    }
  }

  const probeModelFabricHealth = async () => {
    if (!cfg.aiKey) return null
    try {
      const res = await fetch('https://kmjtechno.com/api/modelfabric/v1/models', {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json', Authorization: `Bearer ${cfg.aiKey}` },
        signal: AbortSignal.timeout(12000),
      })
      if (!res.ok) {
        lastModelFabricHealth = { ok: false, status: res.status, readyModels: 0, authAlerts: res.status === 401 || res.status === 403 ? 1 : 0, expiringTokens: 0, checkedAt: Date.now() }
        return lastModelFabricHealth
      }
      const body = await res.json().catch(() => ({}))
      const models = Array.isArray(body?.data) ? body.data : []
      const poolReady = Number(body?.modelfabric?.ready_models ?? body?.modelfabric?.admitted_models ?? 0)
      lastModelFabricHealth = {
        ok: true,
        status: res.status,
        readyModels: poolReady > models.length ? poolReady : models.length,
        gatewayAliases: models.length,
        authAlerts: Number(body?.modelfabric?.auth_alerts || 0),
        expiringTokens: Number(body?.modelfabric?.expiring_tokens || 0),
        checkedAt: Date.now(),
      }
      return lastModelFabricHealth
    } catch {
      lastModelFabricHealth = { ok: false, status: 0, readyModels: 0, authAlerts: 0, expiringTokens: 0, checkedAt: Date.now() }
      return lastModelFabricHealth
    }
  }

  const runWatchdog = async () => {
    if (watchdogRunning) return
    watchdogRunning = true
    try {
    const res = await watchdog.tick().catch(() => null)
    if (res?.host) {
      telemetry.record({
        load1m: res.host.load1m,
        memPct: res.host.memUsedPct,
        diskPct: res.host.diskUsedPct,
        siteMs: res.site?.latencyMs ?? null,
        siteOk: Boolean(res.site?.ok),
      })
    }
    if (res?.notified?.length) {
      const msg = res.notified.map(a => a.message).join(' | ')
      dream.recordEvent('watchdog_alert', { alerts: res.notified }, 'watchdog')
      await webPush.sendAll({ title: 'Kristi Alert', body: msg, url: '/', urgency: 'high' }).catch(() => {})
    }
    if (res?.resolved?.length) {
      const msg = res.resolved.map(r => r.message).join(' | ')
      dream.recordEvent('watchdog_resolved', { resolved: res.resolved }, 'watchdog')
      await webPush.sendAll({ title: 'Kristi Recovery', body: msg, url: '/', urgency: 'normal' }).catch(() => {})
    }
    // Autonomous daily SEO & GEO audit (if >24h since last audit)
    const lastAudit = growth.latestAudit()
    if (!lastAudit || (Date.now() - lastAudit.createdMs) >= 24 * 3600000) {
      const aud = await growth.runAudit({ url: 'https://kmjtechno.com' }).catch(() => null)
      if (aud) {
        dream.recordEvent('auto_growth_audit', { seo: aud.seoScore, geo: aud.geoScore, fixes: aud.fixes.length }, 'growth')
      }
    }
    await routines.runDue({
      executeAction: async action => {
        if (action === 'dream.consolidate') {
          const d = await dream.runDream({ memory, answerFn })
          return `Dream: ${d.eventsProcessed} events`
        }
        if (action === 'dev.ci_watch') {
          const rows = ciHeal.summary(10)
          const escalated = rows.filter(r => r.status === 'escalated' || r.status === 'flaky_quarantine').length
          return `CI Watch: ${rows.length} tracked, ${escalated} need owner review`
        }
        if (action === 'ecosystem.scan') {
          const fleetOverview = await fetchFleetOverview()
          const snap = await ecosystem.scan({ remote: currentRemote(), fleetOverview, services: watchdog.lastServices })
          return `Ecosystem: ${snap.healthyCount}/${snap.totalCount} healthy`
        }
        if (action === 'supreme.cycle') {
          const fleetOverview = await fetchFleetOverview()
          const c = await supreme.runCycle({ ecosystem, queue, gate, dream, remote: currentRemote(), fleetOverview, modelFabricStatus: probeModelFabricHealth, hostVitals: () => readHostVitals(tgActive), watchdog, ciHeal, autonomousWorker })
          return `Supreme: ${c.healthScore}/100 (${c.autoHealed.length} healed, ${c.escalations.length} owner decisions)`
        }
        return (await executeTierATool(action, {}, { queue, gate, memory, remote: currentRemote(), hostVitals: () => readHostVitals(tgActive), growth, alerts: watchdog.activeAlerts })) || 'OK'
      },
      onNotify: async entry => {
        dream.recordEvent('routine_ran', { id: entry.id, action: entry.action, failed: entry.failed }, 'routine')
        await webPush.sendAll({ title: `Kristi Routine: ${entry.name}`, body: entry.result.slice(0, 180), url: '/', urgency: entry.failed ? 'high' : 'normal' }).catch(() => {})
      },
    }).catch(() => {})
    // Supreme Orchestrator 5-minute autonomous observe + Tier-B self-heal + exception-only owner escalation
    if ((Date.now() - lastSupremeRunMs) >= 5 * 60000) {
      lastSupremeRunMs = Date.now()
      const fleetOverview = await fetchFleetOverview()
      const cycle = await supreme.runCycle({
        ecosystem,
        queue,
        gate,
        dream,
        remote: currentRemote(),
        fleetOverview,
        modelFabricStatus: probeModelFabricHealth,
        hostVitals: () => readHostVitals(tgActive),
        watchdog,
        ciHeal,
        autonomousWorker,
      }).catch(() => null)
      if (cycle?.newlyNotifiable?.length && heartbeat.mutedUntil() <= Date.now()) {
        const top = cycle.newlyNotifiable[0]
        await webPush.sendAll({
          title: `Kristi Decision Needed: ${top.title}`,
          body: `${top.detail} (${cycle.newlyNotifiable.length} item${cycle.newlyNotifiable.length > 1 ? 's' : ''})`,
          url: '/',
          urgency: top.severity === 'critical' ? 'high' : 'normal',
        }).catch(() => {})
      }
      if (lastModelFabricHealth && (lastModelFabricHealth.authAlerts > 0 || lastModelFabricHealth.expiringTokens > 0) && heartbeat.mutedUntil() <= Date.now()) {
        const mfEval = heartbeat.evaluate({ source: 'watchdog', checkName: 'modelfabric_auth', entity: 'modelfabric', severity: 'P1' })
        if (mfEval.notify) {
          const mfMsg = `ModelFabric v3: ${lastModelFabricHealth.authAlerts} auth alert(s), ${lastModelFabricHealth.expiringTokens} expiring token(s).`
          dream.recordEvent('modelfabric_auth_alert', lastModelFabricHealth, 'watchdog')
          await webPush.sendAll({ title: 'Kristi ModelFabric Alert', body: mfMsg, url: '/', urgency: 'high' }).catch(() => {})
        }
      }
    }
    const due = briefingScheduler.dueSlot()
    if (due && heartbeat.mutedUntil() <= Date.now()) {
      const b = await collectLiveBriefing({
        queue,
        gate,
        memory,
        remote: currentRemote(),
        hostVitals: () => readHostVitals(tgActive),
        siteProbe: watchdog.lastSite,
        services: watchdog.lastServices,
        ssl: watchdog.lastSsl,
        alerts: watchdog.activeAlerts,
      }).catch(() => null)
      if (b) {
        briefingScheduler.markSent(due.key, due.slot)
        dream.recordEvent('scheduled_briefing', { slot: due.slot, headline: b.headline }, 'scheduler')
        await webPush.sendAll({ title: `Kristi ${due.slot === 'morning' ? 'Morning' : 'Evening'} Briefing`, body: b.headline, url: '/', urgency: 'normal' }).catch(() => {})
      }
    }
    } finally {
      watchdogRunning = false
    }
  }
  runWatchdog()
  probeModelFabricHealth().catch(() => {})
  const watchdogTimer = setInterval(runWatchdog, 60000)
  // Nightly/idle Dream memory consolidation (every 6 hours, 1 free-tier call max)
  const dreamTimer = setInterval(() => { dream.runDream({ memory, answerFn }).catch(() => {}) }, 6 * 3600000)

  // Built-in background mission worker: drains queued mobile/CLI missions every 3s without overlap.
  let stepping = false
  const workerTimer = setInterval(async () => {
    if (stepping) return
    stepping = true
    try {
      await queue.step({
        answer: answerFn ? async q => ({ text: (await answerFn(q)) || 'No reply' }) : null,
        read: mcpRead,
      })
    } catch {
      // Errors are recorded directly in the job state by queue.step()
    } finally {
      stepping = false
    }
  }, 3000)

  let server = null
  if (cfg.appToken.length >= 16) {
    server = createKristiMobileApp({
      appToken: cfg.appToken,
      queue,
      memory,
      gate,
      registry,
      heartbeat,
      currentRemote,
      answerFn,
      aiReady,
      hostVitals: () => readHostVitals(tgActive),
      watchdog,
      webPush,
      dream,
      protocols,
      routines,
      telemetry,
      growth,
      mailBridge,
      ecosystem,
      ciHeal,
      supreme,
      mcpBridge: mcpRead,
      autonomousWorker,
      modelFabricHealth: () => lastModelFabricHealth,
      probeModelFabricHealth,
      fetchFleetOverview,
      aiKey: cfg.aiKey,
      aiEndpoint: cfg.aiEndpoint,
    })
    server.listen(cfg.appPort, cfg.appHost, () => {
      console.log(`KRISTI_MOBILE_PWA=http://${cfg.appHost}:${cfg.appPort} AI_READY=${aiReady} VERSION=${APP_VERSION}`)
    })
  }

  // Dedicated 24x7 Hyperspeed Autonomous CodeBridge Loop (default 90s, non-overlapping, circuit-breaker guarded).
  const autonomousIntervalMs = Math.max(30000, Number(process.env.KRISTI_AUTONOMOUS_INTERVAL_MS || 90000))
  let autonomousRunning = false
  const autonomousTimer = autonomousWorker ? setInterval(async () => {
    if (autonomousRunning || stopping) return
    autonomousRunning = true
    try {
      const fleetOverview = await fetchFleetOverview()
      const res = await autonomousWorker.runOnce({ fleetOverview })
      if (res && res.status && res.status !== 'IDLE_NO_QUEUED_LANES') {
        dream.recordEvent('autonomous_cycle', { status: res.status, project: res.project || null, taskId: res.taskId || null }, 'autonomous')
      }
    } catch {
      // Circuit breaker & ledger record failures safely inside runOnce
    } finally {
      autonomousRunning = false
    }
  }, autonomousIntervalMs) : null

  let stopping = false
  const stop = () => { stopping = true; clearInterval(workerTimer); clearInterval(watchdogTimer); clearInterval(dreamTimer); if (autonomousTimer) clearInterval(autonomousTimer); server?.close(); feed?.close() }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)

  if (tgActive) {
    const bot = new TelegramJarvis({ botToken: cfg.tgToken, ownerChatId: cfg.tgOwnerId, groqApiKey: cfg.groqKey || null })
    console.log('KRISTI_TELEGRAM_DAEMON=STARTED')
    while (!stopping) {
      try {
        await bot.pollOnce({
          queue,
          remote: currentRemote(),
          memory,
          gate,
          registry,
          heartbeat,
          answerFn,
          kristiDeps: {
            hostVitals: () => readHostVitals(tgActive),
            probeModelFabricHealth,
            fetchFleetOverview,
            growth,
            mailBridge,
            ecosystem,
            ciHeal,
            supreme,
            mcpBridge: mcpRead,
            autonomousWorker,
            dream,
            routines,
            watchdog,
          },
        })
      } catch (err) {
        console.error('TG_POLL_ERR=' + err.message)
        if (!stopping) await delay(5000)
      }
    }
  } else {
    console.log('KRISTI_TELEGRAM_DAEMON=STANDBY_NO_TOKEN')
    while (!stopping) await delay(2000)
  }
  queue.db.close()
}
