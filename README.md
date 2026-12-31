# Kristi AI · KMJ TECHNO

Private single-owner autonomous AI Chief of Staff, Neural Voice OS & installable Mobile App (PWA), **v5.6**. Node.js 24 ESM, **zero npm dependencies** (`node:sqlite` WAL + FTS5 + Vector RRF, `node:crypto`, `node:http`, `node:tls`), strict **$0/month free-cloud AI budget** with a single unified `MODELFABRIC_API_KEY`, and official **locked KMJ TECHNO branding**.

## v5.5 – v5.6 Security Hardening, ModelFabric v3 & Ecosystem Voice OS

- **Security Hardening & Payload Integrity (`governance.js`, `mobile-app.js`, `telegram-daemon.js`)**: `pending_approvals` persists bounded `payload_json` and verifies `sha256` integrity against `payload_hash` on `approve()` (`PAYLOAD_INTEGRITY_MISMATCH` on tamper) so Tier-C actions receive complete verified payloads. Mobile PWA enforces `Content-Security-Policy` (`frame-ancestors 'none'`), `X-Frame-Options: DENY`, `Permissions-Policy`, strict `/api/*` `Origin` `403`, per-IP sliding-window `401` → `429` brute-force protection, and `watchdogRunning` re-entrancy locking.
- **Live ModelFabric v3 & Ecosystem Voice Commands (`jarvis-core.js`, `ecosystem.js`, `mobile-app.js`, `telegram-daemon.js`)**: 0-token Hinglish instant commands for live ModelFabric v3 health (`modelfabric status`, `ai models batao`, `token alerts`) and real CodeBridge fleet-backed `ecosystem status` (including `https://kmjtechno.com/api/v5/connect-status`), clean `spokenReply` on LLM planner responses, proactive auth/expiring-token push alerts, and 1-tap `ModelFabric` & `Ecosystem` mobile chips.

## v5.2 – v5.4 Neural Voice OS & Realtime Mobile UX

- **Zero-Dep Neural Indian Female Voice (`voice-server.js`, `voice-engine.js`)**: Microsoft Edge Neural Indian Female TTS (`hi-IN-SwaraNeural`, `en-IN-NeerjaNeural`, `en-IN-NeerjaExpressiveNeural`) with Devanagari brand phonetics (`kmjtechno` → `के एम जे टेक्नो`, `KMJ` → `के एम जे`, `Kristi` → `क्रिस्टी`), sentence-chunked prefetch pipelining, and automatic Android/iOS `<audio>` unlock.
- **Unified Single-Token Hybrid Hearing (`voice-server.js`, `mobile-app.js`)**: Routes Neural Whisper STT through the single unified `MODELFABRIC_API_KEY` (`POST /api/modelfabric/v1/audio/transcriptions`), with adaptive ambient-noise VAD, live RMS Voice Orb ring, automatic 3-minute cooldown fallback to Smart Browser Mic (`SpeechRecognition`) + Android Chrome `lastInterim` recovery, and full-duplex acoustic Barge-In.
- **Mobile PWA Voice Studio & Native Polish (`mobile-app.js`)**: Full Voice Studio Controls (engine, persona, speed slider, Auto-Speak, Hands-Free + 450ms echo-guard, Barge-In, Replay), 0-token offline voice shortcuts (`ruko`/`chup`, `dobara bolo`/`repeat`), 1-tap `Listen` on every chat reply, and PWA home-screen shortcuts (`Kristi Live Voice`, `Morning Briefing`).

## v5.0 Supreme Ecosystem OS Upgrades

- **Full CodeBridge Ecosystem Nervous System (`adapters.js`, `telegram-daemon.js`, `ecosystem.js`)**: Tiered fail-closed CodeBridge MCP allowlist, persistent SQLite provider 429 cooldowns (`queue`), live 5-minute `fleetOverview` + ModelFabric health telemetry, and real `postfix`, `php8.4-fpm`, CodeBridge, and scheduler service probes.
- **Durable ReAct Agent Loop, EWMA BanditRouter & Hybrid RRF Memory (`planner.js`, `memory.js`)**: Restate-style SQLite `WorkflowJournal` crash-replay steps, bounded 5-step `runReActAgentLoop` with sensitive-data privacy routing, `BanditRouter` EWMA latency/error + UCB provider scoring, and Hybrid FTS5 BM25 + Cosine Vector Reciprocal Rank Fusion (`hybridRecall`).
- **Unified Control Plane, Live Actuators & Blast-Radius Safety (`action-executor.js`, `protocols.js`, `supreme-orchestrator.js`, `dream-engine.js`)**: Live ADR-009 `platform.business` bridge, CodeBridge actuators (`dev.orchestrate`, `code.worktree_fix`, `pr.merge`), MCP 2026-07-28 JSON Schema 2020-12 `inputSchema` + header checks, automatic Tier-B → Tier-C blast-radius demotion, and OpenTelemetry GenAI span telemetry (`otel_genai_spans`).

