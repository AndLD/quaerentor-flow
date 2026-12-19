#!/bin/sh
# The watch of a server of the service (docs/operations/service-deployment.md, section 7). A timer of the user runs `check` every minute.
#   monitoring.sh configure       NAME=value lines on standard input go to $SERVICE_ROOT/state/monitoring.env (mode 600): the alarm's bot and
#                                 chat, the backup's bucket and keys, and DOMAIN_EXPIRES=YYYY-MM-DD, the day the domain is registered to,
#                                 which the owner writes at each renewal; read by name and never run
#   monitoring.sh alarm <text>    sends the text to the alarm chat in Telegram (the admins' private chat, record 0002)
#   monitoring.sh check           tells the alarm chat once when a service of the current release is not running and healthy, when the website
#                                 does not answer, or when the last backup is older than 36 hours; and once more when it works again. It also
#                                 tells what the server itself knows: a disk over 80% full (over 95%: red), a certificate of the website
#                                 that was not renewed (three days left: red), a domain that ends in 30 days (7: red), and updates of
#                                 Ubuntu that wait for a restart
# Each message of `check` starts with the circle of its severity, so that it is read from the notification alone: red while a service or the
# website is down, yellow when only the backup is late, green when all works again. The server's own alarms add an emoji of their subject and
# are kept apart from the services. The text of `alarm` is sent as it is given.
# `service.sh stop` leaves a mark that silences the watch of the services until `service.sh up`, and a deployment that is running is not
# judged; the server's own alarms still come.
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
    curl --silent --show-error --fail --max-time 20 --retry 3 --retry-max-time 40 --config - \
      --data-urlencode "chat_id=$chat" --data-urlencode "text=$1" >/dev/null || fail "the alarm could not be sent"
}

configure() {
  incoming="$(mktemp)"
  trap 'rm -f "$incoming"' EXIT
  cat >"$incoming"
  names='ALARM_TELEGRAM_TOKEN|ALARM_TELEGRAM_CHAT|BACKUP_ENDPOINT|BACKUP_REGION|BACKUP_BUCKET|BACKUP_ACCESS_KEY_ID|BACKUP_SECRET_ACCESS_KEY|BACKUP_AGE_RECIPIENT|DOMAIN_EXPIRES'
  # A date that is mistyped would silently tell nothing, so it is refused like an unknown name
  bad="$({
    grep -nvE "^($names)=[^' \"]+$" "$incoming" || true
    grep -nE '^DOMAIN_EXPIRES=' "$incoming" | grep -vE '=[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' || true
  } | cut -d: -f1 | sort -un | tr '\n' ' ')"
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
  site="$(served_site)"
  if [ -n "$site" ] && ! curl --silent --fail --max-time 15 --output /dev/null "https://$site/api/ready"; then
    printf 'website '
  fi
}

