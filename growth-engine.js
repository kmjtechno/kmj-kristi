// Autonomous Marketing, SEO & GEO (Generative Engine Optimization) Engine for Kristi AI v3.0
// Zero external dependencies: pure Node.js 24 ESM + node:sqlite + global fetch.
import { randomUUID } from 'node:crypto'

export const ALLOWED_GROWTH_ORIGINS = Object.freeze([
  'https://kmjtechno.com',
  'https://kristi.kmjtechno.com',
])

export function normalizeAuditOrigin(url) {
  const raw = String(url ?? 'https://kmjtechno.com').trim().replace(/\/+$/, '')
  return ALLOWED_GROWTH_ORIGINS.includes(raw) ? raw : 'https://kmjtechno.com'
}

function extractTag(html, regex) {
  const m = String(html ?? '').match(regex)
  return m ? m[1].replace(/\s+/g, ' ').trim() : ''
}

function stripHtmlText(html) {
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function analyzeSeoGeo({
  url = 'https://kmjtechno.com',
  status = 200,
  latencyMs = 0,
  html = '',
  robotsTxt = null,
  sitemapXml = null,
  llmsTxt = null,
  agentCardJson = null,
} = {}) {
  const src = String(html ?? '')
  const title = extractTag(src, /<title[^>]*>([\s\S]*?)<\/title>/i)
  const metaDesc = extractTag(src, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
    || extractTag(src, /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)
  const canonical = extractTag(src, /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i)
  const h1Matches = src.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi) || []
  const h2Matches = src.match(/<h[23]\b[^>]*>[\s\S]*?<\/h[23]>/gi) || []
  const ogTitle = extractTag(src, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
  const ogDesc = extractTag(src, /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(src)
  const jsonLdBlocks = src.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || []
  const jsonLdJoined = jsonLdBlocks.join('\n')
  const hasRichEntity = /"(?:Organization|SoftwareApplication|FAQPage|Product|WebSite|LocalBusiness)"/i.test(jsonLdJoined)
  const plainText = stripHtmlText(src)

  let seo = 0
  let geo = 0
  const findings = []
  const fixes = []

  // --- SEO (0..100) ---
  if (status >= 200 && status < 400 && url.startsWith('https://')) seo += 5
  else fixes.push({ priority: 'high', area: 'SEO', title: 'HTTPS/200 availability', action: `Verify ${url} returns HTTP 200 over HTTPS.` })

  if (title.length >= 15 && title.length <= 68) {
    seo += 15
    findings.push(`Title OK (${title.length} chars)`)
  } else if (title.length > 0) {
    seo += 8
    fixes.push({ priority: 'medium', area: 'SEO', title: 'Optimize <title> length', action: `Keep <title> between 20-60 chars (currently ${title.length}).` })
  } else {
    fixes.push({ priority: 'high', area: 'SEO', title: 'Missing <title> tag', action: 'Add a keyword-rich <title> for KMJ TECHNO.' })
  }

  if (metaDesc.length >= 50 && metaDesc.length <= 165) {
    seo += 15
    findings.push(`Meta description OK (${metaDesc.length} chars)`)
  } else if (metaDesc.length > 0) {
    seo += 7
    fixes.push({ priority: 'medium', area: 'SEO', title: 'Tune meta description', action: `Target 110-155 chars (currently ${metaDesc.length}).` })
  } else {
    fixes.push({ priority: 'high', area: 'SEO', title: 'Missing meta description', action: 'Add compelling meta description with primary KMJ TECHNO offer.' })
  }

  if (canonical) seo += 10
  else fixes.push({ priority: 'medium', area: 'SEO', title: 'Add canonical URL', action: `Insert <link rel="canonical" href="${url}/"> to avoid duplicate indexing.` })

  if (h1Matches.length === 1) seo += 10
  else fixes.push({ priority: 'medium', area: 'SEO', title: 'Single H1 structure', action: `Use exactly 1 <h1> heading (found ${h1Matches.length}).` })

  if (ogTitle && ogDesc) seo += 10
  else fixes.push({ priority: 'low', area: 'SEO', title: 'OpenGraph social cards', action: 'Add og:title, og:description, and og:image for WhatsApp/LinkedIn/X shares.' })

  if (hasViewport) seo += 5
  else fixes.push({ priority: 'high', area: 'SEO', title: 'Mobile viewport tag', action: 'Add <meta name="viewport" content="width=device-width,initial-scale=1">.' })

  if (robotsTxt && /user-agent/i.test(robotsTxt)) {
    seo += 10
    findings.push('robots.txt valid')
  } else {
    fixes.push({ priority: 'high', area: 'SEO', title: 'Publish robots.txt', action: 'Serve /robots.txt with Sitemap pointer and AI crawler policy.' })
  }

  if (sitemapXml && /<urlset|<sitemapindex/i.test(sitemapXml)) {
    seo += 10
    findings.push('sitemap.xml valid')
  } else {
    fixes.push({ priority: 'high', area: 'SEO', title: 'Publish sitemap.xml', action: 'Generate XML sitemap listing all public KMJ TECHNO product & solution pages.' })
  }

  if (latencyMs > 0 && latencyMs <= 800) seo += 10
  else if (latencyMs <= 1500) seo += 5
  else fixes.push({ priority: 'medium', area: 'SEO', title: 'Improve TTFB speed', action: `Current response latency is ${latencyMs}ms; target <600ms via cache headers.` })

  // --- GEO / AI Search Readiness (0..100) ---
  if (llmsTxt && llmsTxt.trim().length >= 80) {
    geo += 25
    findings.push('llms.txt detected (AI-crawler ready)')
  } else {
    fixes.push({ priority: 'high', area: 'GEO', title: 'Publish /llms.txt', action: 'Add /llms.txt summarizing KMJ TECHNO products, pricing, and official links for AI search engines.' })
  }

  if (agentCardJson && /supportedInterfaces|skills/i.test(agentCardJson)) {
    geo += 15
    findings.push('A2A agent-card.json published')
  } else {
    fixes.push({ priority: 'medium', area: 'GEO', title: 'Expose agent-card.json', action: 'Publish /.well-known/agent-card.json for agent-to-agent discovery.' })
  }

  if (jsonLdBlocks.length > 0) {
    geo += 20
    findings.push(`JSON-LD blocks: ${jsonLdBlocks.length}`)
  } else {
    fixes.push({ priority: 'high', area: 'GEO', title: 'Add JSON-LD Schema', action: 'Embed Organization + SoftwareApplication + FAQPage JSON-LD for AI citation.' })
  }

  if (hasRichEntity) geo += 15
  else fixes.push({ priority: 'medium', area: 'GEO', title: 'Enrich entity schema', action: 'Include Organization, SoftwareApplication, and FAQPage @type in JSON-LD.' })

  if (h2Matches.length >= 2) geo += 10
  else fixes.push({ priority: 'low', area: 'GEO', title: 'Structured H2/H3 sections', action: 'Break features & FAQs into scannable H2/H3 blocks for LLM passage extraction.' })

  if (plainText.length >= 600) geo += 15
  else fixes.push({ priority: 'medium', area: 'GEO', title: 'Expand authoritative copy', action: `Add concrete product facts, metrics, and FAQs (visible text ${plainText.length} chars; target >=600).` })

  const seoScore = Math.max(0, Math.min(100, seo))
  const geoScore = Math.max(0, Math.min(100, geo))
  const overallScore = Math.round((seoScore + geoScore) / 2)

  return {
    url,
    seoScore,
    geoScore,
    overallScore,
    findings,
    fixes,
    metrics: {
      status,
      latencyMs,
      titleLength: title.length,
      metaDescLength: metaDesc.length,
      h1Count: h1Matches.length,
      h2Count: h2Matches.length,
      jsonLdCount: jsonLdBlocks.length,
      hasRobots: Boolean(robotsTxt && /user-agent/i.test(robotsTxt)),
      hasSitemap: Boolean(sitemapXml && /<urlset|<sitemapindex/i.test(sitemapXml)),
      hasLlmsTxt: Boolean(llmsTxt && llmsTxt.trim().length >= 80),
      hasAgentCard: Boolean(agentCardJson && /supportedInterfaces|skills/i.test(agentCardJson)),
      textChars: plainText.length,
    },
  }
}

async function safeFetchText(url, timeoutMs = 6000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  const t0 = Date.now()
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'user-agent': 'Kristi-AI-GrowthAuditor/3.0 (+https://kmjtechno.com)' },
    })
    const text = res.ok ? (await res.text()).slice(0, 120000) : null
    return { ok: res.ok, status: res.status, text, latencyMs: Date.now() - t0 }
  } catch (err) {
    return { ok: false, status: 0, text: null, latencyMs: Date.now() - t0, error: err?.message || 'fetch_failed' }
  } finally {
    clearTimeout(timer)
  }
}

