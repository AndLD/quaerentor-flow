#!/bin/sh
# Deploys a version on the VM (guide: docs/operations/deployment.md, section 7). Two ways:
#   deploy/update.sh [--runtime podman|docker] [tag]
#       by hand, the fallback: fetches the sources, builds the image on the VM and restarts the container (no tag: the tip of the branch main);
#       a branch is fast-forwarded to origin's (the run fails when it cannot be), a tag or a commit is built as it is
#   deploy/update.sh [--runtime podman|docker] --pull [commit]
#       the workflow Deploy, through deploy/ssh-gate.sh: checks out the commit (none or a branch: origin's tip of it), pulls its image from the GitHub
#       container registry, writes the environment file and restarts the container; when the process does not log its start within
#       NEWS_BOT_HEALTH_SECONDS (default 120), it puts the previous image, environment file and sources back and fails.
#       Standard input: the registry user on line 1, a registry token on line 2, then the environment file; no value is printed.
# The runtime: --runtime, else the variable NEWS_BOT_RUNTIME, else the one deploy/prepare-vm.sh recorded in ~/.config/news-bot/runtime, else podman.
# Both ways bring the owner-edited files of /opt/news-bot/config up to the version (update_config): a missing file is copied, an unedited copy of
# an earlier version is replaced, and a file the owner edited is kept with a warning.
# A held process (deploy/hold.sh stop put /opt/news-bot/hold) is updated but not started: deploy/hold.sh start starts the new version.
# It waits while deploy/hold.sh stops or starts the process, and they wait for it (the lock ~/.config/news-bot/lock).
set -eu
# One change of the VM at a time: a deployment waits for the lock that deploy/hold.sh stop and start take too, and holds it until it ends.
# flock -o keeps the lock in flock itself, so no process this script starts (Podman's included) can hold it after the script ends.
lock="$HOME/.config/news-bot/lock"
if [ "${NEWS_BOT_LOCKED:-}" != 1 ]; then
  mkdir -p "$(dirname "$lock")"
  flock -n "$lock" true || echo "waiting for $lock: a deployment, a stop or a start runs"
  export NEWS_BOT_LOCKED=1
  exec flock -o "$lock" sh "$0" "$@"
fi
hold="${NEWS_BOT_HOLD:-/opt/news-bot/hold}"
env_file="${NEWS_BOT_ENV_FILE:-/opt/news-bot/news-bot.env}"
config_dir="${NEWS_BOT_CONFIG_DIR:-/opt/news-bot/config}"
health_seconds="${NEWS_BOT_HEALTH_SECONDS:-120}"
health_interval="${NEWS_BOT_HEALTH_INTERVAL:-5}"
runtime="${NEWS_BOT_RUNTIME:-$(cat "$HOME/.config/news-bot/runtime" 2>/dev/null || echo podman)}"
pull=false
while [ $# -gt 0 ]; do
  case "$1" in
    --runtime)
      runtime="${2:?usage: deploy/update.sh [--runtime podman|docker] [--pull] [tag]}"
      shift 2
      ;;
    --pull)
      pull=true
      shift
      ;;
    *) break ;;
  esac
done
case "$runtime" in
  podman | docker) ;;
  *) echo "unknown runtime '$runtime': podman or docker" >&2 && exit 2 ;;
esac
# A command over SSH may lack the variable that finds the user's systemd; lingering keeps that systemd running
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
cd "$(dirname "$0")/.."
compose=deploy/compose.yaml

# The unit of the version checked out (deploy/news-bot.container), which names the image news-bot:local
install_unit() {
  [ "$runtime" = podman ] || return 0
  mkdir -p "$HOME/.config/containers/systemd"
  cp deploy/news-bot.container "$HOME/.config/containers/systemd/"
  systemctl --user daemon-reload
}

restart() {
  if [ "$runtime" = podman ]; then
    systemctl --user restart news-bot
  else
    docker compose -f "$compose" up -d --no-build --force-recreate
  fi
}

print_state() {
  if [ "$runtime" = podman ]; then
    podman ps --all --filter name=news-bot
  else
    docker compose -f "$compose" ps
  fi
}

