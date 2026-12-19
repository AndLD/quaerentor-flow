#!/bin/sh
# The watch of a server of the service (docs/operations/service-deployment.md, section 7). A timer of the user runs `check` every minute.
#   monitoring.sh configure       NAME=value lines on standard input go to $SERVICE_ROOT/state/monitoring.env (mode 600): the alarm's bot and
#                                 chat, and the backup's bucket and keys; read by name and never run
#   monitoring.sh alarm <text>    sends the text to the alarm chat in Telegram (the admins' private chat, record 0002)
#   monitoring.sh check           tells the alarm chat once when a service of the current release is not running and healthy, when the website
#                                 does not answer, or when the last backup is older than 36 hours; and once more when it works again
# Each message of `check` starts with the circle of its severity, so that it is read from the notification alone: red while a service or the
# website is down, yellow when only the backup is late, green when all works again. The text of `alarm` is sent as it is given.
# `service.sh stop` leaves a mark that silences `check` until `service.sh up`, and a deployment that is running is not judged.
set -eu
root="${SERVICE_ROOT:-/opt/quaerentor}"
state="$root/state"
runtime="${SERVICE_RUNTIME:-$(cat "$state/runtime" 2>/dev/null || echo podman)}"
settings="$state/monitoring.env"
umask 077

fail() {
  echo "monitoring: $*" >&2
  exit 1
}

setting() {
  sed -n "s/^$1=//p" "$settings" 2>/dev/null | head -n 1
}

alarm() {
  token="$(setting ALARM_TELEGRAM_TOKEN)"
  chat="$(setting ALARM_TELEGRAM_CHAT)"
  [ -n "$token" ] && [ -n "$chat" ] || fail "the alarm is not set: monitoring.sh configure (ALARM_TELEGRAM_TOKEN, ALARM_TELEGRAM_CHAT)"
  # The token goes to curl on its standard input, so that no process list shows it
  printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$token" |
    curl --silent --show-error --fail --max-time 20 --retry 3 --config - \
      --data-urlencode "chat_id=$chat" --data-urlencode "text=$1" >/dev/null || fail "the alarm could not be sent"
}

configure() {
  incoming="$(mktemp)"
  trap 'rm -f "$incoming"' EXIT
  cat >"$incoming"
  names='ALARM_TELEGRAM_TOKEN|ALARM_TELEGRAM_CHAT|BACKUP_ENDPOINT|BACKUP_REGION|BACKUP_BUCKET|BACKUP_ACCESS_KEY_ID|BACKUP_SECRET_ACCESS_KEY|BACKUP_AGE_RECIPIENT'
  bad="$(grep -nvE "^($names)=[^' \"]+$" "$incoming" | cut -d: -f1 | tr '\n' ' ' || true)"
  [ -s "$incoming" ] && [ -z "$bad" ] || fail "empty, or lines that are not NAME=value of a known name (line numbers: ${bad:-none})"
  mkdir -p "$state"
  given="$(sed 's/=.*//' "$incoming" | paste -sd'|' -)"
  # The names given replace those set before; the others stay
  { [ ! -f "$settings" ] || grep -vE "^($given)=" "$settings" || true; cat "$incoming"; } >"$settings.new"
  chmod 600 "$settings.new"
  mv "$settings.new" "$settings"
  echo "monitoring: set $(echo "$given" | tr '|' ' ')"
}

# The names of what is not working in the current release: its services that are not running and healthy, and the website
failing() {
  current="$(cat "$state/current" 2>/dev/null)" || return 0
  release="$root/releases/$current"
  # What cannot be read is an alarm of its own, not a check that dies before it says so
  wanted="$(cat "$release/services" 2>/dev/null)" || {
    printf 'release '
    return 0
  }
  # By name: a label in the format of `ps` is not the same in every runtime (Podman 4.9.3 has no `.Label`)
  seen="$("$runtime" ps --all --filter "label=com.docker.compose.project=quaerentor-server" --format '{{.Names}}|{{.Status}}')" || {
    printf 'runtime '
    return 0
  }
  for service in $wanted; do
    # <project>-<service>-<number>, with `_` under podman-compose; a one-off container (`…-run-<hex>`) is not the service
    line="$(printf '%s\n' "$seen" | sed -n "s/^quaerentor-server[-_]$service[-_][0-9][0-9]*|//p" | head -n 1)"
    case "$line" in
      Up*unhealthy* | Up*starting*) printf '%s ' "$service" ;;
      Up*) ;;
      *) printf '%s ' "$service" ;;
    esac
  done
  # The website is asked for only where the proxy answers for the real domain
  site="$(sed -n "s/^SITE_DOMAIN='\(.*\)'$/\1/p" "$release/stack.env")"
  case " $wanted " in
    *" caddy "*)
      if [ -n "$site" ] && grep -q "^CADDYFILE='Caddyfile.server'$" "$release/stack.env" &&
        ! curl --silent --fail --max-time 15 --output /dev/null "https://$site/api/ready"; then
        printf 'website '
      fi
      ;;
  esac
}

# A number kept in a file of the state; a missing, empty or other content is $2
number() {
  value="$(cat "$state/$1" 2>/dev/null || true)"
  case "$value" in
    '' | *[!0-9]*) echo "$2" ;;
    *) echo "$value" ;;
  esac
}

# Red, but yellow when all that is wrong is the backup: the service works
severity() {
  if [ "$1" = 'backup ' ]; then echo '🟡'; else echo '🔴'; fi
}

check() {
  [ ! -e "$state/stopped" ] || exit 0
  if command -v flock >/dev/null 2>&1 && [ -e "$state/lock" ] && ! flock -n "$state/lock" true; then exit 0; fi
  down="$(failing)"
  now="$(date -u +%s)"
  # A backup that is set up is late after 36 hours; the first look starts the count
  if [ -n "$(setting BACKUP_BUCKET)" ]; then
    [ -f "$state/backup-last" ] || echo "$now" >"$state/backup-last"
    # A last backup that cannot be read counts as none: the alarm is the better mistake
    [ $((now - $(number backup-last 0))) -le 129600 ] || down="${down}backup "
  fi
  previous="$(cat "$state/alarm-state" 2>/dev/null || true)"
  if [ "$down" != "$previous" ]; then
    if [ -n "$down" ]; then
      alarm "$(severity "$down") ALARM $(hostname): not working: $down"
    else
      alarm "🟢 OK $(hostname): working again (was: $previous)"
    fi
    printf '%s' "$down" >"$state/alarm-state"
    echo "$now" >"$state/alarm-sent"
  elif [ -n "$down" ] && [ $((now - $(number alarm-sent 0))) -ge 21600 ]; then
    alarm "$(severity "$down") STILL NOT WORKING $(hostname): $down"
    echo "$now" >"$state/alarm-sent"
  fi
}

command="${1:-}"
[ $# -eq 0 ] || shift
case "$command" in
  configure) configure ;;
  alarm) alarm "${1:?usage: monitoring.sh alarm <text>}" ;;
  check) check ;;
  *) fail "usage: monitoring.sh configure | alarm <text> | check" ;;
esac
