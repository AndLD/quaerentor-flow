# Runs on the VM of 0.1.x, which deploy/service/copy-bot.sh reaches over SSH, after the function store_script that prints export-store.mjs.
# It reads the owner's files, the values of the environment file that the copy takes and the store, and writes them to standard output as a
# tar archive. It changes nothing: only a folder of its own, which it removes, and a container of its own, which ends with the reading.
set -eu
umask 077
root="${NEWS_BOT_ROOT:-/opt/news-bot}"
runtime="$(cat "$HOME/.config/news-bot/runtime" 2>/dev/null || echo podman)"
image=localhost/news-bot:local
[ "$runtime" != docker ] || image=news-bot:local
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# dash runs no EXIT trap when a signal kills it, as when SSH drops
trap 'exit 1' HUP INT TERM
mkdir "$work/config" "$work/store"
for name in topics search-criteria post-template language-rules sources; do
  cp "$root/config/$name.json" "$work/config/"
done
grep -E '^(TELEGRAM_CHANNELS|PUBLISHER_BOT_TOKEN|ADMIN_BOT_TOKEN|ADMIN_CHAT_ID|GEMINI_API_KEY|SEARCH_SCHEDULE|LOOK_BACK_HOURS|NEWS_LIMIT|RETENTION_ENABLED|RETENTION_DAYS)=' \
  "$root/news-bot.env" >"$work/news-bot.env"
# The machine is small and runs the bot: the reading has a limit of memory, and is the first that the system ends when it lacks it
store_script | "$runtime" run --rm -i --pull=never --memory=256m --oom-score-adj=1000 --env-file "$root/news-bot.env" --entrypoint node "$image" --input-type=module - >"$work/documents"
for name in search_runs news_items posts settings candidates outlets feed_states; do
  : >"$work/store/$name.jsonl"
done
awk -v store="$work/store" '{ tab = index($0, "\t"); if (tab) print substr($0, tab + 1) >> (store "/" substr($0, 1, tab - 1) ".jsonl") }' "$work/documents"
tar -C "$work" -cf - config store news-bot.env
