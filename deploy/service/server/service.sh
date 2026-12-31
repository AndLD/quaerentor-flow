#!/bin/sh
# The service on a server (docs/operations/service-deployment.md). The workflow Deploy asks for deploy and rollback through ssh-gate.sh; the
# owner runs the rest over SSH.
#   service.sh deploy <commit> [--standby]   checks out the commit, pulls its images by digest and starts them as a new release. Standard input:
#                                            the registry user, a registry token, then KEY=value lines (deploy/service/env.mjs and the images).
#                                            When they do not become healthy, the release before is started again and this fails.
#                                            --standby is for a server that has not the website's address yet: no runner, so nothing is
#                                            published twice, and the proxy on this machine only, in plain HTTP.
#   service.sh rollback                      the release before the current one again (the database's migrations are not undone)
#   service.sh up | stop | status            starts the current release (a boot does), stops it (the watch stays quiet until up), shows it
#   service.sh logs [service]                the last lines
#   service.sh account <command …>           the operator's commands in the API's container (start-waiting-list, admit, first-super-admin, landing-sample <run id>,
#                                            service-key add|list|put-back|remove; a key is added from standard input)
#   service.sh rotate-secrets run | check [old key id]
#                                            the runner's job that moves every stored secret to the key pair of its public key, in batches
#                                            that a stop leaves safe to start again, and the check that no record names an older key pair,
#                                            so that its private key can be retired (docs/operations/service-deployment.md, "Rotating the key
#                                            pair of the secrets"): run it after the second of two deployments, the first adding the new
#                                            private key to SECRETS_PRIVATE_KEYS, the second setting SECRETS_PUBLIC_KEY to the new pair's
# A release is a folder of $SERVICE_ROOT (/opt/quaerentor) with its compose file, Caddyfiles and environment files; the current one and the
# one before are kept. One change at a time (a lock).
# The alarm chat (monitoring.sh configure) is told of a release when what runs changes (another commit or other images, other services such as a
# server passing from standing by to serving, or a service that was stopped), of a rollback by hand, and of a release that was not taken; a
# deployment of what already runs, which only brings settings, is written into its output and not into the chat (I-244). A message that
# cannot be sent fails nothing. The script that runs a deployment is the one of the release before it, so a change of these messages
# is first told by the deployment after the one that brings it.
set -eu
root="${SERVICE_ROOT:-/opt/quaerentor}"
clone="$(cd "$(dirname "$0")/../../.." && pwd)"
releases="$root/releases"
state="$root/state"
runtime="${SERVICE_RUNTIME:-$(cat "$state/runtime" 2>/dev/null || echo podman)}"
wait_seconds="${SERVICE_WAIT_SECONDS:-300}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export PODMAN_COMPOSE_PROVIDER="${PODMAN_COMPOSE_PROVIDER:-/usr/libexec/docker/cli-plugins/docker-compose}"
export PODMAN_COMPOSE_WARNING_LOGS=false
umask 077

fail() {
  echo "service: $*" >&2
  exit 1
}

case "${1:-}" in
  deploy | rollback | up | stop)
    # A job that is cancelled or runs out of time closes the pipes: the release in the making is finished all the same
    trap '' HUP PIPE
    if [ "${SERVICE_LOCKED:-}" != 1 ]; then
      mkdir -p "$state"
      export SERVICE_LOCKED=1
      exec flock -o "$state/lock" sh "$0" "$@"
    fi
    ;;
esac

# Docker Compose on the release's folder, under either runtime
# (sh has no local variables: a function here never assigns a name its caller uses)
compose() {
  composed="$1"
  shift
  "$runtime" compose -f "$composed/compose.yaml" --env-file "$composed/stack.env" "$@"
}

# The folder of the release that a pointer (current or previous) names; fails when there is none
release_of() {
  id="$(cat "$state/$1" 2>/dev/null)" || return 1
  [ -d "$releases/$id" ] && echo "$releases/$id"
}

