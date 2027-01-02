[← README](../../README.md)

# The service on its server

How the service of 0.2.0 runs on the servers of [the hosting guide](./hosting.md), by record [0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md).
The deployment of 0.1.0 (the news bot on its micro VM) has its own [guide](./deployment.md) and goes on as it was.
The store of the payment gateway, its keys and its webhooks have [a guide of their own](./payments.md).

## 1. The address and HTTPS

The website's address is **one setting**, `SITE_DOMAIN` (the variable of the GitHub environment `production`); no code names a domain. Production is on `quaerentor.com` since 2026-12-31, bought
at Cloudflare with its DNS there: `A` records of the domain and of `www`, with the proxy off, lead to the server's static address. Caddy ([`deploy/service/Caddyfile.server`](../../deploy/service/Caddyfile.server)) serves HTTPS on it, sends `www.` and HTTP to it, asks Let's Encrypt for both certificates by HTTP-01, renews
them by itself and keeps them in a volume that outlives a new deployment. The API is under `/api`, a WebSocket passes through it, and the web app has everything else. HSTS comes once the name has worked for a week ([16.13](../development-plan/phases/phase-16-service-hosting/16.13.md)).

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

**How the visitor's address reaches the service** (I-214). The limits per network address (the pages of the bots library, the sign-up, the test runs without a key) count the address that Caddy took the connection from. Under rootless Podman 4.9 a published port is forwarded by `rootlessport`, which opens each connection anew from inside the container network, so a Caddy behind a published port saw `127.0.0.1` for every visitor until `0.2.9`, and each limit was one limit for everyone. Now **Caddy alone is on the host's own network** (`network_mode: host` in [`compose.server.yaml`](../../deploy/service/compose.server.yaml)): it listens on the ports 80, 443 (TCP, and UDP for HTTP/3) and, on the loopback, its admin port 2019 itself, so it reads the visitor's address from the connection, for IPv4 and IPv6 and over HTTP/1.1, HTTP/2 and HTTP/3, with nothing in between. It never trusts a header of the visitor's: `reverse_proxy` replaces `X-Forwarded-For` with the address it saw (no `trusted_proxies` is set) and the routes drop `Forwarded` and `X-Real-IP`, and the API takes the last entry of the header from the proxy alone (`API_TRUSTED_PROXIES`, `API_PROXY_HOPS`, I-161). Caddy reaches the API and the web app through two ports that are published **on the server's loopback only** (`127.0.0.1:3001` and `127.0.0.1:3000`; the Caddyfiles read them from `API_UPSTREAM` and `WEB_UPSTREAM`, which are `api:3001` and `web:3000` in a compose network of its own, the local one), so no other machine reaches them, and Redis and the runner publish nothing. What a process of the server itself can do is unchanged in kind: the admin port of Caddy, which has no login, is now on the server's loopback, where it was inside Caddy's own network, so any local user of the server can reach it (the server has the one user; the containers cannot, which the rehearsal checks). A rollback to a release before `0.2.9` answers 502 under `/api` for a short while, until the web is healthy again and Caddy is replaced. `CADDY_BIND` (in `stack.env`; empty on a server, which means every address) says which addresses Caddy listens on: the rehearsal and a server that stands by give it the loopback. Nothing is done by hand on the server for it, and the deployment is as long as before (Caddy stops and starts again as it always did). **Going back** to a release before `0.2.9` starts that release's own compose file: its Caddy is behind a published port again and the address of every visitor is `127.0.0.1` again, so the limits are one limit for everyone; nothing else changes. After the first deployment of `0.2.9` (the script of the release before it writes the file `stack.env`, with `0.0.0.0`) Caddy listens on IPv4 only, as before; from the second deployment on it listens on IPv6 too. **Check it from outside,** from two machines of different addresses (the library's limit is 120 openings of a page in a minute, so use a script and stop after 130):

```bash
for i in $(seq 1 130); do curl -s -o /dev/null -w '%{http_code}\n' https://<domain>/api/bots-library/bots/00000000-0000-4000-8000-000000000000; done | sort | uniq -c
```

The first machine is answered `404` 120 times and `429` after; the second machine, asked at the same minute, is answered `404`. [`rehearsal.sh`](../../deploy/service/server/rehearsal.sh) does the same in CI, under Podman 4.9 on Ubuntu 24.04, with a limit of 3, from the addresses `127.0.0.2` and `127.0.0.3` (and `::1`) of the runner's loopback, with a forged `X-Forwarded-For`.

## 2. A move to another name

Production moved from `quaerentor.dpdns.org` to `quaerentor.com` on 2026-12-31 ([16.13](../development-plan/phases/phase-16-service-hosting/16.13.md), record [0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md#the-domain)).
**The old name leads to the new one until 2027-12-31** by a rule at Cloudflare and no code: a Redirect Rule in the zone of the old name, for all incoming requests, dynamic, `concat("https://quaerentor.com", http.request.uri.path)`, 301, with the query kept, and both `A` records of the old name with the proxy **on**, without which the rule does not run. A rule made in the zone of the new name does nothing. This checklist holds for a move between any two names.

1. At the DNS host of the new name: `A` of the domain and of `www` to the server's reserved address, **with no proxy in front** (at Cloudflare, "DNS only"): the server has certificates of its own, and the API would
   see the proxy's addresses in place of the visitors'. Change nothing else until `dig +short <domain>` and `dig +short www.<domain>` answer that address.
2. Decide on the old name. Without a redirect it stops answering at the deployment of step 3. Once others than the owner have used it, it redirects to the new one for a year (record 0006): a pull request
   adds to `Caddyfile.server` a block `<old domain> { redir https://<new domain>{uri} permanent }`, with the variable `SITE_DOMAIN_OLD` it needs, and the old name's records stay.
3. `SITE_DOMAIN` to the new name in the GitHub environment `production`, then a deployment ([section 5](#5-deploy-check-roll-back)): Caddy asks for both new certificates by itself.
4. **Right after it, the pool's callback address,** with the sign-in with Google on: until then a sign-in with Google fails, one with a password works. Only the client's `callback_urls` changes.
   - The normal way is Terraform ([the sign-in guide](./identity.md#10-the-pool-of-production)): in a window prepared as in [its section 12](./identity.md#12-the-emails-through-amazon-ses-the-owners-sitting-task-167), which gives the plan both Google values (without them it takes Google out), a plan of the production pool with `site_url` in `production.tfvars` set to `https://<new domain>`.
     Read it: the client changes in place, nothing is destroyed or replaced.
   - Without Google's client secret at hand, through AWS's API: `aws cognito-idp describe-user-pool-client`, then `update-user-pool-client` with **every field the first returned** that the second takes, `--callback-urls` changed:
     a field left out falls back to its default. Describe the client again and compare: no other field has changed, and a later Terraform plan has nothing to do for the client. The answer holds the client's secret: keep it out of the repository.
5. Google's own console needs no change: it knows only the pool's `/oauth2/idpresponse` address.
6. **With SES on by then (16.7),** the domain that the emails come from. **AWS is not asked again:** its production access belongs to the account in a region, and a new domain in the same region is only verified
   ([AWS](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) says the first and describes nothing more for a new domain). The key, the configuration set, the topic and the accounts of the pool stay.
   Terraform holds one `email_domain`: a changed one **removes the old identity before the new one is verified**, so the order below matters. Between b and d no email of the service goes out, and an email that SES refuses **is tried again only for a passing reason** (no answer, too many requests, an error of its side: six tries over about an hour, [record 0004](../development-plan/cross-cutting/decisions/0004-the-queue.md)); an unverified domain is a lasting failure, so **an email that fails in this gap ends among the failed jobs of the emails queue** (the admins see it; the notice in the cabinet stays, and an email with no notice, such as the approval of the waiting list, is lost unless an admin puts the job back after d): choose a quiet hour. Once strangers depend on the emails, first change `email.tf` to hold both domains, and there is no gap.
   Each plan is made in a window prepared as in [section 12 of the sign-in guide](./identity.md#12-the-emails-through-amazon-ses-the-owners-sitting-task-167), with the export of its step 9, and is applied only when it says what is written here.
   - a. **The codes back to Cognito's sender** (50 a day): take `pool_email_sender` out of `production.tfvars`. The plan: 1 to change (the pool's `email_configuration`), 0 to destroy.
   - b. **The new domain:** `email_domain` in `production.tfvars`. The plan: 2 to add and 2 to destroy (the domain's identity and its MAIL FROM, replaced), 1 to change (the policy of the key, which may send from the new address alone). A pool or a client that `must be replaced`: stop.
   - c. **The six records** of `terraform output EMAIL_DNS_RECORDS` at the DNS host of the new name (section 12, step 3), until SES says **Verified** (minutes, up to 72 hours).
   - d. **The sender of the service:** the new `EMAIL_FROM` in `.env.ses`, sent as in section 12, step 7, and a deployment.
   - e. **The delivery reports,** once the API answers at the new name: a plan with `-replace='aws_sns_topic_subscription.api[0]'`, since Terraform does not see the changed address by itself. The plan: 1 to add, 1 to destroy. SNS then says **Confirmed**.
   - f. **The codes back to SES,** only when the new domain is Verified: `pool_email_sender = "SES"` again. The plan: 1 to change, 0 to destroy. The check is that of section 12, step 11.
   - g. The old domain's records go last. A new domain has no reputation yet: the first emails may land in spam.
7. The links of the website, the emails and the sitemap, and Search Console's record. **The address of support:** Email Routing of the new zone (Email, Email Routing: enable it, which adds its three `MX` and its SPF; the custom address `support@<new domain>` to the same destination, already verified), a message sent to it from outside, then `LEGAL_CONTACT_EMAIL` (and `SUPPORT_EMAIL` where it is set) to the new address and a deployment. While the old name redirects, the old zone's Email Routing stays, so that a mail to the old address still arrives.
8. The checks: those of [section 1](#1-the-address-and-https) from outside, for the domain and `www`; a sign-in with the password and one with Google; `/admin`; and the alarm's watch is quiet and asks the new address
   ([section 7](#7-backups-and-the-watch)). Sessions do not move with the name: everyone signs in again. Then the old name can be deleted at its DNS host, unless it redirects.
9. HSTS, once the final name has worked for a week.

**Keeping the names.** `quaerentor.com` is renewed by Cloudflare by itself while its automatic renewal is on and the card is valid; it is registered until 2027-12-30. The old name must be kept for the year of its redirect. A name of DigitalPlat is held until the expiry date its dashboard shows in the **Domain List**. Set a reminder a month before that date and renew the name in the dashboard;
the provider's terms can change, so read what it shows then. After a renewal, set the reminder for the new date. **The risk:** `us.kg`, a sister suffix of the same provider, was suspended for abuse,
and `dpdns.org` could be too. So no link, email or setting relies on the name beyond `SITE_DOMAIN` and the pool, and this checklist is the way out.

## 3. A server, once

After [the hosting guide](./hosting.md). The deployment has a key of its own, which can only deploy, roll back and read the status ([`ssh-gate.sh`](../../deploy/service/server/ssh-gate.sh)):

```bash
ssh-keygen -t ed25519 -N '' -f ~/.ssh/quaerentor-deploy -C quaerentor-deploy
```

`prepare.sh` installs Podman, Docker Compose and `age` ([section 7](#7-backups-and-the-watch)), opens the ports 80 and 443 to a user without root, clones the repository and admits that key. `<ref>` is the branch that has these scripts (`release/0.2.0` until 0.2.0 is in `main`):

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
| `COGNITO_ADMIN_ACCESS_KEY_ID`, `COGNITO_ADMIN_SECRET_ACCESS_KEY` | optional, both or none: the key of the reset of a person's multi-factor sign-in ([identity guide, section 11](./identity.md#11-the-reset-of-a-persons-multi-factor-sign-in)); with none the reset answers that signing in is not available |
| `EMAIL_FROM`, `SES_REGION`, `SES_CONFIGURATION_SET`, `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY`, `EMAIL_EVENTS_SECRET`, `EMAIL_EVENTS_TOPIC_ARN` | optional: the service's own emails through Amazon SES and the events of its bounces and complaints ([identity guide, section 12](./identity.md#12-the-emails-through-amazon-ses-the-owners-sitting-task-167)). The address and the region are set together, the key's two values together and only with them, the secret of the events with the topic's ARN and the topic with the secret; a part of them stops the API at its start, and the deployment refuses it first, naming the missing one. With none, the service only logs its emails. With the address, the deployment writes `SITE_URL` from `SITE_DOMAIN` for the emails' links |
| `CREEM_TEST_API_KEY`, `CREEM_TEST_WEBHOOK_SECRET`, `CREEM_LIVE_API_KEY`, `CREEM_LIVE_WEBHOOK_SECRET` | optional, secrets, each store's two together ([the payments guide, section 7](./payments.md#7-on-production-with-buying-closed)): with none the service sells nothing, with the test pair alone (`0.3.0`) the page of test payments works and buying stays closed; the live pair is the owner's after the gateway's review. A key in the other store's place, one value of a pair or one secret for both fails the run before the server is touched. The owner's command sends them with `--only`, names only |
| `FILES_*` | [the hosting guide](./hosting.md#3-the-check), section 3, written into this file instead of the API's |
| `SECRETS_PUBLIC_KEY`, `SECRETS_PRIVATE_KEYS` | a new pair of production ([development guide](../engineering/development.md#the-keys-of-the-secrets)); keep the private key's backup as it says |
| `ALARM_TELEGRAM_TOKEN`, `ALARM_TELEGRAM_CHAT` | leave empty: both are secrets of the repository already (section 7, the outside check), which the deployment passes to the API alone, for [the service's own alarms](../product/administration.md#the-alarm-chat). Without both, the alarms are off and the run warns |
| `SUPPORT_EMAIL` | optional, a variable: the address of support, `support@quaerentor.com`; empty, the contact of the legal pages (`LEGAL_CONTACT_EMAIL`) stands in (section 5, the address of support) |
| `CERTIFICATE_TRIAL`, `COGNITO_DOMAIN`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `LOG_LEVEL` | optional |
| `SERVICE_CANDIDATES_CLEANUP_ENABLED`, `SERVICE_CANDIDATES_CLEANUP_DAYS` | optional, off when empty: `true` and the age in days of the clean-up of the candidate records (section 5, I-176); the names differ from the VM's on purpose |

Then send them; names only are printed. No `--prune`:

```bash
node deploy/sync-github-env.mjs production --file deploy/service/.env.production --example deploy/service/.env.example
```

## 5. Deploy, check, roll back

A merge into `main` deploys by itself (the workflow [Deploy](../../.github/workflows/deploy.yml), jobs `service-*`: an image per deployable for `amd64` and `arm64`, then [`service.sh`](../../deploy/service/server/service.sh) on the server). By hand, from a release branch or `main`:

```bash
gh workflow run deploy.yml --ref release/0.2.0
```

The server starts Redis and the API (which applies the migrations), turns the **waiting list** on if nobody has set the switches yet (tried up to three times, ten seconds apart, so that one failed connection to the store takes no release back), then starts the rest. A release that does not become healthy gives way to the one before, and the run fails.
**What a deployment does to a run at work** (I-249, from `0.2.17`; the containers that are stopped are the ones whose code counts). At the stop signal the API and the runner stop taking jobs, let the jobs at work end for up to 3 seconds, and give back to the queue what is still at work, **at once and as no stall and no try**; the whole stop is bounded to 5 seconds, inside the 10 that a container is given. The next runner, which the deployment starts, takes the job up in seconds. A run in its **search or its writing starts that stage again from its start** (not from the middle), and a run that was **publishing** ends its job between two messages and sends, when it is taken up, only the messages that have no id saved: **no post goes out twice**. The stop never counts as a stall, so a second stop soon after the first cannot lose the run, and **a deployment no longer has to wait for a moment with no run**. A message that is **in flight** when the stop comes (Telegram's answer awaited) is waited for 2 seconds; past that it is counted as **unanswered**, as one that Telegram did not answer in time is: it is saved so and **never sent again**, though it may have gone out, and its channel shows the post as not whole, which its user may send again by hand; the job then ends at the next message and is given back. Two cases remain as they were: (1) a publishing job that is still in the middle of a database write or a message after the 3 seconds is not given back, since a runner that took it at once could send that message again: it stays held by its lock, and the queue takes it as stalled after about a minute, which a second stop in that minute turns into a failed run; (2) a container that is killed (code 137), a crash or a reboot gives nothing back, the queue takes the job as stalled after about a minute as before. The API's own jobs (emails, notices) are given back the same way. **The first deployment that brings this change stops containers of the older version, which do not give anything back:** a run at work during it is held by its dead worker for about a minute, then read again from the start of its stage, and is lost if it is stopped twice in that minute, so that deployment is still made between two scheduled runs (the note of the release says it); the deployment after it is the first that needs no such care. The log of each stop with a job at work says `the queue was stopped with jobs at work` with how many were given back and how many held; the runner's `service.sh logs runner` shows it.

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

**The service's own keys** of the test runs ([record 0013](../development-plan/cross-cutting/decisions/0013-the-test-mode.md)): the keys of Gemini and Tavily that the test mode spends, one or more of each. A key is read from standard input, so that it is in no command line and no history, checked with its provider and kept encrypted; `--cap` is the most requests of its period (a day for Gemini, read in AI Studio for the key's project; a month for Tavily), less a margin, and without it 400 and 900. A paid key is added with its prices, in millionths of a dollar (`--input-price` and `--output-price` of a million tokens, `--request-price` of a request), so that its cost is counted.

```bash
ssh -i ~/.ssh/quaerentor-production ubuntu@<address> quaerentor/deploy/service/server/service.sh account service-key add gemini <label> < <file with the key>
ssh -i ~/.ssh/quaerentor-production ubuntu@<address> quaerentor/deploy/service/server/service.sh account service-key list
```

A spent key comes back with its next period, a refused one only by `service-key put-back <id>`; `service-key remove <id>` removes a key and its counts. A key is added once, whatever it is called. With no key that has room, no test run starts. Add a key of Tavily too: a test run of a bot that searches only Tavily finds nothing without one. The admin area's dashboard shows each key's check and use and the Telegram bot's check, takes a key out of use and puts it back, and changes the limits of the test mode below (`defaults.manage`); limits saved there take the place of the environment's.

A user gets 5 test runs in all, 3 in a day, and the service 40 in a day. A run that failed is none of the user's tries, but a user starts no more than 6 in a day, the failed ones too (`TEST_RUNS_PER_USER`, `TEST_RUNS_PER_USER_A_DAY`, `TEST_RUNS_A_DAY`, `TEST_RUNS_STARTED_PER_USER_A_DAY` of the API's environment change them). One network address gets 5 test runs in a day, 15 of the service's 40 are kept for users who have seen no test post yet, and a user's topics are judged at most 10 times in a day (`TEST_RUNS_PER_ADDRESS_A_DAY`, `TEST_RUNS_KEPT_FOR_NEWCOMERS`, and `TEST_JUDGEMENTS_PER_USER_A_DAY`, which the runner reads too). The address is told by the `X-Forwarded-For` that the edge sets, and the API reads it only on a connection from a trusted proxy (the machine and the private networks unless `API_TRUSTED_PROXIES` of the API names others; the API's port is published on the server's loopback alone, so only the edge reaches it, I-214). With a CDN or another proxy in front of the edge, set `API_PROXY_HOPS=2` of the API, and trust the CDN's header in the edge's configuration, or every user is one address; with the one edge proxy that every deployment has today nothing is set (I-161). The open routes of the bots library have a limit by address too: 120 openings of its pages and 600 requests of any kind in a minute (`LIBRARY_PAGES_PER_MINUTE`, `LIBRARY_REQUESTS_PER_MINUTE` of the API's environment; both are optional and nothing is set on production). The web application passes the visitor's `X-Forwarded-For`, as the edge wrote it, to the API, so the address counted is the visitor's; with a CDN in front, `API_PROXY_HOPS=2` serves the library's limit as it serves the sign-up's (I-198). A bot set up from a sentence has limits of its own: 10 for a user in one window of 24 hours from their first request, and 60 a day on the service's keys for all of them (`BOT_IDEAS_PER_USER_A_DAY`, `BOT_IDEAS_A_DAY` of the API's environment). The records of the candidates of the runs are always made, and the clean-up that deletes those of finished runs older than `CANDIDATES_CLEANUP_DAYS` (30 by default) is off: set the variable `SERVICE_CANDIDATES_CLEANUP_ENABLED` to `true` in the environment `production` (and `SERVICE_CANDIDATES_CLEANUP_DAYS` for another age than 30) and deploy again, and the deployment gives the runner alone its `CANDIDATES_CLEANUP_ENABLED` and `CANDIDATES_CLEANUP_DAYS` (I-116, I-176; the table of a free-tier database is the one that grows fastest). Never set `CANDIDATES_CLEANUP_ENABLED` or `CANDIDATES_CLEANUP_DAYS` there for it: those two names belong to the process of the VM, which would take the value. A test run that searches the web too spends the service's Tavily key: 2 of a user in all and 5 of the service in a day (`TEST_WIDER_RUNS_PER_USER`, `TEST_WIDER_RUNS_A_DAY`); the credits it may take in a month are the cap of that key, given when it is added, for example 70 while the owner's bots run on the same account.

**Who answers in the legal pages** (task 14.5, I-155): the terms of use and the privacy policy name the operator of the service. Set the secrets `LEGAL_OPERATOR_NAME` and `LEGAL_CONTACT_EMAIL` of the GitHub environment `production` (the workflow Deploy passes them to the API; the runners read `LEGAL_CONTACT_EMAIL` too since `0.2.12`, for the answer of the service's Telegram bot to a reader who writes to it) before the release that opens the sign-up; they never go in the repository. Until both are set the pages say that the service is not open yet, no new person can sign up, and no one is asked to accept. `LEGAL_OPERATOR_ADDRESS`, a postal address, is a third secret that is optional: the pages show it only when it is set.

**The address of support** (task [18.8](../development-plan/phases/phase-18-support-and-incidents/18.8.md), [the product](../product/support.md#the-address-of-support)): people write to `support@quaerentor.com`, never to one admin. "Report this bot" of a public bot, the answers of the service's Telegram bot to a reader and the page "Report a problem" read it from one place, the notice of `/api/legal` (`support`); the web server reads it at every request, so a change needs a deployment of the setting and no new image. It is the variable `SUPPORT_EMAIL` of the GitHub environment `production` (a public value, so a variable and not a secret; the API and the runners both read it); **where it is not set, it is the contact of the legal pages (`LEGAL_CONTACT_EMAIL`)**, which is how production works at first, and the deployment refuses a value that is no email address. With neither set, the link of "Report this bot" leads to the terms of use and the bot sends the reader to the person who sent them the link.

- **The mailbox is done** (the owner, 2026-12-31): at Cloudflare, Email Routing of the zone `quaerentor.com` forwards `support@quaerentor.com` to a mailbox made for it, which is never named in the repository; the `MX` records and the SPF `TXT` that Email Routing adds are at the root of the zone, and Cloudflare has verified the address that receives. A message sent to it from outside arrived. It lives beside Amazon SES ([the sign-in guide, section 12](./identity.md#12-the-emails-through-amazon-ses-the-owners-sitting-task-167)) with no clash: SES only sends, its DKIM records are `CNAME`s under `_domainkey`, its MAIL FROM name is the subdomain `mail`, which has an `MX` and an SPF of its own, and the `_dmarc` record is another name; the root's `MX` and SPF are Email Routing's alone. What comes by email stays in the mailbox and is not on the admins' page.
- **An answer goes from the owner's own address** until SES may send as `support@quaerentor.com`, which [16.7](../development-plan/phases/phase-16-service-hosting/16.7.md) brings. Then the mailbox's "send as" or a reply from the service's own sender is chosen; until then no one is told that an answer comes from the address.
- **It moves with the domain** (section 2, step 7): Email Routing is a setting of the zone, so a new name has none until it is set up there.
- **The contact of the legal pages becomes the same address with the release of `0.3.1`**, so that no page of the website shows the owner's own mailbox. The orchestrator of the cut does it, as a setting and not a part of the texts (nobody is asked to accept anything again):
  1. Before it, `gh secret list --env production` shows `LEGAL_CONTACT_EMAIL` (a value is never printed), and `gh variable list --env production` does not show `SUPPORT_EMAIL` (if it does, its value is the address already and only step 3's check remains).
  2. `gh secret set LEGAL_CONTACT_EMAIL --env production --body 'support@quaerentor.com'`, then the workflow Deploy for the cut's tag: the API and the runners take it with the containers' restart, and nothing else changes.
  3. After the deployment, from outside: `curl -s https://quaerentor.com/api/legal` shows `"support":"support@quaerentor.com"` and the same address as the owner's email; the pages `/terms`, `/privacy` and `/cookies` of every language name only that address (the owner's own is on no page: search the three pages for it, in each language); a public bot's "Report this bot" opens a message to it; the service's Telegram bot answers a reader who writes to it with it ([the readers' guide](./readers.md#a-person-asks-to-be-deleted-or-asks-what-is-kept)); a message sent to the address from outside reaches the mailbox.
  4. **Back:** `gh secret set LEGAL_CONTACT_EMAIL --env production` with the old value (the owner has it) and a deployment; `SUPPORT_EMAIL` is set apart from it only on the day the two differ, and then it is a variable with the address of support alone.

**The "Support us" link** (task 14.8; hidden for now, the owner, 2026-12-24): set the variable `SUPPORT_URL` of the GitHub environment `production` to the address of the donation service (an https address, a public value, so a variable and not a secret), then deploy; the header, the footer and the landing page then show the link, opening it in a new tab. Empty, the link is nowhere on the site. The web server reads it at every request, so a change needs a deployment of the setting and no new image.

**Umami** (task 14.12, Q26): the website is measured by Umami's cloud on its free plan, only for the visitors who allow analytics in the cookie notice, and only on the public pages. In Umami add a website for the service's domain, then set the variable `UMAMI_WEBSITE_ID` (the site's UUID) of the GitHub environment `production`, and deploy: with the id alone the website loads the script of Umami's cloud, `https://cloud.umami.is/script.js`. `UMAMI_SCRIPT_URL` (an https address) is optional, for a self-hosted Umami only, and the deployment and the web server refuse it with no id. Both are public values, so variables and not secrets. The web server reads them at every request, so a change needs a deployment of the setting and no new image. Empty, nothing is loaded and no cookie notice shows. The analytics page of the admin area links to the site's statistics at the script's own address (`/websites/<id>`): an admin needs the permission `analytics.view` there, and an account in Umami to see them.

**Sentry** (task 18.7, record 0010): the errors of the code of the API, the runner and the website (its server and its pages) are reported to Sentry's free cloud plan in its **EU region**, in one project called `quaerentor`. In the project's settings copy the client key's address (Client Keys (DSN)), which looks like `https://<key>@o<id>.ingest.de.sentry.io/<project id>`, and set it as the **variable** `SENTRY_DSN` of the GitHub environment `production` (a write-only address, so not a secret), then deploy; the deployment and the three processes refuse any address that is not `*.ingest.de.sentry.io`. Empty, nothing is reported and everything else works. Only errors are sent: no traces, no logs, no replays, no profiles, none of Sentry's AI. Each carries the correlation id of the request or the job it broke, the version of the release (the image's `APP_VERSION`, which the workflow Deploy sets from the root `package.json`) and the part it came from (`api`, `runner`, `web`, `web-browser`), with its type, its message and its stack cleaned of keys, tokens, emails, network addresses and the query of an address, and nothing of a person: no user, no request, no header, no cookie, no body, no breadcrumb, no host. The pages send only the errors of their own scripts, to the one address of the setting, and set no cookie. **Set in the project, by the owner:** switch on "Prevent Storing of IP Addresses" and keep "Data Scrubber" and "Use Default Scrubbers" on (Settings, Security & Privacy of the organization): the service sends no address of a visitor, but the connection itself carries one, and these settings make Sentry drop it. **No source maps are sent** (that needs an auth token of its own): the stacks of the website's pages name the minified chunks, so an error of a page shows a chunk and a position and no source line, while the API's and the runner's stacks are those of the compiled files. The web server reads the setting at every request, so a change needs a deployment of the setting and no new image.

**The search engines** (task 14.13, Q26): the site publishes `/sitemap.xml` (each public page in both languages, naming the other) and a `/robots.txt` that keeps the engines out of the cabinet, the admin area, the API and the pages of the accounts, only while the variable `SEARCH_INDEXING` of the GitHub environment `production` is `on`; the deployment then gives the web server `SITE_ORIGIN=https://<SITE_DOMAIN>`. Empty (the default, and the only value in any other environment, so the development environment of 19.5 is never listed), `robots.txt` disallows everything and the sitemap is empty. Both are read at every request: a change needs a deployment of the setting and no new image. The owner's part: add the domain in Search Console as a **Domain** property with their own Google account, add its TXT record at the DNS host (Cloudflare), press Verify, then send the sitemap's address `https://<SITE_DOMAIN>/sitemap.xml`. The record is DNS's and the site needs nothing for it; the optional variable `SEARCH_CONSOLE_CODE` (the part of the record after `google-site-verification=`) makes every page carry the same token as a verification tag, for the property of the kind "URL prefix". A new public page is listed in `SITEMAP_PATHS` of `apps/web/src/lib/site/pages.ts`.

**The service's Telegram bot** ([record 0013](../development-plan/cross-cutting/decisions/0013-the-test-mode.md)): users join it to get their test posts. Make one bot for each environment with BotFather, apart from the alarm's; put its name (without the `@`) in the variable `SERVICE_TELEGRAM_BOT_NAME` of the GitHub environment and its token in the secret `SERVICE_TELEGRAM_BOT_TOKEN`, then deploy. Set no webhook for it: the runner reads its updates by long polling. Without both, the settings page offers no joining.

**Making users' bots for them** (21.10): in BotFather's Mini App, open the service's bot and turn on **Bot Management Mode**; without it the link that makes a new bot does nothing for the user. The service's bot can then read the token of every bot it made, so its token is as sensitive as the runners' private key (risk [R22](../development-plan/cross-cutting/risk-register.md)). **If it leaks:** revoke it in BotFather (`/revoke`), set the new one in `SERVICE_TELEGRAM_BOT_TOKEN` and deploy, then run `node apps/runner/dist/replace-bot-tokens.js` in the runner's container with its environment: every bot the service made gets a new token, which the destinations that use it take at once, and the old ones stop working. It prints how many it replaced and the usernames it could not.

**If Telegram blocks or limits the service's Telegram bot** (task 21.13, risk [R23](../development-plan/cross-cutting/risk-register.md)): the users' digests wait, no run that has the digest alone starts, no bot is made by the link, and each user of a digest is told in the cabinet and by email (the alarm chat is told by its own bot). The look at the bot runs every 15 minutes, so the users are told within that time, and told no more until it answers again. To replace it: make a new bot with BotFather as above and set `SERVICE_TELEGRAM_BOT_NAME` and `SERVICE_TELEGRAM_BOT_TOKEN`, then deploy. Users' chats are with the old bot, so each user joins the new one again from the settings page or from the card of the digest (a bot with the digest alone is paused until they do, and is resumed when they join); tell them by a notice of the admin area. A user can always go on with a channel and a Telegram bot of their own made by BotFather, which the service's bot does not touch.

**The keys of the data requests are bound to their addresses** (task [22.2](../development-plan/phases/phase-22-shared-bots/22.2.md)): a key is sent only to the origins it was given for, which a record seals with the value, and the keys saved before 0.2.11 have none. Each runner binds them to the addresses of their bot's newest settings when it starts, before it takes a run, so a deployment needs nothing of the owner; the command is `docker exec <runner container> node apps/runner/dist/bind-request-secrets.js`, which prints `moved: <n>, not opened: <n>` and may be run again (the second run moves 0). Until a key is bound, a run leaves out the item that uses it. **Going back to 0.2.10:** run `node apps/runner/dist/bind-request-secrets.js back` in a runner of 0.2.11 first, which gives each key the plain form that 0.2.10 reads as the value (it prints the count and may be run again); without it 0.2.10 would send the sealed form as the key. A key that the owner gives while 0.2.11 runs has the new form too, so the command is run after the last of them, and the keys of 0.2.11's last hours are bound again when it starts again.

**Rotating the key pair of the secrets** ([record 0008](../development-plan/cross-cutting/decisions/0008-secrets-and-costs-of-users-bots.md), I-124; when a private key leaks, or the scheme moves to a new algorithm): every stored token and key (the users' keys of the search service and of the model, the tokens of destinations and of the users' Telegram bots, the secrets of data requests, and the service's own keys) names the key pair that sealed it.

1. Make a new pair with a new id ([development guide](../engineering/development.md#the-keys-of-the-secrets)) and keep its private key's backup.
2. **First deploy:** `SECRETS_PRIVATE_KEYS` holds **both** private keys, separated by a comma, and `SECRETS_PUBLIC_KEY` is still the old one. The runners can now open both pairs, and a rollback to this release is safe. Check that the runners are healthy.
3. **Second deploy:** `SECRETS_PUBLIC_KEY` is the new public key (the private keys stay as they are): new values are sealed with the new pair.
4. On the server run `service.sh rotate-secrets run`. In batches, each record in its own short transaction, it opens a record with the old pair and seals it with the new one, only while the record is still the one it read, so a value a user saved meanwhile is never undone. It prints how many it moved for each store, and no key, token or record. It refuses to start when the private keys cannot open what the public key seals. It stops safely at any point, and run again it finds only what is left; to stop it, kill its process in the runner's container (`pkill -f rotate-secrets.js` there): `exec` does not pass Ctrl-C or the end of the SSH session on. A store with a record that does not open (for example one of a pair whose private key is not in `SECRETS_PRIVATE_KEYS`) is named with the reason and stops there, without the records after it; the other stores are moved all the same. Put the missing private key in, deploy and run it again.
5. `service.sh rotate-secrets check <old key id>` says `clear` and exits 0 only when no record of any store names any pair but the current one (the id only says which pair is to be retired: a mistyped one cannot make a check clear), and exits 1 otherwise.
6. Only then remove the old private key from `SECRETS_PRIVATE_KEYS`, deploy, and retire it (its offline backup is kept a year). Until `check` says `clear`, keep the old private key. **After a rollback** to a release whose public key is the old one, new values are sealed with the old pair again: run `run` and `check` once more. If `run` says that records are written as fast as they are moved, some process still holds the old public key: deploy it, then run again.

After the first deployment: the check of section 1, a sign-up whose code arrives, and **a photo** saved in the cabinet's settings, shown after a reload, one object more in the bucket ([hosting guide](./hosting.md#3-the-check)).

## 6. The move to a second server

With the addresses of [the hosting guide](./hosting.md#the-paid-e5-machine-until-there-is-room) (`e5-and-ampere`, then `ampere-and-e5`):

1. `prepare.sh` on the new server (section 3), by its temporary address; set `SERVICE_NEXT_VM_HOST` and `SERVICE_NEXT_VM_HOST_KEY` as above.
2. `gh workflow run deploy.yml --ref <ref> -f server=next`: the same release **stands by**, with no runner (nothing publishes twice) and plain HTTP on the server itself. Check it through `ssh -L 8080:127.0.0.1:80 ubuntu@<temporary address>` and <http://localhost:8080>.
3. `service.sh stop` on the old server, then the plan `ampere-and-e5` moves the address.
4. Set `SERVICE_VM_HOST_KEY` to the new server's (the address stays) and run a normal deployment: it takes over, with a new queue whose schedules the API makes again, and asks Let's Encrypt for new certificates.

### To a server in AWS

Task 16.12, from 2026-12-30. The address does not go from one provider to the other, so the move is the one above with the address changed **by the records**, and the old server stays where it is. The server is one Lightsail machine in the AWS account that holds the sign-in ([hosting guide, section 6](./hosting.md#6-a-server-in-aws)); the buckets of the files and of the backups stay in Oracle's storage with their keys, so **no value of production changes but the host and its host key**. `<old>` and `<new>` are the two addresses (typed here, kept in no file of the repository). **O** is the owner, **A** the agent; the agent does everything but the three things that only the owner does (step 1), and runs a command that changes anything only after the owner's word for its step. The same SSH key (`~/.ssh/quaerentor-production`) and the same deployment key (`~/.ssh/quaerentor-deploy`) open both servers, so `SERVICE_VM_USER` and `SERVICE_VM_SSH_KEY` stay. Every command of AWS is in a terminal with the export of the hosting guide's section 6 (`AWS_PROFILE=quaerentor-aws`, as the sign-in's guide prepares it).

**The rules of this move** (the owner's word: the safest way for the bots that work now, and `0.1.1` kept as it is where it is).

- **One runner at any moment, and one reader of the service's Telegram bot** (the runner reads its updates by long polling; two readers would fight over them, and two runners would publish twice). The standby has none (step 6 shows `services: caddy web api redis`). The order guarantees the rest: step 9 stops the old stack and **sees it stopped** (`podman ps` on `<old>` names no container of the release) before anything of steps 10 to 12 begins, and the new runner starts only in step 12's deployment, which only a person starts after it. **What stops the old stack from coming back by itself:** a reboot of `<old>` would run its user unit `quaerentor.service` (`service.sh up`, which also takes off the mark of the stop), so step 10 disables the unit; the containers' own `restart: unless-stopped` leaves a container that was stopped by hand stopped; the watch only tells and never starts anything; and a deployment from GitHub goes to `SERVICE_VM_HOST`, which is `<old>` until step 12 (hence the rule that nothing merges into `main` in the meantime) and `<new>` after it.
- **`0.1.1` is not touched.** Since the release after `0.2.16` no deployment of the service reaches it: only a run by hand with `what=news-bot` does ([the bot's guide, section 7](./deployment.md#7-updating)). At the switch of 2026-12-30 the job `deploy`, which restarted the bot of `0.1.1` on its own VM at every run from `main`, was **skipped** by the input `server=next` (the standby, step 6, runs from `main`) and by a release branch (the takeover, step 12, runs from `release/0.2.15`, whose tree is the same as `main`'s: the difference is empty); the service's jobs run (`service-images` takes a release branch by hand, and `service.sh deploy` takes a commit that `main` or a release branch holds). **The environment `production` lets only `main` and `release/0.2.0` deploy**, so the takeover needs the owner's yes to allow `release/0.2.15` for it, and the allowance is taken off the list again once the switch is done (as it was on 2026-12-30). Nothing of 16.12 stops, changes or removes that VM, its network or its address: the Terraform state of the old servers does not hold them. The proof is read-only, before step 9 and after step 13, on the VM of `0.1.1` with the key the owner already uses there:

  ```bash
  ssh -i ~/.ssh/news-bot-vm ubuntu@<the VM of 0.1.1> "podman inspect news-bot --format '{{.State.StartedAt}}'"
  ```

  *Expect:* the same time both times (on 2026-12-30 it was 17:14:04 UTC). Different: stop and tell the owner.
- **Safe for the bots,** by four gates: the address's own gate on the standby (step 6b), the gate of the switch (step 8), the maintenance mode (step 8b), and the watch of the first scheduled run (step 13c). A later deployment from `main` and a rollback work from the branch's release: `service.sh deploy` takes any commit that `main` or a release branch holds, and `rollback` goes back to the release folder before the current one, whatever branch made it.
- **Nothing of the queue is copied.** A repeating job is made again by code that runs at a start, and a missed one means that its work is not done until the next start of that program (there is no catch-up). In the API's start (`apps/api/src/main.ts`): the schedules of every active bot's runs (`reconcileSchedules`: from the store, so a lost Redis is a restart), the maintenance of the publications (retention, expiry of reviews, pruning of sign-ups, the maintenance window), the library's checks of feeds, the erasure of accounts, and the admin watch. In the runner's start (its consumers): the reminders of the service's Telegram bot, the service watch (its look and digests) and the pruning of bot ideas. A missed bot schedule is a bot that does not run at its time; a missed maintenance or erasure is a delay of that clean-up. **Step 13a reads both servers' schedules and compares them.**

**Before the window, the old service untouched and the site up** (the site is not away at any of steps 1 to 8):

1. **O: the three things.** The sign-in, `aws login` (again when its session has ended, which a command of the agent that is refused says); a "yes" to the plan (and to each later one, the day of the machine's deletion included); and the DNS records of Cloudflare (step 2 here, and step 11). The agent says "ready" when it has what it needs, and never signs in.
2. **O:** in Cloudflare the time to live of the two `A` records (the domain and `www`) is 1 minute, as long ago as its old value (`dig +noall +answer <domain> A @1.1.1.1` shows 60 or less). *Back:* the old value again.
3. **A:** the profile answers, in the account that holds the sign-in (read-only):

   ```bash
   aws sts get-caller-identity --profile quaerentor-aws --query Arn --output text
   ```

   *Expect:* an ARN of the owner's, not an error. *Back:* nothing to undo.
4. **A, then O's "yes" to the plan:** the server, as in the hosting guide's section 6, with the `deletion_date` that the owner and the agent choose (not later than the credit pays for; the plan prints it): `init`, `plan`, read, `apply`. *Expect* `13 to add, 0 to change, 0 to destroy`: the key pair (`quaerentor-production`), the machine (`quaerentor-production-server`) and the static address (`quaerentor-production-address`) (Lightsail wants one name for one thing of a region, whatever its kind, so the three differ), the attachment, the four ports, the scheduler's role and policy, three schedules (the deletion, the address's release, the reminder), the topic and its subscription, the budget; then the check there (`x86_64`, 2 processors, about 3,800 MB, about 78 GB, a swap file; port 80 refused at once); `terraform output -raw website_address` is `<new>`. AWS sends confirmation emails (the budget's, the topic's): the owner opens each link once. If AWS has no room in the zone, plan again with `-var zone_letter=b`. *Back:* `terraform plan -destroy -var-file=production.tfvars` read and applied: the machine, the address and the schedules are gone and the site was never touched.
5. **A:** the server prepared, as in section 3 above with `<new>` and the branch `main`, and its host key and address as the **next** server:

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<new> "sh -s -- https://github.com/<owner>/quaerentor-flow.git main '$(cat ~/.ssh/quaerentor-deploy.pub)'" < deploy/service/server/prepare.sh
   ```

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<new> "cat /etc/ssh/ssh_host_ed25519_key.pub" | awk -v h=<new> '{print h, $1, $2}' | gh secret set SERVICE_NEXT_VM_HOST_KEY --env production
   ```

   ```bash
   printf %s <new> | gh secret set SERVICE_NEXT_VM_HOST --env production
   ```

   *Expect:* the last line of the script names Podman, Compose and `age` 1.4.0 (the amd64 images exist, and the standby's deployment in step 6 is the proof that they run here). If the database has a list of allowed addresses (Neon, IP Allow), add `<new>` now. *Back:* `gh secret delete SERVICE_NEXT_VM_HOST --env production`, and the same for `SERVICE_NEXT_VM_HOST_KEY`.
6. **A:** the release **stands by**: the same commit that runs, no runner, plain HTTP on the server itself. From here to the takeover **nothing merges into `main`** (a merge deploys to `<old>`, runs the job of `0.1.1` too, and leaves this one behind; if it happens, run this step again):

   ```bash
   gh workflow run deploy.yml --ref main -f server=next
   ```

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<new> quaerentor/deploy/service/server/service.sh status
   ```

   *Expect:* `deploy` (the bot of `0.1.1`) **skipped** and the service's jobs green; `services: caddy web api redis` (no `runner`) and the commit of `origin/main`. The standby needs no new branch in the environment. The takeover (step 12) does: read `gh api repos/{owner}/{repo}/environments/production/deployment-branch-policies --jq '.branch_policies[].name'`; if `release/0.2.15` is not there, the owner allows it, once, as in section 3 (`gh api -X POST repos/{owner}/{repo}/environments/production/deployment-branch-policies -f name='release/0.2.15' -f type=branch`), and it is deleted from the list again after the switch. Through `ssh -i ~/.ssh/quaerentor-production -N -L 8080:127.0.0.1:80 ubuntu@<new>`, `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/api/ready` says `200`. Memory: `ssh … 'free -m'` shows well under 3,000 MB used. *Back:* `service.sh stop` on `<new>`: the old server serves as before.
6b. **A: the gate of the address,** on the standby, with nothing published and nothing written into the store. Google News and others refuse some providers' addresses that they accept from another, so the new address is tried before it is trusted. [`egress-gate.sh`](../../deploy/service/server/egress-gate.sh) only reads, at the pace of the limit (2 to 3 seconds apart): five searches of Google News of the kind a bot makes, the addresses of Telegram's and Gemini's APIs and Tavily's, with **no key** (a refusal of the missing key is the proof that the API answered), and the feeds of the active bots' outlets, of which it prints only the host. The feeds are one address a line in a file that the agent reads from the store by a select (private feeds' addresses may hold a secret, so the file is kept off the repository and removed after). Run it on the new server and on the old one, and compare:

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<new> "sh -s -- --feeds-b64 $(base64 < /path/to/feeds.txt | tr -d '\n')" < deploy/service/server/egress-gate.sh
   ```

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<old> "sh -s -- --feeds-b64 $(base64 < /path/to/feeds.txt | tr -d '\n')" < deploy/service/server/egress-gate.sh
   ```

   *Expect:* `GATE OPEN` on `<new>` (exit 0), five `ok` searches (or four: one in five refused is allowed), `reached` for the three APIs, and feeds answering about as from `<old>`. **`GATE CLOSED`, or more than one search of five refused, or Telegram, Gemini or Tavily not reached: no switch; the agent stops and asks the owner.** *Back:* nothing to undo (it writes nothing).
7. **A:** the backups and the watch on the new server, with the file of values that the old server was given (the same bucket, in Oracle's storage, and the same alarm chat; **`monitoring.sh configure` with that file is the owner's to run**: an agent may not read it), the domain's day as the old server has it, and a backup by hand ([section 7](#7-backups-and-the-watch), steps 4 and 5, with `<new>`):

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<new> quaerentor/deploy/service/server/monitoring.sh configure < deploy/service/.env.monitoring
   ```

   ```bash
   echo 'DOMAIN_EXPIRES=<the day the old server has>' | ssh -i ~/.ssh/quaerentor-production ubuntu@<new> quaerentor/deploy/service/server/monitoring.sh configure
   ```

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<new> 'quaerentor/deploy/service/server/backup.sh run && systemctl --user list-timers "quaerentor-*"'
   ```

   *Expect:* the last line names the object and its size, the bucket holds one more, and both timers have a next run. The watch of a server that stands by judges its services and nothing of the website, so it stays quiet. *Back:* `systemctl --user disable --now quaerentor-backup.timer quaerentor-monitor.timer` on `<new>`.
8. **A, with O: the gate of the switch.** Read from the store and the queues, read-only: **no run at work** (the admin area's Runs, or a select on the runs table), **no job waiting** in any queue but the repeating ones (Queues: waiting 0 and active 0; delayed holds the next occurrence of each schedule and a retry, which the new queue does not need), and **more than two hours to the next scheduled run** of any bot (read the schedules; the runs of `0.1.1` are at 07:00 and 19:00, Kyiv, and are not touched). Read the schedules of the old server for step 13a, now:

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<old> sh -s <<'EOF' | tee /path/to/schedules-old.txt
   for key in $(podman exec quaerentor-server-redis-1 redis-cli --scan --pattern '*:repeat'); do
     echo "$key"; podman exec quaerentor-server-redis-1 redis-cli ZRANGE "$key" 0 -1 WITHSCORES
   done
   EOF
   ```

   (the scores are the next times in milliseconds of 1970; nothing in the output is a value of the service.) Read the start time of the bot of `0.1.1` too (the rules above). The `0.2.16` cut and any merge into `main` wait until step 13 is done. *If the gate is not open, wait for a gap: nothing is changed yet.*
8b. **O, then A: the maintenance mode.** In the admin area, Maintenance, "start at once", with the expected end 30 minutes later: from then every change by a user is refused with 503 (nobody starts a test run or edits a bot while the old service stops), the admin area and the sign-in stay open, what only reads goes through (so `/api/ready` answers, and neither watch rings for the mode), and the scheduled runs do not stop by it. Its state is in the database, so it is **still on after the takeover**. Then A reads step 8's gate again: no run at work, and nothing waiting in the queues, **the emails and notices of the start included** (they live in Redis: wait about a minute until they are sent). Only then step 9. *Back:* the owner ends the mode.

**The window, in this order, with no pause but the checks** (the site is away from step 9 to step 12):

**The order that was used on 2026-12-30 (and the one to use again):** 8b the maintenance mode, then **11 the records changed by the owner**, then **9 the old service stopped and 12 the takeover back to back**, then 10; the site was away about five minutes. After the records change, `<domain>` reaches the new server, so `<old>` is reached by its address with `-o HostKeyAlias=<domain>` (its host key is known under the domain's name). The steps below keep their numbers, which the facts refer to.

9. **A:** stop the old service. Its watch is silent from then on (`service.sh stop` leaves its mark):

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<old> quaerentor/deploy/service/server/service.sh stop
   ```

   *Expect:* the containers are stopped, and **seen** stopped: `ssh -i ~/.ssh/quaerentor-production ubuntu@<old> 'podman ps --format {{.Names}}'` names no `quaerentor-server` container (above all no runner). Nothing begins until it says so. The stop itself may ring the **outside watch** (`Site watch` of GitHub, red, then green when the site answers again), and no alarm of the server: the old watch is silent by the mark, and the new one does not judge a website on standby. *Back:* `service.sh up` there.
10. **A:** the old server's timers and its start at boot off, so that it neither rings, nor makes a backup, nor comes back by itself:

    ```bash
    ssh -i ~/.ssh/quaerentor-production ubuntu@<old> 'systemctl --user disable --now quaerentor-backup.timer quaerentor-monitor.timer; systemctl --user disable quaerentor.service; systemctl --user is-enabled quaerentor.service'
    ```

    *Expect:* `Removed …` lines and a last line `disabled`: a reboot of the old server starts nothing (the unit would have run `service.sh up`). *Back:* `systemctl --user enable --now quaerentor-backup.timer quaerentor-monitor.timer` and `systemctl --user enable quaerentor.service` there.
11. **O:** in Cloudflare both `A` records (the domain and `www`) to `<new>`; the cloud stays grey (the proxy off); the time to live stays 1 minute. Write `<old>` down first. *Expect:* `dig +short <domain> A @1.1.1.1` and the same for `www.<domain>` answer `<new>` within a minute or two. **While the old server is stopped and the records change, a visitor gets the browser's own error, not the maintenance page** (that page is the application's, and none answers). *Back:* `<old>` again.
12. **A:** the takeover. The host and its key are the new server's, and a normal deployment runs:

    ```bash
    ssh -i ~/.ssh/quaerentor-production ubuntu@<new> "cat /etc/ssh/ssh_host_ed25519_key.pub" | awk -v h=<new> '{print h, $1, $2}' | gh secret set SERVICE_VM_HOST_KEY --env production
    ```

    ```bash
    printf %s <new> | gh secret set SERVICE_VM_HOST --env production
    ```

    ```bash
    gh workflow run deploy.yml --ref release/0.2.15
    ```

    ```bash
    gh run watch
    ```

    *Expect:* `deploy` (the bot of `0.1.1`) **skipped**; `service images` (both), `service images of both platforms` and `service on its server` green in about 4 to 5 minutes (on 2026-12-30: 3 minutes, 20 seconds and 1.4 minutes); the server's step ends `deployed <the commit>` and lists five services (`caddy web api redis runner`); the alarm chat says 🟢 🚀 DEPLOYED. The deployment takes the standby's Redis down, makes the queue new and has the API make the schedules again; Caddy asks Let's Encrypt for the two names once the records have reached it (a new certificate, of the five a week that the same two names may have; if it is refused twice, set `CERTIFICATE_TRIAL` to `on`, deploy, then delete it and deploy again, as in section 1). Expect one 🔴 and one 🟢 of the **outside watch** (`Site watch`) and perhaps of the new server's own: the site did not answer for a few minutes, which is the window and not a fault.
13. **The checks, in three parts.** *(a, with the maintenance mode still on; A)* what needs no change by a user: section 1's `curl` and `openssl` commands (`308`, then Let's Encrypt's issuer, then `/api/ready`); a sign-in (the sign-in is exempt from the mode) and the admin area; the counts of users, bots, runs and versions as before the move (select-only, nothing printed but numbers); a photo that was there before, by its address; a backup by hand (`backup.sh run`, as in step 7); **the schedules**: the same command as in step 8 on `<new>`, compared with `schedules-old.txt`: the four bots' schedules exist and have **the same next times** (an interval-based one of the maintenance jobs may differ, and the runner's own schedules appear as its consumers start); and the start time of the bot of `0.1.1` unchanged. *(b, O ends the mode in the admin area; then A and O)* only after it, what the mode refuses to an admin too: the owner's cabinet opens and **one test post** goes to the owner's private chat alone: on a bot's destination in the mode "Test" the button **"Post a test here"** (never "Run now", which publishes to the live channels). *(c, A)* **the first scheduled run after the takeover is watched**: `ssh -i ~/.ssh/quaerentor-production ubuntu@<new> quaerentor/deploy/service/server/service.sh logs runner` and the admin area's Runs, at its minute; the next scheduled run of each active bot is published **once** (the old server's runner is stopped, so never twice). *If a check fails for a cause of the server (the address refused, memory, the network) and is not mended in 10 minutes, go back, in this order, so that two runners never run together:* **(i)** `ssh -i ~/.ssh/quaerentor-production ubuntu@<new> quaerentor/deploy/service/server/service.sh stop` and see no container with `podman ps`; **(ii)** the records to `<old>` in Cloudflare; **(iii)** `ssh -i ~/.ssh/quaerentor-production ubuntu@<old> 'systemctl --user enable --now quaerentor-backup.timer quaerentor-monitor.timer; systemctl --user enable quaerentor.service; quaerentor/deploy/service/server/service.sh up'`; **(iv)** `SERVICE_VM_HOST` and its key to `<old>` again (read the key from `<old>` as in step 5). It takes about 4 minutes and the records another minute or two, so a fault seen before the next run's minute leaves time; **the old server stays as it was, stopped and not deleted, through four scheduled runs and one night's backup.** The watch's alarms of the takeover: the outside watch (red, green) and perhaps the new server's own (`website`, red, green) while the site is away.

**After the window:**

14. **A:** the names that held an address. `gh secret delete SERVICE_NEXT_VM_HOST --env production` and the same for `SERVICE_NEXT_VM_HOST_KEY` (they still hold the new server's, which is now the current one); the database's allowed addresses lose `<old>` at step 16, if there is a list; `~/.ssh/known_hosts` of the owner keeps `<new>` and loses `<old>` at step 16 (`ssh-keygen -R <old>`); `SITE_WATCH_URL` and the other variables name the domain and need nothing. No file of the repository names an address (it is public), so the README of the scripts needs nothing.
15. **O (or A, with the owner's yes):** the old machine **stopped** (not removed), once the site has been on `<new>` for an hour and after the four scheduled runs and one night's backup are seen, in the Oracle console (Compute, Instances, the E5 of production, More actions, Stop). *Expect* `Stopped`. *Back:* Start it, then step 13's way back from (iii). **The way back lasts only while the old machine exists:** it runs on the credit of the trial that ends on 2027-01-01; after that the only way back is a rollback within the new server (`gh workflow run deploy.yml --ref main -f action=rollback`).
16. **A, then O's "yes" to the plan:** after **two scheduled runs of bots published from `<new>`** and **one night's backup (03:15 UTC) made by it**, read back by a restore ([section 7](#7-backups-and-the-watch), step 7), the old E5 is removed by a plan that names only it and its address, in a terminal **without** the Google export, with the Oracle profile `DEFAULT`:

    ```bash
    terraform init -reconfigure -backend-config=production.backend.hcl
    ```

    ```bash
    terraform plan -destroy -var-file=production.tfvars -var capacity=e5 -target='oci_core_instance.host["e5"]' -target=oci_core_public_ip.edge -out remove-e5.tfplan
    ```

    *Expect* `0 to add, 0 to change, 2 to destroy`: the E5 and the reserved address, **no bucket, user, group or policy** (and nothing of `0.1.1`: its VM, its network and its address are not in this state, so no plan of it can name them; read the plan for exactly those two lines) (the buckets stay in use), and Terraform's warning of `-target`, which is meant here. If Oracle has taken the machine already, the plan says so and destroys less. If it refuses with "This would remove a server", stop: that guard was made for plans that are not this one, and a task changes it, not this step. After `terraform apply remove-e5.tfplan`, `ssh-keygen -R <old>` and `<old>` out of the database's allowed addresses, if there is a list. *Back:* none. Made on 2026-12-31: with the capacity `e5-and-ampere` in the values the plan stops on an error, which is why the command names `e5`.
17. **A:** what happens at the end, written for the owner and read once: the machine is deleted by the scheduler on `deletion_date` at 12:00 UTC and the site is away from then; a month before, an email says so; to move the day or to go on by paying, [the hosting guide](./hosting.md#6-a-server-in-aws). The new place of the site after the credit is the owner's decision before the reminder (another provider, or paying).

**How long the site is away,** by step: 1 to 8b, not at all (from 8b to 13b a user can read and cannot change anything, which is not being away); 9, about 20 seconds; 10, none more; 11, about a minute of the owner's work, in which a visitor's resolver may still hold `<old>`, which has nothing running (the time to live of 1 minute bounds it); 12, about 4 to 5 minutes of the workflow and 30 seconds to 2 minutes for Caddy's certificate; 13, none. **In all about 7 to 9 minutes; 15 is the longest to wait before the way back**, which itself takes about 4 minutes. No scheduled run is in the window, and the new queue's schedules are the old ones made again by the API.

### The facts of the move

Written after it, with no address, key or value. **Production has run on the Lightsail machine since 2026-12-30 22:49** (Kyiv; the full entry is in the flow's log). The maintenance mode was ended and a test post published the same night, and the E5 was deleted on 2026-12-31 at 02:10 by the owner's word, before the runs that step 16 waits for. The five scheduled runs of 2026-12-31 were published on their minute, and the backup that the new server made that night was restored on the same day.

| What | Result |
| ---- | ------ |
| The plan (step 4), the day of the deletion | the plan said `7 to add` after the 6 that were made: Lightsail refused the machine and the address while the key pair held the same name, so the three names differ |
| The gate of the address, `<new>` and `<old>` (step 6b) | from AWS's address Google News answered 5 of 5; one outlet's host (`sud.ua`) answered 403 |
| The window: stop, records, takeover finished, away for | maintenance on, the records changed by the owner, the old service stopped and the takeover at once: away about five minutes; the standby from `main` with `server=next`, the takeover from `release/0.2.15` after the owner allowed that branch, taken off the list again after it |
| The values of the monitoring (step 7) | `monitoring.sh configure` with the file is the owner's to run |
| The schedules, old and new (step 13a) | the same four times on both: 18:06, 19:06, 20:09 and 21:09 |
| The first scheduled runs (step 13c) | not yet |
| The bot of `0.1.1`, its start time before and after | the same: 2026-12-30 17:14 UTC, so not restarted |
| What went wrong | the names of Lightsail (above); `quaerentor.service` of the old server was left enabled at the stop (step 10), so a restart of that machine would have started a second runner: found and disabled three hours later |

## 7. Backups and the watch

Task 16.4. Every day at 03:15 UTC a timer of the server dumps the database (Neon's direct connection of the current release), **encrypts it to your public key with `age`**, and puts it into the private bucket `…-backups`, which deletes what is older than 30 days. A timer every minute (`monitoring.sh check`) tells the **alarm chat** ([the administration spec](../product/administration.md)) once when a service of the release is not running and healthy, when the website does not answer, or when the last backup is older than 36 hours, and once more when it works again. A failed backup rings at once. `service.sh stop` silences the watch until `service.sh up`; a deployment that runs is not judged.

Each message of the watch and of the backup starts with the circle of its severity: 🔴 a service or the website is not working (also the reminder after 6 hours, and when the backup is late too), 🟡 the backup failed or the last one is older than 36 hours while the service works, 🟢 all works again. The text of `monitoring.sh alarm <text>` is sent as it is given.

**What the server itself knows** (I-90) comes also while the service is down or stopped, with the circle and an emoji of its subject. Each is told when it begins and once in green when it ends, the red ones again after 6 hours, apart from the state of the services:

| Alarm | 🟡 | 🔴 |
| ----- | -- | -- |
| 💽 disk of the server | over 80% full (ends at 75% or less) | over 95% full (ends at 90% or less) |
| 🌐 certificate that the website serves | under a quarter of its life left (Caddy renews it with a third left) | 3 days left, or an eighth of its life when that is shorter |
| 🌐 domain | 30 days before the day it is registered to | 7 days before |
| 🔄 Ubuntu's updates wait for a restart (`/var/run/reboot-required`) | yes | — |

**The domain's day** is a setting, 2027-12-30 for `quaerentor.com` (`curl -s https://rdap.verisign.com/com/v1/domain/quaerentor.com` tells it). Write it after each renewal; without it nothing is told of the domain:

```bash
echo 'DOMAIN_EXPIRES=2027-12-30' | ssh -i ~/.ssh/quaerentor-production ubuntu@<address> quaerentor/deploy/service/server/monitoring.sh configure
```

**Deployments** are told by `service.sh`: 🟢 🚀 with the version and the commit when **what runs has changed** (another commit, other images, other services such as a server that passes from standing by to serving, or a service that was stopped and runs again) and when a rollback by hand goes back, 🔴 ↩️ when the migration fails or a release does not become healthy, with what runs now (a failure and a way back are always told). A deployment of the commit, the images and the services that already run, which only brings settings (a changed value, a deployment again by hand, the website's address), is not told: its output says `service: the alarm chat was not told: <version> (<commit>) already ran…` (I-244). A message that cannot be sent fails nothing. The script that runs a deployment is the one of the release before it, so the deployment that first brings a change of these messages is not told by it: the one that brings the rule of I-244 (`0.2.17`) is still told by `0.2.16`'s script, and the first deployment of the same commit again after it is the first that is not.
The server's key for the bucket only **creates and inspects** objects, and the private key of `age` stays on your machine: a server that is taken over can read and delete no backup. A server that is off cannot ring; that is [I-68](../development-plan/issues/archived/I-68.md).
Every dump is a download from Neon, whose Free plan gives [5 GB a month](https://neon.com/docs/introduction/plans) and then refuses connections, the site's too: a database of about 160 MB uses that up with a dump a day. Look at its size before step 4, and
dump less often, or take Neon's paid plan, when it comes near.

**The switches of the alarm chat** (I-245). An admin with `alarms.manage` switches each kind of message on and off in the admin area ([the administration spec](../product/administration.md#the-alarm-chat)). The server's scripts take the switches from `https://<domain>/api/alarm-switches` (open, cached nowhere, the names of the kinds that are off and nothing else) at every `check` and at every `alarm`, with five seconds to answer, and keep the last answer that has the shape `{"off":["<kind>",…]}` in `$SERVICE_ROOT/state/alarm-switches`; an answer of another shape (a maintenance page, say) is never kept. A kind that is off tells nothing and **leaves what was told as it was**, so that what still goes on is told at the next look after it is switched on; the services and the backup are two kinds of one list, and the names of the one that is off are left out of the list that the watch compares with what it told. **With no copy, or one that cannot be read, every kind is sent**: a server that stands by (it asks nothing: it has no website of its own), a first deployment, and a website that has never answered. `monitoring.sh alarm <kind> <text>` takes only a kind of the list (`known_kind` in the script, which `deploy/alarm-kinds.test.mjs` holds equal to the list of the contracts); the form of one argument, `alarm <text>`, stays for the scripts of `0.2.16`, which run the deployment of `0.2.17` and name no kind: its kind is read from the text of the four messages those scripts send, and any other text is refused. The route is the website's own, so no value and no setting is new.

**The outside check.** The watch runs on the server, so it says nothing when the whole server is off or cut from the network. The workflow `Site watch` (`.github/workflows/site-watch.yml`, `deploy/site-watch.sh`) asks `https://<domain>/api/ready` from outside every five minutes, up to three times before it rings, and tells the alarm chat once in red when the site stops answering and once in green when it answers again; the watch on the server may tell the same. Its run is red while the site does not answer. It obeys the switch of its kind `site_not_answering` (I-245) from the copy of the switches that the last run kept in the name of its step *The copy of the switches is …*: with no copy, or one that cannot be read, it rings (the run that comes first after the change, and the ones after a long quiet of the repository, send). It needs two secrets of the repository (Settings, Secrets and variables, Actions), with the values of the watch: `ALARM_TELEGRAM_TOKEN` and `ALARM_TELEGRAM_CHAT`; without them every run fails and names them, never their values. The address is the variable `SITE_WATCH_URL` of the repository, `https://quaerentor.com/api/ready` while it is not set. GitHub runs a schedule from the default branch only (`main`), every five minutes at best and often later, and switches it off after 60 days without activity in the repository: enable it again in the Actions tab.

Once, in order. `<address>` is the server's; the commands of Terraform run in `deploy/terraform/hosting`.

1. **The bucket.** Add `backups_user_email = "…"` to the git-ignored `production.tfvars` (an email that no other user has: yours with `+backups`), then:

   ```bash
   terraform plan -var-file=production.tfvars -out production.tfplan
   ```

   Read it: `8 to add, 0 to change, 0 to destroy`, a bucket, its rules, a user with its capabilities, a group, a membership and two policies. If it also adds a server, `capacity` in the file asks for a second one
   (`e5-and-ampere`, left from the retry for Ampere): plan again with `-var capacity=e5` after the file, the capacity that runs now. Then:

   ```bash
   terraform apply production.tfplan
   ```

2. **The pair of `age`** on your machine. The server has `age` 1.4.0, which `prepare.sh` installs from [the project's release](https://github.com/FiloSottile/age/releases/tag/v1.4.0), checked against a SHA-256 written in the script (Ubuntu's own package, 1.1.1, cannot encrypt to a post-quantum key). Your machine needs `age` 1.3.0 or later, to make such a key and to open a backup (`age --version`). The private key goes to your password manager or a place off the server; the public line (`age1pq1…`, about 2000 characters on one line) is not secret. `age-keygen` of 1.4.0 makes a post-quantum pair by default; with 1.3.x add `-pq`:

   ```bash
   age-keygen -o ~/.ssh/quaerentor-backup.age
   ```

3. **The bucket's key** for the server's user, written with the bucket's values into a git-ignored file, without showing it (once; before another time delete the old lines and the old key in Oracle's console). Add the public line of step 2 as `BACKUP_AGE_RECIPIENT=age1pq1…`, and the alarm's two values: the token of the bot that BotFather made, and the id of the alarm chat (the admin chat of 0.1.0 may be used; the bot must be a member of it):

   ```bash
   (umask 077; for name in BACKUP_ENDPOINT BACKUP_REGION BACKUP_BUCKET; do echo "$name=$(terraform output -raw $name)"; done > ../../service/.env.monitoring)
   ```

   ```bash
   (umask 077; oci iam customer-secret-key create --user-id "$(terraform output -raw backups_user_id)" --display-name server | node -p 'const { data } = JSON.parse(fs.readFileSync(0)); `BACKUP_ACCESS_KEY_ID=${data.id}\nBACKUP_SECRET_ACCESS_KEY=${data.key}`' >> ../../service/.env.monitoring)
   ```

   The file holds five `BACKUP_*` lines; edit the three others in by hand, with no quotes: `BACKUP_AGE_RECIPIENT`, `ALARM_TELEGRAM_TOKEN` and `ALARM_TELEGRAM_CHAT`, one `NAME=value` per line.

4. **The scripts and the timers** on a server that already runs: `prepare.sh` again (section 3; it changes nothing twice; it installs `age` 1.4.0 and `curl` and sets the two timers, which take that `age` before Ubuntu’s where an earlier run left it; its last line names the version, and a download with a wrong SHA-256 stops it with nothing of `age` installed), then the values, from your machine, into the server's git-ignored `state/monitoring.env` (mode 600; read by name, never run):

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<address> quaerentor/deploy/service/server/monitoring.sh configure < deploy/service/.env.monitoring
   ```

5. **A backup, by hand,** and the timers' state. Its last line tells the name and the size of the object; the bucket holds it (Oracle's console, Object Storage):

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<address> 'quaerentor/deploy/service/server/backup.sh run && systemctl --user list-timers "quaerentor-*"'
   ```

6. **The alarm,** once: stop one container of the release (not `service.sh stop`, which is silent) and wait two minutes for the message in the alarm chat; start it again for the second message, "works again":

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<address> 'podman stop quaerentor-server-web-1; sleep 150; podman start quaerentor-server-web-1'
   ```

   If the name differs, `service.sh status` names the containers. Remove `deploy/service/.env.monitoring` after step 4 (or keep it off the repository's folder).

7. **A restore, tried once** into a scratch database. Download the newest object from Oracle's console (your own login reads it; the server's key cannot), make an empty Postgres of your own (a free Neon branch, or `docker run --rm -e POSTGRES_PASSWORD=scratch -p 127.0.0.1:55432:5432 postgres:17-alpine`), and run, on your machine or on the server (on a machine with Docker, with `SERVICE_RUNTIME=docker` before the command, and `host.docker.internal` for `localhost` in the address: `pg_restore` runs in a container, where `localhost` is that container itself):

   ```bash
   deploy/service/server/backup.sh restore ~/Downloads/<object>.dump.age ~/.ssh/quaerentor-backup.age postgresql://postgres:scratch@localhost:55432/postgres
   ```

   The script refuses a target on the host of the store that runs, but it knows that store only on the server (on your machine it checks nothing): never aim it at the real database. A restore into the real store is by hand, after your decision. Check a table (`psql … -c 'select count(*) from users'`), then remove the scratch database. Write the date in the log of 16.4.

**The logs.** Every container of the release keeps up to 50 MB of its own log, newest lines last (`compose.server.yaml`); a service's last lines are `service.sh logs <service>`, the backup's and the watch's are `journalctl --user -u quaerentor-backup` and `-u quaerentor-monitor`. Nothing leaves the server.

## 8. The samples of the landing page

Task 21.11. The landing page shows a post of a run for each of its three examples (news, prices, tickets), in both languages, kept as content in [`apps/web/src/lib/site/sample-posts.json`](../../apps/web/src/lib/site/sample-posts.json) with the day of the run, and its texts name their sources with links, as a post does. Nothing is run when a visitor looks: a sample is made anew by hand, when its news is stale or its words change:

1. In the cabinet of an account of yours, make a bot for the example (the sentence of each is the message `Landing.examples.<subject>.idea`, in the bot's language), and make a **test run** whose post is **one text message with no picture** (a few items); do it once for each language.
2. Take the id of the run from the address of its page, and on the server print its post:

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@<address> quaerentor/deploy/service/server/service.sh account landing-sample <run id>
   ```

   It prints `{ "language", "madeAt", "body" }`, the bot's language, the day of the run and the post in Telegram's HTML; it refuses a run with no post, a post with a picture and a post of more than one message.
3. Put `madeAt` and `body` under the example and the language in `sample-posts.json` (`news`, `prices` or `tickets`, then `uk` or `en`), read the texts and their links once, and open a pull request.

Until this is done after a change of the service's posts, the samples show the post as it was.

## 9. The fetching servers

Task 28.4 ([record 0015](../development-plan/cross-cutting/decisions/0015-reading-from-outside.md)). A **fetching server** fetches for the main server: it takes one step of a guarded request (an HTTPS address and what to send it), applies the guards of addresses, size and time itself, and answers with what the site answered. The queue, the limits and the tries stay on the main server, which also keeps the block list of domains, the redirects and every key.

**On production in `0.2.15` there is none.** The list is empty, the main server reads everything built in, the compose profile is off, and nothing new is started, listens or is asked of the environment. Going back to `0.2.14` is safe: it knows nothing of the two new tables.

What a fetching server holds is **its secret and nothing else**: no database, no Redis, no key of the secrets, no user's key. A request that carries a user's key (Tavily's, a user's data request with its keys, anything with a header that may hold a secret) never leaves the main server. It answers only a caller that knows the secret, on every path, is never open to the internet, and logs the host, the outcome and the time of a step, never an address with its query and never a header.

### The list, and what each server reads

The list is kept in the store and read by every runner every 5 seconds, so a change needs no restart. From task 28.10 an admin with `fetchers.manage` (the super-admin role alone holds it at first) changes it on the page of the outside sources, in the admin area ([administration](../product/administration.md)): **add** a server (name, the address the main server asks it on, the public address it goes out by), whose **secret and starting command are shown once**; **check** it; say **what each server reads**, all of them in one form saved at once; **pause**, give a **new secret**, or **take away**. A new server reads nothing until it has passed a check and the form has been saved with what it reads. The command below is the hands' way, for a machine with no admin page open, and it adds a server that its operator has checked by hand (it needs `SECRETS_PUBLIC_KEY`, which seals the secrets it makes):

```bash
node apps/runner/dist/fetching-servers.js list
node apps/runner/dist/fetching-servers.js add second http://fetcher:3003 main      # name, address, public address; the secret is shown once
node apps/runner/dist/fetching-servers.js reads second only google-news            # all | only <sources> | except <sources>
node apps/runner/dist/fetching-servers.js reads main except google-news
node apps/runner/dist/fetching-servers.js pause second                             # resume, secret (a new one, shown once), remove
```

The main server with no rule reads everything. The sources to name are `google-news` (and `bing-news` from `0.2.16`, `telegram` from `0.4.0`) and `feeds`, the feeds and sites of any address. Each save is made at the version it was read at, and is refused if another save came between; the page also refuses a save that leaves a source with no server (a source that no server reads fails its requests with "no server may fetch it"), and a taking away that would.

**The address** of a server is never the main server's own (the names of the services of the compose file: `api`, `runner`, `web`, `caddy`, `postgres`, `redis`) nor the machine's (its name, a loopback, a link-local or an unspecified address, one of its interfaces, or a name that resolves to one of them), and outside the network of the compose file it is `https://` alone.

The **public address** is where the server goes out from, as the sites see it, and it is what the limits count: servers of one public address share one limit. A fetching server on the same VM has the main server's public address (`main`), and so gives room and no higher limit at a site; one on another VM has its own.

**A check** is made by a runner (the API holds no key that opens a secret): the page asks it over the queue's Redis, so a runner must be up. For a server on `https://` the first check **proves its certificate with the secret**: the main server connects without judging the certificate, asks for the proof of a nonce of its own with a token that is made of the secret and opens nothing else (so the secret itself never goes over a connection that is not trusted yet), and keeps the fingerprint of the certificate only when the proof is the secret's, for that certificate. From then on the main server speaks to that server **only if it shows that certificate**, and judges it before it sends anything; there is no need of `NODE_EXTRA_CA_CERTS` for it. A certificate that was renewed shows as "not the one it proved": **the admin checks again and says to trust the new certificate**, which asks for the proof once more. A server behind a proxy that holds its certificate cannot prove it, and is trusted as before by the authorities that Node trusts.

**Where a connection goes is judged at every connection** (I-247), not only when the server is added: the page refuses an address that is the main server's own or the machine's by its text and by what its name resolves to *then*, but a name may lead somewhere else later, by a mistake in the DNS or on purpose. So before the secret is sent over a connection, **the remote address of its socket** (IPv4 or IPv6, an IPv4 address written in IPv6 too) is held to the same rule: never this machine (loopback, unspecified, link-local, an address of one of its interfaces) nor a service of the main server on the network of the compose file (`api`, `runner`, `web`, `caddy`, `postgres`, `redis`, whose addresses are read again once a minute). It is the same connection that the request then goes over, so a good server is never asked twice. A server that fails it is **out like one whose certificate changed**: its requests go to the other servers that may read the source, the check says "It was reached at this machine itself or at a service of the main server" (`address-refused`), and the alarm chat is told as of any server that does not answer. A server added by a plain address, and `localhost` (a fetching server on the same machine, the tests), is not judged again: it is allowed as it was. **A limit:** Caddy runs on the host's network, so its name is no address of the compose network and the API's container does not know the host's own addresses: a name that is made to lead to the host's public address is not refused by this rule; the pinned certificate stops it for a server on TLS that has passed its first check (Caddy's certificate is not the server's).

### On the same VM

The compose files hold the service in the profile `fetcher`, off unless named: it is the runner's image with the command `node apps/runner/dist/fetcher-main.js`, on the private network of the project, with no published port. Its file (`deploy/service/.env.fetcher` for the compose file of this machine, git-ignored; `fetcher.env` in the folder of a release on a server) holds `FETCHER_SECRET` (the one that `add` showed) and nothing else:

```bash
docker compose -f deploy/service/compose.yaml --profile fetcher up -d fetcher
```

and the entry's address is `http://fetcher:3003`. The deployment of a server (`service.sh`) names the services it starts, so the profile stays off there; the release script does not carry a `fetcher.env` into each release folder, which a server that runs a fetcher on its own VM does by hand until it needs it.

### On another VM

Its making is not part of this task: a small VM with Podman or Docker, whose port is open **to the main server's address alone** (the firewall of the cloud and of the VM both). On it, the runner's image with the same command, `FETCHER_SECRET`, and a certificate and key (`FETCHER_TLS_CERT_FILE`, `FETCHER_TLS_KEY_FILE`): it speaks TLS, and the main server asks it over `https://`, and pinned at its first check (the page above); a server whose certificate is of a public authority and which cannot prove it behind a proxy is trusted by the authorities that Node trusts. The server reads its files at its start, so a renewed certificate needs its restart (the command refuses a plain address outside the network of the compose file). The entry's address is its `https://` name and port; its public address is the VM's own. Check it from the main VM with `node apps/runner/dist/fetching-servers.js list` and then a read of a source it has been given; from `0.2.14`'s point of view nothing changed.

A fetching server holds each answer in memory while it is sent (up to 10 MB for a feed, several times over as text), so it takes 6 steps at once by default (`FETCHER_MAX_AT_ONCE`) in 256 MB; above that the main server is told it is full, and asks another, or waits for it a second. A server that is only out for a moment (it did not answer, or is full) is waited for by the requests that no other server may read, until their time is out; a source that no rule gives to any server fails at once.

The secrets of the servers are sealed as the tokens are, and `rotate-secrets` moves them to a new key pair with the others (the fetching server itself notices nothing, since its secret is the same). The turns of the limits are counted by the clock of the runner that asks, and the fetching servers ask for none, so their clocks do not matter; a runner on a host of its own is the case to mind (28.1).