## Core Autonomous Chief of Staff Capabilities

- **Autonomous Marketing, SEO & GEO Engine (`growth-engine.js`)**: Automatically audits `https://kmjtechno.com` for SEO (0–100: `<title>`, meta description, canonical, H1, OpenGraph, `robots.txt`, `sitemap.xml`, latency) and GEO / AI-Search readiness (0–100: `/llms.txt`, `/.well-known/agent-card.json`, JSON-LD entity schemas, scannable heading structure), persists history in SQLite, generates marketing campaigns, and runs on daily schedule + 0-token Hinglish commands (`"seo check"`, `"marketing draft ..."`).
- **Dedicated Kristi AI Email Desk (`mail-bridge.js`, `kristi@kmjtechno.com`)**: SQLite outbox (`kristi_mail_outbox`), strict header-injection & `scanSkillSafety` guards, **1-tap Tier-C HMAC owner approval** before any external send, and zero-dep `/usr/sbin/sendmail` Postfix dispatch.
- **Zero-Dep Lock-Screen Web Push (`web-push.js`)**: Pure `node:crypto` RFC 8292 VAPID (ES256 `ieee-p1363`) + RFC 8291 `aes128gcm` encryption with `Urgency: high` for Android Doze bypass, wired to `ProactiveWatchdog`, Tier-C approvals, and Scheduled IST Morning/Evening Briefings.
- **Dream Memory Engine & Security (`dream-engine.js`, `planner.js`)**: Prompt-cached Frozen Memory Blocks (`owner_profile` 1,375 chars / `active_memory` 2,200 chars), Bi-Temporal SQLite Edges (`valid_to` non-destructive invalidation), Append-Only Event Stream, 6-hour Dream Consolidation, Static Skill/Memory Safety Scanner, and `<evidence trust="untrusted">` XML wrapping.
- **Autonomous Infrastructure Guard (`jarvis-core.js`)**: Live `KMJ-elite` CPU/RAM/Disk/Uptime vitals, HTTPS site probes (`kmjtechno.com`), pure `node:tls` SSL certificate expiry checks (`<14d` alert), read-only allowlisted `systemd` service health (`nginx`, `postgresql`, `kmj-kristi-jarvis.service`), Scheduled IST Briefings (`09:00` / `21:00`), and 0-token Hinglish instant commands.
- **Stateless MCP 2026-07-28 & Linux Foundation A2A v1.0 (`protocols.js`)**: Public `GET /.well-known/agent-card.json`, authenticated `POST /a2a/message:send`, `GET /a2a/tasks`, `POST /a2a/tasks/:id:cancel`, and `POST /mcp` (`server/discover`, deterministic `tools/list`, MRTR `input_required`, strict `Origin` 403 validation).
- **Premium Animated 5-Tab Mobile App & Auto-Update (`mobile-app.js`)**: Official locked KMJ TECHNO logo (`/icon-192.png`, `/icon-512.png`), KMJ dark glassmorphism theme (`#12151f`, KMJ Red `#e13242`), 5 tabs (`Chat`, `Growth`, `Control`, `Approve`, `Memory`), 60fps pure-CSS animations, **Kristi Neural Voice Orb**, Live Command HUD, automatic PWA self-update via `/api/version`, and secret-free `GET /api/brain/export` Brain Backup.
- **Recurring Autonomous Routines & 24h Telemetry (`routines.js`, `jarvis-core.js`)**: Custom SQLite recurring Tier-A routines (`har 30 min par site check karo`, `har 60 min par seo check karo`), 24-hour vitals telemetry ring buffer + live pure-SVG sparkline in Control tab, and `scanSkillSafety`-gated `POST /api/brain/restore` disaster recovery.
- **ADR-005 Tier A–D Governance & Post-Approval Executor (`governance.js`, `action-executor.js`)**: Cryptographic HMAC 1-tap approvals, immutable audit receipts, StuckDetector, CaMeL taint protection, automatic incident-to-recovery push notifications, and strictly allowlisted safe local action execution (`mail.send_kristi`, `growth.audit`, `dream.consolidate`, `briefing.push`, `queue.retry_blocked`, `memory.prune_stale`).
- **Audited Root Permissions & Postfix Setup (`ops/setup-kristi-mail-and-perms.sh`)**: Configures `kristi@kmjtechno.com` Postfix sender identity & strictly allowlisted zero-wildcard `/etc/sudoers.d/kmj-kristi`.

## First run

Run these commands from the checkout in an owner-only OS account.

