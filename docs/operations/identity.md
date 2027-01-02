[← README](../../README.md)

# The sign-in: the user pool in AWS

How the owner makes the Amazon Cognito user pool of an environment and connects the service to it, by records
[0005](../development-plan/cross-cutting/decisions/0005-identity-and-access.md) and [0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md).
The pool is code in [`deploy/terraform/identity`](../../deploy/terraform/identity): the pool, the API's client, and a small function that writes the emails of the codes in
Ukrainian, English or Russian; [section 12](#12-the-emails-through-amazon-ses-the-owners-sitting-task-167) adds Amazon SES as the sender of the codes and of the service's own emails. **Only the owner applies it**, after reading the plan. No secret of this guide belongs in the repository: git ignores the files it makes.

**Cost:** nothing within the free tiers (10,000 monthly users, 50 emails a day by Cognito's own sender, a million calls of the function a month).

**Status:** the code is checked in CI by Terraform and OpenTofu without an account. The pool of `development` was applied on 2026-12-15 with its state in Oracle's
bucket, and the owner's first sign-up passed; the changes of 12.12 (without Google), 12.17 and 12.18 were applied on 2026-12-16 (5 added, 2 changed, 0 destroyed).
The pool of `production` does not exist yet: its plan and apply are [section 10](#10-the-pool-of-production), which the owner confirms.

The commands are for `development`; for `production` put that word in its place everywhere (its pool refuses to be deleted).

## 1. What you need once

1. **Terraform** 1.8 or later (CI checks with 1.17.3), or OpenTofu (then type `tofu` for `terraform` below):

   ```bash
   brew install hashicorp/tap/terraform
   ```

2. An AWS account whose profile on this machine may manage Cognito, Lambda, IAM roles and CloudWatch log groups. Check which account answers:

   ```bash
   aws sts get-caller-identity --profile <your AWS profile>
   ```

   If you sign in with `aws login`, give Terraform that session through a profile of its own, `quaerentor-aws`, and use it as your AWS profile below. It stores no
   secret; when the session has ended, run `aws login` again:

   ```bash
   aws configure set credential_process "aws configure export-credentials --profile default" --profile quaerentor-aws
   ```

3. The OCI CLI, set up as in the [deployment guide](./deployment.md#1a-the-vm-by-an-agent-through-the-oci-cli).

## 2. The bucket of the state

The state holds the client's secret, so it lives in a private, versioned bucket of Oracle's Object Storage, read through its S3-compatible interface. Once for all environments:

1. The bucket, and the namespace its address needs:

   ```bash
   oci os bucket create --compartment-id <tenancy ocid> --name news-service-terraform-state --versioning Enabled
   ```

   ```bash
   oci os ns get
   ```

2. A customer secret key of your Oracle user. The answer holds its `id` (the access key) and its `key` (the secret, shown only now):

   ```bash
   oci iam customer-secret-key create --user-id <your user ocid> --display-name news-service-state
   ```

3. Keep both in `~/.aws/credentials`, in your editor, as a profile of its own:

   ```ini
   [news-service-state]
   aws_access_key_id = <id>
   aws_secret_access_key = <key>
   ```

4. Name the state of the environment, and fill in what stands in `<>`:

   ```bash
   cp deploy/terraform/identity/backend.example.hcl deploy/terraform/identity/development.backend.hcl
   ```

## 3. The plan and the apply

In one terminal, from `deploy/terraform/identity`:

```bash
cd deploy/terraform/identity
```

```bash
export AWS_PROFILE=<your AWS profile> AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
```

```bash
terraform init -reconfigure -backend-config=development.backend.hcl
```

```bash
terraform plan -var environment=development -out development.tfplan
```

Read the plan. The first one of a new pool without Google says **12 to add, 0 to change, 0 to destroy**: the pool, its client, and two functions (the emails of the codes, the check of a sign-up), each with its role, its
log, the policy of its log and the permission for the pool to call it. Anything else, stop and ask. Then apply exactly what you read:

```bash
terraform apply development.tfplan
```

`-reconfigure` matters when you go from one environment to the other: each has its own state.

## 4. The values of the API

The outputs have the names the API reads ([`apps/api/.env.example`](../../apps/api/.env.example)). This adds them, with a new key of the sessions, to the API's
git-ignored environment file without showing the secrets. Run it once; before another time delete the old lines from the file.

```bash
for name in COGNITO_USER_POOL_ID COGNITO_CLIENT_ID COGNITO_CLIENT_SECRET; do echo "$name=$(terraform output -raw $name)"; done >> ../../../apps/api/.env
```

```bash
echo "SESSIONS_KEY=$(node -p "require('node:crypto').randomBytes(32).toString('base64url')")" >> ../../../apps/api/.env
```

| Value | What it is | When it changes |
| ----- | ---------- | --------------- |
| `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID` | the pool and the API's client; not secret | with the pool |
| `COGNITO_CLIENT_SECRET` | proves that a call comes from the API | with the client |
| `SESSIONS_KEY` | encrypts the sessions' tokens in the store ([record 0008](../development-plan/cross-cutting/decisions/0008-secrets-and-costs-of-users-bots.md#the-inventory-of-algorithms)) | at will: everyone signs in again, and the invitation links of the readers, which it seals, can no longer be shown again to copy (they still let people in; an admin makes a new one) |

The API needs all four or none; with none it serves everything but the sign-in. The calls it makes are proved by the client's secret, so it holds no key of AWS, but for the one that [section 11](#11-the-reset-of-a-persons-multi-factor-sign-in) may give it: `COGNITO_ADMIN_ACCESS_KEY_ID` and `COGNITO_ADMIN_SECRET_ACCESS_KEY`, both or none.

## 5. The service on your machine

From the repository root, with Docker running:

```bash
npm run stack:up
```

The site is at <http://localhost:8080>. A photo cannot be saved here yet: that needs a bucket
(`FILES_*` in `apps/api/.env.example`), and everything else works without one. Use Chrome or Firefox: the session's cookie is a secure one, which Safari does not keep for `http://localhost`.

## 6. The first sign-up

The check of [task 12.2](../development-plan/phases/phase-12-accounts-and-cabinet/12.2.md) against the real pool, once, by the owner. Use an email you read and a password of your own.

1. Open <http://localhost:8080/uk/sign-up>, fill the form and accept the terms (their texts come with task 14.5).
2. Cognito sends a six-digit code from `no-reply@verificationemail.com`, in the language of the page; look in the spam folder too. Enter it on the page that follows.
3. Sign in. The cabinet opens, with your email in the header on a computer.
4. Sign out: the cabinet now sends you to the sign-in page. Then try "Забули пароль?" with the same email, and sign in with the new password.

It passed when all four work; tell the agent of the flow, who records it in [the log of 12.2](../development-plan/phases/phase-12-accounts-and-cabinet/12.2.log.md) with the date and no email address.

| What you see | Why |
| ------------ | --- |
| "Вхід тимчасово недоступний" | the API has no pool, or Cognito refused its client: compare the values of step 4, then `docker compose -f deploy/service/compose.yaml logs api` |
| The API does not start, and names `COGNITO_…` or `SESSIONS_KEY` | one of the four values is missing from `apps/api/.env` |
| The sign-in works and the cabinet asks for it again | the browser dropped the cookie: Safari, or an address other than `localhost` |
| No email | the 50 emails of the day are spent, or the address was typed wrongly |

## 7. The sign-in with Google

> **Apply before you use it.** Google goes on only by a plan of a commit that has [I-45](../development-plan/issues/archived/I-45.md): with the mapping before it, a sign-in with
> Google could put an old email back on an account, and a password reset would go to it. Nothing of Google is in a real pool yet, so the one apply of step 3 below brings
> Google with the right mapping; until then keep `COGNITO_DOMAIN` out of the API's environment.

What Google says of its email goes to the pool's attributes `name` and `nickname`, which neither the sign-in nor the reset uses; an account's own `email` is never written by a
sign-in with Google.

The service works without it: with no Google client the plan makes no provider and no domain, and the account pages show no Google button
([task 12.12](../development-plan/phases/phase-12-accounts-and-cabinet/12.12.md)). To turn it on, once per environment:

1. In the [Google Cloud console](https://console.cloud.google.com/), make or pick a project, then **APIs & Services → OAuth consent screen**: an external app named
   Quaerentor Flow, your support email, and only the scopes `openid`, `email` and `profile`. Publish it when you are ready for people other than the test users.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, of the type *Web application*. Its **authorized redirect URI** is the pool's
   address followed by `/oauth2/idpresponse`; for development:

   ```text
   https://quaerentor-development.auth.eu-central-1.amazoncognito.com/oauth2/idpresponse
   ```

   Keep the client id and the client secret it shows; the secret goes into no file of the repository.
3. In the terminal of step 3, give the plan the client and the site's address (no path, no trailing slash; for the service on your machine
   `http://localhost:8080`). The secret goes in as a variable of the environment, so it is in neither your shell's history nor a file:

   ```bash
   read -rs TF_VAR_google_client_secret && export TF_VAR_google_client_secret
   ```

   ```bash
   terraform plan -var environment=development -var google_client_id=<the client id> -var site_url=http://localhost:8080 -out development.tfplan
   ```

   Read the plan. For the pool of development as it was applied on 2026-12-16 it says **2 to add, 2 to change, 0 to destroy**: it adds the Google provider and the pool's
   domain, and changes the client (the sign-in through the pool's pages) and the pre-sign-up function (its code) **in place**. The pool itself is not in the plan, the
   provider's `attribute_mapping` has `name`, `nickname` and `username` and **no `email`**, and nothing `must be replaced`. A replaced pool deletes every account; stop and ask.
   Then apply exactly what you read, as in step 3. Without the Google variables the plan says `0 to add, 1 to change, 0 to destroy`: the function's code.
4. Add the two new values to the API's environment, as in step 4, and start the service again:

   ```bash
   for name in COGNITO_DOMAIN SITE_URL; do echo "$name=$(terraform output -raw $name)"; done >> ../../../apps/api/.env
   ```

5. The check, once: on <http://localhost:8080/uk/sign-in> choose "Продовжити з Google" with the Google account of the email you signed up with in step 6.
   The first time Google may ask you to choose the account twice (the pool links it into your account on the first). You land in your cabinet, with
   the same bots and settings; the settings' changes work too. Then change your email in the settings to another one you read, sign out, and choose
   "Продовжити з Google" with the same Google account: you land in the same account, and the settings still show the **new** email. Tell the agent of the flow, who records it in
   [the log of 12.12](../development-plan/phases/phase-12-accounts-and-cabinet/12.12.log.md).

| What you see | Why |
| ------------ | --- |
| "Вхід через Google не вдався" | the API logs why (`docker compose -f deploy/service/compose.yaml logs api`): a redirect URI of the client that is not step 2's, a `SITE_URL` that is not the address you opened, or an email that Google has not verified |
| The API's log says that `email` is required | the pool requires an email of every user, which this one does not by its code: stop and tell the agent, who has to map it another way ([I-45](../development-plan/issues/archived/I-45.log.md)) |
| Google answers `redirect_uri_mismatch` | the redirect URI of step 2 is not the pool's |
| A sign-up with a password says the email has an account | a Google account holds that email: sign in with Google |

## 8. The authenticator app and the added password

[Task 12.17](../development-plan/phases/phase-12-accounts-and-cabinet/12.17.md) changes the pool **in place**: an authenticator app becomes a person's option
(`mfa_configuration` from `OFF` to `OPTIONAL`, with the software token on), and the pre-sign-up function gets new code. Plan it as in step 3, with the Google
variables of step 7 when Google is on. The plan must say `0 to destroy` and nothing `must be replaced`; a replaced pool deletes every account, so stop and ask.

The check, once, on <http://localhost:8080/uk/app/settings/security>:

1. Set up the authenticator app with your password, then sign out and in: the sign-in asks for a code. Turn it off again if you do not want it.
2. With Google on, unlink Google, try to sign in with it (the page says to use the password), and link it again.

Without the apply, setting the app up answers that signing in is not available, and everything else of the page works.

[Task 12.18](../development-plan/phases/phase-12-accounts-and-cabinet/12.18.md) changes the app client **in place** too: its refresh token lives 62 days instead of 30
(`refresh_token_validity`), so that the token a deletion keeps still opens when the 30 days of its window have passed. The plan must say `0 to destroy` and `1 to change` for the client. A token takes the days of the client when it is made: until the apply, and for the
sessions opened before it, a kept token is past its days when the erasure comes, so the pool's user of that account is left (the service's own data is erased all the same,
and the log names the account's id; an admin deletes the pool's user by hand).

## 9. Undoing it

Stop the service with `npm run stack:down` (add `-- -v` to delete its database too), and delete the lines of steps 4 and 7 from `apps/api/.env`. Then, from
`deploy/terraform/identity` with the exports of step 3, plan the removal, read it and apply it; **every account of the pool goes with it**:

```bash
terraform plan -destroy -var environment=development -out destroy.tfplan
```

```bash
terraform apply destroy.tfplan
```

The state's bucket and its key stay for the next time; to remove them too, delete the bucket's objects and the bucket in Oracle's console and the customer secret key of your user.

## 10. The pool of production

The same code, with its own state, on the same AWS profile as development's. The first apply leaves Google off, and the sign-in with Google (section 7) is added after it, as below. The pool has no custom domain.
A move of the website's name changes the client's callback address ([the guide of the service](./service-deployment.md#2-a-move-to-another-name)). The pool refuses to be deleted (`deletion_protection`). Sections 1 to 3 hold; in one terminal from `deploy/terraform/identity`:

```bash
cp backend.example.hcl production.backend.hcl
```

Fill in the namespace and `key = "identity/production.tfstate"` in `production.backend.hcl`, then:

```bash
export AWS_PROFILE=<your AWS profile> AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
```

```bash
terraform init -reconfigure -backend-config=production.backend.hcl
```

```bash
terraform plan -var environment=production -out production.tfplan
```

It says **12 to add, 0 to change, 0 to destroy**, and no resource of Google (no `TF_VAR_google_client_secret` is set, and no `-var` of Google or of the site's address is given). Apply exactly what you read:

```bash
terraform apply production.tfplan
```

The values go into the file of the service, which the deployment reads ([the guide of the service](./service-deployment.md)), not into the API's file of your machine. Run once; before another time delete the old lines:

```bash
(umask 077; for name in COGNITO_USER_POOL_ID COGNITO_CLIENT_ID COGNITO_CLIENT_SECRET; do echo "$name=$(terraform output -raw $name)"; done >> ../../service/.env.production)
```

```bash
(umask 077; echo "SESSIONS_KEY=$(node -p "require('node:crypto').randomBytes(32).toString('base64url')")" >> ../../service/.env.production)
```

The check of the pool is a sign-up on the deployed site: a code arrives from `no-reply@verificationemail.com` (Cognito's own sender, 50 emails a day; SES comes with 16.7, [section 12](#12-the-emails-through-amazon-ses-the-owners-sitting-task-167)). Record it in
[the log of 16.2](../development-plan/phases/phase-16-service-hosting/16.2.log.md) with the date and no email address.

**With Google on in production** (the client of step 7 made for the production pool, and its plan applied, which every later plan of this pool needs the Google variables for, or it removes Google again): the
button shows when the deployment passes the pool's address. It is not secret, so it is a variable of the environment `production`, and the deployment adds `SITE_URL` itself (`https://` and `SITE_DOMAIN`):

```bash
(cd deploy/terraform/identity && echo "COGNITO_DOMAIN=$(terraform output -raw COGNITO_DOMAIN)" >> ../../service/.env.production)
node deploy/sync-github-env.mjs production --file deploy/service/.env.production --example deploy/service/.env.example
```

Then deploy as in [the guide of the service](./service-deployment.md#5-deploy-check-roll-back). With the variable empty the API shows no Google button, and the service works as before.

## 11. The reset of a person's multi-factor sign-in

[Task 13.11](../development-plan/phases/phase-13-admin-area/13.11.md) lets an admin turn off a person's authenticator app, the only way back for someone who lost their phone (the
pool has no recovery codes). That is Cognito's `AdminSetUserMFAPreference`, which only the pool's administrator may call, with a key of AWS; the
person's own calls and the client's are not enough. The API takes the key from two optional values and uses it for this one call; without them everything works but the reset, which answers that signing in is not available.

1. Make an IAM user for it, with this policy and nothing else (replace the region, the account and the pool's id with those of the pool; `terraform output` in `deploy/terraform/identity` prints the id):

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": "cognito-idp:AdminSetUserMFAPreference",
         "Resource": "arn:aws:cognito-idp:<region>:<account>:userpool/<pool id>"
       }
     ]
   }
   ```

2. Make an access key for that user, and keep its two values with the other secrets of the API as `COGNITO_ADMIN_ACCESS_KEY_ID` and `COGNITO_ADMIN_SECRET_ACCESS_KEY` (never in the repository). The key can do nothing else: it cannot read a user, sign anyone in or delete anyone.
3. Send them: the workflow Deploy sends them from the environment `production` to the API alone, both optional ([I-171](../development-plan/issues/archived/I-171.md)): set them as **secrets** of that environment (`deploy/service/.env.production`, then `node deploy/sync-github-env.mjs production --file deploy/service/.env.production --example deploy/service/.env.example`). With neither, a deployment passes and the reset answers as above; with only one of the two, the deployment refuses and names the missing one. Then deploy: the values reach the API with the next deployment.
4. Check once: turn on the authenticator app of a test account, reset it from its page in the admin area (**Users**, the account, **Reset multi-factor sign-in**), and sign in with the password alone.

## 12. The emails through Amazon SES: the owner's sitting (task 16.7)

[Record 0005](../development-plan/cross-cutting/decisions/0005-identity-and-access.md): Cognito's own sender carries 50 emails a day for the whole service. This is the one sitting that moves the pool's codes and the
service's own emails to Amazon SES, from the domain `no-reply@<SITE_DOMAIN>`. The code is ready and checked without an account ([`email.tf`](../../deploy/terraform/identity/email.tf)); every step below
needs your sign-in to AWS, to Cloudflare or to GitHub, so none of it was done by an agent. Everything is in the region of the pool (`eu-central-1`); the domain is `quaerentor.com`, whose DNS is the Cloudflare zone of [the service's guide](./service-deployment.md); the same
names work for any other domain. The commands run from `deploy/terraform/identity` with the exports of [section 10](#10-the-pool-of-production). Cost: 0.10 USD for 1,000 emails, from the account's credit; there is no free amount (a new customer has none since 2026-07-21). A new account begins on the plan Essentials, at 0.16 USD; the account of production was moved to the price by use on 2026-12-31 (`aws sesv2 put-account-pricing-attributes --plan NONE`).
**Steps 1, 2, 3 and 6 are done** (2026-12-31): the domain is verified, and AWS has the request and, in its support case, the answers to what it asked.

**What a deployment needs.** The pool's own emails (the codes) change by Terraform alone: **steps 1 to 6 and 11 need no release**, and they are what lifts the limit of 50 a day. The service's own emails (notifications, the approval of the waiting list) and the
bounces and complaints need the API of `0.2.8`, with the values of step 7: until then they are only logged, as they are now. No release waits for them: an invitation to a bot (`0.2.11`) has a link to copy. They are wanted before the sign-up opens to everyone (after `0.3.2`). The key of section 11 is known to the deployment since `0.2.6` and reaches the API with the next one.

**Which steps wait for AWS.** Steps 1 to 5 can all be done at once. Step 6 is AWS's answer, usually within a day. **Steps 7 to 11 follow the grant** (never the switch of step 11 before it: in the sandbox the codes reach only verified addresses, so sign-ups and resets of everyone else fail); step 11 needs no release and may go right after it, while 7 to 10 need `0.2.8` or later on the server, which it has since 2026-12-26.

**Who does what.** The sign-ins to AWS and Cloudflare, and the request of step 6, are yours. An agent that you ask may do the rest in the window that you signed in, and applies a plan only when it says exactly what is written here.

**Before each window of this section.** The sign-in with Google is **on** in production, so every plan needs Google's two values, or it takes the sign-in with Google out. They are read from the state, and nothing of them is printed. In `deploy/terraform/identity`, after `aws login`:

```bash
export AWS_PROFILE=quaerentor-aws AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
```

```bash
terraform init -reconfigure -backend-config=production.backend.hcl
```

```bash
google() { terraform state pull | node -e 'const s=JSON.parse(require("fs").readFileSync(0,"utf8"));process.stdout.write(s.resources.find(r=>r.type==="aws_cognito_identity_provider").instances[0].attributes.provider_details[process.argv[1]])' "$1"; }
```

```bash
export TF_VAR_google_client_id="$(google client_id)" TF_VAR_google_client_secret="$(google client_secret)"
```

From step 9 on, each window that makes a plan also needs the export of step 9, or the plan takes the subscription out.

**The file of the plans.** The other values live in one file that git ignores, so that no plan is made with one missing. `site_url` is in it from the beginning, since the sign-in with Google needs it. Make it once:

```bash
printf 'environment = "production"\nemail_domain = "<SITE_DOMAIN>"\nsite_url = "https://<SITE_DOMAIN>"\n' > production.tfvars
```

Step 11 adds `pool_email_sender = "SES"`. Every plan below is `terraform plan -var-file=production.tfvars -out <name>.tfplan`.

1. **The plan of SES, and of the function of the codes (I-91).** Plan production with the domain; the pool's sender stays Cognito's.

   ```bash
   terraform plan -var-file=production.tfvars -out ses.tfplan
   ```

   Read it. Expected: **9 to add** (the domain's identity, its MAIL FROM, the configuration set and its event destination, the SNS topic and its policy, the IAM user, its policy and its key), **1 to change** (the function that writes the codes, which gets the texts in Russian ([I-91](../development-plan/issues/archived/I-91.md)), French, German and Polish (phase 26)), **0 to destroy**, and the pool and its client unchanged. The provider of the sign-in with Google shows as changed in place too: six addresses that Cognito fills in by itself are missing from the code, and are back after the apply (seen on 2026-12-31); its id, secret and mapping must not change. Anything else (a change that an earlier task left unapplied is a change of the pool's client, in place) read and understand before applying; a pool or a client that `must be replaced` deletes every account: stop and ask.
   **Undo:** plan again with the line `email_domain` taken out of `production.tfvars` and read it: the nine are destroyed and nothing else.
2. **Apply** exactly what you read, then print the records for the DNS host:

   ```bash
   terraform apply ses.tfplan
   ```

   ```bash
   terraform output EMAIL_DNS_RECORDS
   ```

   The check: six lines. **Undo:** as in step 1.
3. **The DNS records,** at Cloudflare, in the zone of the domain (DNS, Records, Add record), one for each line. Names are relative to the zone: for the line `CNAME abc._domainkey.<SITE_DOMAIN> abc.dkim.amazonses.com` the name is `abc._domainkey`.
   Cloudflare takes all three kinds under a free name of DigitalPlat, whose DNS is delegated to it (the zone is Cloudflare's, as the service's `A` records are). Set the three `CNAME` records to **DNS only** (grey cloud): a proxied DKIM record does not verify.

   | Type | Name | Content | Notes |
   | ---- | ---- | ------- | ----- |
   | CNAME | `<token>._domainkey` (three, one per token) | `<token>.dkim.amazonses.com` | DNS only |
   | MX | `mail` | `feedback-smtp.eu-central-1.amazonses.com` | priority 10: the bounces come back here |
   | TXT | `mail` | `"v=spf1 include:amazonses.com ~all"` | the SPF of the MAIL FROM name |
   | TXT | `_dmarc` | `"v=DMARC1; p=none;"` | only watches; the big mailboxes ask for a policy |

   The check, once SES has seen them (minutes, up to 72 hours): SES console, Configuration, Identities, the domain: **Verified**, DKIM **Successful**, MAIL FROM **Successful**. **Undo:** delete the records.
4. **The check of the function of the codes (I-91, no wait):** with the apply of step 2 done, sign up with a test address on `https://<SITE_DOMAIN>/ru/sign-up` (the language of the page is the account's): the code arrives in Russian, still from Cognito's sender. Record the date in
   [the log of 16.7](../development-plan/phases/phase-16-service-hosting/16.7.log.md), with no address. **Undo:** none needed; the function is the repository's code and an older one comes only from a revert of it.
5. **The key that resets a person's multi-factor sign-in:** section 11, steps 1 and 2 (the IAM user and its key), and keep the two values for step 7. It needs no wait.
6. **The request for production access** (SES console, Account dashboard, Request production access, in the region `eu-central-1`). Until AWS gives it, SES sends only to verified addresses, and a pool switched to SES in that state sends no code to anyone else.
   Mail type: **Transactional**. Website: `https://<SITE_DOMAIN>`. Contact language: English. Tick the acknowledgement of AWS's service terms and the sending policy. The text of "Use case description", ready to paste (change the two numbers if you expect others; the invitations are those of `0.2.11`, phase 22):

   ```text
   Quaerentor Flow (https://<SITE_DOMAIN>) is a web service where people make bots that search the web with AI and publish posts to their own Telegram channels. We use SES only for transactional email to people who made an account on the website. No marketing, no purchased or shared lists, no cold email.

   What we send: (1) the codes of the account: confirm the email at sign-up, a new password, confirm a changed email; they are written by our Amazon Cognito user pool through SES, in the language of the person (six languages); (2) notifications about the person's own account and bots: a run that failed, a bot that needs attention, security events (sign-in from a new device, a changed password or email, multi-factor sign-in on or off), a reminder before an account is erased, a data export ready, a new version of the terms, a maintenance announced, and, only where the person switched it on, a post published; (3) one email that tells a person from our waiting list that they have been let in; (4) an invitation that a user sends to one named person to share a bot with them: a limited number a day for one user, with no free text, ended after 14 days, and a person can refuse all invitations of a user. The alerts for our admins are emails too, off unless an admin switches them on. In a coming release our support also answers, from an address of the same domain, the people who wrote to it.

   To whom: to the address that the account holder entered themselves, and confirmed with a code before the account is used (Cognito requires the confirmation; an address that Google has verified, for a person who signs in with Google), to the address that a person on the waiting list left when they asked to be let in, and to the one person that an invitation names. Expected volume: fewer than 100 emails a day at first, since we let people in gradually from a waiting list, and 2,000 a day at the most in the first months, in small bursts when an event is told to many.

   Bounces and complaints: every email that our application sends goes through a configuration set that publishes bounce, complaint and delivery events to an SNS topic, which posts them over HTTPS (authenticated) to our API; the codes that our user pool sends use the same account. The API records the status of each email in a log that holds no address and no text, and alerts our admins when bounces reach 5% or complaints 0.1% of a day's emails (at least 20 a day). SES's account-level suppression list is on for bounces and complaints, so an address that bounced or complained is not mailed again. We watch the reputation metrics of the account.

   Unsubscribing: every notification that a person may switch off carries a link that opens a page which stops that group of emails, and the headers List-Unsubscribe and List-Unsubscribe-Post (one click, RFC 8058). The person can also switch each event off, by email and by channel, in the settings at any time. What a person cannot switch off (the codes, the security notices, an account blocked, a new version of the terms, a planned maintenance) is sent only in answer to the person's own action or to an event of their account or of the service.

   The domain is verified in SES with Easy DKIM, a custom MAIL FROM domain with its own SPF, and a DMARC record (p=none for now).
   ```

   The check: AWS's answer in the console and by email. If it refuses or asks for more, answer what it asks; **if it is late or refuses, production keeps Cognito's sender and nothing else waits**: record the state of the request in an issue of the queue ([`16.7`](../development-plan/phases/phase-16-service-hosting/16.7.md)). Steps 7 to 12 wait for the grant.
7. **Once AWS has granted it, the values of the service.** The outputs of step 2 give the first six (the sixth is the topic that SES publishes to, whose messages alone the API takes, I-180); the seventh is yours (a new secret, 43 letters, digits, hyphens and underscores):

   ```bash
   (umask 077; for name in EMAIL_FROM SES_REGION SES_CONFIGURATION_SET EMAIL_EVENTS_TOPIC_ARN SES_ACCESS_KEY_ID SES_SECRET_ACCESS_KEY; do echo "$name=$(terraform output -raw $name)"; done > ../../service/.env.ses)
   ```

   ```bash
   (umask 077; echo "EMAIL_EVENTS_SECRET=$(node -p "require('node:crypto').randomBytes(32).toString('base64url')")" >> ../../service/.env.ses)
   ```

   They go into a file of their own, `.env.ses`, which git ignores: the script sends every name that its file holds, so an older value of `.env.production` cannot take the place of a newer one at GitHub.
   Add the two values of step 5, if you made them, as `COGNITO_ADMIN_ACCESS_KEY_ID` and `COGNITO_ADMIN_SECRET_ACCESS_KEY` in your editor. Then send them (with `--dry-run` at the end first, which prints the names alone: seven, or nine with those of step 5):

   ```bash
   (cd ../../.. && node deploy/sync-github-env.mjs production --file deploy/service/.env.ses --example deploy/service/.env.example)
   ```

   They are, in the GitHub environment `production`: the **variables** `EMAIL_FROM`, `SES_REGION`, `SES_CONFIGURATION_SET`, `EMAIL_EVENTS_TOPIC_ARN`; the **secrets** `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY`, `EMAIL_EVENTS_SECRET`, `COGNITO_ADMIN_ACCESS_KEY_ID`, `COGNITO_ADMIN_SECRET_ACCESS_KEY` (the script sorts them by name). The deployment sets all or none of the sender's, and the secret of the events only with the topic (and the topic only with the secret, which opens the route): it refuses one without its pair and names the missing one, never a value,
   and writes `SITE_URL` itself from `SITE_DOMAIN`. **Undo:** delete the values at GitHub; the next deployment sends none and the service only logs again.
8. **The deployment** with the new values, `0.2.8` or later being on the server: `gh run list --workflow deploy.yml --branch main --limit 1` names the last run, `gh run view <run id>` its jobs with their ids, and `gh run rerun <run id> --job <job id>` runs the job `service on its server` alone, which leaves the process of the VM as it is ([the service's guide, section 5](./service-deployment.md#5-deploy-check-roll-back)). The check: the service starts (a part of the sender's settings is refused at start, by name), and the admin area's **Emails** page loads.
9. **The subscription of the API to the events,** only now (SNS asks for the confirmation once, and the route exists only in the API that holds the secret). Export the secret from `.env.ses` without printing it, then apply, reading the plan first (**1 to add**: the subscription, and nothing else):

   ```bash
   export TF_VAR_email_events_secret="$(sed -n 's/^EMAIL_EVENTS_SECRET=//p' ../../service/.env.ses)"
   ```

   ```bash
   terraform plan -var-file=production.tfvars -out events.tfplan
   ```

   ```bash
   terraform apply events.tfplan
   ```

   The check: SNS console, Topics, the topic `quaerentor-production-email-events`, Subscriptions: the status is **Confirmed** (the API confirmed it by itself). If it says *Pending confirmation*, the API of step 8 had not the secret: deploy it and select the subscription, Request confirmation. **Undo:** a plan made in a shell without the secret exported destroys the subscription (read every plan).
10. **The check of the service's own emails:** make a notification of a test account that reaches its email (the settings, the security group: change the password), and look at the **Emails** page: the email is listed, and **delivered** once SES says so. Record it in the log with no address.
11. **The switch of the pool's sender** (the codes), **only after AWS has granted production access and the domain is Verified**: count the users of the pool before (the admin area's **Users** total, or `aws cognito-idp describe-user-pool --user-pool-id <id> --query UserPool.EstimatedNumberOfUsers`), then plan:

    ```bash
    terraform plan -var-file=production.tfvars -out switch.tfplan
    ```

    With `pool_email_sender = "SES"` added to `production.tfvars` first, and the export of step 9 in the window. Read it: **1 to change** (the pool: only its `email_configuration`, from `COGNITO_DEFAULT` to `DEVELOPER`, with the domain's identity and the service's configuration set, so that the bounces and deliveries of the codes reach the topic too, [I-253](../development-plan/issues/archived/I-253.md)), **0 to destroy**, nothing `must be replaced`. Apply it. The check, as the task's: sign up with a test address from outside the account: the code arrives **from `no-reply@<SITE_DOMAIN>`**, and the message's original source (Gmail: Show original) says `dkim=pass`, `spf=pass`, `dmarc=pass`;
    then count the users again: the same, and the accounts sign in as before, with Google too. Record it in [the log of 16.7](../development-plan/phases/phase-16-service-hosting/16.7.log.md) with no address. **Undo:** take the line `pool_email_sender` out of `production.tfvars`, plan and apply: the pool goes back to Cognito's sender, and no account is touched.
    **A pool that is on SES already** (the codes go through SES since 2027-01-02) takes the configuration set by one more plan, read and applied in the same way: **1 to change** (the pool's `email_configuration` gets `configuration_set`), **0 to add**, **0 to destroy**. Then tick "The user pool sends the codes through SES" on the page Emails of the admin area (`emails.manage`): the codes are counted from SES's events as the kind `codes`. While Cognito's own sender sends them they are free and not in the count. **Undo:** take `configuration_set` out, plan and apply again.
12. **The values for the environment `production`,** in one list (all optional: with none a deployment does what it does today):

    | Name | Kind | From |
    | ---- | ---- | ---- |
    | `EMAIL_FROM`, `SES_REGION`, `SES_CONFIGURATION_SET` | variable | step 2's outputs; the first two together |
    | `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY` | secret | step 2's outputs; both, with the first two |
    | `EMAIL_EVENTS_SECRET` | secret | step 7; the same value as `TF_VAR_email_events_secret` of step 9 |
    | `EMAIL_EVENTS_TOPIC_ARN` | variable | step 2's output; with the secret and in the region of `SES_REGION`: the route takes the messages of that topic alone, whose signature it checks against Amazon's certificate |
    | `COGNITO_ADMIN_ACCESS_KEY_ID`, `COGNITO_ADMIN_SECRET_ACCESS_KEY` | secret | step 5; both |

The key of the API (`SES_ACCESS_KEY_ID`) may send from the one address through the domain's identity and the configuration set, and do nothing else of SES or of the account. The state of the pool holds it and the subscription's secret, as it holds the client's: keep the bucket private.
The key is rotated by a plan that replaces it, read and applied: `terraform plan -var-file=production.tfvars -replace='aws_iam_access_key.email_sender[0]' -out rotate.tfplan`. The old key stops working at the apply and the new one reaches the server with the next deployment: put the new
`SES_ACCESS_KEY_ID` and `SES_SECRET_ACCESS_KEY` in `.env.ses` in place of the old lines, send them as in step 7 (those two names; the secret of the events stays), and deploy at once: an email that a wrong key meanwhile refuses is a lasting failure and is not tried again: its job ends among the failed ones of the emails queue, where an admin sees it and puts it back once the key is right (a failure that passes, such as no answer, is tried again over about an hour).
The secret of the events is rotated the other way round: a new value in `.env.ses`, sent and deployed, then `TF_VAR_email_events_secret` with it and a plan with `-replace='aws_sns_topic_subscription.api[0]'` (the subscription's address is not compared by a plan, because SNS hides its password).

### 12a. The owner's mailbox as the address of support (task 16.7)

The answers of support go out from `support@<SITE_DOMAIN>` ([support](../product/support.md#the-address-of-support)), not from the owner's own address: the owner's mailbox sends as that address through SES's SMTP server. The domain of section 12 is verified already, so DKIM, the MAIL FROM name and SPF serve it too. It needs **a user of IAM of its own**, made by Terraform behind a variable that is off by default ([`email.tf`](../../deploy/terraform/identity/email.tf)), which may send from the one address through the domain's identity, and has no console and no other right. **Its access key is not made by Terraform**, so that no secret is in the state: you make it, and it is yours alone. An answer written on the admins' page of the reports goes by the service's email as every other ([section 12](#12-the-emails-through-amazon-ses-the-owners-sitting-task-167)), not by this mailbox.

1. **The plan of the user.** Add the line `support_mailbox_sender = true` to `production.tfvars` (the local part is `support`; `support_sender` changes it), with the exports of section 12 in the window, and plan:

   ```bash
   terraform plan -var-file=production.tfvars -out mailbox.tfplan
   ```

   Read it: **2 to add** (the user `quaerentor-production-support-mailbox` and its policy), **0 to change**, **0 to destroy**. **Make it only after the pool's plan of [step 11](#12-the-emails-through-amazon-ses-the-owners-sitting-task-167) (the configuration set) is applied, since the pool's code carries that change already and it would stand in this plan too; never in one plan with it.** Anything else, a configuration set of SES that would change included (it is left alone by the code: `ignore_changes` of `delivery_options`, which SES fills in itself), is read and understood before it is applied. **Undo:** take the line out, plan and apply: the user is destroyed with any key it holds.
2. **The access key,** made by you in the window that is signed in to AWS, into a file that only you read, outside the repository:

   ```bash
   (umask 077; aws iam create-access-key --user-name quaerentor-production-support-mailbox --query AccessKey --output json > ~/support-mailbox-key.json)
   ```

   Nothing of it is printed or written in a file of the repository.
3. **The SMTP password** is not the secret key: it is made from it, for the region of SES, by AWS's signature (version 4). The username of the mailbox is the key's **id**. Run it in the same window; it prints the password alone:

   ```bash
   node -e 'const {createHmac}=require("node:crypto");const h=(k,m)=>createHmac("sha256",k).update(m).digest();const k=JSON.parse(require("fs").readFileSync(process.env.HOME+"/support-mailbox-key.json","utf8"));let s=h("AWS4"+k.SecretAccessKey,"11111111");for(const m of [process.argv[1],"ses","aws4_request","SendRawEmail"])s=h(s,m);process.stdout.write(Buffer.concat([Buffer.from([4]),s]).toString("base64")+"\n")' eu-central-1
   ```

   Put the id and that password into the mailbox's own account settings (its keychain), then **delete the file**: `rm ~/support-mailbox-key.json`. The secret key is never needed again: a lost password is a new key (below).
4. **The mailbox's settings.** Outgoing server `email-smtp.eu-central-1.amazonaws.com`, port **587** with STARTTLS (465 with TLS at once, or 2587, when a network blocks 587), login by the id and the password of step 3. The address is `support@<SITE_DOMAIN>`, and the client must send **the same address as the envelope sender and as the From header** (most clients do when the account's address is it): the policy's condition holds for that one address, and SES refuses another. Set the reply-to of the mailbox to the address itself, so that an answer of a person comes back to it (the incoming mail of the address is Cloudflare's Email Routing: [the service's guide](./service-deployment.md), the address of support).
5. **The check of an answer: DKIM and SPF.** Write from the mailbox, as `support@<SITE_DOMAIN>`, to an address of yours at another provider (Gmail), then open the message's original (Gmail: Show original): it says **`dkim=pass header.d=<SITE_DOMAIN>`**, **`spf=pass`** (for the name `mail.<SITE_DOMAIN>`, the MAIL FROM of section 12) and **`dmarc=pass`**. Record the date in [the log of 16.7](../development-plan/phases/phase-16-service-hosting/16.7.log.md), with no address. Then the **limit**, three messages that SES must each refuse (`554 ... not authorized to perform ses:SendRawEmail`): the From and the envelope both `no-reply@<SITE_DOMAIN>`; the envelope `support@` with the From `no-reply@`; the envelope `no-reply@` with the From `support@` (a second identity, or a test by `swaks --from <envelope> --h-From <header>`). AWS documents `ses:FromAddress` as the From address only, so how the SMTP server judges a split case is **not proven: this test is the proof**. If any of them is sent, take the key back at once (below) and tell the agent.
6. **Changing the key** (yearly, or when the mailbox's machine is lost or changed): the user may hold two keys. Make the new one (step 2), make its password (step 3), put it in the mailbox and check an answer (step 5), then take the old one back: `aws iam delete-access-key --user-name quaerentor-production-support-mailbox --access-key-id <the old id>` (`aws iam list-access-keys --user-name quaerentor-production-support-mailbox` shows the ids and dates, and no secret).
7. **Taking the key back** (a leak, or the mailbox no longer needed): first `aws iam update-access-key --user-name quaerentor-production-support-mailbox --access-key-id <id> --status Inactive` (it stops at once, and can be undone), then `delete-access-key` as above; the user itself goes away with the line of step 1 taken out (a plan of **2 to destroy**, its keys with it). The service's own emails do not depend on this user: they use the API's key of section 12.

**The order of the cut of `0.3.1`,** which turns the service's own emails on (I-253) and opens the answers of support. The owner's sign-in carries each plan, and **each plan holds exactly one thing**:

1. **Plan 1, the pool's codes into the events:** the pool's `email_configuration` gets `configuration_set` ([step 11](#12-the-emails-through-amazon-ses-the-owners-sitting-task-167), the last paragraph of it): **1 to change**, 0 to add, 0 to destroy (the provider of Google may show as changed in place beside it, the six addresses of step 1: its id, secret and mapping must not change; the configuration set's `delivery_options` no longer shows). Apply it, and tick "The user pool sends the codes through SES" on the page Emails afterwards.
2. **Plan 2, the mailbox's user:** step 1 above: **2 to add** (the user and its policy), 0 to change, 0 to destroy. Steps 2 to 5 follow at the owner's leisure: they need no release.
3. **The values of the service** (step 7 of section 12: `.env.ses`, `EMAIL_EVENTS_SECRET` and `EMAIL_EVENTS_TOPIC_ARN` included, then the sync to GitHub), and `SUPPORT_EMAIL` (`support@<SITE_DOMAIN>`) set as a variable of the environment `production` if it is not yet ([18.8](../development-plan/phases/phase-18-support-and-incidents/18.8.md)).
4. **The deployment** of `0.3.1` (step 8 of section 12, or the release's own workflow): the service starts with the sender's names, and the admin area's **Emails** page loads.
5. **The subscription of the API to the events,** only now, as it needs the deployed API ([step 9](#12-the-emails-through-amazon-ses-the-owners-sitting-task-167)): export `TF_VAR_email_events_secret`, plan (**1 to add**: the subscription), apply, and look at it at SNS: **Confirmed**.
6. **Bounced and unsubscribed:** the admin area's **Emails** page lists each email with what SES says of it (delivered, bounced, complained of), with no address; the SES account's own list of the addresses it stopped mailing is read with `aws sesv2 list-suppressed-destinations --region eu-central-1 --reasons BOUNCE COMPLAINT` (it has addresses: read it in the window, and keep it out of the logs and the repository). **An address taken out of it** is `aws sesv2 delete-suppressed-destination --region eu-central-1 --email-address <address>`, only when the person asks. The unsubscribed have no list of addresses for anyone: a person's choice is in their own settings; the check is to press the link of a test account's notification email, and see the group switched off there.

## 13. The sign-in at a name of our own (task 16.14)

The pages of the pool that a sign-in with Google passes through stand at Cognito's address. A second address, `auth.<SITE_DOMAIN>`, serves the same pages ([`own-domain.tf`](../../deploy/terraform/identity/own-domain.tf)), so that Google can review the brand with domains that are ours. The accounts, their links with Google and Cognito's address stay as they are. Cost: nothing; the certificate is a public one of AWS. The domain needs an `A` record, which it has.

Before it, the sign-in and the exports of [section 12](#12-the-emails-through-amazon-ses-the-owners-sitting-task-167).

1. **The plan,** with `sign_in_domain = "auth.<SITE_DOMAIN>"` added to `production.tfvars`:

   ```bash
   terraform plan -var-file=production.tfvars -out auth.tfplan
   ```

   Expected: **3 to add** (the certificate, the wait for it, the second domain), **0 to destroy**. Two may show as changed in place, both empty values that AWS fills in by itself: the provider of Google (six addresses, section 12, step 1; the `delivery_options` of the configuration set of SES is left alone by the code since 16.7). The pool and its client do not change.
2. **Apply** it. It waits for the certificate for up to 30 minutes; meanwhile, in another window, read the record that proves the domain and add it at the DNS host, DNS only (never proxied):

   ```bash
   aws acm list-certificates --region us-east-1 --query 'CertificateSummaryList[].CertificateArn' --output text
   ```

   ```bash
   aws acm describe-certificate --region us-east-1 --certificate-arn <arn> --query 'Certificate.DomainValidationOptions[].ResourceRecord'
   ```

   The record stays for good: AWS renews the certificate by it. If the time runs out, apply a new plan; what is made is kept.
3. **The name itself:** `terraform output SIGN_IN_DNS_RECORDS` gives both records; add the second, `CNAME auth` to the address at `cloudfront.net`, DNS only. The check: `https://auth.<SITE_DOMAIN>/login` answers over HTTPS (an error page of Cognito without a client is right).
4. **Google's console** (the owner): Credentials, the OAuth client, Authorized redirect URIs: add `https://auth.<SITE_DOMAIN>/oauth2/idpresponse` beside the old one.
5. **The switch:** the variable `COGNITO_DOMAIN` of the environment `production` at GitHub to `https://auth.<SITE_DOMAIN>`, then the job `service on its server` alone is run again, as in section 12, step 8, away from the runs of the bots. The check: a sign-in with Google by a linked account and by a new one. **Undo:** the old value, and the job again.
6. **Afterwards** the old redirect address leaves Google's client (the owner), and the review of the brand may be asked for. Cognito's address stays in the pool, unused.
