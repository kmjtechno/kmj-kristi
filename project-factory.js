// Deterministic Greenfield KMJ Project Factory for Kristi AI v4.0 (Zero npm dependencies).
// Scaffolds vetted KMJ blueprints with Day-1 AGENTS.md, pinned GitHub Actions CI, Gitleaks, tests, and Tier-C HMAC approval gate.
import { createHash } from 'node:crypto'
import { scanSkillSafety } from './dream-engine.js'

export const PROJECT_BLUEPRINTS = Object.freeze([
  'node24-zero-dep-service',
  'php-main-platform-module',
  'rust-desktop-app',
  'python-automation-worker',
])

const REPO_NAME_RE = /^kmj-[a-z0-9][a-z0-9-]{1,48}$/

function buildAgentsMd(name, blueprint, description) {
  const testCmd = {
    'node24-zero-dep-service': 'node --test',
    'php-main-platform-module': 'php -l src/index.php',
    'rust-desktop-app': 'cargo test --workspace',
    'python-automation-worker': 'python3 -m unittest discover -s tests',
  }[blueprint]

  return [
    `# AGENTS.md — ${name}`,
    '',
    `${description}`,
    '',
    '## Quick Commands',
    `- **Blueprint**: \`${blueprint}\``,
    `- **Run tests**: \`${testCmd}\``,
    '',
    '## Non-Negotiable KMJ TECHNO Rules',
    '1. **Zero Additional Cost**: No paid SaaS dependencies or unmanaged cloud runners.',
    '2. **Zero Security Bypass**: Never commit secrets, disable CI checks, or bypass Tier-C owner approval.',
    '3. **Locale**: Use `Asia/Kolkata` (IST) and `DD/MM/YYYY` formatting for user-facing timestamps.',
    '4. **Worktree Discipline**: Run parallel edits in isolated Git worktrees; never merge red or pending CI.',
    '',
  ].join('\n')
}

function buildCiWorkflow(name, blueprint) {
  const runStep = {
    'node24-zero-dep-service': [
      '      - uses: actions/setup-node@v4',
      '        with:',
      '          node-version: "24"',
      '      - name: Run zero-dependency tests',
      '        run: node --test',
    ].join('\n'),
    'php-main-platform-module': [
      '      - name: PHP syntax check',
      '        run: php -l src/index.php',
    ].join('\n'),
    'rust-desktop-app': [
      '      - name: Run Cargo tests',
      '        run: cargo test --workspace',
    ].join('\n'),
    'python-automation-worker': [
      '      - name: Run Python unittest suite',
      '        run: python3 -m unittest discover -s tests',
    ].join('\n'),
  }[blueprint]

  return [
    `name: ${name} CI`,
    'on:',
    '  push:',
    '    branches: [main]',
    '  pull_request:',
    'permissions:',
    '  contents: read',
    'concurrency:',
    '  group: ci-${{ github.workflow }}-${{ github.ref }}',
    '  cancel-in-progress: true',
    'jobs:',
    '  verify:',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 15',
    '    steps:',
    '      - uses: actions/checkout@v4',
    runStep,
    '  secret-scan:',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 10',
    '    steps:',
    '      - uses: actions/checkout@v4',
    '        with:',
    '          fetch-depth: 0',
    '      - uses: gitleaks/gitleaks-action@v3',
    '',
  ].join('\n')
}

