#!/usr/bin/env bash
# Run from the root-owned private release clone with the reviewed full commit ID.
set +x
set -Eeuo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 077
rev=${1:-}
mode=${2:---check}
[[ $mode == --check || $mode == --activate ]]
[[ $rev =~ ^[0-9a-f]{40}$ && $EUID == 0 && $(hostname -s) == KMJ-elite ]]
# A check only reads the running services and tests a private copy.
# Never take locks needed by the scheduled probe during offline QA.
if [[ $mode == --activate ]]; then
  exec 8>/run/kmj-kristi-free-probe.lock
  flock -n 8
  exec 6>/run/kmj-kristi-finish.lock
  flock -n 6
  exec 7>/run/kmj-kristi-activate.lock
  flock -n 7
  exec 9>/run/kmj-kristi-worker.lock
  flock -n 9
else
  exec 8>/run/kmj-kristi-check.lock
  flock -n 8
fi
[[ $(git remote get-url origin) == https://github.com/kmjtechno/kmj-kristi.git ]]
[[ $(git rev-parse HEAD) == "$rev" && -z $(git status --porcelain) ]]
worker_base=c2ebf6f25d177ef1c4e49bcde13c509ae27ea7fc
git merge-base --is-ancestor "$worker_base" "$rev"
# Only the queue, its tests and reviewed release tooling differ from the running worker.
git diff --exit-code --quiet "$worker_base" "$rev" -- . ':!core.js' ':!pause.test.js' ':!ops/upgrade.sh' ':!ops/enable-coding.sh' ':!ops/elite-live-check.sh' ':!ops/check-cooldown.mjs' ':!ops/once-after-upgrade.sh' ':!ops/worker-readiness.sh'
[[ $(git rev-parse "$rev:core.js") == 41bdc7620f994b28a994de57e08b1408e2da51d5 ]]
unit=kmj-kristi-worker.service
agent=kmj-codebridge-kmj-kristi.service
state=/var/lib/kmj-kristi-worker
old=cb02fd1383a021a8db2da1cee1993705e6d19390
dev=/srv/kmj-kristi-dev-e0a116787479
drop=/etc/systemd/system/$unit.d
baseline=$drop/60-kristi-release.conf
middle=$drop/70-kristi-release.conf
previous=$drop/80-kristi-release.conf
override=$drop/90-kristi-release.conf
prop(){ systemctl show "$1" -p "$2" --value; }
asdev(){ runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin git -c core.hooksPath=/dev/null -C "$dev" "$@"; }
clean(){ [[ $(asdev rev-parse HEAD) == "$1" && $(asdev status --porcelain --branch) == '## kristi-development' ]]; }
systemctl is-active --quiet "$agent"
systemctl is-active --quiet "$unit"
[[ $(prop "$agent" User) == kmjkristicb && $(prop "$unit" User) == kmjkristiworker ]]
[[ ! -L $dev && ! -L $drop && ! -e $override && ! -L $override ]]
clean "$old"
git merge-base --is-ancestor "$old" "$rev"
pid=$(prop "$unit" MainPID)
node=$(readlink -f "/proc/$pid/exe")
prior=$(readlink -f "/proc/$pid/cwd")
runtime=$(readlink -f "/proc/$(prop "$agent" MainPID)/cwd")
for f in "$baseline" "$middle" "$previous"; do
  [[ -f $f && ! -L $f && $(stat -c %u "$f") == 0 && -z $(find "$f" -maxdepth 0 -perm /022 -print) ]]
done
[[ $(stat -c %u:%a "$previous") == 0:644 ]]
[[ $(stat -c %u "$drop") == 0 && -z $(find "$drop" -maxdepth 0 -perm /022 -print) ]]
[[ -d $state && ! -L $state && $(stat -c %U "$state") == kmjkristiworker ]]
[[ $(prop "$unit" DropInPaths) == "$baseline $middle $previous" ]]
[[ $prior == /opt/kmj-kristi/$worker_base.* && $runtime =~ ^/opt/kmj-codebridge-stable/releases/[a-zA-Z0-9._-]+$ ]]
[[ $node =~ ^/(opt|usr)/[a-zA-Z0-9._/-]+$ && $(stat -c %u "$node") == 0 && -z $(find "$node" -perm /022 -print) ]]
[[ $("$node" -p 'process.versions.node.split(".")[0]') == 24 ]]
"$node" --input-type=module <<'JS'
import fs from 'node:fs'
const cfg=JSON.parse(fs.readFileSync('/var/lib/kmj-kristi-enrollment/development.json'))
if(cfg.id!=='kmj-kristi-kmj-elite'||cfg.tenant!=='01a0f7db-cb5b-7093-b964-acd4f673bbd7'||cfg.projects.length!==1||cfg.projects[0].id!=='kmj-kristi'||cfg.projects[0].root!=='/srv/kmj-kristi-dev-e0a116787479')process.exit(1)
JS
# Verify the existing override byte-for-byte before layering the new one.
render_release(){
  printf '[Service]\nWorkingDirectory=%s\nExecStart=\nExecStart=%s %s/cli.js serve\n' "$1" "$node" "$1"
}
render_release "$prior" | cmp -s - "$previous"
agent_pid=$(prop "$agent" MainPID)
wa_unit=kmj-kristi-claw-1797942818.service
wa_pid=$(prop "$wa_unit" MainPID)
unchanged(){
  [[ $wa_pid =~ ^[1-9][0-9]*$ && $(prop "$wa_unit" MainPID) == "$wa_pid" &&
    $(prop "$agent" MainPID) == "$agent_pid" ]] &&
    systemctl is-active --quiet "$wa_unit" && systemctl is-active --quiet "$agent"
}
unchanged
qa=
dest=
phase=TESTS
mode_check=0
if [[ $mode == --check ]]; then mode_check=1; fi
receipt(){
  printf 'KRISTI_UPDATE=%s REV=%s PHASE=%s\n' "$1" "$rev" "$phase" |
    runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin /bin/bash -c 'set -eu; umask 077; cd "$1"; test ! -L state; cd state; tmp=$(mktemp); cat > "$tmp"; mv -T "$tmp" kristi-update.txt; cat kristi-update.txt' _ "$dev"
}
on_exit(){
  result=$?
  trap - EXIT
  if [[ -n ${qa:-} ]]; then rm -f "$qa"; fi
  if [[ $mode == --check && ${dest:-} == /opt/kmj-kristi/"$rev".???????? ]]; then rm -rf -- "$dest"; fi
  if ((result!=0 && mode_check==0)); then receipt FAILED || true; fi
  exit "$result"
}
trap on_exit EXIT
dest=$(mktemp -d "/opt/kmj-kristi/$rev.XXXXXXXX")
git archive "$rev" | tar -x --no-same-owner -C "$dest"
chgrp -R kmjkristiworker "$dest"
chmod -R u=rwX,g=rX,o= "$dest"
isolated=(systemd-run --quiet --wait --pipe --collect --uid=kmjkristiworker -p PrivateTmp=yes -p ProtectSystem=strict -p ProtectHome=yes -p PrivateNetwork=yes -p InaccessiblePaths="$state" --working-directory="$dest" --setenv=KRISTI_CODEBRIDGE_ROOT="$runtime" --setenv=HOME=/tmp -p RuntimeMaxSec=120 -p TimeoutStopSec=8)
qa=$(mktemp)
if ! "${isolated[@]}" "$node" --test --test-reporter=tap > "$qa" ||
   ! grep -Fxq '# skipped 0' "$qa" || ! grep -Fxq '# fail 0' "$qa" || ! grep -Fxq '# pass 58' "$qa"; then
  grep -E '^not ok|^# (fail|pass|skipped)' "$qa" || true
  exit 1
fi
rm -f "$qa"
qa=
for fixture in check-cooldown check-reply check-wa; do
  "${isolated[@]}" "$node" "$dest/ops/$fixture.mjs"
done
echo KRISTI_OFFLINE_TESTS=58_PASS
phase=REHEARSAL
"${isolated[@]}" /bin/bash "$dest/ops/rehearse.sh" "$node" "$dest" "$prior"
if [[ $mode == --check ]]; then
  test "$(prop "$unit" MainPID)" = "$pid"
  unchanged
  test ! -e "$override"
  render_release "$prior" | cmp -s - "$previous"
  clean "$old"
  printf 'KRISTI_CHECK=PASS REV=%s LIVE_CHANGE=NONE\n' "$rev" |
    runuser -u kmjkristicb -- bash -c 'set -eu; cd "$1"; mkdir -p state; test ! -L state; cd state; tmp=$(mktemp); cat > "$tmp"; mv -T "$tmp" kristi-check.txt; cat kristi-check.txt' _ "$dev"
  exit 0
fi
phase=BACKUP
backup=$(mktemp -d /var/backups/kmj-kristi.XXXXXXXX)
systemctl cat "$unit" > "$backup/previous.unit"
asdev bundle create - --all > "$backup/development.bundle"
git bundle verify "$backup/development.bundle" >/dev/null
health(){
  local url
  for i in {1..20}; do
    url=$(cat "$state/dashboard.url" 2>/dev/null || true)
    if [[ $url =~ ^http://127\.0\.0\.1:18743/[a-f0-9]{48}$ && $url != "$1" ]] &&
      systemctl is-active --quiet "$unit" &&
      printf 'url = "%s"\n' "$url" | curl -qfsS --max-time 2 --noproxy '*' --config - | grep 'Mission Control' >/dev/null; then return 0; fi
    sleep 1
  done
  return 1
}
health ''
first=$(cat "$state/dashboard.url")
clean "$old"
mkdir -p "$drop"
render_release "$dest" > "$backup/candidate.conf"
rollback(){
  trap - ERR INT TERM
  set +e
  phase=ROLLBACK
  if cmp -s "$backup/candidate.conf" "$override"; then rm -f -- "$override"; fi
  systemctl daemon-reload && systemctl restart "$unit" && health '' && test "$(readlink -f "/proc/$(prop "$unit" MainPID)/cwd")" = "$prior" && echo PREVIOUS_WORKER_ACTIVE || echo WORKER_REVIEW_REQUIRED
  clean "$old" || echo DEV_REVIEW_REQUIRED
  exit 1
}
test "$(prop "$unit" MainPID)" = "$pid"
test ! -e "$override"
render_release "$prior" | cmp -s - "$previous"
unchanged
phase=SWITCH
# Do not interrupt active missions. Recheck after shutdown before switching code.
idle(){
  runuser -u kmjkristiworker -- env -i PATH=/usr/bin:/bin "$node" --input-type=module - "$state/missions.db" <<'JS'
import {DatabaseSync} from 'node:sqlite'
const db=new DatabaseSync(process.argv[2],{readOnly:true})
const busy=db.prepare("SELECT 1 FROM jobs WHERE state='running' OR (state='queued' AND json_extract(input,'$.action')='ask') LIMIT 1").get()
db.close()
if(busy)process.exit(1)
JS
}
idle
trap rollback ERR INT TERM
systemctl stop "$unit"
idle
cp -a "$state" "$backup/state"
test ! -e "$override" && test ! -L "$override" || rollback
install -m644 "$backup/candidate.conf" "$override"
systemctl daemon-reload
systemctl start "$unit"
health "$first"
test "$(readlink -f "/proc/$(prop "$unit" MainPID)/cwd")" = "$dest"
test "$(prop "$unit" NRestarts)" = 0
phase=VERIFY_PINNED_DEVELOPMENT
clean "$old"
systemctl is-active --quiet "$agent"
unchanged
health "$first"
test "$(prop "$unit" NRestarts)" = 0
trap - ERR INT TERM
phase=WORKER_ACTIVE
# Report availability only. Never read client profiles or print credential values.
openclaw=absent
hermes=absent
command -v openclaw >/dev/null && openclaw=present
command -v hermes >/dev/null && hermes=present
receipt "PASS OPENCLAW_PATH=$openclaw HERMES_PATH=$hermes"
echo "WORKER_HEALTH=PASS DEV=$old BACKUP=$backup GATEWAY_READBACK_REQUIRED"