# The owner-edited files of the version checked out, brought into the folder the container mounts (I-10). A file is copied when it is missing,
# left alone when it equals the version's, replaced when it is an unedited copy of an earlier version (its Git hash is one of the file's past
# versions in the history of the commit checked out), and kept with a warning when the owner edited it. A replaced file is kept as
# <file>.previous, and its name goes to replaced_config, so that roll_back puts it back.
replaced_config=''
update_config() {
  if [ ! -d "$config_dir" ]; then
    echo "config: no folder $config_dir, so no owner-edited file is updated (deploy/prepare-vm.sh creates it)"
    return 0
  fi
  changed=false
  for source in packages/bot/config/*.json; do
    [ -f "$source" ] || continue
    name="$(basename "$source")"
    target="$config_dir/$name"
    if [ ! -e "$target" ]; then
      cp "$source" "$target"
      changed=true
      echo "config: copied $name, new in this version"
    elif cmp -s "$source" "$target"; then
      continue
    elif git log --format= --raw --no-abbrev HEAD -- "$source" | awk '{ print $4 }' | grep -qx "$(git hash-object "$target")"; then
      cp -p "$target" "$target.previous"
      cp "$source" "$target"
      replaced_config="$replaced_config $name"
      changed=true
      echo "config: replaced $name, an unedited copy of an earlier version (the old one is $name.previous)"
    else
      echo "warning: config: kept $name, which was edited on the VM; this version's differs, compare it with $source of the clone" >&2
    fi
  done
  [ "$changed" = true ] || echo "config: nothing to replace"
}

# The owner-edited files that update_config replaced, back as they were
restore_config() {
  for name in $replaced_config; do
    mv "$config_dir/$name.previous" "$config_dir/$name"
  done
}

# --- by hand: build the version on the VM ---------------------------------------------------------------------------------------------
# True when the ref names a branch of origin (as fetched); a tag or a commit does not
remote_branch() {
  git show-ref --verify --quiet "refs/remotes/origin/$1"
}

build_version() {
  ref="${1:-main}"
  git fetch --tags origin
  git checkout "$ref"
  # A branch is brought to origin's commit, or the run fails (a local branch that has diverged); a tag or a commit stays as it is
  if remote_branch "$ref"; then
    git merge --ff-only "origin/$ref"
  fi
  update_config
  if [ "$runtime" = podman ]; then
    # The unit of the version deployed, then the image it names, then the service restarted on the new image
    install_unit
    podman build -t news-bot:local .
    if [ -e "$hold" ]; then
      echo "news-bot is held ($hold): the new version is built but not started; deploy/hold.sh start starts it"
    else
      systemctl --user restart news-bot
    fi
    podman image prune -f
  else
    if [ -e "$hold" ]; then
      docker compose -f "$compose" build
      echo "news-bot is held ($hold): the new version is built but not started; deploy/hold.sh start starts it"
    else
      docker compose -f "$compose" up -d --build
    fi
    docker image prune -f
  fi
  print_state
}

# --- the workflow Deploy: pull the version's image from the registry ------------------------------------------------------------------

# The bot's image of the owner of the repository the clone comes from: ghcr.io/<owner>/news-bot in lower case (the workflow pushes it there).
# Only the owner is read from the remote, so a renamed repository, whose clone still names the old address, pulls the same image (I-40).
image_name() {
  if [ -n "${NEWS_BOT_IMAGE:-}" ]; then
    echo "$NEWS_BOT_IMAGE"
    return 0
  fi
  url="$(git remote get-url origin)"
  repository="${url#*github.com[:/]}"
  echo "ghcr.io/${repository%%/*}/news-bot" | tr '[:upper:]' '[:lower:]'
}

# Lines 1 and 2 of standard input (the registry user and token) into variables, the rest into the new environment file
read_input() {
  registry_user=''
  registry_token=''
  IFS= read -r registry_user || true
  IFS= read -r registry_token || true
  if [ -z "$registry_user" ] || [ -z "$registry_token" ]; then
    echo "standard input lacks the registry user and token (lines 1 and 2)" >&2
    return 1
  fi
  (umask 077 && cat >"$env_file.new")
  # One KEY=value per line and at least one: a wrong input is refused before anything changes (the line numbers only, never a value)
  bad="$(grep -nvE '^[A-Z_][A-Z0-9_]*=' "$env_file.new" | cut -d: -f1 | tr '\n' ' ' || true)"
  if [ ! -s "$env_file.new" ] || [ -n "$bad" ]; then
    echo "the environment file on standard input is empty or has lines that are not KEY=value: ${bad:-none}" >&2
    return 1
  fi
}

# Pulls an image with the token, which reaches the runtime on standard input and stays in a file of this run only
pull_image() {
  auth="$(mktemp -d)"
  if [ "$runtime" = podman ]; then
    printf '%s\n' "$registry_token" | podman login --authfile "$auth/auth.json" --username "$registry_user" --password-stdin ghcr.io >/dev/null
    status=0
    podman pull --quiet --authfile "$auth/auth.json" "$1" >/dev/null || status=$?
  else
    printf '%s\n' "$registry_token" | docker --config "$auth" login --username "$registry_user" --password-stdin ghcr.io >/dev/null
    status=0
    docker --config "$auth" pull --quiet "$1" >/dev/null || status=$?
  fi
  rm -rf "$auth"
  return "$status"
}

image_exists() {
  "$runtime" image inspect "$1" >/dev/null 2>&1
}

logs_since() {
  if [ "$runtime" = podman ]; then
    podman logs --since "$1" news-bot 2>&1
  else
    docker compose -f "$compose" logs --no-log-prefix --since "$1" news-bot 2>&1
  fi
}

# True once the process has logged its start (the JSON line with "msg":"started") since the time given, within the time limit
started_since() {
  deadline=$(($(date +%s) + health_seconds))
  while :; do
    if logs_since "$1" | grep -q '"msg":"started"'; then
      return 0
    fi
    [ "$(date +%s)" -lt "$deadline" ] || return 1
    sleep "$health_interval"
  done
}

# The previous image, environment file, sources and replaced owner-edited files back, after a version that did not start
roll_back() {
  failed_log="$(dirname "$env_file")/failed-deployment.log"
  (umask 077 && logs_since "$1" >"$failed_log" || true)
  if [ "$has_previous" != true ]; then
    echo "news-bot did not log its start within ${health_seconds}s, and there is no previous version to put back; its log: $failed_log" >&2
    return 1
  fi
  "$runtime" tag news-bot:previous news-bot:local
  [ ! -e "$env_file.previous" ] || mv "$env_file.previous" "$env_file"
  restore_config
  git checkout --quiet --detach "$previous_commit"
  install_unit
  restart
  echo "news-bot did not log its start within ${health_seconds}s: the previous version ($previous_commit) is back; the failed one's log: $failed_log" >&2
  print_state
  return 1
}

pull_version() {
  # The new environment file never outlives a run that fails before it is moved into place
  trap 'rm -f "$env_file.new"' EXIT
  read_input
  git fetch --quiet origin
  # A branch of origin means origin's commit, never the clone's local branch; a full commit stays as it is
  ref="${1:-main}"
  if remote_branch "$ref"; then
    commit="$(git rev-parse "origin/$ref")"
  else
    commit="$ref"
  fi
  image="$(image_name):$commit"
  previous_commit="$(git rev-parse HEAD)"
  if ! pull_image "$image"; then
    echo "could not pull $image" >&2
    return 1
  fi
  git checkout --quiet --detach "$commit"
  install_unit
  update_config
  # The version running now stays as news-bot:previous (with its environment file) until the next deployment
  has_previous=false
  if image_exists news-bot:local; then
    "$runtime" tag news-bot:local news-bot:previous
    has_previous=true
  fi
  [ ! -e "$env_file" ] || cp -p "$env_file" "$env_file.previous"
  "$runtime" tag "$image" news-bot:local
  "$runtime" rmi "$image" >/dev/null
  mv "$env_file.new" "$env_file"
  if [ -e "$hold" ]; then
    echo "news-bot is held ($hold): version $commit is installed but not started; deploy/hold.sh start starts it"
    print_state
    return 0
  fi
  since="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  restart
  started_since "$since" || roll_back "$since"
  echo "news-bot $commit started"
  "$runtime" image prune -f >/dev/null
  print_state
}

if [ "$pull" = true ]; then
  pull_version "$@"
else
  build_version "$@"
fi
