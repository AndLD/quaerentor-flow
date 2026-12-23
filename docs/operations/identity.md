[← README](../../README.md)

# The sign-in: the user pool in AWS

How the owner makes the Amazon Cognito user pool of an environment and connects the service to it, by records
[0005](../development-plan/cross-cutting/decisions/0005-identity-and-access.md) and [0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md).
The pool is code in [`deploy/terraform/identity`](../../deploy/terraform/identity): the pool, the API's client, and a small function that writes the emails of the codes in
Ukrainian or English. **Only the owner applies it**, after reading the plan. No secret of this guide belongs in the repository: git ignores the files it makes.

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
| `SESSIONS_KEY` | encrypts the sessions' tokens in the store ([record 0008](../development-plan/cross-cutting/decisions/0008-secrets-and-costs-of-users-bots.md#the-inventory-of-algorithms)) | at will: everyone signs in again |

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

The check of the pool is a sign-up on the deployed site: a code arrives from `no-reply@verificationemail.com` (Cognito's own sender, 50 emails a day; SES comes with 16.7). Record it in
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