# The website's domain where the proxy of the current release answers for it with its own certificate (not on standby, not with the
# trial's certificates); empty otherwise
served_site() {
  served="$root/releases/$(cat "$state/current" 2>/dev/null || true)"
  grep -qw caddy "$served/services" 2>/dev/null || return 0
  grep -q "^CADDYFILE='Caddyfile.server'$" "$served/stack.env" 2>/dev/null || return 0
  sed -n "s/^SITE_DOMAIN='\(.*\)'$/\1/p" "$served/stack.env"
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

# The server's own alarms: each is kept in state files of its own, apart from the services' (alarm-told-*), so that a full disk is never
# told as "not working". It is told when it begins, a red one again after six hours, and once in green when it ends. What cannot be read is
# left as it was. An alarm that cannot be sent is tried again at the next look and stops no other.
# What was told is an empty file whose name holds the level, and whose time is when: one is made also on a disk that is full.
told() {
  if [ -e "$state/notice-$1-red" ]; then
    echo red
  elif [ -e "$state/notice-$1-yellow" ]; then
    echo yellow
  fi
}

#   notice <name> <level: red, yellow or empty> <emoji of the subject> <what is wrong> <what is well again>
notice() {
  before="$(told "$1")"
  circle='🟡'
  [ "$2" != red ] || circle='🔴'
  message=''
  if [ "$2" != "$before" ]; then
    if [ -n "$2" ]; then message="$circle $3 ALARM $(hostname): $4"; else message="🟢 $3 OK $(hostname): $5"; fi
  elif [ "$2" = red ] && [ -n "$(find "$state/notice-$1-red" -mmin +359)" ]; then
    message="🔴 $3 STILL $(hostname): $4"
  fi
  [ -n "$message" ] || return 0
  (alarm "$message") || {
    unsent=1
    return 0
  }
  rm -f "$state/notice-$1-red" "$state/notice-$1-yellow" || true
  [ -z "$2" ] || touch "$state/notice-$1-$2" || true
}

disk() {
  used="$(df -P / 2>/dev/null | awk 'NR == 2 { sub("%", "", $5); print $5 }')"
  case "$used" in '' | *[!0-9]*) return 0 ;; esac
  level=''
  [ "$used" -le 80 ] || level=yellow
  [ "$used" -le 95 ] || level=red
  # A level that was told ends five below its line, so that a disk at the line does not tell a beginning and an end by turns
  before="$(told disk)"
  if [ "$before" = red ] && [ "$used" -gt 90 ]; then level=red; fi
  if [ -n "$before" ] && [ -z "$level" ] && [ "$used" -gt 75 ]; then level=yellow; fi
  notice disk "$level" '💽' "the disk is ${used}% full" "the disk is ${used}% full"
}

# Seconds since 1970 of a date of openssl ("Dec  1 00:00:00 2026 GMT") or of a day (YYYY-MM-DD, at its start in UTC); nothing for other
# text. In awk, since `date -d` is not on every system
epoch() {
  awk -v text="$1" 'BEGIN {
    if (text ~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]$/) {
      split(text, part, "-"); year = part[1]; month = part[2] + 0; day = part[3]; second = 0
    } else {
      if (split(text, part, /[ :]+/) < 6) exit
      month = (index("JanFebMarAprMayJunJulAugSepOctNovDec", part[1]) + 2) / 3
      if (month != int(month) || month < 1) exit
      day = part[2]; second = part[3] * 3600 + part[4] * 60 + part[5]; year = part[6]
    }
    if (month <= 2) { year -= 1; month += 12 }
    days = 365 * year + int(year / 4) - int(year / 100) + int(year / 400) + int((153 * (month - 3) + 2) / 5) + day - 1 - 719468
    printf "%.0f", days * 86400 + second
  }'
}

# Twenty seconds at most, where `timeout` is installed
limited() {
  if command -v timeout >/dev/null 2>&1; then timeout 20 "$@"; else "$@"; fi
}

# The certificate that the website serves, judged by the share of its life that is left, since Let's Encrypt shortens its certificates:
# Caddy renews it with a third left, so under a quarter it should have been renewed days ago; red with three days left, or an eighth of the
# life when that is shorter
certificate() {
  site="$(served_site)"
  [ -n "$site" ] || return 0
  dates="$(limited openssl s_client -connect "$site:443" -servername "$site" </dev/null 2>/dev/null |
    openssl x509 -noout -startdate -enddate 2>/dev/null || true)"
  begins="$(epoch "$(printf '%s\n' "$dates" | sed -n 's/^notBefore=//p')")"
  ends="$(epoch "$(printf '%s\n' "$dates" | sed -n 's/^notAfter=//p')")"
  [ -n "$begins" ] && [ -n "$ends" ] && [ "$ends" -gt "$begins" ] || return 0
  life=$((ends - begins))
  left=$((ends - now))
  red_from=$((life / 8))
  [ "$red_from" -le 259200 ] || red_from=259200
  level=''
  [ $((left * 4)) -ge "$life" ] || level=yellow
  [ "$left" -gt "$red_from" ] || level=red
  if [ "$left" -le 0 ]; then
    rest='it has ended'
  elif [ "$left" -lt 86400 ]; then
    rest='less than a day is left'
  else
    rest="days left: $((left / 86400))"
  fi
  notice certificate "$level" '🌐' "the certificate of $site was not renewed, $rest" "the certificate of $site is renewed"
}

