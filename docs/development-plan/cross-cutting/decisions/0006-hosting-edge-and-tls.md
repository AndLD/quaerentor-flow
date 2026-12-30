[← Design records](./README.md)

# 0006 — Hosting, edge and TLS: an Ampere VM of Oracle's free tier (AMD micro VMs the fallback), Caddy with Let's Encrypt, compose files for Podman and Docker, and Terraform

**Status:** accepted · **Date:** 2026-12-12 · **Deciders:** the owner (accepts); written by the worker of step 1 of flow 2

## Context

The first version runs one process on an AMD micro VM of 1 GB in Oracle's `eu-milan-1`, under rootless Podman, with no open port but SSH
([deployment guide](../../../operations/deployment.md)). The service adds a web app, an API, a runner and a queue, a public website over HTTPS
on a domain, Cognito's callback addresses on that domain, files such as avatars, and a development environment on a VM of its own (Q33). The
database is managed outside Oracle (record 0003, [9.3](../../phases/phase-9-service-design/9.3.md)); the queue is Redis 8 on the VM (record 0004,
[9.4](../../phases/phase-9-service-design/9.4.md)).

The owner answered on 2026-12-10 and 2026-12-11:

- **T8:** Caddy with Let's Encrypt for both domains, its certificates on a persistent volume; ngrok only for local webhooks; the app relies on
  nothing of Caddy's own, so the proxy stays replaceable.
- **T9:** the database never on the backend's VM; the VM an Ampere shape of Always Free; production and development each on their own VM, the
  Ampere allowance (4 OCPU and 24 GB in all) split 3 OCPU and 18 GB for production, 1 OCPU and 6 GB for development; production's shape tried
  down to 4 GB, then 2 GB, then the two AMD micro VMs of 1 GB (a separate allowance); 2 GB expected to hold the web app, the API, the runner and
  the queue for about 50 users, with the images built in CI, never on the VM; the micro VM of 0.1.0 runs 0.1.0 until the service replaces it,
  then is development's fallback.
- **T14:** Terraform, written so that OpenTofu can replace it: no feature of HCP Terraform, the state in Oracle's Object Storage, each change
  planned and confirmed by the owner.
- **T16:** Oracle's Object Storage behind a `FileStorage` port on its S3-compatible interface; the store keeps object keys, never addresses; the
  files served from the service's own domain.
- **Q34:** a free `eu.org` domain for the long term (applied for; approval by hand takes weeks to months), a free `pp.ua` domain, registered with
  the owner's Ukrainian phone number, until it is granted; a bought `.com` only if both fail.
- **T17,** answered on 2026-12-12: how production and development both run when the region has no Ampere capacity (below).

## Options

**The edge (T8)**

1. **Nginx and certbot** — known; two pieces to configure and renew.
2. **Caddy** — certificates issued and renewed by itself, HTTP/2 and HTTP/3, post-quantum key exchange by default; one small binary.
3. **ngrok** — no open port and a free static domain, but its free plan shows a warning page to browsers, and its agent must run always: for
   local webhooks only.

**The infrastructure as code (T14)**

1. **Terraform or OpenTofu** — one tool for AWS and Oracle Cloud, a plan to confirm before each change.
2. **The AWS CDK** — AWS only.
3. **Scripts** like `deploy/provision-oci.mjs` of 0.1.0 — no state, every resource found by its name; grows hard with Cognito and SES.

**The files (T16)**

1. **Oracle's Object Storage** — 20 GB in the Always Free tier, an S3-compatible interface.
2. **Amazon S3** — free for 12 months only.
3. **The VM's disk** — no outside service; lost with the VM, and not shared by two VMs.

## Decision

Caddy (T8, option 2), Terraform written for OpenTofu too (T14, option 1), Oracle's Object Storage (T16, option 1), on Ampere VMs of the free
tier (T9), and without Ampere capacity the owner's answer to T17 (below): Pay As You Go and a job that retries, with the AMD micro VMs as the
fallback of each environment.

### Where each part runs

| Part | Production | Development (record 0011, [19.1](../../phases/phase-19-environments-and-domains/19.1.md)) |
| ---- | ---------- | ----------- |
| Caddy, the web app, the API, the runner, Redis | containers on production's Ampere VM; the fallback: two AMD micro VMs of the main account (T17) | containers on development's Ampere VM; the fallback: two AMD micro VMs of a second Oracle account (T17) |
| The database | Neon's default branch, Frankfurt (record 0003) | Neon's `development` branch |
| Files | a bucket of Oracle's Object Storage | a bucket of its own |
| The user pool and the email sender | Cognito and SES in AWS's `eu-central-1` (Frankfurt, beside the database) (record 0005, [9.5](../../phases/phase-9-service-design/9.5.md)) | a pool of its own, SES in its sandbox |
| The analytics, and from 0.3.0 the error tracker | their free clouds | none |

