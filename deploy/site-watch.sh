#!/bin/sh
# The outside check of the site (I-68), run by .github/workflows/site-watch.yml: a server that is off or cut from the network cannot raise its
# own alarm. SITE_URL is asked up to three times, so that one lost request is no alarm, and the alarm chat is told once when it stops
# answering and once when it answers again, red and green as the server's watch does (monitoring.sh). WAS is what the chat was told last
# (down or up). Writes told=down|up, answers=yes|no and switches=<copy> to GITHUB_OUTPUT, and fails when a setting is missing or a message could not
# be sent. The values of the settings are never printed.
# The kind `site_not_answering` of the alarm chat can be switched off by an admin (I-245). The switches are asked of the site (SWITCHES_URL, by default
# the site's /api/alarm-switches) whenever it answers, and what was read is the copy that the next run is given (SWITCHES) through the name of a step of
# the workflow: `unknown` (nothing read yet), `-` (nothing is off) or the names of the kinds that are off, separated by commas. The check exists for
# the times the site does not answer, so it obeys its last copy then, and with none, or a copy that cannot be read, it SENDS. A kind that is off tells
# nothing and leaves WAS as it was, so that what goes on when the kind is switched on again is told at the next run.
set -eu

fail() {
  echo "site-watch: $*" >&2
  exit 1
}

missing=''
for name in SITE_URL ALARM_TELEGRAM_TOKEN ALARM_TELEGRAM_CHAT; do
  eval "[ -n \"\${$name:-}\" ]" || missing="$missing $name"
done
[ -z "$missing" ] || fail "not set:$missing"

answers=no
for attempt in 1 2 3; do
  if curl --silent --fail --max-time 20 --output /dev/null "$SITE_URL"; then
    answers=yes
    break
  fi
  [ "$attempt" = 3 ] || sleep "${SITE_WATCH_PAUSE_SECONDS:-20}"
done

# The copy as the names of the switches that are off, or unknown: only the shape of the list is taken
copy_shape='^(unknown|-|[a-z_]+(,[a-z_]+)*)$'
switches="${SWITCHES:-unknown}"
printf '%s\n' "$switches" | grep -Eq "$copy_shape" || switches=unknown

if [ "$answers" = yes ]; then
  asked="$(curl --silent --fail --max-time 20 "${SWITCHES_URL:-${SITE_URL%/ready}/alarm-switches}" 2>/dev/null)" || asked=''
  # Only a one-line answer is the list: grep takes a line of several, and the rest would go into the output of the step
  case "$asked" in *'
'*) asked='' ;; esac
  if printf '%s\n' "$asked" | grep -Eq '^\{"off":\[("[a-z_]+"(,"[a-z_]+")*)?\]\}$'; then
    switches="$(printf '%s' "$asked" | sed -e 's/^{"off":\[//' -e 's/\]}$//' -e 's/"//g')"
    [ -n "$switches" ] || switches='-'
  fi
fi

switched_off() {
  case ",$switches," in *",$1,"*) return 0 ;; *) return 1 ;; esac
}

send() {
  # The token goes to curl on its standard input, so that no process list shows it
  printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$ALARM_TELEGRAM_TOKEN" |
    curl --silent --show-error --fail --max-time 20 --retry 3 --config - \
      --data-urlencode "chat_id=$ALARM_TELEGRAM_CHAT" --data-urlencode "text=$1" >/dev/null
}

told="${WAS:-up}"
unsent=''
if switched_off site_not_answering; then
  echo 'site-watch: the alarm chat was not told: the kind site_not_answering is switched off'
elif [ "$answers" = no ] && [ "$told" = up ]; then
  if send "🔴 ALARM outside check: $SITE_URL does not answer (the server's own watch may tell the same)"; then told=down; else unsent=yes; fi
elif [ "$answers" = yes ] && [ "$told" = down ]; then
  if send "🟢 OK outside check: $SITE_URL answers again"; then told=up; else unsent=yes; fi
fi

printf 'told=%s\nanswers=%s\nswitches=%s\n' "$told" "$answers" "$switches" >>"$GITHUB_OUTPUT"
[ -z "$unsent" ] || fail 'the alarm chat could not be told'
