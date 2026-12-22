#!/usr/bin/env bash
# Offline candidate -> previous -> candidate. No live database or credentials.
set -Eeuo pipefail
umask 077
node=$1
candidate=$2
previous=$3
export KRISTI_HOME
KRISTI_HOME=$(mktemp -d)
export KRISTI_PORT=0 KRISTI_USE_MCP=0
unset KRISTI_MCP_TOKEN CODEBRIDGE_KMJ_MODELFABRIC_TOKEN
pid=
stop(){
  if [[ -n $pid ]]; then
    kill -TERM "$pid" || return 1
    wait "$pid" || [[ $? == 143 ]] || return 1
    pid=
  fi
}
trap 'stop || true; rm -rf -- "$KRISTI_HOME"' EXIT
step=0
for root in "$candidate" "$previous" "$candidate"; do
  cd "$root"
  step=$((step+1))
  rm -f "$KRISTI_HOME/dashboard.url"
  "$node" cli.js serve >/dev/null 2>&1 &
  pid=$!
  for i in {1..60}; do
    kill -0 "$pid"
    [[ -s $KRISTI_HOME/dashboard.url ]] && break
    sleep .1
  done
  url=$(cat "$KRISTI_HOME/dashboard.url")
  [[ $url =~ ^http://127\.0\.0\.1:[0-9]+/[a-f0-9]{48}$ ]]
  printf 'url = "%s"\n' "$url" | curl -qfs --max-time 3 --noproxy '*' --config - | grep 'Mission Control' >/dev/null
  "$node" cli.js add "job-$step" status >/dev/null
  for i in {1..30}; do
    if "$node" cli.js get "job-$step" | grep -q '"state":"done"'; then break; fi
    sleep .1
  done
  "$node" cli.js get "job-$step" | grep -q '"state":"done"'
  "$node" cli.js get job-1 | grep -q '"state":"done"'
  kill -0 "$pid"
  stop
done
echo KRISTI_ISOLATED_ROLLBACK=PASS