function buildBlueprintSourceFiles(name, blueprint) {
  if (blueprint === 'node24-zero-dep-service') {
    return {
      'package.json': `${JSON.stringify({ name, private: true, version: '0.1.0', type: 'module', engines: { node: '>=24.0.0' }, scripts: { test: 'node --test' } }, null, 2)}\n`,
      'src/index.js': `export function health() {\n  return { service: '${name}', ok: true }\n}\n`,
      'tests/health.test.js': `import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { health } from '../src/index.js'\n\ntest('health returns ok', () => {\n  assert.equal(health().ok, true)\n})\n`,
    }
  }
  if (blueprint === 'php-main-platform-module') {
    return {
      'src/index.php': `<?php\ndeclare(strict_types=1);\nfunction kmj_module_health(): array { return ['module' => '${name}', 'ok' => true]; }\n`,
    }
  }
  if (blueprint === 'rust-desktop-app') {
    return {
      'Cargo.toml': `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2024"\n`,
      'src/main.rs': `#![forbid(unsafe_code)]\nfn main() {\n    println!("${name} ready");\n}\n`,
      'docs/MSIX-INDIA-STORE.md': `# ${name} — Zero-Cost India Microsoft Store MSIX Guide\n\nPackage unsigned MSIX with MakeAppx.exe and upload to Microsoft Partner Center for free SmartScreen signing.\n`,
    }
  }
  return {
    'src/worker.py': `def health() -> dict:\n    return {"service": "${name}", "ok": True}\n`,
    'tests/test_worker.py': `import unittest\nfrom src.worker import health\n\nclass TestWorker(unittest.TestCase):\n    def test_health(self):\n        self.assertTrue(health()["ok"])\n`,
  }
}

export function generateProjectPlan({ name, blueprint = 'node24-zero-dep-service', description = 'KMJ TECHNO autonomous project' }) {
  const cleanName = String(name ?? '').trim().toLowerCase()
  if (!REPO_NAME_RE.test(cleanName)) throw Error('INVALID_KMJ_PROJECT_NAME')
  if (!PROJECT_BLUEPRINTS.includes(blueprint)) throw Error(`UNSUPPORTED_BLUEPRINT:${blueprint}`)
  const cleanDesc = String(description ?? '').trim().slice(0, 240) || 'KMJ TECHNO project'

  const files = {
    'AGENTS.md': buildAgentsMd(cleanName, blueprint, cleanDesc),
    'CLAUDE.md': '@AGENTS.md\n',
    'SECURITY.md': `# Security Policy — ${cleanName}\n\nReport vulnerabilities privately to security@kmjtechno.com. Never commit credentials or bypass CI.\n`,
    'CODEOWNERS': '* @kmjtechno\n',
    'features.json': `${JSON.stringify({ project: cleanName, blueprint, features: [{ id: 'f001', title: 'Initial scaffold and green CI', status: 'pending' }] }, null, 2)}\n`,
    '.github/workflows/ci.yml': buildCiWorkflow(cleanName, blueprint),
    ...buildBlueprintSourceFiles(cleanName, blueprint),
  }

  for (const [path, content] of Object.entries(files)) {
    const scan = scanSkillSafety(content)
    if (!scan.safe) throw Error(`UNSAFE_TEMPLATE_FILE:${path}:${scan.findings.join(',')}`)
  }

  const manifestHash = createHash('sha256')
    .update(Object.keys(files).sort().map(k => `${k}:${files[k]}`).join('\n---\n'))
    .digest('hex')

  return {
    name: cleanName,
    repository: `kmjtechno/${cleanName}`,
    blueprint,
    description: cleanDesc,
    fileList: Object.keys(files).sort(),
    files,
    manifestHash,
  }
}

// Always requires Tier-C owner HMAC approval before creating a new GitHub repo or enrolling in CodeBridge.
export function proposeNewProject(gate, { name, blueprint = 'node24-zero-dep-service', description = '', origin = 'owner', tainted = false, now = Date.now() }) {
  if (!gate) throw Error('APPROVAL_GATE_REQUIRED')
  const plan = generateProjectPlan({ name, blueprint, description })
  const proposal = gate.propose({
    tier: 'C',
    action: 'factory.create_project',
    target: plan.repository,
    targetHash: plan.manifestHash,
    payload: { name: plan.name, blueprint: plan.blueprint, fileCount: plan.fileList.length, manifestHash: plan.manifestHash },
    diffSummary: `Scaffold new ${plan.blueprint} repo ${plan.repository} (${plan.fileList.length} files, AGENTS.md + pinned CI + Gitleaks)`,
    origin,
    tainted,
    now,
  })
  return { plan, proposal }
}
