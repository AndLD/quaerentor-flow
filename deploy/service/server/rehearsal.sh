#!/bin/bash
# A rehearsal of the deployment on this machine (CI runs it under Podman): the images are built, pushed to a registry that lives for the run,
# and service.sh deploys them as it would on a server, with the domain rehearsal.localhost (Caddy's own certificates) and a database in a
# container. It deploys, admits a person, deploys again, rolls back, sees a broken release give way to the one before, and stands by.
#   deploy/service/server/rehearsal.sh docker|podman      (from the repository root; needs the ports 80, 443, 5055 and 5433 free)
# It removes what it made: containers, the volumes of the project quaerentor-server and its folder.
set -euo pipefail
runtime="${1:?usage: rehearsal.sh docker|podman}"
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
export SERVICE_ROOT="$work/root" SERVICE_RUNTIME="$runtime" SERVICE_IMAGE_PREFIX="$registry/rehearsal" SERVICE_WAIT_SECONDS=180 SERVICE_ANY_COMMIT=1

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    "$runtime" logs --tail 30 quaerentor-server-caddy-1 2>&1 | cut -c1-300 || true
    echo "rehearsal: the current release is $(cat "$SERVICE_ROOT/state/current" 2>/dev/null)"
    grep -H -e CADDYFILE -e HTTPS_BIND "$SERVICE_ROOT"/releases/*/stack.env || true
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
}
good="postgresql://news:rehearsal@$host:5433/news"

git clone --quiet . "$work/clone"
commit="$(git rev-parse HEAD)"
service() { sh "$work/clone/deploy/service/server/service.sh" "$@"; }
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
step 'the waiting list is on, and a person of it is let in with raised limits'
psql() { "$runtime" exec rehearsal-database psql -U news -d news -tAc "$1"; }
[ "$(psql 'select waiting_list from sign_up_settings')" = t ]
psql "insert into users (id, email, language, time_zone, access, created_at) values (gen_random_uuid(), 'tester@example.com', 'uk', 'UTC', 'waiting', now())" >/dev/null
service account admit tester@example.com --runs-per-day 24 --fixed-items 3 | grep 'was let in.*runsPer24Hours 24, fixedItemsPerBot 3'
step 'a second release, and back'
deploy "$good"
service rollback
answers
step 'a release that does not become healthy gives way to the one before'
if SERVICE_WAIT_SECONDS=90 deploy "postgresql://news:wrong@$host:5433/news"; then
  echo 'rehearsal: a broken release was taken' >&2
  exit 1
fi
answers
step 'standing by: no runner, plain HTTP on this machine only; then the address arrives'
# A server that serves the website refuses to stand by: this one is made a new server first
if deploy "$good" --standby; then
  echo 'rehearsal: a server that runs in full took --standby' >&2
  exit 1
fi
service stop
rm -f "$SERVICE_ROOT/state/current" "$SERVICE_ROOT/state/previous"
deploy "$good" --standby
curl -fsS http://127.0.0.1/api/ready >/dev/null
service status | grep -v '^.*runner.*Up'
deploy "$good"
answers
if service rollback; then
  echo 'rehearsal: the rollback went back to a release that stood by' >&2
  exit 1
fi
answers
step 'stop and start'
service stop
service up
answers
step 'the watch against these containers'
"$work/clone/deploy/service/server/watch-rehearsal.sh" "$runtime"
step 'done'
