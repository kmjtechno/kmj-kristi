# AGENTS.md — Kristi AI (KMJ TECHNO Autonomous Chief of Staff)

Command-first instructions for AI coding agents working on `kmj-kristi`.

## Quick Commands

- **Run full test suite**: `node --test` (requires Node.js 24+, zero npm dependencies)
- **Verify live service on KMJ-elite**:
  - `curl -sS https://kristi.kmjtechno.com/api/version`
  - `curl -sS -I https://kristi.kmjtechno.com/llms.txt | head -n 1`
  - `systemctl is-active kmj-kristi-jarvis.service`

## Non-Negotiable Architecture & Brand Rules

1. **Zero npm dependencies**: Pure Node.js 24 ESM using built-in `node:sqlite`, `node:crypto`, `node:http`, `node:tls`, and `node:test`. Never add `node_modules` or paid SDKs.
2. **Pure Kristi AI Branding**: Zero user-facing occurrences of legacy naming in `mobile-app.js`, `protocols.js`, `telegram-daemon.js`, `README.md`, or `AGENTS.md` (enforced by `v30-growth-mail.test.js`). Preserve the official locked KMJ TECHNO logo.
3. **ADR-005 Tier A–D Cryptographic Governance**: Never weaken HMAC approval verification for Tier C actions (including `kristi@kmjtechno.com` outbound mail via Postfix) or `scanSkillSafety` checks on brain restore.
4. **$0/Month AI Budget**: Route inference only through verified free-tier ModelFabric providers (Gemini, Groq, OpenRouter `:free`, Cloudflare Workers AI) with automatic failover.
5. **Security & Locale**: Never commit secrets, tokens, or `/etc/kmj-kristi/` env files. Use `Asia/Kolkata` (IST) and `DD/MM/YYYY` formatting for user-facing briefings.
