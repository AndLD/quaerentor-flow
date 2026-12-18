#!/bin/sh
# Makes a new server (deploy/terraform/hosting: Ubuntu 24.04) ready for the service; run it once, and again at will (it changes nothing twice):
#   ssh ubuntu@<server> sh -s -- <repository URL> <branch or commit> "<the deployment key's public line>" < deploy/service/server/prepare.sh
# It installs Podman and Docker Compose from Ubuntu, lets a user without root listen on the ports 80 and 443, keeps the user's services running
# without a login, clones the repository to ~/quaerentor, makes /opt/quaerentor, admits the deployment key through ssh-gate.sh only, and
# starts the current release again after a reboot, and sets the timers of the backup and of the watch.
set -eu
repository="${1:?usage: prepare.sh <repository URL> <branch or commit> <deployment public key>}"
ref="${2:?usage: prepare.sh <repository URL> <branch or commit> <deployment public key>}"
key="${3:?usage: prepare.sh <repository URL> <branch or commit> <deployment public key>}"
case "$key" in
  "ssh-ed25519 "* | "ssh-rsa "*) ;;
  *) echo "prepare: the third argument is not a public key" >&2 && exit 2 ;;
esac
user="$(id -un)"
export XDG_RUNTIME_DIR="/run/user/$(id -u)"

sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq podman git curl age
# The plugin alone: its recommendation would install Docker's daemon too
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends docker-compose-v2
echo 'net.ipv4.ip_unprivileged_port_start=80' | sudo tee /etc/sysctl.d/90-quaerentor.conf >/dev/null
sudo sysctl -q --system
sudo loginctl enable-linger "$user"
systemctl --user enable --now podman.socket

sudo install -d -m 700 -o "$user" -g "$user" /opt/quaerentor
[ -d "$HOME/quaerentor/.git" ] || git clone --quiet "$repository" "$HOME/quaerentor"
git -C "$HOME/quaerentor" fetch --quiet origin
git -C "$HOME/quaerentor" checkout --quiet --detach "origin/$ref" 2>/dev/null || git -C "$HOME/quaerentor" checkout --quiet --detach "$ref"

install -d -m 700 "$HOME/.ssh"
line="restrict,command=\"$HOME/quaerentor/deploy/service/server/ssh-gate.sh\" $key"
grep -qxF "$line" "$HOME/.ssh/authorized_keys" 2>/dev/null || printf '%s\n' "$line" >>"$HOME/.ssh/authorized_keys"

mkdir -p "$HOME/.config/systemd/user"
cat >"$HOME/.config/systemd/user/quaerentor.service" <<'UNIT'
[Unit]
Description=The service (docs/operations/service-deployment.md)
Requires=podman.socket
After=podman.socket

[Service]
Type=oneshot
RemainAfterExit=yes
TimeoutStartSec=900
ExecStart=/bin/sh %h/quaerentor/deploy/service/server/service.sh up

[Install]
WantedBy=default.target
UNIT
# The backup of the store every day, and the watch of the service every minute (monitoring.sh sits silent until it is configured:
# docs/operations/service-deployment.md, section 7)
for unit in backup monitor; do
  case "$unit" in
    backup)
      script='backup.sh run'
      timing='OnCalendar=*-*-* 03:15:00 UTC
Persistent=true
RandomizedDelaySec=300'
      ;;
    monitor)
      script='monitoring.sh check'
      timing='OnBootSec=3min
OnUnitActiveSec=1min'
      ;;
  esac
  cat >"$HOME/.config/systemd/user/quaerentor-$unit.service" <<UNIT
[Unit]
Description=The $unit of the service (docs/operations/service-deployment.md, section 7)

[Service]
Type=oneshot
ExecStart=/bin/sh %h/quaerentor/deploy/service/server/$script
UNIT
  cat >"$HOME/.config/systemd/user/quaerentor-$unit.timer" <<UNIT
[Unit]
Description=Runs the $unit of the service

[Timer]
$timing

[Install]
WantedBy=timers.target
UNIT
done
systemctl --user daemon-reload
systemctl --user enable quaerentor.service
systemctl --user enable --now quaerentor-backup.timer quaerentor-monitor.timer
echo "prepare: ready; $(podman --version), $(/usr/libexec/docker/cli-plugins/docker-compose version --short)"