# The waiting list of the release in the folder $1. Tried again after a pause: one failed connection to the store must not take a
# release back, and the command changes nothing when the switches are set
start_waiting_list() {
  tried=1
  until compose "$1" exec -T api node apps/api/dist/operator.js start-waiting-list; do
    [ "$tried" -lt 3 ] || return 1
    tried=$((tried + 1))
    echo "service: the waiting list was not started; try $tried of 3" >&2
    sleep "${SERVICE_RETRY_SECONDS:-10}"
  done
}

# Starts a release and waits until it is healthy: the queue and the API first, so that a new store starts with the waiting list before the
# proxy lets anybody sign up
start() {
  started="$1"
  wanted="$(cat "$started/services")"
  compose "$started" up -d --wait --wait-timeout "$wait_seconds" redis api || return 1
  start_waiting_list "$started" || return 1
  case " $wanted " in
    *" runner "*) ;;
    *) compose "$started" stop runner || return 1 ;;
  esac
  # shellcheck disable=SC2086
  compose "$started" up -d --wait --wait-timeout "$wait_seconds" $wanted
}

image_prefix() {
  if [ -n "${SERVICE_IMAGE_PREFIX:-}" ]; then
    echo "$SERVICE_IMAGE_PREFIX"
    return 0
  fi
  url="$(git -C "$clone" remote get-url origin)"
  repository="${url#*github.com[:/]}"
  echo "ghcr.io/${repository%%/*}" | tr '[:upper:]' '[:lower:]'
}

# The value of a name among the KEY=value lines received; empty when it is not there
value_of() {
  sed -n "s/^$1=//p" "$incoming" | head -n 1
}

# KEY='value' lines for a release's environment file: the names that the service's example file lists and the input holds, taken literally
environment_of() {
  sed -n 's/^\([A-Z_][A-Z0-9_]*\)=.*/\1/p' "$1" | while read -r name; do
    value="$(value_of "$name")"
    [ -z "$value" ] || printf "%s='%s'\n" "$name" "$value"
  done
}

redis_password() {
  [ -s "$state/redis-password" ] || od -An -N24 -tx1 /dev/urandom | tr -d ' \n' >"$state/redis-password"
  cat "$state/redis-password"
}

# The version and the short commit of the release in the folder $1
release_name() {
  # Never fails: a name is asked for on the way back to the release before
  named="$(cat "$1/commit" 2>/dev/null || true)"
  version="$(git -C "$clone" show "$named:package.json" 2>/dev/null | sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' | head -n 1)"
  echo "${version:-unknown version} ($(printf %.12s "$named"))"
}

# Never fails, and keeps what the sending prints to itself: the log of a deployment is public
#   notify <kind> <text>: the kind is one of the list of the alarm chat (monitoring.sh), which an admin may have switched off
notify() {
  sh "$clone/deploy/service/server/monitoring.sh" alarm "$1" "$2" >/dev/null 2>&1 || echo 'service: the alarm chat was not told' >&2 || true
}

# Whether the release in the folder $2 runs something other than the one in the folder $1: another commit, other services, other images.
# A pointer or a file that is missing counts as a change, so that an unknown state is told.
runs_the_same() {
  [ -n "$1" ] && [ -n "$2" ] || return 1
  for file in commit services stack.env; do
    [ -f "$1/$file" ] && [ -f "$2/$file" ] || return 1
  done
  [ "$(cat "$1/commit")" = "$(cat "$2/commit")" ] || return 1
  [ "$(cat "$1/services")" = "$(cat "$2/services")" ] || return 1
  [ "$(grep '_IMAGE=' "$1/stack.env" | sort)" = "$(grep '_IMAGE=' "$2/stack.env" | sort)" ]
}

# A release that was not taken: $1 says what happened, $2 what runs now
not_taken() {
  notify deployment_failed "🔴 ↩️ DEPLOYMENT FAILED $(hostname): $1; $2"
}

