#!/bin/bash
# Render into a NEW staging directory only, never install/restart a running agent.
set -euo pipefail
umask 077
dest=$1
node=$2
runtime=$3
[[ $node =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+/node$ && $runtime =~ ^/opt/kmj-codebridge-stable/releases/[a-zA-Z0-9_-]+[a-zA-Z0-9._-]*$ ]]
[[ $node != *'/../'* && $node != *'/./'* && $node != *'//'* ]]
mkdir "$dest"
name=kmj-kristi-supervisor
cat > "$dest/$name.socket" <<UNIT
[Unit]
Description=Private Kristi agent status socket
[Socket]
ListenStream=/run/kmj-codebridge-kristi/supervisor.sock
SocketUser=kmjkristicb
SocketGroup=kmjkristicb
SocketMode=0600
DirectoryMode=0711
RemoveOnStop=yes
[Install]
WantedBy=sockets.target
UNIT
cat > "$dest/$name.service" <<UNIT
[Unit]
Description=Read-only Kristi status supervisor
Requires=$name.socket
After=$name.socket
[Service]
User=kmjkristicb
Group=kmjkristicb
Environment=KMJ_CODEBRIDGE_SUPERVISOR_PROFILE=kristi-elite
ExecStart=$node $runtime/src/cli.js supervisor
NoNewPrivileges=yes
PrivateDevices=yes
PrivateTmp=yes
PrivateNetwork=yes
ProtectHome=yes
ProtectSystem=strict
ProtectControlGroups=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
RestrictAddressFamilies=AF_UNIX
RestrictSUIDSGID=yes
CapabilityBoundingSet=
AmbientCapabilities=
InaccessiblePaths=-/srv -/run/kmj-kristi-agent -/var/lib/kmj-kristi-agent -/var/lib/kmj-kristi-enrollment -/etc/kmj-modelfabric
UMask=0077
UNIT
mkdir "$dest/kmj-codebridge-kmj-kristi.service.d"
cat >"$dest/kmj-codebridge-kmj-kristi.service.d/70-kristi-status.conf" <<UNIT
[Unit]
Requires=$name.socket
After=$name.socket
[Service]
Environment=KMJ_CODEBRIDGE_ELITE_KRISTI_SUPERVISOR_BIND=1
UNIT
