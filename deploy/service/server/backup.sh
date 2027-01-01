#!/bin/sh
# The backup of the store of the service (record 0003, docs/operations/service-deployment.md, section 7).
#   backup.sh run                         a dump of the store (Neon's direct connection of the current release), encrypted to the public key
#                                         of the owner (age: the server cannot read it back), into the bucket of the backups; a failure is an alarm
#   backup.sh restore <file> <identity> <database URL>
#                                         opens a downloaded backup with the owner's private key (a file kept off the server) and restores it
#                                         into an EMPTY database; it refuses the store of the current release. Run on the owner's machine or here.
# The settings are the ones of monitoring.sh configure. Tools: the container runtime, age, curl.
set -eu
root="${SERVICE_ROOT:-/opt/quaerentor}"
state="$root/state"
here="$(cd "$(dirname "$0")" && pwd)"
runtime="${SERVICE_RUNTIME:-$(cat "$state/runtime" 2>/dev/null || echo podman)}"
settings="$state/monitoring.env"
# The client of the dump must be as new as the server's version (Neon: 17); the client of S3 for Oracle's compatible interface. Both get a secret
# (the store's URL, the bucket's key), so they are pinned by digest, as the images of compose.server.yaml are (postgres:17-alpine, aws-cli 2.22.35)
postgres_image="${BACKUP_POSTGRES_IMAGE:-docker.io/library/postgres@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325}"
s3_image="${BACKUP_S3_IMAGE:-docker.io/amazon/aws-cli@sha256:6977c83ae3dc99f28fcf8276b9ea5eec33833cd5be40574b34112e98113ec7a2}"
# Podman's default log driver (journald on Ubuntu) would copy what a container prints into the journal: the dump goes to standard output
log="--log-driver=none"
umask 077

fail() {
  echo "backup: $*" >&2
  exit 1
}

setting() {
  sed -n "s/^$1=//p" "$settings" 2>/dev/null | head -n 1
}

# The store's direct connection string of the current release (its file holds KEY='value')
store_url() {
  current="$(cat "$state/current" 2>/dev/null)" || return 1
  sed -n "s/^DIRECT_DATABASE_URL='\(.*\)'$/\1/p" "$root/releases/$current/api.env" | head -n 1
}

# The name of the host of a connection string
host_of() {
  printf '%s' "$1" | sed -e 's|^[a-z]*://||' -e 's|^[^@]*@||' -e 's|[:/?].*||'
}

run() {
  for name in BACKUP_ENDPOINT BACKUP_REGION BACKUP_BUCKET BACKUP_ACCESS_KEY_ID BACKUP_SECRET_ACCESS_KEY BACKUP_AGE_RECIPIENT; do
    [ -n "$(setting "$name")" ] || fail "$name is not set (monitoring.sh configure)"
  done
  url="$(store_url)" && [ -n "$url" ] || fail "no release with a store is deployed"
  work="$(mktemp -d "$state/backup.XXXXXX")"
  # Whatever fails, the dump is not left on the disk and the alarm chat is told (the script says why)
  trap 'rm -rf "$work"' EXIT
  # A signal ends the script without its EXIT trap in some shells: the dump must not stay on the disk
  trap 'exit 1' HUP INT TERM
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  key="quaerentor-$stamp.dump.age"
  if ! backup "$url" "$work" "$key"; then
    sh "$here/monitoring.sh" alarm backup_failed "🟡 BACKUP FAILED $(hostname): the dump of $stamp was not stored; see: journalctl --user -u quaerentor-backup" ||
      echo "backup: and the alarm could not be sent" >&2
    exit 1
  fi
  date -u +%s >"$state/backup-last"
  echo "backup: stored $key ($(wc -c <"$work/dump.age") bytes)"
}

backup() {
  PGURL="$1"
  export PGURL
  # The dump goes to a file: a pipe of sh would hide the failure of its first command
  "$runtime" run --rm $log -e PGURL "$postgres_image" sh -c 'pg_dump --format=custom --no-owner --no-acl "$PGURL"' >"$2/dump" || return 1
  # pg_dump's custom format begins with PGDMP; a short or other file is no dump
  [ "$(head -c 5 "$2/dump")" = PGDMP ] || return 1
  age --recipient "$(setting BACKUP_AGE_RECIPIENT)" --output "$2/dump.age" "$2/dump" || return 1
  rm -f "$2/dump"
  AWS_ACCESS_KEY_ID="$(setting BACKUP_ACCESS_KEY_ID)"
  AWS_SECRET_ACCESS_KEY="$(setting BACKUP_SECRET_ACCESS_KEY)"
  AWS_DEFAULT_REGION="$(setting BACKUP_REGION)"
  export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION
  # Oracle's interface refuses the checksums that new clients add by default
  "$runtime" run --rm -i $log -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION \
    -e AWS_REQUEST_CHECKSUM_CALCULATION=when_required -e AWS_RESPONSE_CHECKSUM_VALIDATION=when_required \
    "$s3_image" s3 cp --endpoint-url "$(setting BACKUP_ENDPOINT)" --only-show-errors - "s3://$(setting BACKUP_BUCKET)/$3" <"$2/dump.age" || return 1
}

restore() {
  file="${1:?usage: backup.sh restore <file> <identity> <database URL>}"
  identity="${2:?usage: backup.sh restore <file> <identity> <database URL>}"
  target="${3:?usage: backup.sh restore <file> <identity> <database URL>}"
  [ -f "$file" ] && [ -f "$identity" ] || fail "the backup or the identity file is missing"
  live="$(store_url 2>/dev/null || true)"
  if [ -n "$live" ] && [ "$(host_of "$live")" = "$(host_of "$target")" ]; then
    fail "the target is on the host of the store that runs; restore into a scratch database, or by hand after the decision of the owner"
  fi
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  # A signal ends the script without its EXIT trap in some shells: the dump must not stay on the disk
  trap 'exit 1' HUP INT TERM
  age --decrypt --identity "$identity" --output "$work/dump" "$file" || fail "the backup could not be opened with this identity"
  PGURL="$target"
  export PGURL
  # --exit-on-error: a restore that goes wrong is not told as done
  "$runtime" run --rm -i $log -e PGURL "$postgres_image" sh -c 'pg_restore --no-owner --no-acl --exit-on-error --dbname "$PGURL"' <"$work/dump" ||
    fail "the restore failed"
  echo "backup: restored $file"
}

command="${1:-}"
[ $# -eq 0 ] || shift
case "$command" in
  run) run ;;
  restore) restore "$@" ;;
  *) fail "usage: backup.sh run | restore <file> <identity> <database URL>" ;;
esac