export function buildLlmsTxtProposal() {
  return [
    '# KMJ TECHNO',
    '> Enterprise IT, Autonomous AI Assistants (Kristi AI), Remote Support (KMJ OmniDesk), and Cloud Business Platforms built in India.',
    '',
    '## Core Products',
    '- [KMJ Main Platform](https://kmjtechno.com): Unified licensing, customer portal, and business operations suite.',
    '- [Kristi AI](https://kristi.kmjtechno.com): Private, zero-bloat autonomous Chief of Staff with Tier A-D cryptographic approvals.',
    '- [KMJ OmniDesk](https://kmjtechno.com): High-speed remote desktop and low-bandwidth file transfer engine.',
    '',
    '## Contact & Official Channels',
    '- Website: https://kmjtechno.com',
    '- AI Assistant Desk: kristi@kmjtechno.com',
  ].join('\n')
}

export class GrowthEngine {
  constructor(db) {
    this.db = db
    db.exec(`
      CREATE TABLE IF NOT EXISTS growth_audits (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        seo_score INTEGER NOT NULL,
        geo_score INTEGER NOT NULL,
        overall_score INTEGER NOT NULL,
        findings_json TEXT NOT NULL,
        fixes_json TEXT NOT NULL,
        metrics_json TEXT NOT NULL,
        created_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_growth_audits_ts ON growth_audits(created_ms DESC);

      CREATE TABLE IF NOT EXISTS growth_campaigns (
        id TEXT PRIMARY KEY,
        channel TEXT NOT NULL,
        title TEXT NOT NULL,
        goal TEXT NOT NULL,
        copy_text TEXT NOT NULL,
        cta_url TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        target_email TEXT,
        created_ms INTEGER NOT NULL,
        updated_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_growth_campaigns_ts ON growth_campaigns(created_ms DESC);
    `)
  }

