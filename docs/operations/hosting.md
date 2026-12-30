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

**The owner chose on 2026-12-30** to move production to a machine in Google Cloud before that day, on that account's free credit ([16.12](../development-plan/phases/phase-16-service-hosting/16.12.md), [section 6](#6-a-server-in-google-cloud)); the rest of this section is for the Oracle account that stays.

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

## 6. A server in Google Cloud

Task [16.12](../development-plan/phases/phase-16-service-hosting/16.12.md), the owner's decision of 2026-12-30: production leaves the paid E5 machine for a simple VM in Google Cloud, on the free credit of a new account, **before 2027-01-01**. The code is [`deploy/terraform/hosting-google`](../../deploy/terraform/hosting-google), checked by the same CI job as the Oracle code (format, validity and tests, with Terraform and with OpenTofu, over a mocked provider); nothing of it has been applied. The steps of the move, in their order, are [section 6 of the service's guide](./service-deployment.md#6-the-move-to-a-second-server). **Only the owner applies a plan**, after reading it.

**What it makes** (`6 to add, 0 to change, 0 to destroy`): the Compute Engine API turned on in the project; a network of its own with one subnet; one firewall rule that opens 22, 80 and 443 over TCP and 443 over UDP, to everybody, and nothing else; the reserved regional address of the website, which outlives the machine; and the VM. The VM is by default an **e2-medium** (2 shared processors, 4 GB), the variable `machine_type` allowing it and `e2-standard-2` (2 processors of their own, 8 GB) only; Ubuntu 24.04 on x86_64; a balanced disk of 50 GB; in `europe-west3` (Frankfurt, near the database) and a zone that is a variable (`europe-west3-a`); no service account (the server calls no Google API); the metadata server of Google answers only a request with its header, as the Oracle code asks for by its own setting; shielded boot; deletion protection (a removal is asked twice, here and in the plan); the owner's public key in the metadata for the user `ubuntu`, with OS Login off and the project's keys not taken; a swap file of 2 GB at the first start. A VM that exists is not replaced by a newer image, another key or another zone: the plan would say `must be replaced`, and the protection stops it.

**What it leaves out: a budget alarm.** Google's needs the billing account's id, its own API and a role on that account, which is a second step; the owner sets an alert on the free credit in the console (Billing, Budgets & alerts), and the credit's end is written below when the account exists.

**Is 4 GB enough?** The containers' limits in [`compose.server.yaml`](../../deploy/service/compose.server.yaml) add up to 1,792 MB (64 + 384 + 384 + 512 + 256 + 192), the swap file is 2 GB, and production uses about 1.4 GB in all now; Ubuntu, Podman and the watch take a few hundred MB more, so there is about 1.5 GB of room. Yes. The processor is the weaker side: an e2-medium has one sustained processor that may burst to two, where the E5 had one and its sibling thread; if a run of many bots at once is slow, `machine_type = "e2-standard-2"` (a stop of the VM and a plan) is the answer, with no change of the service.

**The login.** The CLI and Terraform of this project use a folder of their own, never the default one that holds other accounts, in every terminal that touches it:

```bash
export CLOUDSDK_CONFIG="$HOME/.config/gcloud-quaerentor" GOOGLE_APPLICATION_CREDENTIALS="$HOME/.config/gcloud-quaerentor/application_default_credentials.json"
```

The owner signs in there by themselves, in the browser (`gcloud auth login`, then `gcloud auth application-default login`); an agent never does. The state is in the **same bucket** of Oracle's Object Storage as the other state, under the key `hosting-google/production.tfstate` (`backend.example.hcl`), so the two never meet; the files of the owner are `production-google.backend.hcl` and `production-google.tfvars` (git ignores both), made from `backend.example.hcl` and `example.tfvars` of the folder. The buckets of the files and of the backups stay in Oracle's storage with their keys, so no value of the service changes but the host and its key.

**The plan,** from `deploy/terraform/hosting-google`, in a terminal with the export above and:

```bash
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
```

```bash
terraform init -reconfigure -backend-config=production-google.backend.hcl
```

```bash
terraform plan -var-file=production-google.tfvars -out production-google.tfplan
```

Read: `6 to add`, `machine_type` `e2-medium`, `deletion_protection` true, no `service_account`, the firewall's four ports; anything else, stop. Then `terraform apply production-google.tfplan`. If Google has no room in the zone (`ZONE_RESOURCE_POOL_EXHAUSTED`), the rest stays made: plan again with `-var zone=europe-west3-b` after the file (a zone that is not made yet is the only one that may change), read it and apply it. **The check:**

```bash
ssh -i ~/.ssh/quaerentor-production ubuntu@"$(terraform output -raw website_address)" 'cloud-init status; uname -m; nproc; free -m; df -h /; swapon --show; ip -o link show | cut -d" " -f2,4-5'
```

Good: `status: done`, `x86_64`, 2 processors, about 3,900 MB, about 48 GB of disk, a swap file of 2 GB, and a link with `mtu 1460` (Google's, not 1500: the first deployment's pulls and the first request through the API show whether the containers' network copes, which is the one thing here that only a real server shows). From your machine `curl -m 10 http://<address>` says **Connection refused** at once; a time-out means a closed port. The removal: set `deletion_protection` to false in `main.tf`, apply, then `terraform plan -destroy`, read and apply; the servers and all on them go.

**The end of the credit** is written here when the account exists: **not yet known**. Two weeks before it the question returns: pay in Google, or move again.