Oracle's Always Free compute exists only in the account's **home region**, `eu-milan-1`, so the VMs are made there.

### The capacity

| Process | Memory it is given | Notes |
| ------- | ------------------ | ----- |
| Caddy | 64 MB | |
| The web app (Next.js, standalone) | 384 MB | |
| The API | 384 MB | |
| The runner | 512 MB | the three stages; the writing stage holds a run's candidates |
| Redis 8 | 128 MB of data, 192 MB in all | record 0004 |
| The system and Podman | about 400 MB | |
| **In all** | **about 1.9 GB** | each container has its memory limit, so one cannot starve the others |

- Production's shape is tried in this order: **3 OCPU and 18 GB** (its share), then 4 GB, then 2 GB; development's 1 OCPU and 6 GB. With 2 GB the
  limits above hold about 50 users, as the owner expects; with more, the runner's limit and its concurrency grow first.
- **Since 2026-12-17:** Oracle gives 2 OCPU and 12 GB of Ampere free in all, half of what this record counted on, so the code of [16.1](../../phases/phase-16-service-hosting/16.1.log.md) refuses more and makes 1 OCPU and 6 GB for each environment;
  the split is the owner's to confirm.
- **Since 2026-12-17, the owner's choice** while Milan has no Ampere capacity: production runs on one paid `VM.Standard.E5.Flex` (1 OCPU, 6 GB, about 31 USD a month, first from the trial's credit), the only paid shape the code lets through,
  while a script goes on asking for the free Ampere VM; then the service moves there and the E5 is removed. With the E5 the budget's alarm is at 35, without it at 1 ([the guide](../../../operations/hosting.md#the-paid-e5-machine-until-there-is-room)).
