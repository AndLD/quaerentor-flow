[← README](../../README.md)

# The service on its server

How the service of 0.2.0 runs on the servers of [the hosting guide](./hosting.md), by record [0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md).
The deployment of 0.1.0 (the news bot on its micro VM) has its own [guide](./deployment.md) and goes on as it was.

## 1. The address and HTTPS

The website's address is **one setting**, `SITE_DOMAIN` (the variable of the GitHub environment `production`); no code names a domain. Production starts on `quaerentor.duckdns.org`: it and every name under it
lead to the server. Caddy ([`deploy/service/Caddyfile.server`](../../deploy/service/Caddyfile.server)) serves HTTPS on it, sends `www.` and HTTP to it, asks Let's Encrypt for both certificates by HTTP-01, renews
them by itself and keeps them in a volume that outlives a new deployment. The API is under `/api`, a WebSocket passes through it, and the web app has everything else. HSTS waits for the final domain.

**A first try** spends none of the limits of Let's Encrypt: set the variable `CERTIFICATE_TRIAL` to `on` before the first deployment. Caddy then asks Let's Encrypt's staging authority
([`Caddyfile.trial`](../../deploy/service/Caddyfile.trial)), a browser warns of the certificate, and **the renewal is tried at once**: its log says `certificate renewed successfully` for both names, and again every few
minutes, which the staging authority allows. Then delete the variable and deploy once more: Caddy asks the production authority.

**The check from outside**, from your machine, with your domain for `<domain>`:

```bash
curl -sI http://<domain>/uk
```

`308` and a `Location` of `https://`. Then the certificate's issuer and days, and the API:

```bash
echo | openssl s_client -connect <domain>:443 -servername <domain> 2>/dev/null | openssl x509 -noout -issuer -dates
```

```bash
curl -s https://<domain>/api/ready
```

The service has no WebSocket endpoint yet: one passing through the edge is checked by [`edge.test.mjs`](../../deploy/service/edge.test.mjs), with the same Caddy and Caddyfile, and against the server once one exists.

## 2. The move to the final domain

`quaerentor.eu.org` is asked for and waits for an approval by hand; its DNS will be at deSEC. When it is granted:

1. At deSEC: `A` of the domain and of `www` to the server's address.
2. `SITE_DOMAIN` to the new name in the GitHub environment, then a deployment: Caddy asks for the new certificates by itself.
3. The old name redirects to the new one for a year (record 0006): add a block `<old domain> { redir https://<new domain>{uri} permanent }` to `Caddyfile.server`, by a pull request, with `SITE_DOMAIN_OLD`.
4. With Google on by then: the pool's callback and sign-out addresses (`-var site_url=…`, [the sign-in guide](./identity.md#7-the-sign-in-with-google)), and the redirect URI at Google.
5. With SES by then (16.7): the domain's identity, its DKIM, SPF and MAIL FROM records, and the pool's sender.
6. The links of the website, the emails and the sitemap, and Search Console's record.
7. HSTS, once the new domain has worked for a week.

## 3. A server, once

After [the hosting guide](./hosting.md). The deployment has a key of its own, which can only deploy, roll back and read the status ([`ssh-gate.sh`](../../deploy/service/server/ssh-gate.sh)):

```bash
ssh-keygen -t ed25519 -N '' -f ~/.ssh/quaerentor-deploy -C quaerentor-deploy
```

`prepare.sh` installs Podman and Docker Compose, opens the ports 80 and 443 to a user without root, clones the repository and admits that key. `<ref>` is the branch that has these scripts (`release/0.2.0` until 0.2.0 is in `main`):

```bash
ssh -i ~/.ssh/quaerentor-production ubuntu@<address> "sh -s -- https://github.com/<owner>/quaerentor-flow.git <ref> '$(cat ~/.ssh/quaerentor-deploy.pub)'" < deploy/service/server/prepare.sh
```

The server's host key, read over the connection you already trust, then the secrets of the GitHub environment `production`:

```bash
ssh -i ~/.ssh/quaerentor-production ubuntu@<address> "cat /etc/ssh/ssh_host_ed25519_key.pub" | awk -v h=<address> '{print h, $1, $2}' | gh secret set SERVICE_VM_HOST_KEY --env production
```

```bash
printf %s <address> | gh secret set SERVICE_VM_HOST --env production
```

```bash
printf %s ubuntu | gh secret set SERVICE_VM_USER --env production
```