```sh
node --test
node cli.js remember language Hindi
node cli.js recall language
node cli.js add demo-01 kaam batao
node cli.js drain
node cli.js history demo-01
node cli.js get demo-01
```

Use a stable, non-sensitive mission ID. Reusing it with the same request is safe.
The status result captures the queue during execution. Use `node cli.js status` for current states.
Use `node cli.js worker` for continuous operation under your process supervisor.
One worker process runs four tasks concurrently. Multiple processes increase the total.
Read jobs have a 180-second lease and up to three attempts for selected transient HTTP failures.
Interrupted model requests block for reconciliation. Verify the remote outcome before
`node cli.js resume ID`. Resume resets the attempt budget. A done read means a response
was collected. Inspect the actual evidence before reporting a successful remote job.

## CodeBridge

Use an owner-provisioned, scoped OAuth access token in KRISTI_MCP_TOKEN.
No refresh or enrollment is performed. The remote endpoint is fixed to https://kmjtechno.com/mcp.
Run `node cli.js add inventory-01 devices` then drain. Use only authorized IDs from inventory.
Additional commands after the mission ID are `capacity DEVICE PROJECT` and
`job DEVICE PROJECT JOB_ID`. No arbitrary MCP method or shell forwarding.

## Coding inference

Use a protected, read-only checkout of kmjtechno/kmj-codebridge with the three source
versions pinned in native.js. Set KRISTI_CODEBRIDGE_ROOT to its root. Run node --test
again to include the native transport contract test with simulated HTTP.
If a pin changes, review upstream changes before updating it.
Supply CODEBRIDGE_KMJ_MODELFABRIC_TOKEN through the service secret manager.
Only use questions approved for private-source-coding transfer. Never submit credentials,
customer data or confidential text via shell arguments. For example, review
`node cli.js digest "Explain a Node event loop"` and set KRISTI_APPROVED_CODING_SHA256
to the resulting digest without quotes for that question only. Then run
`node cli.js add learn-01 ask "Explain a Node event loop"` and drain.
The digest is a host allowlist, reusable until removed. It is not a passkey.
The native worker checks the exact route and obtains a fresh admission ticket.
No local models, direct third-party inference or paid fallback. No memory is attached to prompts.
Model responses are untrusted data.

## OpenClaw or Hermes

Register a private stdio MCP server with command node and arguments
["/absolute/path/to/kmj-kristi/cli.js","mcp"]. Use the same KRISTI_HOME.
Only kristi_status is exposed. It returns up to 50 IDs, states and attempts.
Do not provide the chat client with worker credentials or shell privileges.
No public listener. No embedded OpenClaw, Hermes or LangGraph distribution.

## Operating limits

KRISTI_HOME defaults to ~/.kmj-kristi. Local SQLite holds plaintext notes, prompts,
results and transition history. Use a protected directory on an encrypted local disk.
Back up via SQLite online backup or stop all processes and copy the complete directory.
This audit history is mutable by the OS owner. Do not expose the CLI as a multi-user API.
For rollback stop the worker and retain the state directory. No platform migrations.

Deployment still requires owner-scoped enrollment, a live read and model admission check,
channel pairing, and validation of restart behavior on the intended host.
Future write capabilities require Main Platform policy, independent verification,
single-use approval where applicable and durable receipts. Keep destructive actions disabled.

## Owner console and reviewed recipes

Run `node cli.js dashboard` alongside the worker on the same machine.
Open the temporary loopback URL printed to that terminal. Keep it private.
This local view refreshes every fifteen seconds and exposes IDs, states and attempt counts only.
It is separate from the CodeBridge coordination mission and Main Platform owner portal.

After the demo, run `node cli.js propose daily demo-01`. Inspect the source and
exact read request with `node cli.js versions daily`. Use the returned integer
in place of VERSION in `node cli.js approve daily VERSION`. Then queue another
read with `node cli.js skill daily demo-02`. To restore a previously approved
version, use `node cli.js rollback daily VERSION`. Only trusted local operators
with database access should use this CLI. A recipe reuses the validated input,
never the remote response. Model requests and shell commands are excluded.

## KMJ-elite pairing follow-up

ops/activate.sh is specific to the previously approved KMJ-elite Kristi grant.
Run as root from a verified private checkout, separate from the empty /srv/kmj-kristi target.
The script validates the grant and uses a root-owned Node 24 stable release.
It creates a dedicated non-login account and read-only CodeBridge service.
It does not start the Kristi mission worker or the dashboard. Keep the referenced
stable release installed until the service has been migrated to a tested successor.
Use bash ops/check.sh to verify the unit and synthetic grant fixtures on Linux.
An active unit still requires a live CodeBridge connection and project inspection.
To stop it use systemctl disable --now kmj-codebridge-kmj-kristi.service.
Failed start rolls back the unit. The checkout, account and protected configuration remain for diagnosis.

