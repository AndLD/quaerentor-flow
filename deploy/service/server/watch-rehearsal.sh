#!/bin/bash
# The watch (monitoring.sh) against real containers of the project quaerentor-server, as CI runs it under Docker and Podman: silent while every
# service is healthy, it rings with the name of a stopped one and again when it works. The alarms are caught by a stand-in for curl.
#   deploy/service/server/watch-rehearsal.sh docker|podman      (the stack is up; with SERVICE_ROOT, its current release is watched)
# It stops the web container for a moment and starts it again. After that the names between the containers can be lost for a while, so the
# website is not found yet: the watch is asked again until it says that all works, for WATCH_RECOVERY_SECONDS (120).
set -euo pipefail
runtime="${1:?usage: watch-rehearsal.sh docker|podman}"
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
root="${SERVICE_ROOT:-}"
if [ -z "$root" ]; then
  root="$work/root"
  mkdir -p "$root/state" "$root/releases/stack"
  echo stack >"$root/state/current"
  echo 'caddy web api runner redis' >"$root/releases/stack/services"
  : >"$root/releases/stack/stack.env"
fi
release="$root/releases/$(cat "$root/state/current")"
domain="$(sed -n "s/^SITE_DOMAIN='\(.*\)'$/\1/p" "$release/stack.env")"

mkdir "$work/bin"
cat >"$work/bin/curl" <<CURL
#!/bin/sh
case "\$*" in
  *--config*) cat >/dev/null; printf '%s\n' "\$*" >>"$work/alarms" ;;
  *alarm-switches*) exit 22 ;;
  *) exec "$(command -v curl)" --insecure --resolve "$domain:443:127.0.0.1" "\$@" ;;
esac
CURL
# The disk and the restart of this machine are not what is rehearsed, so they are stood in for
cat >"$work/bin/df" <<'DF'
#!/bin/sh
printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/root 100 50 50 50%% /\n'
DF
chmod +x "$work/bin/curl" "$work/bin/df"

fail() {
  echo "watch-rehearsal: $*" >&2
  echo "watch-rehearsal: the watch last saw: $(ls "$root/state" 2>/dev/null | sed -n 's/^alarm-told-//p' | tr ',' ' ') " >&2
  [ ! -f "$work/alarms" ] || cat "$work/alarms" >&2
  "$runtime" ps --all --format '{{.Names}}|{{.Status}}' >&2
  exit 1
}

# Every service says (healthy) in `ps`, which is what the watch reads; five minutes at most
healthy() {
  for _ in $(seq 1 150); do
    seen="$("$runtime" ps --all --filter label=com.docker.compose.project=quaerentor-server --format '{{.Names}}|{{.Status}}')"
    waiting=''
    for service in $(cat "$release/services"); do
      grep -qE "^quaerentor-server[-_]$service[-_]1\|Up.*\(healthy\)" <<<"$seen" || waiting="$waiting $service"
    done
    [ -n "$waiting" ] || return 0
    sleep 2
  done
  fail "not healthy:$waiting"
}

check() {
  PATH="$work/bin:$PATH" SERVICE_ROOT="$root" SERVICE_RUNTIME="$runtime" SERVICE_RESTART_MARK="$work/no-restart" \
    sh "$here/monitoring.sh" check
}

printf 'ALARM_TELEGRAM_TOKEN=rehearsal\nALARM_TELEGRAM_CHAT=1\n' | SERVICE_ROOT="$root" sh "$here/monitoring.sh" configure >/dev/null
rm -f "$root"/state/alarm-told-* "$root"/state/notice-*
web="$("$runtime" ps --all --format '{{.Names}}' | grep -E '^quaerentor-server[-_]web[-_]1$')"

healthy
check
[ ! -e "$work/alarms" ] || fail 'the watch rang with every service healthy'
"$runtime" stop "$web" >/dev/null
check
grep -qE 'text=🔴 ALARM .*not working: web ' "$work/alarms" || fail 'no alarm that names the stopped web'
"$runtime" start "$web" >/dev/null
healthy
deadline=$((SECONDS + ${WATCH_RECOVERY_SECONDS:-120}))
until check && grep -qE 'text=🟢 OK .*working again' "$work/alarms"; do
  [ "$SECONDS" -lt "$deadline" ] || fail 'no message that it works again'
  sleep "${WATCH_RETRY_SECONDS:-5}"
done
echo 'watch-rehearsal: the watch told the stopped web and its return'
