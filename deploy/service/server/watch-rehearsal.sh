#!/bin/bash
# The watch (monitoring.sh) against real containers of the project quaerentor-server, as CI runs it under Docker and Podman: silent while every
# service is healthy, it rings with the name of a stopped one and again when it works. The alarms are caught by a stand-in for curl.
#   deploy/service/server/watch-rehearsal.sh docker|podman      (the stack is up; with SERVICE_ROOT, its current release is watched)
# It stops the web container for a moment and starts it again.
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
  *) exec "$(command -v curl)" --insecure --resolve "$domain:443:127.0.0.1" "\$@" ;;
esac
CURL
chmod +x "$work/bin/curl"

fail() {
  echo "watch-rehearsal: $*" >&2
  cat "$work/alarms" 2>/dev/null >&2 || true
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
  PATH="$work/bin:$PATH" SERVICE_ROOT="$root" SERVICE_RUNTIME="$runtime" sh "$here/monitoring.sh" check
}

printf 'ALARM_TELEGRAM_TOKEN=rehearsal\nALARM_TELEGRAM_CHAT=1\n' | SERVICE_ROOT="$root" sh "$here/monitoring.sh" configure >/dev/null
rm -f "$root/state/alarm-state" "$root/state/alarm-sent"
web="$("$runtime" ps --all --format '{{.Names}}' | grep -E '^quaerentor-server[-_]web[-_]1$')"

healthy
check
[ ! -e "$work/alarms" ] || fail 'the watch rang with every service healthy'
"$runtime" stop "$web" >/dev/null
check
grep -qE 'text=ALARM .*not working: web $' "$work/alarms" || fail 'no alarm that names the stopped web'
"$runtime" start "$web" >/dev/null
healthy
check
grep -qE 'text=OK .*working again \(was: web \)' "$work/alarms" || fail 'no message that it works again'
echo 'watch-rehearsal: the watch told the stopped web and its return'
