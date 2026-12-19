# Rename the repository from `AndLD/news-bot` to `AndLD/quaerentor-flow`

**What changed:** the repository on GitHub is now `AndLD/quaerentor-flow`, after the service's name (Q27). The profile's slug, address and project values follow it, with the managed files regenerated from it, the VM's default clone address in `deploy/prepare-vm.sh` and the clone command of the deployment guide. The past logs, the changelog and the migration notes keep the old address, which GitHub redirects.

**Why and who asked:** the owner, on 2026-12-12.

**What it leaves to do:** I-40. The workflow Deploy names the image after the repository while the VM names it after its clone's remote, so the next deploy would pull from the old name.
