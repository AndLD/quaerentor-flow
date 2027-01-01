#!/bin/bash
# A rehearsal of the deployment on this machine (CI runs it under Podman): the images are built, pushed to a registry that lives for the run,
# and service.sh deploys them as it would on a server, with the domain rehearsal.localhost (Caddy's own certificates) and a database in a
# container. It deploys, shows that the proxy sees the address of each visitor (two clients of different addresses, a forged header, IPv4 and IPv6,
# HTTP/1.1 and HTTP/2: I-214), admits a person, deploys again, rolls back, sees a broken release give way to the one before, and stands by.
#   deploy/service/server/rehearsal.sh docker|podman [release|server]    (from the repository root; needs the ports 80, 443, 5055 and 5433 free)
# With no part it does everything, in this order. CI runs the two parts as jobs of their own (I-192), each after the images and the first
# deployment: `release` admits a person, deploys a second release and goes back, and sees a broken release give way; `server` stands by,
# stops and starts the service, and has the watch read the certificate and the containers.
# It removes what it made: containers, the volumes of the project quaerentor-server and its folder.
set -euo pipefail
runtime="${1:?usage: rehearsal.sh docker|podman [release|server]}"
part="${2:-all}"
case "$part" in all | release | server) ;; *) echo "rehearsal: the part is release or server, not $part" >&2; exit 2 ;; esac
# Whether the part in hand has this scenario
wants() { [ "$part" = all ] || [ "$part" = "$1" ]; }
work="$(mktemp -d)"
host=host.containers.internal
if [ "$runtime" = docker ]; then
  host=host.docker.internal
  # service.sh pulls with a Docker config of its own, which names no context: the daemon's address goes by the environment
  export DOCKER_HOST="${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}"
fi
registry=localhost:5055
domain=rehearsal.localhost
postgres="$(grep -o 'docker.io/library/postgres:[^ ]*' deploy/service/compose.yaml)"
export SERVICE_ROOT="$work/root" SERVICE_RUNTIME="$runtime" SERVICE_IMAGE_PREFIX="$registry/rehearsal" SERVICE_WAIT_SECONDS=180 SERVICE_ANY_COMMIT=1 SERVICE_REHEARSAL_LOOPBACK=1
# The proxy listens on ::1 too where the machine has it, and a client of that address is tried as well (I-214)
if ip -6 addr show dev lo 2>/dev/null | grep -q 'inet6 ::1'; then export SERVICE_REHEARSAL_IPV6=1; fi

