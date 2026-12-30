#!/bin/sh
# The gate of a new server before the website's address moves to it (task 16.12, docs/operations/service-deployment.md, section 6): does the
# outside accept this server's address? Google News and others refuse some providers' addresses that they accept from another. It only reads, from
# the machine it runs on, at the pace of the limits (2 to 3 seconds apart for Google News), publishes to nobody and writes nothing into the store.
# No key is used and none is printed: Telegram's and Gemini's APIs are asked with no key (a refusal of the key is the proof that the API answers),
# and of a feed only its host is printed, since a private feed's address may hold a secret.
#
#   sh -s < egress-gate.sh                       (over SSH, from the owner's machine: nothing is installed on the server)
#   sh -s -- --feeds-b64 <base64 of a file with one feed address a line> < egress-gate.sh
#
# Run it on the new server and on the old one, and compare. Exit 0: the gate is open; 1: closed, with the reasons; 2: wrong use.
# The gate is closed when more than one in five of the Google News searches is refused, or Telegram's, Gemini's or Tavily's address is not reached.
set -u

searches="${GATE_SEARCHES:-5}"
pause="${GATE_PAUSE_SECONDS:-3}"
news="${GATE_GOOGLE_NEWS_URL:-https://news.google.com/rss/search}"
tavily="${GATE_TAVILY_URL:-https://api.tavily.com/}"
telegram="${GATE_TELEGRAM_URL:-https://api.telegram.org/bot0:gate/getMe}"
gemini="${GATE_GEMINI_URL:-https://generativelanguage.googleapis.com/v1beta/models}"
feeds=''

case "${1:-}" in
  '') ;;
  --feeds-b64)
    [ $# -eq 2 ] || { echo "egress-gate: --feeds-b64 wants the base64 of a file" >&2; exit 2; }
    feeds="$(printf '%s' "$2" | base64 -d 2>/dev/null)" || { echo "egress-gate: the feeds are not base64" >&2; exit 2; }
    ;;
  *) echo "usage: egress-gate.sh [--feeds-b64 <base64 of a file of feed addresses>]" >&2; exit 2 ;;
esac
case "$searches" in '' | *[!0-9]*) echo "egress-gate: GATE_SEARCHES is a number" >&2; exit 2 ;; esac

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
problems=''

# get <name> <curl arguments...>: prints "<code> <seconds>" and leaves the body in $work/body (the code is 000 when nothing answered)
get() {
  shift
  started="$(date +%s)"
  code="$(curl --silent --show-error --max-time 20 --user-agent node --output "$work/body" --write-out '%{http_code}' "$@" 2>/dev/null)" || code=000
  [ -n "$code" ] || code=000
  echo "$code $(($(date +%s) - started))"
}

# The searches are of the kind a bot makes: the RSS feed of an edition, a query and its age
refused=0
n=0
for query in 'новини' 'економіка' 'технології' 'світ' 'спорт'; do
  [ "$n" -lt "$searches" ] || break
  [ "$n" -eq 0 ] || sleep "$pause"
  n=$((n + 1))
  set -- $(get search -G "$news" --data-urlencode "q=$query when:1d" --data-urlencode hl=uk --data-urlencode gl=UA --data-urlencode ceid=UA:uk)
  if [ "$1" = 200 ] && grep -q '<rss' "$work/body" 2>/dev/null; then verdict=ok; else verdict=REFUSED; refused=$((refused + 1)); fi
  echo "google-news search $n: $verdict (HTTP $1, $2 s)"
done
if [ "$((refused * 5))" -gt "$n" ]; then problems="$problems Google News refused $refused of $n searches;"; fi

# Reached: the API answered with its own words (a pattern of the body), or at all when there is none; whatever it thought of the missing key
reach_named() {
  name="$1"
  pattern="${3:-}"
  set -- $(get "$name" "$2")
  code="$1"
  seconds="$2"
  verdict=NOT-REACHED
  if [ "$code" != 000 ] && { [ -z "$pattern" ] || grep -q "$pattern" "$work/body" 2>/dev/null; }; then verdict=reached; fi
  echo "$name: $verdict (HTTP $code, $seconds s)"
  [ "$verdict" = reached ] || problems="$problems $name not reached;"
}
reach_named telegram "$telegram" '"ok"'
reach_named gemini "$gemini" '"error"\|"models"'
reach_named tavily "$tavily"

# The feeds of the outlets: reported, never gating (an outlet's own server may be down on its own account)
if [ -n "$feeds" ]; then
  failed=0
  total=0
  for address in $feeds; do
    total=$((total + 1))
    set -- $(get feed --location --max-redirs 3 "$address")
    case "$1" in 2??) verdict=ok ;; *) verdict=FAILED; failed=$((failed + 1)) ;; esac
    host="$(printf '%s' "$address" | sed 's|^[a-z]*://||; s|[/?#].*$||; s|^.*@||')"
    echo "feed $host: $verdict (HTTP $1, $2 s)"
    sleep 1
  done
  echo "feeds: $((total - failed)) of $total answered"
fi

if [ -n "$problems" ]; then
  echo "GATE CLOSED:$problems"
  exit 1
fi
echo "GATE OPEN"
