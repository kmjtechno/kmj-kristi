#!/bin/bash
# Run explicitly from an owner-pinned private checkout. Never enqueue a new task.
set +x
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID == 0 && $(hostname -s) == KMJ-elite ]]
[[ $# == 2 || ( $# == 3 && $3 == --transient ) ]]
rev=$1
mode=$2
[[ $rev =~ ^[0-9a-f]{40}$ ]]
case $mode in
  --worker-only|--one-public|--owner-answers) ;;
  *) exit 2 ;;
esac
unit=kmj-kristi-worker.service
attempt=kmj-kristi-one-1798011088
stage=PRECHECK
report(){
  printf 'WORKER_RELEASE=%s ACTION=%s STEP=%s STATUS=%s\n' "$rev" "$mode" "$stage" "$1" |
    runuser -u kmjkristicb -- env -i PATH=/usr/bin:/bin bash -c 'set -eu; umask 077; cd /srv/kmj-kristi-dev-e0a116787479; test ! -L state; cd state; t=$(mktemp .once-status.XXXXXXXX); cat >"$t"; mv -T -- "$t" kristi-release-429.txt; cat kristi-release-429.txt'
}
trap 'r=$?; if ((r!=0));then report STOPPED || true;fi' EXIT
active(){
  systemctl is-active --quiet "$unit"
  root=$(readlink -f "/proc/$(systemctl show -p MainPID --value "$unit")/cwd")
  [[ $root == /opt/kmj-kristi/"$rev".???????? && $(stat -c %u "$root") == 0 && ! -L $root ]]
  [[ -z $(find "$root" \( ! -user root -o -perm /022 -o -type l \) -print -quit) ]]
  cmp -s "$0" "$root/ops/once-after-upgrade.sh"
}
valid_release(){
  [[ $(basename "$(readlink -f /home/kmjprod/current)") == platform-50b75676bb2a ]]
  [[ ! -e /run/kmj-kristi-attempt-1798011088 && ! -L /run/kmj-kristi-attempt-1798011088 ]]
  local f=/run/kmj-kristi-free-next
  [[ -f $f && ! -L $f && $(stat -c %u:%a "$f") == 0:600 ]]
  read -r due delay <"$f"
  [[ $due =~ ^[0-9]{10}$ && $delay == 3600 ]]
  (( due >= 1798014687 && due <= 1798014693 ))
  runuser -u kmjkristicb -- grep -q '^UTC_EPOCH=1798011088 .*GENERATION_429 ' /srv/kmj-kristi-dev-e0a116787479/state/kristi-live.txt
}
if (( $# == 2 )); then
  [[ $(git rev-parse HEAD) == "$rev" && -z $(git status --porcelain) ]]
  [[ $(git remote get-url origin) == https://github.com/kmjtechno/kmj-kristi.git ]]
  current=$(readlink -f "/proc/$(systemctl show -p MainPID --value "$unit")/cwd")
  if [[ $current != /opt/kmj-kristi/"$rev".???????? ]]; then
    stage=WORKER_UPGRADE
    bash ops/upgrade.sh "$rev" --activate
  fi
  stage=READBACK
  active
  if [[ $mode == --worker-only ]]; then report PASS; exit 0; fi
  stage=CHECK_RECEIPT
  valid_release
  stage=ARM_ONCE
  if systemctl is-active --quiet "$attempt.service"; then echo EXISTING_ATTEMPT; exit 0; fi
  systemd-run --quiet --collect --unit="$attempt" --property=Type=exec --property=Restart=no --property=RuntimeMaxSec=4500 --working-directory="$root" /bin/bash "$root/ops/once-after-upgrade.sh" "$rev" "$mode" --transient
  echo "ONE_ATTEMPT_STARTED=YES NOT_BEFORE=$((due+3))"
  exit 0
fi
[[ $mode != --worker-only ]]
active
valid_release
initial=$due
left=$((due+3-$(date +%s)))
((left <= 3650))
if ((left>0)); then stage=COOLDOWN; report ARMED; sleep "$left"; fi
stage=RECHECK
active
valid_release
[[ $due == "$initial" ]]
(( $(date +%s) >= due+3 ))
stage=READ_ONLY_ROUTE_CHECK
result=$(bash "$root/ops/worker-readiness.sh")
printf '%s\n' "$result"
[[ $result == WORKER_SCHEMA=INACTIVE_PROFILE_VALID\ ROUTING=CHECKED* && $result =~ (\ |^)ready=[1-9][0-9]*\  ]]
stage=PUBLIC_FIXTURE
if [[ $mode == --one-public ]]; then
  result=$(bash "$root/ops/elite-live-check.sh")
  printf '%s\n' "$result"
  [[ $result == *' MODEL=ANSWER_VERIFIED_GENERATION_200 '* ]]
else
  stage=GATED_OWNER_ANSWERS
  bash "$root/ops/enable-coding.sh" --enable-owner-answers
fi
report PASS
