#!/usr/bin/env bash
# Source acquisition and builds only. No model keys, login, pairing or gateways.
set -Eeuo pipefail
umask 077
oc=60522056d4360a4518014d44a405af89a21767cc
ha=6875b4abf467bcc9d9cda51573fb33b1f6d741da
build(){
  set -Eeuo pipefail
  umask 077
  echo STAGE_HOME
  [[ $EUID != 0 && $HOME == /* && . -ef "$HOME" && -O . && -w . ]]
  cd -P -- "$HOME"
  export HOME="$PWD"
  export CI=1 DO_NOT_TRACK=1 GIT_TERMINAL_PROMPT=0 GIT_CONFIG_NOSYSTEM=1
  export UV_PYTHON_DOWNLOADS=never UV_NO_PROGRESS=1 npm_config_audit=false npm_config_fund=false
  echo STAGE_FETCH
  mkdir src
  git -C src init -q
  git -C src fetch -q --depth=1 --no-tags "https://github.com/$1.git" "$2"
  [[ $(git -C src rev-parse FETCH_HEAD) == "$2" ]]
  echo STAGE_CHECKOUT
  git -C src checkout -q --detach "$2"
  cd src
  case $1 in
    openclaw/openclaw)
      echo STAGE_PNPM
      test -s pnpm-lock.yaml
      echo STAGE_NODE
      node -e 'let [major,minor]=process.versions.node.split(".").map(Number);if(major!==24||minor<16||require("./package.json").version!=="2026.12.17")process.exit(1)'
      echo STAGE_DOWNLOAD
      curl -qfsS --retry 2 --max-time 120 https://registry.npmjs.org/pnpm/-/pnpm-12.15.0.tgz -o ../pnpm.tgz
      printf '%s  ../pnpm.tgz\n' b3951d6d6ff4a9f13dc7cf56cd28d2b8eb37dbcc9c68e52e1e1191873ea9f82a017287ab50baadc5ccc494f036c67c0e47eb13608c2fa36f47711b61ea128e61 | sha512sum -c -
      mkdir ../bin
      tar -xzf ../pnpm.tgz -C ..
      ln -s "$HOME/package/$(node -p 'require("../package/package.json").bin.pnpm')" ../bin/pnpm
      export PATH="$HOME/bin:$PATH" NODE_OPTIONS=--max-old-space-size=3072
      echo STAGE_DEPENDENCIES
      pnpm install --frozen-lockfile
      echo STAGE_COMPILE
      export OPENCLAW_RUN_NODE_SKIP_DTS_BUILD=1 OPENCLAW_TSDOWN_MAX_OLD_SPACE_MB=6144
      export NODE_OPTIONS=--max-old-space-size=6144 RAYON_NUM_THREADS=2 GOMAXPROCS=2
      pnpm run build:runtime
      test -s dist/entry.js || test -s dist/entry.mjs
      echo STAGE_VERSION
      node openclaw.mjs --version | grep -F '2026.12.17'
      ;;
    NousResearch/hermes-agent)
      echo STAGE_UV
      test -s uv.lock
      case $(uname -m) in
        x86_64) platform=linux-x64; arch=x86_64;;
        aarch64) platform=linux-arm64; arch=aarch64;;
        *) exit 64;;
      esac
      lock='require("./pm/lock.json").packages.uv.artifacts[process.argv[1]]'
      url=$(node -p "$lock.url" "$platform")
      hash=$(node -p "$lock.sha256" "$platform")
      [[ $url == "https://github.com/astral-sh/uv/releases/download/0.13.5/uv-$arch-unknown-linux-gnu.tar.gz" && $hash =~ ^[a-f0-9]{64}$ ]]
      curl -qfsSL --proto '=https' --retry 2 --max-time 180 "$url" -o ../uv.tgz
      printf '%s  ../uv.tgz\n' "$hash" | sha256sum -c -
      mkdir ../bin
      tar -xzf ../uv.tgz -C ../bin --strip-components=1 "uv-$arch-unknown-linux-gnu/uv"
      export PATH="$HOME/bin:$PATH" UV_HTTP_TIMEOUT=120 UV_CONCURRENT_DOWNLOADS=4 UV_CONCURRENT_BUILDS=2
      echo STAGE_PYTHON
      [[ $(cat .python-version) == 3.14 ]]
      export UV_PYTHON_INSTALL_DIR="$HOME/python"
      UV_PYTHON_DOWNLOADS=manual uv python install 3.14 --no-bin
      py=$(uv python find --managed-python 3.14)
      "$py" -c 'import sys; assert sys.version_info[:2]==(3,14)'
      echo STAGE_DEPENDENCIES
      uv sync --python "$py" --frozen --no-dev --extra mcp
      echo STAGE_IMPORT
      .venv/bin/python -c 'import mcp, hermes_cli'
      .venv/bin/hermes --help >/dev/null
      ;;
    *) exit 2;;
  esac
  echo STAGE_LOCKS
  git diff --exit-code -- pnpm-lock.yaml uv.lock
}
if [[ ${1:-} == --check ]]; then
  bash -n "$0"
  [[ $EUID != 0 ]]
  tmp=$(mktemp -d)
  trap 'rm -rf -- "$tmp"' EXIT
  mkdir "$tmp/private" "$tmp/wrong" "$tmp/bin"
  ln -s private "$tmp/public"
  printf '%s\n' '#!/bin/sh' 'exit 47' > "$tmp/bin/git"
  chmod 700 "$tmp/bin/git"
  for home in wrong public; do
    result=0
    (cd "$tmp/private"; declare -f build; echo "build openclaw/openclaw $oc") |
      (cd "$tmp/private"; env -i HOME="$tmp/$home" PATH="$tmp/bin:/usr/bin:/bin" /bin/bash -s) > "$tmp/out" || result=$?
    if [[ $home == wrong ]]; then
      [[ $result == 1 && ! -d $tmp/private/src ]]
    else
      [[ $result == 47 && -d $tmp/private/src ]]
      grep -Fxq STAGE_FETCH "$tmp/out"
    fi
  done
  echo DIRECTORY_CHECKS_PASS
  exit
fi
[[ $EUID == 0 && $(hostname -s) == KMJ-elite ]]
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
exec 9>/run/kmj-kristi-worker.lock
flock -n 9
worker=kmj-kristi-worker.service
agent=kmj-codebridge-kmj-kristi.service
pid(){ systemctl show -p MainPID --value "$1"; }
wp=$(pid "$worker")
ap=$(pid "$agent")
[[ $wp =~ ^[1-9][0-9]*$ && $ap =~ ^[1-9][0-9]*$ ]]
node=$(readlink -f "/proc/$wp/exe")
[[ $node =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+$ && $(stat -c %u "$node") == 0 && -z $(find "$node" -perm /022 -print) ]]
systemctl is-active --quiet kmj-kristi-status.socket
[[ $(df -Pk /var/lib | awk 'END {print $4}') -gt 20971520 ]]
stamp=$(date -u +%s)
launch(){
  local dir=kmj-kristi-$1-$stamp mem=4G
  if [[ $1 == claw ]]; then mem=9G; fi
  [[ ! -e /var/lib/$dir && ! -e /var/lib/private/$dir ]] || return 1
  (declare -f build; echo "build $2 $3 </dev/null") |
    systemd-run --quiet --wait --pipe --collect --unit="$dir" -p DynamicUser=yes -p StateDirectory="$dir" -p StateDirectoryMode=0700 \
    -p WorkingDirectory="/var/lib/$dir" -p PrivateTmp=yes -p ProtectSystem=strict -p ProtectHome=yes \
    -p PrivateDevices=yes -p NoNewPrivileges=yes -p CapabilityBoundingSet= -p RestrictSUIDSGID=yes \
    -p 'InaccessiblePaths=-/srv -/home -/run/kmj-kristi-status -/var/lib/kmj-kristi-worker -/var/lib/kmj-kristi-enrollment -/etc/kmj-modelfabric' \
    -p IPAddressDeny=link-local -p CPUQuota=200% -p MemoryMax="$mem" -p TasksMax=256 -p Nice=15 -p RuntimeMaxSec=2400 \
    /usr/bin/env -i HOME="/var/lib/$dir" PATH="${node%/*}:/usr/local/bin:/usr/bin:/bin" /bin/bash -s >"/var/log/$dir.log" 2>&1
}
launch claw openclaw/openclaw "$oc" & a=$!
launch hermes NousResearch/hermes-agent "$ha" & b=$!
claw=FAIL hermes=FAIL relay=FAIL same=FAIL
ca=0 cb=0
wait "$a" && claw=PASS || ca=$?
wait "$b" && hermes=PASS || cb=$?
if printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' |
  runuser -u kmjkristichannel -- env -i PATH=/usr/bin:/bin timeout 15 "$node" /opt/kmj-kristi-status/relay.mjs |
  "$node" -e 'let t=JSON.parse(require("fs").readFileSync(0,"utf8")).result.tools;if(t.length!==1||t[0].name!=="kristi_status")process.exit(1)'; then relay=PASS; fi
if [[ $wp == "$(pid "$worker")" && $ap == "$(pid "$agent")" ]]; then same=PASS; fi
stage(){
  LC_ALL=C grep -xE 'STAGE_(HOME|FETCH|CHECKOUT|NODE|DOWNLOAD|PNPM|DEPENDENCIES|COMPILE|VERSION|UV|PYTHON|IMPORT|LOCKS)' "/var/log/kmj-kristi-$1-$stamp.log" | tail -1 || echo UNIT_START
}
reason(){
  local log=/var/log/kmj-kristi-$1-${3:-$stamp}.log
  if [[ ! -r $log ]]; then echo ABSENT; return; fi
  if [[ $2 == 0 ]]; then echo OK
  elif grep -Eqi 'heap limit|out of memory|oom-kill|allocation failed' "$log"; then echo MEMORY
  elif grep -Eqi 'no space left' "$log"; then echo DISK
  elif grep -Eqi 'failed to parse|invalid value|unknown field|unexpected argument' "$log"; then echo FORMAT
  elif grep -Eqi 'timed out|ECONNRESET|EAI_AGAIN|could not resolve|connection refused' "$log"; then echo NETWORK
  elif grep -Eqi 'permission denied|read-only file|EACCES' "$log"; then echo FILE_ACCESS
  elif grep -Eqi 'checksum|integrity check' "$log"; then echo INTEGRITY
  elif grep -Eqi 'module not found|cannot find module|ERR_MODULE_NOT_FOUND|command not found|No module named' "$log"; then echo MISSING_MODULE
  elif grep -Eqi 'failed to build|wheel build' "$log"; then echo PACKAGE_BUILD
  else echo UNKNOWN; fi
}
printf 'BUILD=%s OPENCLAW=%s HERMES=%s RELAY=%s SAME_PIDS=%s ACTIVATED=NO PRIOR_CLAW=%s PRIOR_HERMES=%s CLAW_REASON=%s HERMES_REASON=%s CLAW_RC=%s HERMES_RC=%s CLAW_STEP=%s HERMES_STEP=%s\n' "$stamp" "$claw" "$hermes" "$relay" "$same" "$(reason claw 1 1797942270)" "$(reason hermes 2 1797942270)" "$(reason claw "$ca")" "$(reason hermes "$cb")" "$ca" "$cb" "$(stage claw)" "$(stage hermes)" |
  runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin bash -c 'set -eu; umask 077; cd /srv/kmj-kristi-dev-e0a116787479; test ! -L state; cd state; tmp=$(mktemp .clients.XXXXXXXX); cat > "$tmp"; mv -T "$tmp" kristi-clients.txt; cat kristi-clients.txt'
[[ $claw$hermes$relay$same == PASSPASSPASSPASS ]]
