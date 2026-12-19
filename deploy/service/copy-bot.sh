#!/bin/sh
# The copy of the bot of 0.1.x into the service with a test channel (task 16.10; the steps: docs/operations/deployment.md, section 11).
# The owner runs it on their own computer, from a clone of the repository:
#   copy-bot.sh export                              reads the bot of 0.1.x over SSH into a folder of this computer; changes nothing
#   copy-bot.sh copy --server <user@server>         the dry run: which channel the copy gets and what it would write
#   copy-bot.sh copy --server <user@server> --apply the copy
# No line it prints holds a token, a key, a connection string or an email. COPY_BOT_FOLDER, COPY_BOT_VM, COPY_BOT_VM_KEY,
# COPY_BOT_SERVER_KEY and COPY_BOT_VALUES override the paths below.
set -eu
umask 077

repo="$(cd "$(dirname "$0")/../.." && pwd -P)"
folder="${COPY_BOT_FOLDER:-$HOME/quaerentor-copy}"
vm="${COPY_BOT_VM:-ubuntu@89.168.22.7}"
vm_key="${COPY_BOT_VM_KEY:-$HOME/.ssh/news-bot-vm}"
server_key="${COPY_BOT_SERVER_KEY:-$HOME/.ssh/quaerentor-production}"
values_file="${COPY_BOT_VALUES:-$repo/deploy/service/.env.flow-6}"

fail() {
  echo "copy-bot: $*" >&2
  exit 1
}

remote() {
  key="$1"
  shift
  ssh -i "$key" -o IdentitiesOnly=yes "$@"
}

export_bot() {
  mkdir -p "$folder"
  chmod 700 "$folder"
  archive="$folder/export.tar"
  trap 'rm -f "$archive"' EXIT
  trap 'exit 1' HUP INT TERM
  {
    printf "store_script() {\ncat <<'STORE_SCRIPT'\n"
    cat "$repo/deploy/service/copy-bot/export-store.mjs"
    printf 'STORE_SCRIPT\n}\n'
    cat "$repo/deploy/service/copy-bot/export-remote.sh"
  } | remote "$vm_key" "$vm" sh -s >"$archive" || fail "the export failed and nothing was kept; the lines above say why"
  rm -rf "$folder/export"
  mkdir "$folder/export"
  tar -C "$folder/export" -xf "$archive"
  echo "Exported the bot of 0.1.x into $folder/export (it holds tokens: delete the folder after the copy)"
  for name in search_runs news_items posts outlets feed_states; do
    printf '  %-12s %6d\n' "$name" "$(($(wc -l <"$folder/export/store/$name.jsonl")))"
  done
}

# Node 24, which the service's workspaces need: the shell's own, or the one nvm has
node24() {
  [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)" != 24 ] || return 0
  set +eu
  nvm_script="${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  # sh ends at once on a `.` of a file that is not there
  # shellcheck disable=SC1090
  [ ! -s "$nvm_script" ] || { . "$nvm_script" && nvm use 24 >/dev/null; }
  set -eu
  [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)" = 24 ] || fail "Node 24 is needed: nvm install 24"
}

build() {
  [ "${COPY_BOT_SKIP_BUILD:-}" != 1 ] || return 0
  echo 'copy-bot: building the script (a minute or two) …' >&2
  mkdir -p "$folder"
  (
    cd "$repo"
    npm ci --no-audit --no-fund
    npm run generate -w packages/modules
    npm run build -w packages/kernel -w packages/contracts -w packages/modules -w apps/api
  ) >"$folder/build.log" 2>&1 || fail "the build failed; its log is $folder/build.log"
}

copy_bot() {
  server=''
  if [ "${1:-}" = --server ]; then
    server="${2:-}"
    shift 2 || fail "--server needs user@server"
  fi
  case "$server" in *@?*) ;; *) fail "copy needs --server user@server, the server of the service" ;; esac
  [ -d "$folder/export" ] || fail "there is no export in $folder: run 'copy-bot.sh export' first"
  [ -f "$values_file" ] || fail "the file of the copy's values is not there: $values_file"
  node24
  build
  # The server's address rather than its name, as SSH knows its key by the address
  host="$(node -e 'require("node:dns").lookup(process.argv[1], 4, (error, address) => process.stdout.write(error ? process.argv[1] : address))' "${server#*@}")"
  # The two values the script needs, from the environment file of the release that runs; they stay in this process
  found="$(remote "$server_key" "${server%@*}@$host" \
    'f=/opt/quaerentor/releases/$(cat /opt/quaerentor/state/current)/api.env; grep -E "^(DATABASE_URL|SECRETS_PUBLIC_KEY)=" "$f"')" ||
    fail "the server's environment file cannot be read; the lines above say why"
  DATABASE_URL="$(printf '%s\n' "$found" | sed -n "s/^DATABASE_URL='\(.*\)'\$/\1/p")"
  SECRETS_PUBLIC_KEY="$(printf '%s\n' "$found" | sed -n "s/^SECRETS_PUBLIC_KEY='\(.*\)'\$/\1/p")"
  [ -n "$DATABASE_URL" ] && [ -n "$SECRETS_PUBLIC_KEY" ] ||
    fail "the server's environment file lacks DATABASE_URL or SECRETS_PUBLIC_KEY"
  export DATABASE_URL SECRETS_PUBLIC_KEY
  exec node "$repo/apps/api/dist/copy-owner-bot.js" --from "$folder/export" --copy "$values_file" "$@"
}

case "${1:-}" in
  export) export_bot ;;
  copy)
    shift
    copy_bot "$@"
    ;;
  *) fail "usage: copy-bot.sh export | copy-bot.sh copy --server <user@server> [--apply]" ;;
esac