prune() {
  current="$(cat "$state/current")"
  previous="$(cat "$state/previous" 2>/dev/null || true)"
  kept=''
  for old in "$releases"/*; do
    name="$(basename "$old")"
    if [ "$name" = "$current" ] || [ "$name" = "$previous" ]; then
      for image in $(sed -n "s/^[A-Z]*_IMAGE='\(.*\)'$/\1/p" "$old/stack.env"); do
        kept="$kept $("$runtime" image inspect --format '{{.Id}}' "$image" 2>/dev/null || true)"
      done
    else
      rm -rf "$old"
    fi
  done
  prefix="$(image_prefix)"
  for service in api runner web; do
    for id in $("$runtime" images --no-trunc --quiet "$prefix/quaerentor-$service" | sort -u); do
      case "$kept " in
        *"${id#sha256:}"*) ;;
        *) "$runtime" rmi "$id" >/dev/null 2>&1 || true ;;
      esac
    done
  done
}

deploy() {
  commit="${1:-}"
  standby="${2:-}"
  case "$commit" in *[!0-9a-f]* | '') fail "deploy needs a full commit" ;; esac
  [ "${#commit}" -eq 40 ] || fail "deploy needs a full commit"
  [ -z "$standby" ] || [ "$standby" = --standby ] || fail "unknown option $standby"
  mkdir -p "$releases" "$state"
  incoming="$state/incoming"
  auth="$(mktemp -d)"
  trap 'rm -rf "$incoming" "$auth"' EXIT
  IFS= read -r registry_user || fail "standard input lacks the registry user"
  IFS= read -r registry_token || fail "standard input lacks the registry token"
  cat >"$incoming"
  # KEY=value lines only, and no quote, which would end a value of the environment files; the line numbers only are told, never a value
  bad="$(grep -nvE "^[A-Z_][A-Z0-9_]*=[^']*$" "$incoming" | cut -d: -f1 | tr '\n' ' ' || true)"
  [ -s "$incoming" ] && [ -z "$bad" ] || fail "the values on standard input are empty or have lines that are not KEY=value: ${bad:-none}"

  # Only a commit that main or a release branch holds: the key of the deployment cannot make this server run a branch of somebody's
  # (SERVICE_ANY_COMMIT is for the rehearsal, which deploys the commit of a pull request; the forced command passes no variable)
  git -C "$clone" fetch --quiet origin
  if [ "${SERVICE_ANY_COMMIT:-}" != 1 ]; then
    held=''
    for ref in refs/remotes/origin/main $(git -C "$clone" for-each-ref --format='%(refname)' refs/remotes/origin/release/); do
      if git -C "$clone" merge-base --is-ancestor "$commit" "$ref" 2>/dev/null; then held=1; break; fi
    done
    [ -n "$held" ] || fail "the commit is on neither main nor a release branch"
  fi
  git -C "$clone" cat-file -e "$commit^{commit}" 2>/dev/null || fail "the commit is not in the repository"
  git -C "$clone" checkout --quiet --detach "$commit"

  id="$(date -u +%Y%m%dT%H%M%S)-$(printf %.12s "$commit")"
  folder="$releases/$id"
  mkdir "$folder"
  source="$clone/deploy/service"
  cp "$source/compose.server.yaml" "$folder/compose.yaml"
  cp "$source/Caddyfile" "$source/Caddyfile.server" "$source/Caddyfile.trial" "$source/routes.caddy" "$source/sites.caddy" "$folder/"
  # Readable inside the containers, whose users are not this one
  chmod 644 "$folder"/Caddyfile* "$folder"/*.caddy
  for service in api runner web; do
    environment_of "$clone/apps/$service/.env.example" >"$folder/$service.env"
  done

  site="$(value_of SITE_DOMAIN)"
  services='caddy web api redis runner'
  caddyfile=Caddyfile.server
  # The addresses that the proxy listens on, which it does on the host's network (I-214): empty is every address, IPv4 and IPv6
  bind=''
  # The rehearsal alone keeps the ports 80 and 443 to this machine's own address: a program of a CI runner may listen on 127.0.0.2:443, and
  # then the proxy cannot take 0.0.0.0:443 (I-104), and its second visitor has an address of its own, which is IPv6's when the runner has
  # that (I-214). Like SERVICE_ANY_COMMIT, no variable reaches the forced command of a server
  if [ "${SERVICE_REHEARSAL_LOOPBACK:-}" = 1 ]; then
    bind=127.0.0.1
    [ "${SERVICE_REHEARSAL_IPV6:-}" != 1 ] || bind='127.0.0.1 [::1]'
  fi
  [ "$(value_of CERTIFICATE_TRIAL)" != on ] || caddyfile=Caddyfile.trial
  if [ "$standby" = --standby ]; then
    services='caddy web api redis'
    caddyfile=Caddyfile
    bind=127.0.0.1
  elif [ -z "$site" ]; then
    fail "SITE_DOMAIN is missing"
  fi
  echo "$services" >"$folder/services"
  echo "$commit" >"$folder/commit"
  prefix="$(image_prefix)"
  {
    printf "SITE_DOMAIN='%s'\nCADDYFILE='%s'\nCADDY_BIND='%s'\n" "$site" "$caddyfile" "$bind"
    printf "REDIS_PASSWORD='%s'\n" "$(redis_password)"
    for service in api runner web; do
      name="$(echo "$service" | tr '[:lower:]' '[:upper:]')_IMAGE"
      image="$(value_of "$name")"
      # Only the images of this repository's owner, each by its digest
      echo "$image" | grep -qxE "$prefix/quaerentor-$service@sha256:[0-9a-f]{64}" || fail "$name is not $prefix/quaerentor-$service@sha256:…"
      printf "%s='%s'\n" "$name" "$image"
    done
  } >"$folder/stack.env"

  printf '%s\n' "$registry_token" | "$runtime" $([ "$runtime" = docker ] && echo "--config $auth") login $([ "$runtime" = podman ] && echo "--authfile $auth/auth.json") \
    --username "$registry_user" --password-stdin "${prefix%%/*}" >/dev/null
  for image in $(sed -n "s/^[A-Z]*_IMAGE='\(.*\)'$/\1/p" "$folder/stack.env"); do
    if [ "$runtime" = podman ]; then
      podman pull --quiet --authfile "$auth/auth.json" "$image" >/dev/null || fail "could not pull $image"
    else
      docker --config "$auth" pull --quiet "$image" >/dev/null || fail "could not pull $image"
    fi
  done

  current="$(release_of current)" || current=''
  # A server that serves the website is never put on standby: that would take its proxy off the internet
  if [ -n "$current" ] && [ "$standby" = --standby ] && grep -q runner "$current/services"; then
    fail "this server runs the service in full (the runner); --standby is for the next server only"
  fi
  # The store is migrated by a one-off container of the new release before anything running is touched: a migration that fails leaves the
  # release that runs as it is (the API migrates again at its start, which then finds nothing to do)
  if ! compose "$folder" run --rm --no-deps -T api node --input-type=module -e \
    "const { migrateDatabase } = await import('@quaerentor/modules/database'); await migrateDatabase(process.env.DIRECT_DATABASE_URL)" \
    >"$state/failed-deployment.log" 2>&1; then
    tail -n 30 "$state/failed-deployment.log" >&2 || true
    running='no release runs'
    [ -z "$current" ] || [ -e "$state/stopped" ] || running="running now: $(release_name "$current")"
    not_taken "the migration of the store failed for $(release_name "$folder")" "$running"
    fail "the migration of the store failed; nothing was replaced; its log: $state/failed-deployment.log"
  fi
  # A server that stood by has in its queue only schedules that nothing ran; the API's start makes them again (bots, reconcile)
  if [ -n "$current" ] && [ "$standby" != --standby ] && ! grep -q runner "$current/services"; then
    compose "$current" down
    "$runtime" volume rm quaerentor-server_redis-data >/dev/null 2>&1 || true
  fi
  if ! start "$folder"; then
    compose "$folder" logs --no-color --tail 100 >"$state/failed-deployment.log" 2>&1 || true
    unhealthy="$(release_name "$folder") did not become healthy"
    if [ -z "$current" ]; then
      not_taken "$unhealthy" 'no release runs'
      fail "the release did not become healthy, and there is none before it; its log: $state/failed-deployment.log"
    fi
    git -C "$clone" checkout --quiet --detach "$(cat "$current/commit")"
    start "$current" || {
      not_taken "$unhealthy" 'no release runs: the one before did not come back'
      fail "the release did not become healthy, AND the one before did not come back; see $state/failed-deployment.log"
    }
    not_taken "$unhealthy" "running now: $(release_name "$current")"
    fail "the release did not become healthy: the one before ($(cat "$current/commit")) is back; its log: $state/failed-deployment.log"
  fi
  # What runs has changed unless the release before, which was running, has the same commit, services and images (I-244)
  same=''
  if [ -n "$current" ] && [ ! -e "$state/stopped" ] && runs_the_same "$current" "$folder"; then same=1; fi
  [ -z "$current" ] || basename "$current" >"$state/previous"
  echo "$id" >"$state/current"
  rm -f "$state/stopped"
  aside=''
  [ "$standby" != --standby ] || aside=', standing by'
  if [ -n "$same" ]; then
    echo "service: the alarm chat was not told: $(release_name "$folder") already ran, with the same services and images; only the settings are new"
  else
    notify deployed "🟢 🚀 DEPLOYED $(hostname): $(release_name "$folder")$aside"
  fi
  prune
  echo "deployed $commit"
  compose "$folder" ps
}

rollback() {
  current="$(release_of current)" || fail "nothing is deployed"
  previous="$(release_of previous)" || fail "there is no release before the current one"
  if grep -q runner "$current/services" && ! grep -q runner "$previous/services"; then
    fail "the release before stood by (no runner, no public proxy): going back to it would take the website off the internet"
  fi
  git -C "$clone" checkout --quiet --detach "$(cat "$previous/commit")"
  if ! start "$previous"; then
    compose "$previous" logs --no-color --tail 100 >"$state/failed-deployment.log" 2>&1 || true
    git -C "$clone" checkout --quiet --detach "$(cat "$current/commit")"
    unhealthy="going back to $(release_name "$previous"): it did not become healthy"
    start "$current" || {
      not_taken "$unhealthy" 'no release runs: the current one did not come back'
      fail "the release before did not become healthy, AND the current one did not come back; see: service.sh logs"
    }
    not_taken "$unhealthy" "running now: $(release_name "$current")"
    fail "the release before did not become healthy: the current one is back; its log: $state/failed-deployment.log"
  fi
  basename "$previous" >"$state/current"
  basename "$current" >"$state/previous"
  notify deployment_taken_back "🟢 🚀 DEPLOYED $(hostname): went back to $(release_name "$previous")"
  echo "rolled back to $(cat "$previous/commit")"
  compose "$previous" ps
}

command="${1:-}"
[ $# -eq 0 ] || shift
case "$command" in
  deploy) deploy "$@" ;;
  rollback) rollback ;;
  up | stop | status | logs | account | rotate-secrets)
    folder="$(release_of current)" || {
      # A check that says nothing must not read as clear
      [ "$command" != rotate-secrets ] || fail "nothing is deployed"
      echo "nothing is deployed"
      exit 0
    }
    case "$command" in
      up)
        start "$folder"
        rm -f "$state/stopped"
        ;;
      stop)
        # The mark keeps the watch (monitoring.sh) quiet while the owner stopped the service on purpose
        touch "$state/stopped"
        compose "$folder" stop
        ;;
      status)
        echo "commit $(cat "$folder/commit"), services: $(cat "$folder/services")"
        compose "$folder" ps
        ;;
      logs) compose "$folder" logs --tail 100 "$@" ;;
      account) compose "$folder" exec -T api node apps/api/dist/operator.js "$@" ;;
      rotate-secrets)
        # Only the runner holds the private keys; a server that stands by has none
        grep -q runner "$folder/services" || fail "this server stands by: it has no runner, which holds the private keys"
        compose "$folder" exec -T runner node apps/runner/dist/rotate-secrets.js "$@"
        ;;
    esac
    ;;
  *) fail "usage: service.sh deploy <commit> [--standby] | rollback | up | stop | status | logs [service] | account <command> | rotate-secrets run | check [old key id]" ;;
esac
