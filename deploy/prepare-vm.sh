#!/bin/sh
# Prepares a fresh Ubuntu VM over SSH: the container runtime, a swap file, the sources, /opt/news-bot and its config folder (guide: docs/operations/deployment.md, sections 2 and 3).
# It is idempotent and writes no environment file (the deployment writes it). The steps that run on the VM are in deploy/prepare-vm-remote.sh.
# Usage: deploy/prepare-vm.sh [--runtime podman|docker] <public ip> [ssh private key, default ~/.ssh/news-bot-vm] [repository url]
# The runtime is podman by default; --runtime or the variable NEWS_BOT_RUNTIME chooses docker, the alternative.
set -eu
usage='usage: deploy/prepare-vm.sh [--runtime podman|docker] <public ip> [ssh private key] [repository url]'
runtime="${NEWS_BOT_RUNTIME:-podman}"
if [ "${1:-}" = --runtime ]; then
  runtime="${2:?$usage}"
  shift 2
fi
case "$runtime" in
  podman | docker) ;;
  *) echo "unknown runtime '$runtime': podman or docker" >&2 && exit 2 ;;
esac
ip="${1:?$usage}"
key="${2:-$HOME/.ssh/news-bot-vm}"
repo="${3:-https://github.com/AndLD/quaerentor-flow.git}"
ssh -i "$key" -o StrictHostKeyChecking=accept-new "ubuntu@$ip" "REPO='$repo' RUNTIME='$runtime' sh -s" <"$(dirname "$0")/prepare-vm-remote.sh"