```bash
gh secret set SERVICE_VM_SSH_KEY --env production < ~/.ssh/quaerentor-deploy
```

The environment `production` lets only `main` deploy. A development version from a release branch needs that branch admitted, which is the owner's decision; delete the rule once 0.2.0 is in `main`:

```bash
gh api -X POST repos/{owner}/{repo}/environments/production/deployment-branch-policies -f name='release/0.2.0' -f type=branch
```

## 4. The values

Fill `deploy/service/.env.production` (git ignores it) with the names of [`deploy/service/.env.example`](../../deploy/service/.env.example):

| Names | Where from |
| ----- | ---------- |
| `SITE_DOMAIN` | section 1 |
| `DATABASE_URL`, `DIRECT_DATABASE_URL` | Neon's console, the project's default branch (Frankfurt): the pooled and the direct connection string |
| `COGNITO_*`, `SESSIONS_KEY` | [the sign-in guide](./identity.md#10-the-pool-of-production); `COGNITO_DOMAIN` (the pool's address, optional) turns on the sign-in with Google, and the deployment derives `SITE_URL` from `SITE_DOMAIN` |
| `FILES_*` | [the hosting guide](./hosting.md#3-the-check), section 3, written into this file instead of the API's |
| `SECRETS_PUBLIC_KEY`, `SECRETS_PRIVATE_KEYS` | a new pair of production ([README](../../README.md#the-keys-of-the-secrets)); keep the private key's backup as it says |
| `CERTIFICATE_TRIAL`, `COGNITO_DOMAIN`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `LOG_LEVEL` | optional |

Then send them; names only are printed. No `--prune`:

```bash
node deploy/sync-github-env.mjs production --file deploy/service/.env.production --example deploy/service/.env.example
```

## 5. Deploy, check, roll back

A merge into `main` deploys by itself (the workflow [Deploy](../../.github/workflows/deploy.yml), jobs `service-*`: an image per deployable for `amd64` and `arm64`, then [`service.sh`](../../deploy/service/server/service.sh) on the server). By hand, from a release branch or `main`:

```bash
gh workflow run deploy.yml --ref release/0.2.0
```

The server starts Redis and the API (which applies the migrations), turns the **waiting list** on if nobody has set the switches yet, then starts the rest. A release that does not become healthy gives way to the one before, and the run fails.
A rollback by hand (the database's migrations are not undone; Neon can restore a moment of the database):

```bash
gh workflow run deploy.yml --ref release/0.2.0 -f action=rollback
```

On the server, over your own key, `~/quaerentor/deploy/service/server/service.sh` with `status`, `logs api`, `stop` or `up`; a reboot starts the current release by itself.

**Let a person in.** They sign up and sign in once, then, with the limits to raise (the Free plan allows 2 runs a day and no fixed item; limits given replace those raised before):

```bash
ssh -i ~/.ssh/quaerentor-production ubuntu@<address> quaerentor/deploy/service/server/service.sh account admit <email> --runs-per-day 24 --fixed-items 5
```

**Make the first super-admin** (record 0005, task 13.1): once, for the owner's account, after it has signed up and signed in once; the email is typed here and kept nowhere else. After that, only an admin gives roles, in the admin area:

```bash
ssh -i ~/.ssh/quaerentor-production ubuntu@<address> quaerentor/deploy/service/server/service.sh account first-super-admin <email>
```

After the first deployment: the check of section 1, a sign-up whose code arrives, and **a photo** saved in the cabinet's settings, shown after a reload, one object more in the bucket ([hosting guide](./hosting.md#3-the-check)).

## 6. The move to a second server

With the addresses of [the hosting guide](./hosting.md#the-paid-e5-machine-until-there-is-room) (`e5-and-ampere`, then `ampere-and-e5`):

1. `prepare.sh` on the new server (section 3), by its temporary address; set `SERVICE_NEXT_VM_HOST` and `SERVICE_NEXT_VM_HOST_KEY` as above.
2. `gh workflow run deploy.yml --ref <ref> -f server=next`: the same release **stands by**, with no runner (nothing publishes twice) and plain HTTP on the server itself. Check it through `ssh -L 8080:127.0.0.1:80 ubuntu@<temporary address>` and <http://localhost:8080>.
3. `service.sh stop` on the old server, then the plan `ampere-and-e5` moves the address.
4. Set `SERVICE_VM_HOST_KEY` to the new server's (the address stays) and run a normal deployment: it takes over, with a new queue whose schedules the API makes again, and asks Let's Encrypt for new certificates.

