[← Development plan](../../README.md)

# Phase 16 — Hosting the service: the capacity, the reverse proxy and TLS, the deployment of every service, backups and monitoring, the email sender, the move of production from 0.1.0, and the owner's acceptance (40 SP)

**Status:** 🟡 In progress · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

The service goes to production by record 0006, and the owner's bot is copied to it; the real channel moves from `packages/bot` later, at the owner's word, without a gap or a doubled post.
Each creation in a cloud console waits for the owner's confirmation, as in phase 7. Releases: `0.2.0`; 16.11 is in `0.2.2`, 16.10 comes after it, 16.12 before `0.2.16` and 16.13 after it, neither with code of the product, 16.9 after `0.3.2`, 16.7 in `0.3.1`, 16.14 in `0.3.2`, and 16.5 when the owner says that `0.1.1` is out of support ([releases](../../releases.md)).

**Execution order:** 16.1, 16.2, 16.3, 16.4, 16.8, 16.6, 16.11, 16.10, 16.12, 16.13, 16.7, 16.14, 16.9, 16.5: the core is hosted, on its own address, and accepted in part (`0.2.0`), then the service is compared with `0.1.1` and the owner's bot is copied to a test chat, the server moves to AWS and the website to its own domain, the email sender and the sign-in with Google are made ready, the whole service is accepted there, and the real channel moves last, at the owner's word.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [16.1](./16.1.md) | Provide the capacity of record 0006: the VM or VMs provisioned or resized, and the services placed on them | C3 | 3 | ✅ |
| [16.2](./16.2.md) | Serve the website over HTTPS: the reverse proxy of record 0006 on the production domain, certificates renewed automatically, HTTP sent to HTTPS, and WebSocket passed through | C2 | 3 | ✅ |
| [16.3](./16.3.md) | Deploy every service on a merge into `main`: an image per deployable, the compose files on the VM under Podman (Docker the alternative), migrations, and a rollback to the previous images | C2 | 5 | ✅ |
| [16.4](./16.4.md) | Back up the database every day and watch the service: a restore tried once, the logs kept, and an alarm to the owner when a service is down | C2 | 3 | ✅ |
| [16.5](./16.5.md) | Move production from 0.1.0 to the service: the migration of 11.8 run on production, the process of `packages/bot` stopped, and the owner's channel published by the service | C3 | 3 | ⬜ |
| [16.6](./16.6.md) | The owner accepts 0.2.0 on production in part: the sign-in and the core of the admin area, with the full acceptance left on purpose to 16.9 | C1 | 3 | ✅ |
| [16.7](./16.7.md) | Send the emails of the accounts through Amazon SES: the domain verified in SES by its DNS records, AWS's production access asked for, and the production user pool's sender moved from Cognito's own to SES | C2 | 3 | 🟡 |
| [16.8](./16.8.md) | Move the website from `quaerentor.duckdns.org` to `quaerentor.dpdns.org` until `eu.org` is granted, and take DuckDNS out | C2 | 2 | ✅ |
| [16.9](./16.9.md) | The owner accepts every version from `0.2.0` to `0.2.17` on production, all at once: sign-up, a bot, its runs and posts, the admin area and the website, on a phone and a desktop | C1 | 3 | ✅ |
| [16.10](./16.10.md) | Copy the owner's bot of `0.1.1` into the service with a test channel, so that both run side by side and the real channel is touched by `0.1.1` alone | C3 | 2 | ✅ |
| [16.11](./16.11.md) | Compare the service with everything that `0.1.1` promises and does, and file each gap | C2 | 2 | ✅ |
| [16.12](./16.12.md) | Move production's server to one Lightsail machine in AWS before 2027-01-01, with the site, the bots' schedules and the backups going on, and take the old machine away | C3 | 3 | ✅ |
| [16.13](./16.13.md) | Buy `quaerentor.com` and move the website to it, with the old address leading to the new one for a year | C2 | 2 | ✅ |
| [16.14](./16.14.md) | Put the sign-in with Google into production: the consent screen published, then the name and the logo of the service on it | C2 | 3 | 🟡 |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** The website answers over HTTPS on the production domain with a certificate that renews by itself; a merge into `main` deploys every service
under Podman; the database is backed up every day and a restore is tried once; the owner's channel is published by the service, and the
process of 0.1.0 is stopped; the owner accepts the whole service on production (16.9).

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
