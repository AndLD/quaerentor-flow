[← README](../../README.md)

# The servers of the service in Oracle Cloud

How the owner makes the servers of an environment, by record [0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md). They are code in
[`deploy/terraform/hosting`](../../deploy/terraform/hosting): a network with the ports 22, 80 and 443 open, the VM with a reserved address, the private bucket of the users' files
with a user that may touch nothing else, and an alarm of the budget. **Only the owner applies it**, after reading the plan. The micro VM of 0.1.0 is not part of it and is
never touched by it.

**The micro VM of 0.1.0 is in use: it runs `0.1.1`, which is supported** (the owner, 2026-12-19). Do not stop, clear, resize, remove or reuse it, its disk, its network or its
address, for a development environment, a fallback or anything else, until the owner says that `0.1.1` is out of support. No task or release says so in the owner's place.

**Cost:** nothing, unless you choose the paid machine of [section 4](#the-paid-e5-machine-until-there-is-room), about 31 USD a month. What is free, read from [Oracle's page](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) on 2026-12-17:

| What is free in the whole account | What this takes for an environment | Who else takes it |
| --------------------------------- | ---------------------------------- | ----------------- |
| Ampere: 2 OCPU and 12 GB | 1 OCPU and 6 GB (`ocpus`, `memory_gb`) | the other environment: **the sum is yours to keep**, a plan sees only its own |
| two AMD micro VMs | none; both, when `capacity` is `micro` | the VM of 0.1.0 has one until the owner says that `0.1.1` is out of support; the other is planned for the fetcher of Telegram channels in `0.4.0` ([23.8](../development-plan/phases/phase-23-telegram-channels/23.8.md)) |
| 200 GB of disks | 50 GB a VM, so 100 GB while the E5 and the Ampere VM stand side by side | the VM of 0.1.0, 47 GB |
| files: 20 GB (10 GB on a Pay As You Go account), 50,000 requests a month | the photos, small pictures | the state of Terraform |
| two networks on a free account | one | 0.1.0 has the other one |
| reserved addresses: the account's limit, read in section 1 | one | 0.1.0 has one |

**Status:** the code is checked in CI by Terraform and OpenTofu without an account. Nothing of it exists yet: the result of the first apply goes to
[the log of 16.1](../development-plan/phases/phase-16-service-hosting/16.1.log.md).

The commands are for `production`; for `development` put that word in its place everywhere.

**The ports of a server** (I-214). The security list opens 22, 80 and 443 (TCP) and 443 (UDP, for HTTP/3), and nothing else. Caddy, the only container on the **host's network**, listens on 80 and 443 by itself, so [`prepare.sh`](../../deploy/service/server/prepare.sh) sets `net.ipv4.ip_unprivileged_port_start=80` for the user without root, and the ports 2019 (Caddy's admin port), 3000 (the web app) and 3001 (the API) must be free on the server's loopback: the API and the web app are published there, for Caddy, and nowhere else. This is how the visitor's address reaches the service: [the deployment guide](./service-deployment.md#1-the-address-and-https) has the reason and the check.

## 1. What you need once

1. Terraform, the bucket of the state and its profile `news-service-state`, from sections 1 and 2 of [the guide of the sign-in](./identity.md#2-the-bucket-of-the-state). They exist already if you made
   development's user pool.
2. The OCI CLI with a profile of an administrator of the account (`~/.oci/config`, `DEFAULT`): the plan makes a user, a policy and a budget, which a narrower user may not. For another
   profile, such as the one of a second account, put `oci_profile = "<its name>"` in the file of step 4 and, in the terminal, `export OCI_CLI_PROFILE=<its name>`.
3. An SSH key for these servers alone:

   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/quaerentor-production -C quaerentor-production
   ```

4. The two files of the environment, which git ignores. Copy each and fill in what stands in `<>`; the comments in them say where each value is:

   ```bash
   cp deploy/terraform/hosting/backend.example.hcl deploy/terraform/hosting/production.backend.hcl
   ```

   ```bash
   cp deploy/terraform/hosting/example.tfvars deploy/terraform/hosting/production.tfvars
   ```

5. What the account allows. The first answer has to be **2 or more**, for the address of 0.1.0 and this one; with 1, stop and tell the agent, because the apply would make the VM and then be refused its address.
   The second is the free processors of Ampere, 2 or 4; tell the agent which:

   ```bash
   oci limits value list --compartment-id <tenancy ocid> --service-name vcn --name reserved-public-ip-count --query 'data[].value'
   ```

   ```bash
   oci limits value list --compartment-id <tenancy ocid> --service-name compute --name standard-a1-core-count --query 'data[].value'
   ```

## 2. The plan and the apply

In one terminal, from `deploy/terraform/hosting`:

```bash
cd deploy/terraform/hosting
```

```bash
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
```

```bash
terraform init -reconfigure -backend-config=production.backend.hcl
```

```bash
terraform plan -var-file=production.tfvars -out production.tfplan
```

Read the plan. The first one says **15 to add, 0 to change, 0 to destroy**:

- seven of the network and the VM: the VCN, its gateway, route table, security list and subnet, the instance and the reserved address;
- six of the files: the bucket, its user, what the user may have, its group, its membership and the policy;
- two of the budget: the budget and its alarm.

Check three things in it: the instance's `shape` is `VM.Standard.A1.Flex` with `ocpus = 1` and `memory_in_gbs = 6`; the security list's `ingress_security_rules` are the ports 22, 80, 443 (TCP) and 443 (UDP),
all `stateless = true`, and ICMP, and its `egress_security_rules` have a stateless rule for the answers of each of those ports (Oracle's table of remembered connections is small, [I-72](../development-plan/issues/archived/I-72.md)); the bucket's `access_type` is `NoPublicAccess`. Anything else, stop and ask. Then apply exactly what you read:

```bash
terraform apply production.tfplan
```

If the apply says **Out of host capacity**, go to section 4: all but the VM and its address is made and stays. If it refuses the policy because the group is not found, Oracle has not yet
spread the new group: plan and apply again after a minute.

**Later plans** say `0 to destroy`, and nothing `must be replaced`: a replaced VM loses what is on it. The first start and the SSH key count only when the VM is made; a change of either in the
code or in your file does nothing to a VM that runs.

## 3. The check

1. The server answers, and has what was counted on:

   ```bash
   ssh -i ~/.ssh/quaerentor-production ubuntu@"$(terraform output -raw website_address)" 'cloud-init status; uname -m; nproc; free -m; df -h /; swapon --show; sudo iptables -S INPUT'
   ```

   Good: `status: done`, `aarch64`, 1 processor, about 5,900 MB of memory, about 48 GB of disk, a swap file of 2 GB, and lines that accept the ports 22, 80 and 443.
2. The ports are open though nothing listens yet. This has to say **Connection refused**, at once; a time-out means a closed port:

   ```bash
   curl -m 10 "http://$(terraform output -raw website_address)"
   ```

3. The key of the bucket, made by Oracle for the user of the files and written with the bucket's address into the API's git-ignored file of production, without showing it. Run the two once;
   before another time delete the old lines, and the old key in Oracle's console:

   ```bash
   (umask 077; for name in FILES_ENDPOINT FILES_REGION FILES_BUCKET; do echo "$name=$(terraform output -raw $name)"; done >> ../../../apps/api/.env.production)
   ```

   ```bash
   (umask 077; oci iam customer-secret-key create --user-id "$(terraform output -raw files_user_id)" --display-name api | node -p 'const { data } = JSON.parse(fs.readFileSync(0)); `FILES_ACCESS_KEY_ID=${data.id}\nFILES_SECRET_ACCESS_KEY=${data.key}`' >> ../../../apps/api/.env.production)
   ```

4. A photo, once, through the service on your machine and into the real bucket. Copy the five `FILES_*` lines of `apps/api/.env.production` into `apps/api/.env`, start the service
   (`npm run stack:up` from the repository root), sign in on <http://localhost:8080>, and choose a photo in the settings of the cabinet. It shows after a reload of the page, and the bucket holds one object:

   ```bash
   oci os object list --bucket-name "$(terraform output -raw FILES_BUCKET)" --query 'length(data)'
   ```

   Then remove the photo in the settings, and the five lines from `apps/api/.env`.

Tell the agent of the flow the results, who records them in the log without an address.

## 4. When there is no Ampere capacity

**The owner chose on 2026-12-17** the paid E5 machine now, and the free Ampere VM as soon as there is room. The other choices and their costs are in [the log of 16.1](../development-plan/phases/phase-16-service-hosting/16.1.log.md#without-ampere-capacity).

### The paid E5 machine, until there is room

One `VM.Standard.E5.Flex` of 1 OCPU, 6 GB and 50 GB of disk: the only paid thing this code makes, and only when you name it. Its price is 0.03 USD an OCPU and 0.002 USD a GB an hour
([Oracle's list](https://www.oracle.com/cloud/price-list/), 2026-12-17): about 1 USD a day, 31 USD or 29 EUR a full month before tax. On a trial account that is taken from the trial's credit.

**The owner chose on 2026-12-30** to move production to one Lightsail machine in AWS before that day ([16.12](../development-plan/phases/phase-16-service-hosting/16.12.md), [section 6](#6-a-server-in-aws)); the rest of this section is for the Oracle account that stays. **The E5 was deleted on 2026-12-31.** While the values of `production.tfvars` still name it, a whole plan of this folder would make it again: read any plan for that, and do not apply it.

**The trial ends on 2027-01-01,** or sooner if its credit is used up. Oracle [takes back what is paid](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm) unless the account is upgraded. Another page of Oracle's gives
[30 days of grace](https://docs.oracle.com/iaas/Content/GSG/Tasks/signingup_topic-What_Happens_When_the_Promotion_Expires.htm), in which what runs goes on and nothing paid can be made, so a removed E5 would not come back; do not count on them.
Ampere within 2 OCPU and 12 GB stays. Before that day, one of:

- the service is on the Ampere VM and the E5 is removed (the three plans below);
- the account is upgraded to Pay As You Go, with a card: the E5 goes on, at its price;
- the site goes offline: dump the database first, and take what you need from the machine.

**The E5.** Put this line in `production.tfvars`, and plan and apply as in section 2:

```hcl
capacity = "e5"
```

The first plan says **15 to add, 0 to change, 0 to destroy**, with the instance `e5`, `VM.Standard.E5.Flex`, `ocpus = 1` and `memory_in_gbs = 6`, and the budget's `amount` of 35. The check of section 3 is the same, but `uname -m` says `x86_64`
and `nproc` 2. The budget's alarm rings at 35 in the account's currency, above a full month of the E5 and soon after it. Oracle's pages do not say whether what the credit pays counts for the alarm: look at Billing, Cost analysis, too.

**Asking for the Ampere VM beside it.** Change the line to `capacity = "e5-and-ampere"` and start this on your machine:

```bash
caffeinate -i node retry-capacity.mjs --var-file production.tfvars
```

It applies only a plan that adds the free VM with a temporary address of its own, and stops at any plan that adds something paid, or changes, moves or removes anything. **Stop it with one `Ctrl+C` before you change the
servers in any way**, by a plan or by a deployment, and start it again after.

**From the E5 to Ampere**, one plan at a time, each applied before the next is made. Change the line, then `terraform plan -var-file=production.tfvars -out production.tfplan`, read it, and `terraform apply production.tfplan`:

| `capacity` | The plan says | What it does | Before you go on |
| ---------- | ------------- | ------------ | ---------------- |
| `"e5-and-ampere"` | 2 to add, 0 to change, 0 to destroy | the Ampere VM, and its temporary address; the website stays on the E5. The script does this one | deploy the service to the address of `service` in `terraform output hosts` and check it there, with nothing that publishes running twice |
| `"ampere-and-e5"` | 0 to add, 1 to change, 1 to destroy | the temporary address goes, and the website's reserved one moves to the Ampere VM. The E5 runs on, but with no way to the internet | check the site. SSH to the E5 goes by way of the Ampere VM (`ssh -J`) |
| `"ampere"` | 0 to add, 1 to change, 1 to destroy | the E5 is removed with all on it, and the alarm is at 1 again | nothing is paid any more |

- **The way back** from the second plan is `capacity = "e5-again"`: 0 to add, 1 to change, 0 to destroy, the address on the E5 again and the Ampere VM kept. From there go forward with `"ampere-and-e5"`, or to `"e5-and-ampere"`
  (1 to add) to give the Ampere VM a temporary address once more. Do not go from `"ampere-and-e5"` straight to `"e5-and-ampere"`: Oracle refuses a second address on the VM.
- Do not leave the Ampere VM idle for long: Oracle may take back a free machine that does nothing for seven days.
- **The plan of `"ampere"` must say 0 to add.** If it would also make a VM, stop and tell the agent: the state does not know the one that runs.
- In the month in which the E5 is removed the alarm rings once more: the month already holds its cost, and the limit is 1 again.
- A plan is refused with "This would remove a server" when the machines that stay do not run, or when the website's address is not yet on the one that stays. Go through the capacities in their order.

### The ways that cost nothing

- **Ask again until there is room.** This runs on your machine and asks every ten minutes; leave it running. `Ctrl+C`, pressed once, lets the call that runs end well and stops it; do not close
  the terminal instead, which could leave a VM that the state does not know. It applies only a plan that adds the one free VM and its address, and stops at anything else. Your start of it is the confirmation of that one VM:

  ```bash
  caffeinate -i node retry-capacity.mjs --var-file production.tfvars
  ```

- **The two micro VMs**, after the owner has said that `0.1.1` is out of support and its VM is removed, **and not before** (so not while `0.1.1` runs there): a free account has two of them in all, so Oracle would make one and refuse the other.
  Add `capacity = "micro"` to `production.tfvars` and plan as in section 2. It says `18 to add`, or `5 to add` when the rest exists: two instances of `VM.Standard.E2.1.Micro`, a second subnet and its security list, which opens
  SSH to the world and the API's port to the first VM only, and the reserved address.

**From the micro VMs to Ampere**, in two plans and never in one: a single plan would remove the micro VMs even when Oracle then has no room for the new one.

1. Put `capacity = "both"` in the file and plan: `1 to add, 1 to change, 0 to destroy`, the Ampere VM and the address that moves to it. With no capacity nothing changes, the site stays where it is, and
   `retry-capacity.mjs` asks again. Once it is made, the site is away until the service is deployed to the new VM; to go back, put `micro` again.
2. When the site answers from the new VM, take the line out and plan: `0 to add, 0 to change, 4 to destroy`, the two micro VMs, the second subnet and its list.

## 5. Undoing it

Empty the bucket in Oracle's console (Oracle refuses to remove a bucket that holds files) and delete the user's key. Then, with the export of section 2, plan the removal, read it and apply it; **the servers and all on
them go**:

```bash
terraform plan -destroy -var-file=production.tfvars -out destroy.tfplan
```

```bash
terraform apply destroy.tfplan
```

## 6. A server in AWS

Task [16.12](../development-plan/phases/phase-16-service-hosting/16.12.md), the owner's decision of 2026-12-30: production leaves the paid E5 machine for one **Amazon Lightsail** machine in the AWS account that holds the sign-in, **before 2027-01-01**. The credit of that account (120 USD, until 2027-09-18) pays it, and the bundle `medium_3_0` costs 24 USD a month in all (2 processors, 4 GB, 80 GB of disk, a public address, 4 TB of transfer), against about 35 for an EC2 machine of the same size. The code is [`deploy/terraform/hosting-aws`](../../deploy/terraform/hosting-aws), in the way of [`identity`](../../deploy/terraform/identity) (the same provider and version), checked by the same CI job as the Oracle code (format, validity and tests, with Terraform and with OpenTofu, over a mocked provider); nothing of it has been applied. The steps of the move are [section 6 of the service's guide](./service-deployment.md#6-the-move-to-a-second-server). **Only the owner applies a plan**, after reading it.

**What it makes** (`13 to add, 0 to change, 0 to destroy`): the key pair (the owner's public key, `quaerentor-production`); the machine (`quaerentor-production-server`), `medium_3_0` with Ubuntu 24.04 for x86_64 in `eu-central-1` (Frankfurt, near the database; the zone is a letter, `zone_letter`, `a`), with **no add-on** (the automatic snapshot is one, and costs) and a swap file of 2 GB at the first start; the static address of the website (`quaerentor-production-address`), a resource of its own, and its attachment (Lightsail wants one name for one thing of a region, whatever its kind, so the key, the machine and the address differ); the public ports, exactly 22, 80 and 443 over TCP and 443 over UDP (the resource replaces the machine's own list of 22 and 80), to everybody, since the deployment comes from GitHub, whose addresses change; and, for the end, below, a role, its policy, three schedules, a topic and a subscription, and a budget. There is no firewall in the image to open (the rules are the only one), no role on the machine, and no key of AWS on it: it calls no AWS API, the buckets being Oracle's with their own keys. A machine that runs is never replaced by a newer blueprint, another key or another first start (`ignore_changes`); a plan that says `must be replaced` is stopped and read.

**The end of the money (the owner's word: when the free credits run off, it just stops).** The account is on the paid plan with no hard limit, and a stopped Lightsail machine costs as much as a running one, so the only way that it stops costing is that it is **deleted**; nothing is lost with it, since the database is at Neon and the files and the backups are in Oracle's storage.

- `deletion_date` (a variable with **no default**) is the day on which AWS's own scheduler (EventBridge Scheduler, not a program of ours) calls Lightsail at 12:00 UTC: `DeleteInstance` for the machine, and ten minutes later `ReleaseStaticIp` (an address that stands alone is charged). The role that the scheduler takes may do those two things to that one machine and that one address, and publish to one topic, and nothing else. It is refused when it is after 2027-09-11 (the credit ends on 2027-09-18), when it is in the past, and when the machine up to it would cost more than the credit at 24 USD a month (about 5 months from the day of the plan: `credit_usd`, 120). The plan prints the day, the cost up to it and the credit as the output `deletion`.
- A month before, the scheduler publishes to a topic, and AWS sends an email to `alert_email`, who then moves the day or goes on. After it has been sent, a later plan takes the finished one-time schedule out (`1 to destroy`), which is harmless.
- The budget, `credit_usd` over the whole life of the credit (a budget of the calendar year 2027 that ends on 2027-09-18), counts the use **before** credits are taken off, in the whole account (so the small things of the sign-in count too), and emails at 50, 75 and 90% of it. The days of 2026 that the machine runs are not in it (a few USD at most). AWS asks each address to confirm, once, by a link.
- Nothing else here costs: no snapshot, no add-on, no paid key, no logs.

**To move the day,** change `deletion_date` in `production.tfvars` and plan: the plan says `2 to change` (the two schedules, in place) and `1 to destroy` or `add` for the reminder, read and applied. **To go on by paying,** set `credit_usd` to what the owner accepts to pay in all, and a day that this and the price allow, before the machine's deletion and before the reminder; the day may not pass 2027-09-11 until the code's cap is changed, which a task does, since the credit ends then. **What stays in the account** after the deletion: the sign-in (Cognito) and the emails (SES), free at the scale of the service, and the key pair, the role, the topic and the budget, which cost nothing; `terraform destroy` of the folder takes them away too, after `deletion_date` has passed and the machine is gone (the plan says what it removes). A plan made after the deletion would make the machine again: do not apply it unless the site is meant to come back.

**Is 4 GB enough?** Yes. The containers' limits in [`compose.server.yaml`](../../deploy/service/compose.server.yaml) add up to 1,792 MB (64 + 384 + 384 + 512 + 256 + 192), the swap file is 2 GB, production uses about 1.4 GB in all and about 4% of its processors on average, and Ubuntu, Podman and the watch take a few hundred MB more: about 1.5 GB is left. The processors of a Lightsail bundle burst above a baseline and are slow, not dearer, above it. The images exist for amd64.

**What of `deploy/service/server` was Oracle's own,** read and checked by its tests: the firewall of the image is in the Oracle code's first start and not in any script; the user is `ubuntu` on both; the unprivileged ports (`net.ipv4.ip_unprivileged_port_start`) and the packages are Ubuntu's; the pinned `age` and the images have an amd64 build; no script names a metadata address. Only the header of `prepare.sh` changed.

**The terminal** is the one that the sign-in's guide prepares ([identity, section 1](./identity.md#1-what-you-need-once)): the owner signs in with `aws login`, the profile `quaerentor-aws` carries that session, and the agent never signs in. From `deploy/terraform/hosting-aws`:

```bash
export AWS_PROFILE=quaerentor-aws AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
```

(the second and third are for the state's bucket, which is Oracle's). The profile must be allowed to make Lightsail, IAM, Scheduler, SNS and Budgets resources; a refusal names the missing right. The state is in the **same bucket** of Oracle's Object Storage as the other states, under the key `hosting-aws/production.tfstate` (`backend.example.hcl`), so they never meet; the two files of the owner are `production.backend.hcl` and `production.tfvars` of that folder (git ignores them), made from `backend.example.hcl` and `example.tfvars` there. The buckets of the files and of the backups stay in Oracle's storage with their keys, so no value of the service changes but the host and its key.

```bash
terraform init -reconfigure -backend-config=production.backend.hcl
```

```bash
terraform plan -var-file=production.tfvars -out production.tfplan
```

Read: `13 to add`, `bundle_id` `medium_3_0`, `blueprint_id` `ubuntu_24_04`, no `add_on`, the four ports, the three schedules with the day, the output `deletion` with a cost under the credit; anything else, stop. Then `terraform apply production.tfplan`. **The check:**

```bash
ssh -i ~/.ssh/quaerentor-production ubuntu@"$(terraform output -raw website_address)" 'cloud-init status; uname -m; nproc; free -m; df -h /; swapon --show'
```

Good: `status: done`, `x86_64`, 2 processors, about 3,800 MB, about 78 GB of disk and a swap file of 2 GB. From your machine `curl -m 10 http://<address>` says **Connection refused** at once; a time-out means a closed port. **Not verified before the first apply** (it is by reading and by mocks): that the scheduler's universal target accepts Lightsail's two calls and that the role's resource ARNs are enough for them; no plan can show it. So the safety net is the budget's emails and the reminder, and the owner looks at the day: if the machine is still there after 12:10 UTC on `deletion_date`, the schedule's failure is in the console (EventBridge Scheduler, `quaerentor-production-delete-machine`) and the same is done by hand, which also stops the cost at once:

```bash
aws lightsail delete-instance --instance-name quaerentor-production-server --force-delete-add-ons --profile quaerentor-aws --region eu-central-1
```

```bash
aws lightsail release-static-ip --static-ip-name quaerentor-production-address --profile quaerentor-aws --region eu-central-1
```
