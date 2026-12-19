#!/bin/sh
# The outside check of the site (I-68), run by .github/workflows/site-watch.yml: a server that is off or cut from the network cannot raise its
# own alarm. SITE_URL is asked up to three times, so that one lost request is no alarm, and the alarm chat is told once when it stops
# answering and once when it answers again, red and green as the server's watch does (monitoring.sh). WAS is what the chat was told last
# (down or up). Writes told=down|up and answers=yes|no to GITHUB_OUTPUT, and fails when a setting is missing or a message could not be sent.
# The values of the settings are never printed.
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

send() {
  # The token goes to curl on its standard input, so that no process list shows it
  printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$ALARM_TELEGRAM_TOKEN" |
    curl --silent --show-error --fail --max-time 20 --retry 3 --config - \
      --data-urlencode "chat_id=$ALARM_TELEGRAM_CHAT" --data-urlencode "text=$1" >/dev/null
}

told="${WAS:-up}"
unsent=''
if [ "$answers" = no ] && [ "$told" = up ]; then
  if send "🔴 ALARM outside check: $SITE_URL does not answer (the server's own watch may tell the same)"; then told=down; else unsent=yes; fi
elif [ "$answers" = yes ] && [ "$told" = down ]; then
  if send "🟢 OK outside check: $SITE_URL answers again"; then told=up; else unsent=yes; fi
fi

printf 'told=%s\nanswers=%s\n' "$told" "$answers" >>"$GITHUB_OUTPUT"
[ -z "$unsent" ] || fail 'the alarm chat could not be told'
