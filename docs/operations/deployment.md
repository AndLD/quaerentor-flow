[← README](../../README.md)

# Deploying to the Oracle Cloud Always Free VM

How to run news-bot on one free virtual machine, against the hosted MongoDB, so that it survives a restart of the VM and is updated by one command. The process only
makes outgoing connections (Telegram, Tavily, Gemini, MongoDB, and the public APIs of the fixed items of the topics file, the NBU's `bank.gov.ua` first); the VM needs no open port but SSH. Do the [setup guide](./first-version.md#setting-up-the-bots-the-channels-and-the-admin-chat)
first: you need the tokens, the channel names, the admin chat id and the API keys.

**Status:** `0.1.0` runs on the VM from `develop` until its merge into `main`, which is the first deployment of the workflow Deploy (section 7); this guide is [phase 7](../development-plan/phases/phase-7-hosting/README.md) of the plan, part of release `0.1.0`.

**The service for many users** (release `0.2.0`) is hosted by [design record 0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md): Caddy, the web app, the API, the runner and Redis 8 in containers on an Ampere VM of the free tier per environment (two AMD micro VMs the fallback), the database on Neon, the files in Oracle's Object Storage, the cloud resources made by Terraform. Its servers have [a guide of their own](./hosting.md); the rest joins as phase 16 builds it, and this guide is the first version's.

**The runner's jobs at once** (the service). Each stage of a run has its own number, `RUNNER_RUNS_CONCURRENCY`, `RUNNER_SEARCH_CONCURRENCY`, `RUNNER_WRITING_CONCURRENCY` and `RUNNER_PUBLISHING_CONCURRENCY` (4 each, 1 to 16; the search stage's 24, 1 to 64, since a run that waits for a source that refused it holds its place for minutes and the runs of other sources must not stand behind it), so that a slow answer holds one job and not every bot's runs. The default fits the runner's 512 MB and its store's pool of 10 connections; raise a number only with the memory and the connections to carry it. A runner group has one runner: the order of one run's publishing jobs and of one chat's posts, hold inside that process (the pauses between the requests of a source are the door's, and every process shares them: record 0015). The door also bounds the memory of the feeds: a process reads at most twelve feeds at a time (`FEEDS_READ_AT_ONCE` of `outside-door.ts`, 28.3), the rest waiting their turn, so that 24 searches that read all their bot's feeds hold at most twelve bodies of up to 10 MB each, and not all of them.