The unit stages its systemd credential as a private 0600 file under a 0700
runtime directory on every start. systemd removes that directory on stop.
For a rolled-back install, run the verified newer installer from the original
unchanged /srv/kmj-kristi checkout. Keep HEAD at the recorded checkout revision.
The installer checks that revision and refuses dirty trees or existing units.

## v0.3 development upgrade

The stdio status endpoint supports server/discover and per-request version metadata
for 2026-07-28 alongside earlier initialize handshakes. The outbound CodeBridge
client uses the legacy handshake for hosted gateway compatibility.
The HTTP event stream limit counts all consumed notifications.

On KMJ-elite, ops/develop.sh accepts the full pinned commit as its only argument.
Use a clean temporary HTTPS clone as root. The original read-only checkout remains
untouched. The new checkout belongs to the agent user so Git can inspect it even
when the agent strips inherited Git configuration. No global trust exceptions.
The existing grant must include read, write and execute. The agent can edit the
new checkout and run six fixed syntax checks. No general command runner is added.
Before the switch, tests run without network access or the live grant directory.
The existing agent unit receives a dedicated systemd drop-in. A failed local restart
triggers removal of that drop-in and restart of the prior configuration.
Verify gateway presence, Git status and project commands after activation.

Manual rollback as root removes only the new override. Preserve the development
directory and its changes for review.

```sh
rm /etc/systemd/system/kmj-codebridge-kmj-kristi.service.d/40-kristi-development.conf && systemctl daemon-reload && systemctl restart kmj-codebridge-kmj-kristi.service
```

## 0.4 · First worker installation

Run ops/worker.sh with the full checked-out commit from a pinned, clean HTTPS
clone as root on KMJ-elite. The worker uses its own account, immutable source
directory and state. Existing CodeBridge checkouts, grants and units stay intact.
It starts at boot and listens only on 127.0.0.1:18743. No public port or provider
credential is installed. Local status and memory work offline. For a local command
use the service account, the service WorkingDirectory and its Node executable,
with KRISTI_HOME=/var/lib/kmj-kristi-worker. Send SIGTERM to drain the current batch.

The installer runs network-isolated tests, verifies a local HTTP response, restarts
the unit, and checks URL rotation. On startup failure it removes the new unit but
retains its account, code and state for inspection. To stop a healthy installation
use systemctl disable --now kmj-kristi-worker.service. Keep the referenced Node
runtime installed. The optional one-time coding probe reads a token silently from
the owner's TTY. It uses the pinned native transport and the fixed JavaScript
question in probe.js, discards the response after comparison, and never activates
private repository transfer. Empty input skips it. It does not configure recurring
inference. No-test or blocked results are not evidence of successful inference.

Use a private SSH tunnel with matching local port 18743 to access the loopback
dashboard. Read /var/lib/kmj-kristi-worker/dashboard.url on the host privately.
Do not share the URL. It changes on restart. Local speech requires an installed
Hindi or English browser voice. No microphone or cloud speech API is requested.
The dashboard reports only local jobs unless supplied an independently authorized
read-only CodeBridge OAuth token via systemd LoadCredential named mcp and
KRISTI_USE_MCP=1. The optional monitor discards task text, device IDs and names,
polls every 90 seconds, and shows unavailable on failure.

OpenClaw and Hermes should launch cli.js mcp in a dedicated owner session with the
intended KRISTI_HOME. The stdio interface exposes status only. Do not forward it
to a shared chat or provide a messaging gateway with service credentials. Pairing
external channels and validating actual voice hardware are separate owner actions.

## 0.5 · Integration checkpoint, pending deployment

The loopback dashboard answers bounded English, Hindi and Hinglish status questions.
It does not send questions to providers. Only counts and task states are returned.
Run node channels.js openclaw or node channels.js hermes with an absolute private
state path as the non-root owner. Merge the emitted fragment in an owner-only
profile. Tests exercise a real stdio process, not external clients or phone pairing.

ops/models.mjs checks a coding plan via stdin without sending source or a prompt.
A plan does not prove admission. ops/agent-config.mjs stages an optional six-gate
configuration and strictly bounded final-newline repair. Neither is active yet.
The generator does not bind a supervisor, activate a unit or alter existing grants.

Do not repeat the first-install scripts on the existing host. Next, implement a
pinned upgrade of the worker and development checkout with separate backups,
rollback, a clean-tree preflight, verified device binding, offline QA and health checks.
Verify the Kristi-specific signed supervisor profile before enabling privileged operations.
Preserve private-source consent, verified-free cloud policy and signed concurrency limits.