  async runAudit({ url = 'https://kmjtechno.com', fetcher = safeFetchText, now = Date.now() } = {}) {
    const origin = normalizeAuditOrigin(url)
    const [home, robots, sitemap, llms, card] = await Promise.all([
      fetcher(origin),
      fetcher(`${origin}/robots.txt`),
      fetcher(`${origin}/sitemap.xml`),
      fetcher(`${origin}/llms.txt`),
      fetcher(`${origin}/.well-known/agent-card.json`),
    ])
    const report = analyzeSeoGeo({
      url: origin,
      status: home.status || 0,
      latencyMs: home.latencyMs || 0,
      html: home.text || '',
      robotsTxt: robots.ok ? robots.text : null,
      sitemapXml: sitemap.ok ? sitemap.text : null,
      llmsTxt: llms.ok ? llms.text : null,
      agentCardJson: card.ok ? card.text : null,
    })
    const id = 'aud-' + randomUUID().slice(0, 8)
    this.db.prepare(`
      INSERT INTO growth_audits(id, url, seo_score, geo_score, overall_score, findings_json, fixes_json, metrics_json, created_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      report.url,
      report.seoScore,
      report.geoScore,
      report.overallScore,
      JSON.stringify(report.findings),
      JSON.stringify(report.fixes),
      JSON.stringify(report.metrics),
      now
    )
    return { id, ...report, createdMs: now }
  }

  latestAudit() {
    const row = this.db.prepare('SELECT * FROM growth_audits ORDER BY created_ms DESC LIMIT 1').get()
    return row ? this.#hydrateAudit(row) : null
  }

  listAudits(limit = 10) {
    return this.db.prepare('SELECT * FROM growth_audits ORDER BY created_ms DESC LIMIT ?')
      .all(Math.max(1, Math.min(30, Number(limit) || 10)))
      .map(r => this.#hydrateAudit(r))
  }

  #hydrateAudit(r) {
    return {
      id: r.id,
      url: r.url,
      seoScore: r.seo_score,
      geoScore: r.geo_score,
      overallScore: r.overall_score,
      findings: JSON.parse(r.findings_json || '[]'),
      fixes: JSON.parse(r.fixes_json || '[]'),
      metrics: JSON.parse(r.metrics_json || '{}'),
      createdMs: r.created_ms,
    }
  }

  async draftCampaign({
    topic,
    channel = 'email',
    goal = 'Lead generation & brand visibility',
    targetEmail = null,
    answerFn = null,
    now = Date.now(),
  } = {}) {
    const cleanTopic = String(topic ?? 'KMJ TECHNO Autonomous IT & AI Suite').trim().slice(0, 140) || 'KMJ TECHNO Suite'
    const cleanChannel = ['email', 'linkedin', 'whatsapp', 'blog', 'seo_landing'].includes(String(channel).toLowerCase())
      ? String(channel).toLowerCase()
      : 'email'
    let copyText = ''
    if (typeof answerFn === 'function') {
      try {
        const prompt = `Write a concise, high-converting ${cleanChannel} marketing draft for KMJ TECHNO (https://kmjtechno.com) about "${cleanTopic}". Goal: ${goal}. Keep it crisp, professional, under 180 words, with a clear CTA and sign-off from Kristi AI (kristi@kmjtechno.com).`
        const out = await answerFn(prompt)
        if (out && String(out).trim().length > 20) copyText = String(out).trim().slice(0, 3000)
      } catch {}
    }
    if (!copyText) {
      copyText = [
        `Subject: ${cleanTopic} — Built for Speed & Reliability by KMJ TECHNO`,
        '',
        'Namaste,',
        `KMJ TECHNO helps modern teams automate operations with ${cleanTopic} — engineered for high uptime, strict security, and zero bloat.`,
        '',
        'Key Highlights:',
        '• Fast deployment & transparent pricing',
        '• Enterprise-grade cryptographic security & live monitoring',
        '• Direct engineering support from KMJ TECHNO',
        '',
        'Explore live: https://kmjtechno.com',
        'Reply directly to kristi@kmjtechno.com to schedule a quick demo.',
        '',
        '— Kristi AI, Growth & Operations Desk | KMJ TECHNO',
      ].join('\n')
    }
    const id = 'cmp-' + randomUUID().slice(0, 8)
    this.db.prepare(`
      INSERT INTO growth_campaigns(id, channel, title, goal, copy_text, cta_url, status, target_email, created_ms, updated_ms)
      VALUES (?, ?, ?, ?, ?, 'https://kmjtechno.com', 'draft', ?, ?, ?)
    `).run(id, cleanChannel, cleanTopic, String(goal).slice(0, 140), copyText, targetEmail ? String(targetEmail).trim().slice(0, 140) : null, now, now)
    return this.getCampaign(id)
  }

  getCampaign(id) {
    const r = this.db.prepare('SELECT * FROM growth_campaigns WHERE id=?').get(String(id ?? ''))
    return r ? this.#hydrateCampaign(r) : null
  }

  listCampaigns(limit = 20) {
    return this.db.prepare('SELECT * FROM growth_campaigns ORDER BY created_ms DESC LIMIT ?')
      .all(Math.max(1, Math.min(50, Number(limit) || 20)))
      .map(r => this.#hydrateCampaign(r))
  }

  updateCampaignStatus(id, status) {
    const clean = ['draft', 'queued_approval', 'sent', 'archived'].includes(status) ? status : 'draft'
    return this.db.prepare('UPDATE growth_campaigns SET status=?, updated_ms=? WHERE id=?')
      .run(clean, Date.now(), String(id ?? '')).changes > 0
  }

  #hydrateCampaign(r) {
    return {
      id: r.id,
      channel: r.channel,
      title: r.title,
      goal: r.goal,
      copyText: r.copy_text,
      ctaUrl: r.cta_url,
      status: r.status,
      targetEmail: r.target_email,
      createdMs: r.created_ms,
      updatedMs: r.updated_ms,
    }
  }
}