The files this guide uses are in [`deploy/`](../../deploy): `news-bot.container` (the container under Podman, the default runtime: its restart, its start at boot and its log rotation), `compose.yaml` (the same under Docker, the alternative), `update.sh` (a deployment), `hold.sh` (the stop and start with a hold, [section 9](#9-stop-and-start-from-github-the-hold)), and `provision-oci.mjs` with `prepare-vm.sh` (the VM created and prepared by an agent, [section 1a](#1a-the-vm-by-an-agent-through-the-oci-cli)).

**The runtime.** news-bot runs under rootless **Podman** by default: it has no daemon, which leaves more of a 1 GB VM to the process. **Docker** is the alternative and works as before: `prepare-vm.sh` and `update.sh` take `--runtime docker` (or the variable `NEWS_BOT_RUNTIME=docker`), and each section below gives the Docker commands after the Podman ones.

## 1. The VM

1. In the Oracle Cloud console create an instance in your **home region** with an **Always Free** shape:
   - `VM.Standard.E2.1.Micro` (AMD, x86-64, 1 GB): the shape news-bot runs on (the owner's choice of 2026-12-03, as `eu-milan-1` had no Arm capacity). It is enough for the process under Podman; building the image there is slow and needs the 2 GB swap file that `prepare-vm.sh` creates (section 2); or
   - `VM.Standard.A1.Flex` (Ampere, ARM): 1 OCPU and 6 GB are plenty (the free tier allows up to 2 OCPU and 12 GB in all), when the region has the capacity.
   Image: Ubuntu 24.04 (Canonical). Both architectures are fine: the image is built on the VM itself.
2. Give it your SSH public key, and keep the default network: only port 22 needs to be open in the security list.
3. Note the public IP of the instance. It is the address you let into MongoDB (step 4); make it a **reserved public IP** (Networking → Reserved public IPs →
   attach to the instance's VNIC), so that a restart of the VM never changes it.
4. Connect: `ssh ubuntu@<public ip>`. Then `sudo apt-get update && sudo apt-get -y upgrade`.

## 1a. The VM by an agent, through the OCI CLI

Instead of the console steps of section 1 (and the commands of sections 2 and 3), an agent can create and prepare the VM. You do three things once, and the agent never reads or enters your keys:

1. Create the Oracle Cloud account (choose the home region), install the [OCI CLI](https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm) and run `oci setup config`; upload the public API key it prints in the console (your profile → API keys). Prefer a user of its own whose policy covers one compartment only.
2. Create the SSH key pair: `ssh-keygen -t ed25519 -f ~/.ssh/news-bot-vm`.
3. Note the OCID of the compartment to use (the tenancy's root works).

Then the agent runs, from the repository root:

```bash
node deploy/provision-oci.mjs --compartment-id <ocid>           # the plan: reads only, lists what it would create, changes nothing
node deploy/provision-oci.mjs --compartment-id <ocid> --shape VM.Standard.E2.1.Micro --apply   # only after you read the plan and confirm it
deploy/prepare-vm.sh <public ip>                                # Podman, a swap file, the sources, /opt/news-bot and its config folder (sections 2 and 3)
deploy/prepare-vm.sh --runtime docker <public ip>               # the same with Docker, the alternative
```

`provision-oci.mjs` creates a VCN, an internet gateway, a security list with port 22 only, a public subnet, an instance (by default `VM.Standard.A1.Flex`, 1 OCPU, 6 GB; news-bot uses `--shape VM.Standard.E2.1.Micro`, the 1 GB micro shape; Ubuntu 24.04) and a reserved public IP, each found by its `news-bot-*` name, so a second run creates nothing twice. It refuses a shape that is not Always Free, tries the other availability domains on an "Out of host capacity" answer (run it again later when all are full), and deletes nothing. Options: `--profile`, `--name`, `--ssh-public-key`, `--shape`, `--ocpus`, `--memory-gb`. It prints the OCIDs and the public IP, which are not secret: keep them in the task log. Then add the IP to the network access of MongoDB Atlas (section 4) and write the environment file (section 5). Oracle also publishes MCP servers ([github.com/oracle/mcp](https://github.com/oracle/mcp)) you may connect instead; the CLI needs no extra server. The script's tests run in CI (`npm run test:deploy`).

## 2. The runtime and the swap file

`deploy/prepare-vm.sh` does this section and the next one (section 1a); by hand, on the VM:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab      # the swap file stays after a reboot; building the image on 1 GB needs it
sudo apt-get -y install podman uidmap slirp4netns dbus-user-session git
sudo loginctl enable-linger "$USER"     # your services start at boot, without a login
podman info --format '{{.Host.Security.Rootless}}'   # prints true: Podman runs as you, without root and without a daemon
```

**Docker instead:** install Docker Engine and the Compose plugin from Docker's repository ([instructions for Ubuntu](https://docs.docker.com/engine/install/ubuntu/)), then:

```bash
sudo systemctl enable --now docker      # Docker starts at boot, and with it every container whose restart policy asks for it
sudo usermod -aG docker "$USER"         # log out and in again afterwards
docker run --rm hello-world             # checks the installation
```

## 3. The sources

```bash
sudo mkdir -p /opt/news-bot/config && sudo chown -R "$USER": /opt/news-bot
git clone https://github.com/AndLD/quaerentor-flow.git ~/news-bot      # a private repository: use a read-only deploy key
cp ~/news-bot/packages/bot/config/*.json /opt/news-bot/config/  # the owner-edited files live outside the clone; an update replaces only the unedited ones (section 7)
mkdir -p ~/.config/news-bot && echo podman > ~/.config/news-bot/runtime   # update.sh reads the runtime here (docker for the alternative)
```

The topics file holds the **fixed items** of the topics (`fixedItems`, [publishing: fixed items](../product/publishing.md#fixed-items)): the
NBU's rates of the dollar and the euro start the economy topic, filled from the NBU's free API with no key, two requests a run. A copy of
`topics.json` that the owner edited before `0.1.0-dev.6` does not get them from an update: copy the economy topic's `fixedItems` from the
clone into it, and restart. A fixed item whose API fails is left out of the post, and the log says why (`a fixed item was left out`).

A fixed item filled from a **search** (`"kind": "search"`) costs more than one of an API: each run it makes one search of each source it
names and one more request to Gemini, on top of the run's requests of the selection, the grouping by event, the writing and the language
check; count them against Gemini's free tier and Tavily's monthly credits before adding one. Its search also counts against each source's
`searchesPerRun` in `sources.json`: the shipped criteria use all 12 of Tavily's, so raise it by one for each search item (or drop a query),
or the run refuses the source (`the run needs 13 searches …`).

## 4. The hosted MongoDB

In MongoDB Atlas (the free M0 cluster), *Network Access* → *Add IP Address* → the reserved public IP of the VM (not `0.0.0.0/0`). The connection string is
`MONGODB_URI`; a database user with read and write rights on the database of the connection string is enough. If the process cannot connect, the log names
`MongoServerSelectionError`: check this list first.

## 5. The environment file

The values of the hosted process are those of `.env.production` at the root of your local clone (Git ignores it; `.env.development` is the
one of your machine). Fill it from `.env.example` as the [setup guide](./first-version.md#setting-up-the-bots-the-channels-and-the-admin-chat) says,
with the database `news-bot_prod` in `MONGODB_URI`, then copy it to the VM, where it is readable by you alone and never committed:

```bash
scp .env.production ubuntu@<public ip>:/opt/news-bot/news-bot.env      # from your local clone
ssh ubuntu@<public ip> chmod 600 /opt/news-bot/news-bot.env
```

No quotes around a value, one `KEY=value` per line. After a change, edit `.env.production` and copy it again, so the two never differ.
Once the workflow **Deploy** runs (section 7), it writes this file from the GitHub environment `production` at each deployment, so a value changed only on the VM is lost at the next one: change `.env.production`, copy it into GitHub (below), and redeploy.
Leave the three `*_API_URL` variables and the five file variables (`*_FILE`) as they are: the files are the ones of `/opt/news-bot/config`, mounted at the path they expect.
`SOURCES_FILE` (task 8.1) and its file are new: before the first deployment of a version that has them, add `SOURCES_FILE=config/sources.json` to `.env.production` and copy it into GitHub (below); the deployment copies the file itself (section 7, issue I-10), and without the variable the process does not start.
The record of the candidates of each run (`RECORD_CANDIDATES`, default `true`) and its clean-up (`CANDIDATES_CLEANUP_ENABLED`, default `false`,
and `CANDIDATES_CLEANUP_DAYS`, default 30) are values like the others: the workflow Deploy needs all three in the environment `production`, so
add them to `.env.production` and copy it into GitHub (below) before the first deployment of a version that has them.
The second language model (`GEMINI_FALLBACK_MODEL`, issue I-15) is the same: the workflow Deploy needs it, so add `GEMINI_FALLBACK_MODEL=gemini-3.6-flash`
to `.env.production` and copy it into GitHub before the first deployment of a version that has it. The name of `GEMINI_MODEL` there means no second model.

### Keeping the values in a GitHub environment

To keep the values in GitHub as well (the workflow Deploy writes the VM's environment file from them, section 7), copy them from your local `.env.production` (the file of the environment; `.env.development` is the one of your machine) with
[`deploy/sync-github-env.mjs`](../../deploy/sync-github-env.mjs). It needs the GitHub CLI signed in (`gh auth login`) with the rights of an
administrator of the repository:

```bash
node deploy/sync-github-env.mjs production --dry-run
node deploy/sync-github-env.mjs production --create
```

- The tokens, keys and connection strings (names ending in `TOKEN`, `KEY`, `SECRET`, `PASSWORD` or `URI`) become **secrets**; the rest become
  **variables**. Only the names of `.env.example` are copied; an empty value is skipped.
- Each value goes to the GitHub CLI on its standard input: the script prints names only, and no value reaches a command line or the shell
  history. GitHub never shows a secret again, so keep your own copy of the file.
- Copy every variable, the four `*_FILE` paths included: they are required, and the paths of `.env.example` are the right ones on the VM
  too (the owner-edited files are mounted where they point). `--exclude` is only for a name you mean to keep out of GitHub.
- `--create` creates the environment when it does not exist; `--prune` deletes what the environment holds and the file does not name
  (without it, the script lists those names); `--file` reads another file than `.env.<environment>`; `--repo owner/name` names the repository.
- Then restrict the environment to the branch `main` (*Settings* → *Environments* → `production` → *Deployment branches*), so that only a
  workflow running on `main` can read the secrets.
- Run it again after you change a value: it overwrites the values it copies.

## 6. Start

The first start is a deployment (section 7): `~/news-bot/deploy/update.sh` builds the image and starts the container. Then:

```bash
systemctl --user status news-bot        # active (running)
podman logs --tail 20 news-bot
```

The log shows `started` and `admin bot polling` (JSON lines). Send `/start` in the admin chat: the admin bot answers.

- **The unit:** [`deploy/news-bot.container`](../../deploy/news-bot.container) is a Quadlet file; `update.sh` copies it to `~/.config/containers/systemd/`, and systemd makes the user service `news-bot.service` of it.
- **Restart:** the service comes back after a crash (`Restart=always`) and starts at boot without a login (lingering, section 2). `systemctl --user stop news-bot` keeps it stopped until `systemctl --user start news-bot` or the next boot; to keep it stopped across a reboot and a deployment, put the hold ([section 9](#9-stop-and-start-from-github-the-hold)).
- **Log rotation:** the container keeps one log file of at most 10 MB, started again when full (`podman logs news-bot` reads it); nothing else grows on the disk.
- **Changing an owner-edited file or the environment file:** edit `/opt/news-bot/config/*.json` or `/opt/news-bot/news-bot.env`, then `systemctl --user restart news-bot`, which creates the container again and reads both. An invalid file stops the start: read the log.

**Docker instead:**

```bash
cd ~/news-bot && git checkout main      # or a tag: git checkout v0.1.0
docker compose -f deploy/compose.yaml up -d --build
docker compose -f deploy/compose.yaml logs --tail 20
```

- **Restart policy:** `restart: unless-stopped` brings the container back after a crash and after a reboot of the VM; `docker compose -f deploy/compose.yaml stop` keeps it stopped until you start it again.
- **Log rotation:** the container keeps the last three files of 10 MB (`docker compose … logs` reads them).
- **Changing an owner-edited file:** edit `/opt/news-bot/config/*.json` (or the environment file), then `docker compose -f deploy/compose.yaml restart`
  (after a change of the environment file use `up -d --force-recreate`, which reads it again).

## 7. Updating

**A release does not touch this bot** (the owner, 2026-12-31): a merge into `main` deploys the service alone ([its guide](./service-deployment.md)), and the bot goes on with the version it runs. It is updated only when somebody asks for it, by the workflow **Deploy**
([`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml)) started by hand on `main`, which restarts it and leaves the service alone:

```bash
gh workflow run deploy.yml --ref main -f what=news-bot
```

It runs in the GitHub environment `production`, one deployment at a time. A stop or a start of the workflow Hosted process has a queue of its own, so a deployment never drops it; on the VM, `update.sh` and `hold.sh stop|start` wait for each other (the lock `~/.config/news-bot/lock`), and the waiting one says so in its log. It:

1. writes the environment file of the VM from the secrets and variables of `production`, by the names of `.env.example`: a name the environment lacks fails the run before anything changes, naming it ([`deploy/env-file.mjs`](../../deploy/env-file.mjs)); no value is printed;
2. builds the image once for the platform of the variable `VM_PLATFORM` and pushes it to the GitHub container registry as `ghcr.io/andld/news-bot:<commit>` and `:<version>` (the bot's image of the repository's owner, whatever the repository is called: `update.sh` on the VM reads only the owner from its clone's remote, I-40);
3. connects to the VM with the key of section 9, whose forced command runs [`deploy/update.sh`](../../deploy/update.sh) `--pull <commit>`: it checks out the commit's sources, installs their unit, brings the owner-edited files up to that version (below), pulls the image with the job's own token (it expires with the job, and the VM keeps no copy), keeps the running version as the image `news-bot:previous` and the file `news-bot.env.previous`, writes the new environment file and restarts the service;
4. waits up to 2 minutes for the process to log `started`; otherwise it puts the previous image, environment file, sources and replaced owner-edited files back, keeps the failed version's log in `/opt/news-bot/failed-deployment.log`, and fails.

**The owner-edited files** (issue I-10): each deployment, by the workflow or by hand, compares each file of `packages/bot/config` of the version
with its copy in `/opt/news-bot/config`:

- a file missing on the VM (new in the version) is copied: `config: copied <file>, new in this version`;
- a copy equal to the version's is left alone;
- a copy that is an unedited copy of an earlier version (its Git hash is one of the file's past versions in the history of the commit) is
  replaced by the version's, the old one kept as `<file>.previous`: `config: replaced <file>, …`;
- a copy the owner edited is kept, with a warning that names it: `warning: config: kept <file>, which was edited on the VM; this version's
  differs`. Compare it with the version's (`diff /opt/news-bot/config/<file> ~/news-bot/packages/bot/config/<file>`), carry your edits into
  the version's file, or keep yours if it still loads; a version whose file changed says so in its changelog.

With nothing copied or replaced, the output says `config: nothing to replace`. Edits on the VM are therefore never lost, and an unedited
file follows the versions.

A held process ([section 9](#9-stop-and-start-from-github-the-hold)) is updated but not started, and the run's summary says **Held**: `hold.sh start` starts the new version. The summary says **Deployed** or **Failed** otherwise.
A version that needs a new variable says so in its [changelog](../../CHANGELOG.md): add it to `.env.production` and copy it into GitHub (section 5) before the merge; without it the deployment fails and names it.
Without `what=news-bot` the same workflow deploys the service.

### Set up the deployment once

1. **The key and its forced command** of [section 9](#set-it-up-once), and the VM's clone at a version that has `deploy/ssh-gate.sh` (`develop` from task 6.8 on): `~/news-bot/deploy/update.sh develop` on the VM, once, before the first deployment.
2. **The platform of the VM's image**, a variable of the environment (`linux/amd64` for the micro shape, which is x86-64; `linux/arm64` for an Ampere shape, which the job builds under emulation):

   ```bash
   printf linux/amd64 | gh variable set VM_PLATFORM --env production
   ```

Nothing else: the job's own token pushes and pulls the image, and the package `news-bot` appears under the repository's packages after the first run. `node deploy/sync-github-env.mjs production --prune` keeps `VM_PLATFORM`. The first deployment is the merge of `0.1.0` into `main`; the VM runs `develop` until then.

### Check it (the owner, once)

1. The key runs the hold and nothing else (while you still have its private key):

   ```bash
   ssh -i ~/.ssh/news-bot-github ubuntu@89.168.22.7 hold.sh status      # prints the hold and the state
   ssh -i ~/.ssh/news-bot-github ubuntu@89.168.22.7 id                  # refused: this key runs only …
   ```

2. At the merge of `0.1.0` into `main`, the run of **Deploy** ends **Deployed** (or **Held**); `systemctl --user status news-bot` on the VM shows the service `active`, and `podman image ls` shows `news-bot:local` and `news-bot:previous`.
3. The workflow **Hosted process** with `status` (after that merge) prints the hold and the state.
4. The next `~/news-bot/deploy/update.sh develop` on the VM builds origin's tip of `develop` (issue I-7): after it, `git -C ~/news-bot log -1 --oneline` and `git -C ~/news-bot log -1 --oneline origin/develop` print the same commit.

Note the date and the results in the task log of 6.8; a failure becomes an issue of the queue.

### By hand (the fallback)

```bash
~/news-bot/deploy/update.sh v0.1.0      # a version tag; with no argument, the tip of main
```

The script fetches the sources, installs the unit of that version, builds the image on the VM, restarts the service and prints the state of the container. A branch (`main`, `develop`) is fast-forwarded to origin's tip first, and the run fails when the VM's copy has diverged; a tag or a commit is built as it is. The environment file is not touched; the owner-edited files are brought up to the version as above.
A held process is updated but not started, and the script says so: `deploy/hold.sh start` starts the new version.
It uses the runtime `prepare-vm.sh` recorded in `~/.config/news-bot/runtime`; `--runtime docker` (or `NEWS_BOT_RUNTIME=docker`) chooses Docker for one run, which then runs `docker compose … up -d --build`.
Podman needs a version that has `deploy/news-bot.container` (`0.1.0` and later); deploy an older tag with Docker.
To go back, run it with the previous tag, or put the previous pulled version back: `podman tag news-bot:previous news-bot:local && systemctl --user restart news-bot`.

## 8. Check that it survives a reboot

1. `sudo reboot`, wait a minute, connect again.
2. `systemctl --user status news-bot` shows `active (running)`, and `podman logs news-bot` shows a new `started`. With Docker: `docker compose -f ~/news-bot/deploy/compose.yaml ps` shows the container `Up`.
3. `/stats` in the admin chat answers.
4. `systemctl --user stop news-bot`, wait a minute: the service stays `inactive` and `/stats` gets no answer; `systemctl --user start news-bot` brings it back.

## 9. Stop and start from GitHub (the hold)

news-bot on the VM and news-bot on your machine share the Telegram bots, so they must never run at once. To test locally, stop the hosted process from GitHub, without logging in to the VM: the workflow **Hosted process** ([`.github/workflows/hosted-process.yml`](../../.github/workflows/hosted-process.yml)) connects to the VM over SSH with a key of its own and runs [`deploy/hold.sh`](../../deploy/hold.sh):

- `stop` puts the **hold**, the file `/opt/news-bot/hold`, then stops the process. While the hold exists the process stays stopped: `update.sh` (and the workflow Deploy) installs a new version without starting it, and under Podman a reboot leaves it stopped (`ConditionPathExists=!/opt/news-bot/hold` in the unit; under Docker, `unless-stopped` does the same).
- `start` removes the hold, then starts the process (the newest version built).
- `status` prints the hold (with the time it was put) and the state of the service and the container; it changes nothing.

### Set it up once

1. **A key for GitHub only**, on your machine, without a passphrase (the workflow cannot type one):

   ```bash
   ssh-keygen -t ed25519 -N '' -C news-bot-github -f ~/.ssh/news-bot-github
   ```

2. **Let it in on the VM** with `restrict` (no forwarding, no terminal) and a forced command, [`deploy/ssh-gate.sh`](../../deploy/ssh-gate.sh) of the clone: whatever a client asks, the key runs only `hold.sh stop|start|status` and `update.sh [commit]`, so a leaked key can do nothing else. The clone must hold the script (`~/news-bot/deploy/update.sh develop` from task 6.8 on). A line added for this key before (with `restrict` only) is removed first:

   ```bash
   ssh -i ~/.ssh/news-bot-vm ubuntu@89.168.22.7 "sed -i '/ news-bot-github\$/d' ~/.ssh/authorized_keys"
   ssh -i ~/.ssh/news-bot-vm ubuntu@89.168.22.7 "echo 'restrict,command=\"/home/ubuntu/news-bot/deploy/ssh-gate.sh\" $(cat ~/.ssh/news-bot-github.pub)' >> ~/.ssh/authorized_keys"
   ```

   Check it from your machine while you still have the private key: the first command prints the hold and the state, the second is refused.

   ```bash
   ssh -i ~/.ssh/news-bot-github ubuntu@89.168.22.7 hold.sh status
   ssh -i ~/.ssh/news-bot-github ubuntu@89.168.22.7 id
   ```

3. **The secrets of the environment `production`** (`~/.ssh/news-bot-vm` is your own key of section 1a) (the GitHub CLI signed in with the rights of an administrator; each value goes on standard input). The host key is read over your own SSH connection, which you already trust, so the workflow checks that it talks to this VM:

   ```bash
   gh secret set VM_SSH_KEY --env production < ~/.ssh/news-bot-github
   printf 89.168.22.7 | gh secret set VM_HOST --env production
   printf ubuntu | gh secret set VM_USER --env production
   ssh -i ~/.ssh/news-bot-vm ubuntu@89.168.22.7 cat /etc/ssh/ssh_host_ed25519_key.pub | awk '{print "89.168.22.7", $1, $2}' | gh secret set VM_HOST_KEY --env production
   ```

   Then delete the private key from your machine if you like (`rm ~/.ssh/news-bot-github`): GitHub keeps the only copy needed, and a new key replaces it in two commands (steps 1–3 again, and the old line removed from `~/.ssh/authorized_keys`). `node deploy/sync-github-env.mjs production --prune` keeps these four secrets. The workflow Deploy (section 7) connects with the same key.

### Run it

```bash
gh workflow run hosted-process.yml --ref main -f action=status
gh run watch "$(gh run list --workflow hosted-process.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
```

Or in GitHub: *Actions* → *Hosted process* → *Run workflow* → the action. The log of the run prints the hold and the state of the container.

**Before `0.1.0` reaches `main`.** GitHub lists a workflow started by hand only when its file is on the default branch, `main`, and the environment `production` lets only `main` read its secrets; the workflow therefore works from the release of `0.1.0` on. Your own key (`~/.ssh/news-bot-vm`) has no forced command, so it runs the script as it is. Until then, run the same script over your own SSH connection: the hold is the same. `update.sh` and the unit respect the hold once the VM has deployed a version that contains them (this one or later); an older deployment restarts a held process.

```bash
ssh -i ~/.ssh/news-bot-vm ubuntu@89.168.22.7 sh -s -- status < deploy/hold.sh      # from your local clone; stop or start the same way
```

### Test locally

1. Stop the hosted process: `gh workflow run hosted-process.yml --ref main -f action=stop`, and wait until the run's log shows `hold: on` and the service `inactive`.
2. Run news-bot on your machine with `.env.development`: `npm run start:development`.
3. Stop it (Ctrl+C) when you are done.
4. Start the hosted one: `gh workflow run hosted-process.yml --ref main -f action=start`; its log shows `hold: off`, the service `active`, and the admin bot answers `/start` again.

## 10. Moving the data of 0.1.0 into the service

The script of [task 11.8](../development-plan/phases/phase-11-bots-on-the-service/11.8.md) writes the owner's account and bot into the service's PostgreSQL from what `0.1.0` holds: its five owner files, its environment file and its MongoDB. It reads **files**, a copy of that data, so it needs no MongoDB driver and can be tried on a copy as often as needed. Production runs it once, in [task 16.5](../development-plan/phases/phase-16-service-hosting/16.5.md), with the process of `0.1.0` stopped (the hold, section 9) so that no run falls between the export and the switch.

**What `0.1.0` holds, and where.** The owner files and the environment file are in `/opt/news-bot` on the VM (`config/topics.json`, `config/search-criteria.json`, `config/post-template.json`, `config/language-rules.json`, `config/sources.json`, and `news-bot.env`); the store is the hosted MongoDB of section 4 (the database of `MONGODB_URI`, `news-bot_prod` in production).

**1. Make the export** on a machine with the [MongoDB Database Tools](https://www.mongodb.com/docs/database-tools/) whose address MongoDB Atlas lets in (section 4):

```bash
mkdir -p export/config export/store
scp ubuntu@<public ip>:/opt/news-bot/config/*.json export/config/
scp ubuntu@<public ip>:/opt/news-bot/news-bot.env export/news-bot.env
for collection in search_runs news_items posts settings candidates outlets feed_states; do
  mongoexport --uri "$MONGODB_URI" --collection "$collection" --out "export/store/$collection.jsonl"
done
```

An empty collection gives an empty file, and every one of the seven files must exist. The export holds the tokens of `0.1.0`: keep it on your machine, never commit it, and delete it when the move is done.

**2. Run the dry run** from the repository, built (`npm run build`), against the service's database. `--owner` is the id of the owner in the service, so that the owner signs in to the moved bot: sign up and sign in first ([the sign-in](./identity.md)), then read the `id` that `/api/account` answers in the same browser.

```bash
DATABASE_URL=<pooled address of the service's PostgreSQL> \
  npm run migrate:0.1.0 -- --from export --owner <user id>
```

It writes nothing, and prints for each table how many rows it plans, how many the store has already and how many it would write, then what it leaves for later and what it does not carry over exactly. Check that the numbers are those of the export (`wc -l export/store/*.jsonl`), and that the notes are acceptable.

**3. Apply it** with the same command, adding `--apply` and the public key of the secrets (`SECRETS_PUBLIC_KEY`, the one of the API, record 0008): the tokens and keys of `0.1.0` (`PUBLISHER_BOT_TOKEN` for each destination, `TAVILY_API_KEY` and `GEMINI_API_KEY` for the owner) are encrypted with it, never stored as they are, and a run that must store one without the key writes nothing.

**What it writes.** The owner's account when it is absent (`users`, in Ukrainian and `Europe/Kyiv`; one made this way belongs to no sign-in, so sign in first); a bot whose first version of the configuration is the five files with the environment's values (`SEARCH_SCHEDULE`, `LOOK_BACK_HOURS`, `NEWS_LIMIT`, `RETENTION_*`, `TELEGRAM_CHANNELS`, one destination per channel, the first `main`; a `NEWS_LIMIT` above the service's cap of 300 items becomes 300, and the report names both numbers) and the schedule's times and the sources' switches that the owner set from the admin bot of `0.1.0`, paused when its schedule was; the bot keeps the time zone `Europe/Kyiv`, so its posts do not change. Then its runs (with their windows, so the next run starts where the last one covered), its news items (so the repeat checks go on) and one delivery per post and channel with the message ids (so the retention and the take-down go on). Last, the outlets that its runs found and the feeds it read, with how each feed fared, as entries of the shared library that the bot uses: an outlet switched off in `0.1.0` becomes a domain that the bot blocks, and a feed over HTTP is left out and named in the notes, as the service reads HTTPS only (its outlet is searched again).

**Safe to repeat.** Each row has an id made of the owner and the record of `0.1.0`, and the script only adds the rows that are absent and never changes one: a second run writes nothing, a run that stopped halfway is finished by the next, and a bot the owner edited since stays as it is. To start over, delete the bot and its runs in the service by hand.

**What it leaves.** The candidates of the runs are diagnostics that `0.1.0` deletes itself; the admin bot has no counterpart in the service. A post's text was never stored by `0.1.0`, so a moved delivery keeps its message ids only: its take-down and its retention work, the resend of a channel that missed a post does not.

## 11. Copying the bot of 0.1.1 into the service, with a test channel

[Task 16.10](../development-plan/phases/phase-16-service-hosting/16.10.md): the owner's bot of `0.1.1` comes into the service as a **copy** that publishes to a private test channel with a
Telegram bot and a key of Gemini of its own, while `0.1.1` goes on alone with the real channel. The copy takes the configuration and the history (runs, news items, outlets and feeds) and **no
delivery**, so the service never takes down or sends again a post of the real channel. It comes **paused**, and you run it by hand.

**Before it, once:** the values `COPY_TELEGRAM_CHANNEL`, `COPY_TELEGRAM_BOT_TOKEN`, `COPY_GEMINI_API_KEY` and `COPY_TAVILY_API_KEY` in `deploy/service/.env.flow-6` of your clone
([what you prepare](./owner-preparation.md)); the test bot an admin of the test channel who may post and delete messages; you signed up on the website and made yourself the super-admin
([the service's guide, section 5](./service-deployment.md#5-deploy-check-roll-back)); your keys `~/.ssh/news-bot-vm` and `~/.ssh/quaerentor-production`; Node 24 (`nvm install 24`).
All three commands run **on your Mac**.

**1. Export the bot.** It reads the VM of `0.1.1` over SSH and changes nothing there: the store is read by a container of its own that goes with it.

```bash
cd ~/Documents/PetProjects/quaerentor-flow && git switch develop && git pull --ff-only && sh deploy/service/copy-bot.sh export
```

A right output is `Exported the bot of 0.1.x into …/quaerentor-copy/export` and a count for each collection, `search_runs` and `posts` above zero. The folder holds `0.1.1`'s tokens: it is
outside the repository, readable by you alone, and you delete it at the end.

**2. The dry run.** It writes nothing. The first time it builds the script, which takes a minute or two, and reads the address of the database and the public key of the secrets from the server.

```bash
cd ~/Documents/PetProjects/quaerentor-flow && sh deploy/service/copy-bot.sh copy --server ubuntu@quaerentor.com
```

A right output:

```text
The copy of the bot of 0.1.0 (dry run: nothing is written)
  The copy posts to:    "<your test channel>" (private, id -100…) with @<your test bot>
  0.1.0 goes on alone:  "<your real channel>" (@… , id -100…)
  Deliveries of 0.1.0:  none come with the copy (0 rows below)
  …
  deliveries        0 planned       0 present       0 to write       0 written
Run the same command with --apply to write.
```

Check the first two lines: the copy posts to the **test** channel, and `0.1.0 goes on alone` names your real one. A line `Warning:` is worth reading.

When `0.1.1` takes more items a post than the service allows (`NEWS_LIMIT` above 300), the copy gets 300, and a line under `Not exact:` names both numbers.

**3. Copy it**, the same command with `--apply`:

```bash
cd ~/Documents/PetProjects/quaerentor-flow && sh deploy/service/copy-bot.sh copy --server ubuntu@quaerentor.com --apply
```

The first line of a right output ends with `(applied)`, with as many rows `written` as were `missing`. Run again, it writes nothing. Then delete the export:

```bash
rm -rf ~/quaerentor-copy
```

**It refuses, and writes nothing,** when the test channel is a chat of `0.1.1` (under its `@name` or its id), when the test bot is its publisher or admin bot, when the key of Gemini is its
key, when the test bot may not post and delete in the test channel, or when your account holds another key of Gemini already (delete it on the settings page: the copy would use that one).

**A topic of a forum group** can stand for the test channel, written `-100<group id>/<topic id>` (the two numbers of the link of a message in the topic, `t.me/c/<group>/<topic>/<message>`, the group's with `-100` before it). The test bot is then an admin of the group who may delete messages: a group has no right to post of its own. Another topic of a group that `0.1.1` posts into counts as another channel; the same topic, or the group written without a topic where `0.1.1` posts to the group, is refused.

**Running the copy.** The copy is paused, which stops its schedule alone: on the website open the bot `News digest (copy)` and press **Run now**; it stays paused.
While it is resumed it has `0.1.1`'s times of day, so do not leave it resumed. **Keep it to about 15 runs a month** (12 searches a run, 180 credits): the key of Tavily is `0.1.1`'s account,
whose 1,000 free credits a month `0.1.1` takes up to 744 of. The credits left are on the overview page of [Tavily](https://app.tavily.com). With `COPY_TAVILY_API_KEY` empty the copy has no
Tavily at all, and Google News and the feeds are switched on in it. Its posts are taken down after the retention days of `0.1.1`, like the real ones.

**What [task 16.5](../development-plan/phases/phase-16-service-hosting/16.5.md) needs later.** The copy's rows have ids of their own, so section 10 run for the real move makes a **second**
bot, `News digest`, with the real channel, and leaves the copy as it is; delete the copy on the website, or keep it paused as a test bot. Before that move, delete the keys of Gemini and Tavily on
the settings page: the keys are the account's, the move never replaces one, and the real bot would use the copy's. The move takes a full export of its own (section 10), not this one.

## Free-tier notes

Oracle's Always Free resources stay free while the instance stays within the shapes above; an instance of an idle account may be reclaimed, so log in now and then. MongoDB Atlas M0 is
limited to 512 MB, which the retention period keeps far from (posts are kept in the store after they are deleted from Telegram, a few kilobytes each). The use of Tavily and Gemini per day is measured in task 6.4.