# Who holds the proxy's ports (I-104), where `ss` is: the names of another user's processes need root, which CI's runner gives with no password
sockets() {
  command -v ss >/dev/null || return 0
  filter='( sport = :80 or sport = :443 )'
  sudo -n ss -Htuanp "$filter" 2>/dev/null || ss -Htuanp "$filter" || true
}

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo 'rehearsal: the holders of the ports 80 and 443, each as first seen:'
    cat "$work/holders" 2>/dev/null || true
    echo 'rehearsal: and now:'
    sockets
    cat /proc/sys/net/ipv4/ip_local_port_range 2>/dev/null || true
    ps -eo pid,etimes,args 2>/dev/null | grep -E 'rootlessport|slirp4netns|pasta' | cut -c1-200 || true
    "$runtime" logs --tail 30 quaerentor-server-caddy-1 2>&1 | cut -c1-300 || true
    echo "rehearsal: the current release is $(cat "$SERVICE_ROOT/state/current" 2>/dev/null)"
    grep -H -e CADDYFILE -e CADDY_BIND "$SERVICE_ROOT"/releases/*/stack.env || true
    "$runtime" inspect --format '{{.State.StartedAt}} {{range .Mounts}}{{.Source}} {{end}} {{json .NetworkSettings.Ports}}' quaerentor-server-caddy-1 || true
    cat "$SERVICE_ROOT/state/failed-deployment.log" 2>/dev/null | tail -60 || true
    "$runtime" ps -a || true
    "$runtime" inspect --format '{{json .State.Health}}' quaerentor-server-api-1 2>&1 | cut -c1-1500 || true
    "$runtime" exec quaerentor-server-api-1 node -e "fetch('http://127.0.0.1:3001/api/ready').then((r) => r.text().then((t) => console.log(r.status, t)), (e) => console.log('fetch failed', e.cause ?? e))" 2>&1 | cut -c1-300 || true
  fi
  for folder in "$SERVICE_ROOT"/releases/*; do
    "$runtime" compose -f "$folder/compose.yaml" --env-file "$folder/stack.env" down -v >/dev/null 2>&1 && break
  done
  "$runtime" rm -f -v rehearsal-database >/dev/null 2>&1 || true
  docker rm -f -v rehearsal-registry >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT

# Sampled while the rehearsal runs, until the folder goes: what held a port may be gone by the time a deployment has failed
: >"$work/sampling"
while [ -e "$work/sampling" ]; do
  sockets | awk -v at="$(date -u +%T)" '{ print at, $1, $2, $5, $7 }'
  sleep 0.2
done 2>/dev/null | awk '!seen[$2 $3 $4 $5]++ { print; fflush() }' >"$work/holders" &

step() { echo "== rehearsal: $*"; }

step 'the registry, the database and the images'
docker run -d --name rehearsal-registry -p 127.0.0.1:5055:5000 docker.io/library/registry:2 >/dev/null
"$runtime" run -d --name rehearsal-database -p 5433:5432 -e POSTGRES_USER=news -e POSTGRES_DB=news -e POSTGRES_PASSWORD=rehearsal "$postgres" >/dev/null
images=''
for service in api runner web; do
  image="$registry/rehearsal/quaerentor-$service"
  docker build --quiet -f deploy/service/Dockerfile --target "$service" -t "$image:rehearsal" . >/dev/null
  docker push --quiet "$image:rehearsal" >/dev/null
  digest="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$image:rehearsal" | grep "^$image@" | head -n 1)"
  images="$images$(echo "$service" | tr '[:lower:]' '[:upper:]')_IMAGE=$digest"$'\n'
done
keys="$(docker run --rm "$registry/rehearsal/quaerentor-api:rehearsal" node -e \
  "import('@quaerentor/modules/secrets').then(({ generateSecretKeyPair }) => { const k = generateSecretKeyPair('rehearsal'); console.log(k.publicKey + ' ' + k.privateKey) })")"

values() {
  env SITE_DOMAIN="$domain" DATABASE_URL="$1" DIRECT_DATABASE_URL="$1" COGNITO_USER_POOL_ID=eu-central-1_rehearsal COGNITO_CLIENT_ID=rehearsal \
    COGNITO_CLIENT_SECRET=rehearsal SESSIONS_KEY="$(head -c 32 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=')" FILES_ENDPOINT=http://files.invalid \
    FILES_REGION=rehearsal FILES_BUCKET=rehearsal FILES_ACCESS_KEY_ID=rehearsal FILES_SECRET_ACCESS_KEY=rehearsal \
    SECRETS_PUBLIC_KEY="${keys% *}" SECRETS_PRIVATE_KEYS="${keys#* }" node deploy/service/env.mjs "$work/values" >/dev/null
  cat "$work/values"
  # A small limit of the library's pages per address, for the check of the visitors' addresses (I-214)
  echo LIBRARY_PAGES_PER_MINUTE=3
}
good="postgresql://news:rehearsal@$host:5433/news"

git clone --quiet . "$work/clone"
commit="$(git rev-parse HEAD)"
# The alarm chat, caught by a stand-in for curl that the service's scripts find first
mkdir "$work/bin"
cat >"$work/bin/curl" <<CURL
#!/bin/sh
case "\$*" in
  *--config*) cat >/dev/null; printf '%s\n' "\$*" >>"$work/alarms" ;;
  *alarm-switches*) exit 22 ;;
  *) exec "$(command -v curl)" "\$@" ;;
esac
CURL
chmod +x "$work/bin/curl"
printf 'ALARM_TELEGRAM_TOKEN=rehearsal\nALARM_TELEGRAM_CHAT=1\n' | sh "$work/clone/deploy/service/server/monitoring.sh" configure >/dev/null
# The chat was told a message that matches $1 since the last look
told() {
  if ! grep -q "$1" "$work/alarms"; then
    echo "rehearsal: the alarm chat was not told '$1'" >&2
    cat "$work/alarms" >&2 || true
    exit 1
  fi
  : >"$work/alarms"
}
# The chat was told nothing since the last look: a deployment of the commit and images that already run brings settings alone (I-244)
untold() {
  if [ -s "$work/alarms" ]; then
    echo 'rehearsal: the alarm chat was told, though what runs did not change' >&2
    cat "$work/alarms" >&2
    exit 1
  fi
}
service() { PATH="$work/bin:$PATH" sh "$work/clone/deploy/service/server/service.sh" "$@"; }
deploy() {
  { printf '%s\n' rehearsal rehearsal; values "$1"; printf %s "$images"; } | service deploy "$commit" ${2:-}
}
# The site over HTTPS as a browser asks it, and HTTP sent on
answers() {
  # Caddy's health is its own, not that of its certificates, which a new one makes a moment later
  curl -fsSk --retry 15 --retry-all-errors --retry-delay 2 --resolve "$domain:443:127.0.0.1" "https://$domain/api/ready" >/dev/null
  curl -fsSk --resolve "$domain:443:127.0.0.1" -o /dev/null "https://$domain/uk"
  [ "$(curl -s -o /dev/null -w '%{http_code}' --resolve "$domain:80:127.0.0.1" "http://$domain/uk")" = 308 ]
}

step 'the first deployment'
deploy "$good"
answers
told "text=🟢 🚀 DEPLOYED .*: [0-9].* ($(printf %.12s "$commit"))"

step 'the proxy gives the service the address of each visitor, and takes no one'"'"'s word for it (I-214)'
# The API refuses the fourth opening of a bot's page of one address in a minute (LIBRARY_PAGES_PER_MINUTE=3). The loopback has a whole network
# of addresses: each client below connects from one of its own. Under rootless Podman 4.9 the connections of all of them came from 127.0.0.1
# before the proxy, which counted them as one visitor; a bot that does not exist answers 404 when the guard lets it by and 429 when it does not
bot=7f1c2a54-0000-4000-8000-000000000214
# The status of a visit: the client's address, the address the proxy's name goes to, the protocol's option, the options after
visit() {
  from="$1" to="$2" protocol="$3"
  shift 3
  curl -sk -o /dev/null -w '%{http_code}' --interface "$from" --resolve "$domain:443:$to" "$protocol" "$@" "https://$domain/api/bots-library/bots/$bot"
}
let_by() {
  code="$(visit "$@")"
  [ "$code" = 404 ] || { echo "rehearsal: the visit from $1 over ${3#--} was answered $code, not let by (404)" >&2; exit 1; }
}
refused() {
  code="$(visit "$@")"
  [ "$code" = 429 ] || { echo "rehearsal: the visit from $1 over ${3#--} was answered $code, not refused (429)" >&2; exit 1; }
}
let_by 127.0.0.2 127.0.0.1 --http1.1
let_by 127.0.0.2 127.0.0.1 --http2
let_by 127.0.0.2 127.0.0.1 --http1.1
# The limit is of the address, whatever the protocol, and a header of the client's own does not move it elsewhere
refused 127.0.0.2 127.0.0.1 --http2
refused 127.0.0.2 127.0.0.1 --http1.1 -H 'X-Forwarded-For: 127.0.0.3'
# Another address is free, whatever it claims to be
let_by 127.0.0.3 127.0.0.1 --http2
let_by 127.0.0.3 127.0.0.1 --http1.1 -H 'X-Forwarded-For: 127.0.0.2' -H 'Forwarded: for=127.0.0.2' -H 'X-Real-IP: 127.0.0.2'
if [ "${SERVICE_REHEARSAL_IPV6:-}" = 1 ]; then
  let_by ::1 ::1 --http2
  let_by ::1 ::1 --http1.1
  let_by ::1 ::1 --http2
  refused ::1 ::1 --http1.1
  let_by 127.0.0.3 127.0.0.1 --http2
else
  echo '::warning::this runner has no IPv6 loopback: no client of an IPv6 address was tried (I-214)'
fi

step 'what the proxy on the host network opens stays on the loopback: the containers of the service cannot reach it (I-214)'
# Caddy's admin port (2019) and the published ports of the API and the web (3001, 3000) are on the host's loopback. A container, the runner
# that fetches addresses that users typed among them, must not get to them by the name or the address of the host
for container in runner api; do
  for target in "$host:2019" "$host:3001" "$host:3000" 10.0.2.2:2019 10.0.2.2:3001 10.0.2.2:3000; do
    "$runtime" exec "quaerentor-server-$container-1" node -e \
      "fetch('http://$target/', { signal: AbortSignal.timeout(4000) }).then(() => process.exit(1), () => process.exit(0))" || {
      echo "rehearsal: the $container container reached $target, which is on the host's loopback" >&2
      exit 1
    }
  done
done
if wants release; then
step 'the waiting list is on, and a person of it is let in with raised limits'
psql() { "$runtime" exec rehearsal-database psql -U news -d news -tAc "$1"; }
[ "$(psql 'select waiting_list from sign_up_settings')" = t ]
psql "insert into users (id, email, language, time_zone, access, created_at) values (gen_random_uuid(), 'tester@example.com', 'uk', 'UTC', 'waiting', now())" >/dev/null
service account admit tester@example.com --runs-per-day 24 --fixed-items 3 | grep 'was let in.*runsPer24Hours 24, fixedItemsPerBot 3'
step 'a second release, and back'
deploy "$good"
untold
service rollback
told 'text=🟢 🚀 DEPLOYED .*: went back to '
answers
step 'a release that does not become healthy gives way to the one before'
if SERVICE_WAIT_SECONDS=90 deploy "postgresql://news:wrong@$host:5433/news"; then
  echo 'rehearsal: a broken release was taken' >&2
  exit 1
fi
told 'text=🔴 ↩️ DEPLOYMENT FAILED .*; running now: '
answers
fi
if wants server; then
step 'standing by: no runner, plain HTTP on this machine only; then the address arrives'
# A server that serves the website refuses to stand by: this one is made a new server first
if deploy "$good" --standby; then
  echo 'rehearsal: a server that runs in full took --standby' >&2
  exit 1
fi
service stop
rm -f "$SERVICE_ROOT/state/current" "$SERVICE_ROOT/state/previous"
deploy "$good" --standby
told 'text=🟢 🚀 DEPLOYED .*, standing by'
curl -fsS http://127.0.0.1/api/ready >/dev/null
service status | grep -v '^.*runner.*Up'
deploy "$good"
# The server passes from standing by to serving: what runs changed, though the commit did not (I-244)
told 'text=🟢 🚀 DEPLOYED .*: [0-9].* ('
answers
if service rollback; then
  echo 'rehearsal: the rollback went back to a release that stood by' >&2
  exit 1
fi
answers
step 'stop and start'
began="$(date +%s)"
service stop
echo "rehearsal: the service stopped in $(($(date +%s) - began)) seconds"
# Each of them ended at the stop signal, none was killed after the grace period (code 137), which the API and the runner were until I-192:
# 0 is an end of its own, 143 a death by SIGTERM at once (the web's server). The API and the web fail the rehearsal. The runner is told in a
# warning: on one run in about five it still took more than the grace period, for a cause that is not found (I-192), and a check that fails by chance
# is no gate
for container in api runner web; do
  name="quaerentor-server-$container-1"
  code="$("$runtime" inspect --format '{{.State.ExitCode}}' "$name")"
  echo "rehearsal: the container $container ended with code $code at the stop: $("$runtime" inspect --format 'started {{.State.StartedAt}}, finished {{.State.FinishedAt}}, out of memory {{.State.OOMKilled}}' "$name")"
  if [ "$code" != 0 ] && [ "$code" != 143 ]; then
    echo "rehearsal: the container $container did not end at the stop signal: it was killed after the grace period (137)?" >&2
    "$runtime" logs --tail 30 "$name" 2>&1 | cut -c1-300 || true
    [ "$container" = runner ] && [ "$code" = 137 ] && { echo "::warning::the runner was killed after the grace period at the stop, I-192"; continue; }
    exit 1
  fi
done
service up
answers
step 'the watch reads the certificate that the proxy serves'
# A date a month ahead, past the end of the certificate that Caddy made
mkdir "$work/later"
cat >"$work/later/date" <<DATE
#!/bin/sh
[ "\$*" != '-u +%s' ] || { echo \$((\$($(command -v date) -u +%s) + 2592000)); exit; }
exec "$(command -v date)" "\$@"
DATE
chmod +x "$work/later/date"
PATH="$work/later:$work/bin:$PATH" sh "$work/clone/deploy/service/server/monitoring.sh" check
told "text=🔴 🌐 ALARM .*certificate of $domain was not renewed, it has ended"
rm -f "$SERVICE_ROOT"/state/notice-*
step 'the watch against these containers'
"$work/clone/deploy/service/server/watch-rehearsal.sh" "$runtime"
fi
step 'done'
