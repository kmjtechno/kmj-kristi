# Kristi owner channels

This package runs on Node 24 with Kristi's existing SQLite database. No npm install, pip install, cloud account or model call is needed to run the adapter tests.

Run from the repository root as a non-root POSIX user.

```sh
node --test integrations/owner.test.mjs
```

## Private integration

Use the database owner's account in an isolated owner session. The state directory must be canonical and private, with an existing private missions.db. Do not give an external agent OS access to the worker account, secrets or database. For a separate OS account, use a separately isolated counts-only broker before connecting. This package does not grant cross-account access.

```sh
node integrations/owner.mjs inspect "$KRISTI_HOME"
node integrations/owner.mjs openclaw "$KRISTI_HOME"
node integrations/owner.mjs hermes "$KRISTI_HOME"
```

These commands emit a tool inventory or a JSON fragment on stdout. Keep existing profiles and enrollment intact. Merge only the Kristi entry into a dedicated private profile after review. The Hermes fragment is also valid flow-style YAML. Only one tool is advertised, kristi_status. It returns aggregate counts for up to 50 local jobs, without IDs, prompts, raw results or credentials. Use language en or hi. Other tools and extra arguments are rejected. This interface is separate from the legacy channels.js status server.

## WhatsApp

For a dedicated WhatsApp account, run the following command and enter the single authorized sender in international E.164 format on standard input. Treat the printed fragment as private.

```sh
node integrations/owner.mjs whatsapp "$KRISTI_HOME"
```

This emits an OpenClaw sender allowlist and disables group ingress. It does not pair a phone, restrict every outgoing action of a third-party client, or install an event hook. Do not enable autonomous replies. The optional whatsappStatus helper takes an owner number, an authenticated direct-message event and a trusted synchronous function returning up to 50 state rows. The transport must supply kind, fromMe and jid from verified metadata. Never accept them from a message body. A null result means ignore. Only status questions are recognized. The helper returns text and never sends it.

## Boundaries and provenance

Only the reviewed helpers in NOTICES.md were ported. Full OpenClaw and Hermes clients, WhatsApp transport, provider secrets, local LLMs and paid fallbacks are excluded. Client-side model settings remain separate. Do not connect clients with unverified inference routes. The stdio tests launch Kristi with both generated profiles. They do not certify external client installation, mobile pairing or live inference.

The existing upgrade script targets the previous fbc4ab release only. Do not rerun it on an already upgraded host.

## Elite standalone status relay

Use ops/install-status.sh with the full reviewed PR revision from a clean
root-owned clone on KMJ-elite with worker cb02fd1383a0. This is a separate
socket installation. Do not rerun the older worker upgrade for this step.
The installer creates an unprivileged account kmjkristichannel and generates
openclaw.json and hermes.json under /opt/kmj-kristi-status. Only use those
fragments in dedicated owner-only profiles running as that account. Never
give clients worker credentials or the SQLite directory. Sessions expire
after five minutes. Clients must reconnect. No client package, model route,
messaging transport or pairing is activated by this installation.

A failed smoke check triggers cleanup of newly created resources. To revoke
access after installation, disable and stop kmj-kristi-status.socket with
systemctl disable --now, then stop remaining 'kmj-kristi-status@*.service'
instances. Keep worker and CodeBridge units running. The receipt in
state/kristi-status.txt records the installation check only.
