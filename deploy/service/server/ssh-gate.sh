#!/bin/sh
# The forced command of the deployment's key on a server of the service: whatever a client asks, sshd runs this, which admits only
#   service.sh deploy <commit> [--standby]   (a full commit; the values come on standard input)
#   service.sh rollback | status
# In ~/.ssh/authorized_keys: restrict,command="/home/ubuntu/quaerentor/deploy/service/server/ssh-gate.sh" ssh-ed25519 AAAA… (prepare.sh adds it)
set -eu
clone="${SERVICE_CLONE:-$HOME/quaerentor}"

refuse() {
  echo "refused: this key runs only 'service.sh deploy <commit> [--standby]', 'service.sh rollback' and 'service.sh status'" >&2
  exit 1
}

# The words of the command, split on blanks and never expanded as file names
set -f
# shellcheck disable=SC2086
set -- ${SSH_ORIGINAL_COMMAND:-}
[ "${1:-}" = service.sh ] || refuse
shift
case "${1:-}" in
  rollback | status)
    [ $# -eq 1 ] || refuse
    ;;
  deploy)
    [ $# -eq 2 ] || { [ $# -eq 3 ] && [ "$3" = --standby ]; } || refuse
    case "$2" in *[!0-9a-f]*) refuse ;; esac
    [ "${#2}" -eq 40 ] || refuse
    ;;
  *) refuse ;;
esac
exec sh "$clone/deploy/service/server/service.sh" "$@"