- Without Ampere capacity each environment runs on two AMD micro VMs, with the limits of [T17's fallback](#t17-production-and-development-without-ampere-capacity).
- The images are built in CI for **both `arm64` and `amd64`** (the Ampere and the AMD shapes), pushed to GitHub's container registry, and
  pulled by digest; nothing is built on a VM.
- "A resource near its limit" (the VM's memory or disk) is read on the VM by a small check of the deployment, which tells the API; the
  admins are notified.

### The edge

- **Caddy** is the only process with public ports: **80** (sent on to HTTPS) and **443** (TCP, and UDP for HTTP/3). It routes `/api/*` (the
  WebSocket of the notifications included) to the API and everything else to the web app; the API, the runner and Redis have no public port.
- **Certificates:** Caddy's automatic HTTPS with **Let's Encrypt** (HTTP-01), for the production domain, its `www`, and development's
  subdomain on its own VM; renewed by Caddy, kept in its data directory on a **persistent volume**, so a restart does not ask for them again
  (and Let's Encrypt's limits are not spent). A renewal that fails is an admin notification.
- **TLS:** Caddy's defaults, which offer **X25519MLKEM768**; the configuration does not narrow the curves (record 0008, [9.8](../../phases/phase-9-service-design/9.8.md)).
  HSTS once the domain is final.
- The app relies on nothing of Caddy's own: the routes and the headers are plain HTTP, so Nginx could take its place with its own
  configuration.
- **ngrok** serves only the owner's machine, to receive a provider's webhooks (the payment gateway's, from 0.3.0) during development.

### The domain

- **Since 2026-12-31: production is on `quaerentor.com`** (the owner's decision of 2026-12-30, [16.13](../../phases/phase-16-service-hosting/16.13.md)), bought and with its DNS at Cloudflare, `A` records of the domain and of `www` with the proxy off. `quaerentor.dpdns.org` leads to it for a year by a rule at Cloudflare, and `quaerentor.eu.org` is waited for no longer. What is below is how it was before.
- **Since 2026-12-18: production is on `quaerentor.dpdns.org`** (the owner's decision, [16.8](../../phases/phase-16-service-hosting/16.8.md)), a free name of DigitalPlat with its DNS in a free Cloudflare
  zone, `A` records of the domain and of `www` with the proxy off, until `quaerentor.eu.org` is granted. `quaerentor.duckdns.org` is left: the word "duck" costs the service trust (in Ukrainian and Russian
  it also means a false news story). `pp.ua`, chosen first that day, was dropped: it shows its owner's data to everyone, and its suffix is known as a free one; a bought `.com` was offered and not taken.
  No redirect from the old name, which only the owner had used. The new DNS host holds the records DuckDNS could not; the pool still has no custom domain, and email stays as it was (16.7). **Risk:** `us.kg`,
  a sister suffix of DigitalPlat, was suspended for abuse, so nothing relies on the name beyond `SITE_DOMAIN` and the pool ([renewal and the move](../../../operations/service-deployment.md#2-a-move-to-another-name)).
- **Since 2026-12-17: `pp.ua` is not used** (the name below was replaced on 2026-12-18). Production starts on `quaerentor.duckdns.org`, the owner's free DuckDNS name, which with every name under it (`www` too)
  leads to production's server; `quaerentor.eu.org` is asked for and waits for an approval by hand (its DNS will be at deSEC). DuckDNS holds one address and one `TXT` record and no
  `CNAME`, `MX` or DKIM record, so no email is sent from this name and Cognito gets no custom domain: the sign-in uses what needs neither ([the guide](../../../operations/identity.md#10-the-pool-of-production)).
  The site's address is one setting, `SITE_DOMAIN`, and no code names a domain ([the guide of the service](../../../operations/service-deployment.md)).
- Production starts on the free **`pp.ua`** domain, and moves to the **`eu.org`** one when it is granted; development is a subdomain (`dev.`)
  of the same domain (Q33, record 0011).
- The records the service needs: `A` of the domain, `www` and `dev` to the VMs' reserved IPs; the custom domain of the Cognito pool (`auth.`,
  whose certificate AWS requires in ACM's `us-east-1`, validated by DNS); SES's DKIM, SPF and MAIL FROM records; Google Search Console's `TXT`.
  They are kept where each domain's delegation allows; Terraform manages them where that DNS host has a provider, and the guide lists them
  otherwise.
- **The move from one domain to the other** is a checklist in the deployment guide: the new records, Caddy's site address (new certificates
  are issued by themselves), Cognito's callback and sign-out addresses and its custom domain, SES's identity, the links of the website and the
  emails, the sitemap and Search Console; the old domain redirects to the new one for a year.

### Containers under Podman and Docker

- One `compose.yaml` per environment's set of services (and one for the owner's machine with PostgreSQL), using only what both `podman
  compose` and `docker compose` read: images by digest, named volumes, a private network, per-service environment files, memory limits,
  health checks and `restart: unless-stopped`; nothing of one runtime's own.
- On the VMs rootless **Podman**, as in 0.1.0, kept up by a systemd user service that starts the compose set at boot; Docker is the
  alternative with the same files ([10.6](../../phases/phase-10-service-foundation/10.6.md)).
- Persistent volumes: Caddy's data, Redis's append-only file. The rest is stateless and is replaced on every deployment.
- The environment files are written on the VM by the deployment from the secrets of the GitHub environment, as 0.1.0's are; the runners'
  private key (record 0008) is a file of the runner's environment only.

### Files (T16)

- One bucket per environment in Oracle's Object Storage, private, reached through its **S3-compatible** interface with a customer secret key
  of a user whose policy covers that bucket only, behind the `FileStorage` port.
- The store keeps an object's **key** only. The files are served from the service's own domain: the API answers `/api/files/<key>` from the
  bucket with long cache headers, so another storage is new credentials and one copy of the objects.
- The nightly dump of the database (record 0003) goes to a bucket of its own, with a lifecycle rule that deletes it after 30 days.

### The infrastructure as code (T14)

- **Terraform**, with only what OpenTofu also has: the `oci` and `aws` providers, no HCP Terraform, no feature newer than OpenTofu supports.
- **The state** in a bucket of Oracle's Object Storage through the `s3` backend (with its endpoint set to Oracle's S3-compatible address),
  which both tools read; it is versioned, and only the owner applies.
- **What it makes:** in Oracle, the network (a VCN, its subnets, the security lists with 22, 80 and 443), the VMs (Always Free shapes only:
  a variable check refuses any other), their reserved IPs, the buckets and their policies, and a budget alert at 1 USD; in AWS, the Cognito
  pools, clients, domains and triggers, SES's identities and its configuration set, the ACM certificate of the pool's domain, and an IAM user
  per environment for the API with only the calls it makes. Neon, the analytics and the DNS hosts without a provider are set by hand, and the
  guide lists them.
- **Every change** is `terraform plan` shown to the owner, then `apply` after the owner confirms, as phase 7 made the VM.
- `deploy/provision-oci.mjs` of 0.1.0 stays for the micro VM of 0.1.0 until it is retired; nothing new is added to it.

### T17: production and development without Ampere capacity

The owner's answer (2026-12-12):

- **Primary:** the Oracle account is upgraded to **Pay As You Go**, which keeps the Always Free resources free and is widely reported to make
  Ampere easier to get, guarded by the **1 USD budget alert**, Terraform making free shapes only, and no paid service turned on; and a
  **scheduled CI job** retries making the Ampere VM until there is capacity.
- **Production's fallback: the two AMD micro VMs** (1 GB and 1/8 OCPU each) of the main account, over the private subnet:

  | VM | Process | Memory it is given |
  | -- | ------- | ------------------ |
  | Web | Caddy, the only public entry: it serves the site and proxies `/api` to the backend VM | 64 MB |
  | Web | the web app (Next.js, standalone) | 384 MB |
  | Backend (no public port but SSH) | the API | 256 MB |
  | Backend | the runner, concurrency 1 | 320 MB |
  | Backend | Redis 8, 64 MB of data | about 96 MB |
  | Each | a minimal system with Podman | about 250 MB |

  About 920 MB in all on the larger of the two, with a **2 GB swap file** as a safety net, not as working memory. The API and the runner stay
  separate processes; one process for both is a later option, only if the memory runs out. The real limit is the 1/8 OCPU: enough for about
  50 users, with no headroom to grow.
- **Development's fallback:** the same layout on two micro VMs of a **second Oracle account** (the owner's decision), which keeps Q33's rule
  that development always has its own VM. Terraform takes that account as a second tenancy: a provider alias and a state of its own.
- The micro VM that runs 0.1.0 joins production's fallback only after production moves to the service ([16.5](../../phases/phase-16-service-hosting/16.5.md)).
  **Changed by the owner on 2026-12-19:** that VM runs `0.1.1`, which is supported, and is not reused for anything, a development environment
  included, until the owner says that `0.1.1` is out of support.
- **Changed by the owner on 2026-12-30:** production's server leaves the paid E5 machine, before that trial ends on 2027-01-01, for one Lightsail machine in the AWS account that holds the sign-in (`medium_3_0` in Frankfurt, deleted by a scheduler on a day given before its credit ends; [16.12](../../phases/phase-16-service-hosting/16.12.md), the code in `deploy/terraform/hosting-aws`). The buckets of the files and of the backups stay in Oracle's storage, and the VM of `0.1.1` where it is.
- Splitting the work across other free services (the web app on Cloudflare Workers, development on Google Cloud's e2-micro), the register's
  third option, is not taken.
- **The risk of the second account** is [R20](../risk-register.md): Oracle's Free Tier terms, as far as known, allow one free account per
  person, so it may be refused or reclaimed, and a breach could put the main account at risk too. The owner checks the terms before making it;
  development moves to the main account's Ampere share once there is capacity.

## Consequences

- **Easier:** one proxy that keeps its own certificates; one set of compose files for both runtimes; the cloud resources reviewed as a plan
  before any change; images that run on both shapes.
- **Harder:** the VMs are the service's single points of failure (no second host for production); a domain move touches five places, which
  the checklist holds; Terraform's state is one more secret to keep.
- **Risks:** [R7](../risk-register.md) and [R14](../risk-register.md): no Ampere capacity, or the account reclaimed (T17's answer); [R20](../risk-register.md): the second account.
  A domain refused or withdrawn: the bought `.com` of Q34.
- **Done by:** the compose files ([10.6](../../phases/phase-10-service-foundation/10.6.md)), the capacity ([16.1](../../phases/phase-16-service-hosting/16.1.md)),
  HTTPS ([16.2](../../phases/phase-16-service-hosting/16.2.md)), the deployment ([16.3](../../phases/phase-16-service-hosting/16.3.md)), the backups
  and the watch ([16.4](../../phases/phase-16-service-hosting/16.4.md)), the development environment (phase 19).
- The [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling) and the [deployment guide](../../../operations/deployment.md) name the hosting.

## Cited by

The tasks above, [R7](../risk-register.md), [R14](../risk-register.md), [R20](../risk-register.md), the [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling), the [deployment guide](../../../operations/deployment.md).