# The day the domain is registered to is a setting, since no public record of it was found for the name; without it nothing is told
domain() {
  registered="$(setting DOMAIN_EXPIRES)"
  [ -n "$registered" ] || return 0
  ends="$(epoch "$registered")"
  [ -n "$ends" ] || return 0
  level=''
  [ $((ends - now)) -gt 2592000 ] || level=yellow
  [ $((ends - now)) -gt 604800 ] || level=red
  notice domain "$level" '🌐' \
    "the domain is registered until $registered: renew it, then set the new day (DOMAIN_EXPIRES, monitoring.sh configure)" \
    "the domain is registered until $registered"
}

# Ubuntu's updates leave this file when they need a restart
restart() {
  level=''
  [ ! -e "${SERVICE_RESTART_MARK:-/var/run/reboot-required}" ] || level=yellow
  notice restart "$level" '🔄' "Ubuntu's updates wait for a restart of the server" 'no update waits for a restart'
}

# What was told of the services is kept as the notices are (above): an empty file whose name holds what was not working, separated by
# commas, and whose time is when. A full disk takes no text into a file, and it is what takes the store down.
told_down() {
  for marker in "$state"/alarm-told-*; do
    [ ! -e "$marker" ] || printf '%s ' "$(printf '%s' "${marker##*/alarm-told-}" | tr ',' ' ')"
  done
}

# Keeps $1, the names with a space after each, as told now; nothing when all works
remember_down() {
  rm -f "$state"/alarm-told-* || true
  [ -z "$1" ] || touch "$state/alarm-told-$(printf '%s' "${1% }" | tr ' ' ',')" || true
}

# Tells the chat when what is not working in the current release changes, and again after six hours
services() {
  [ ! -e "$state/stopped" ] || return 0
  if command -v flock >/dev/null 2>&1 && [ -e "$state/lock" ] && ! flock -n "$state/lock" true; then return 0; fi
  down="$(failing)"
  # A backup that is set up is late after 36 hours; the first look starts the count
  if [ -n "$(setting BACKUP_BUCKET)" ]; then
    [ -f "$state/backup-last" ] || echo "$now" >"$state/backup-last" || true
    # A last backup that cannot be read counts as none: the alarm is the better mistake
    [ $((now - $(number backup-last 0))) -le 129600 ] || down="${down}backup "
  fi
  previous="$(told_down)"
  if [ "$down" != "$previous" ]; then
    if [ -n "$down" ]; then
      alarm "$(severity "$down") ALARM $(hostname): not working: $down"
    else
      alarm "🟢 OK $(hostname): working again (was: $previous)"
    fi
    remember_down "$down"
  elif [ -n "$down" ] && [ -n "$(find "$state"/alarm-told-* -mmin +359)" ]; then
    alarm "$(severity "$down") STILL NOT WORKING $(hostname): $down"
    remember_down "$down"
  fi
}

check() {
  now="$(date -u +%s)"
  unsent=''
  # On a server whose alarm is not set yet, there is nobody to tell
  if [ -n "$(setting ALARM_TELEGRAM_TOKEN)" ] && [ -n "$(setting ALARM_TELEGRAM_CHAT)" ]; then
    disk
    certificate
    domain
    restart
  fi
  services
  [ -z "$unsent" ]
}

command="${1:-}"
[ $# -eq 0 ] || shift
case "$command" in
  configure) configure ;;
  alarm) alarm "${1:?usage: monitoring.sh alarm <text>}" ;;
  check) check ;;
  *) fail "usage: monitoring.sh configure | alarm <text> | check" ;;
esac
