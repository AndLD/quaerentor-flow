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

**The owner chose on 2026-12-30** to move to a machine in a new Oracle account before that day ([16.12](../development-plan/phases/phase-16-service-hosting/16.12.md)), and [section 6](#6-a-second-oracle-account) says what Oracle's pages say of that day and how.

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

## 6. A second Oracle account

Task [16.12](../development-plan/phases/phase-16-service-hosting/16.12.md), decided by the owner on 2026-12-30: the service moves to a machine in a new Oracle account, on the credit of its first month. The steps of the move itself, in their order, are [section 6 of the service's guide](./service-deployment.md#6-the-move-to-a-second-server); this section holds what Oracle says, what the code does in another account, and the owner's part.

### What Oracle says of the end of a trial

Read on 2026-12-30. No page names an hour or a time zone for the end; the first says "up to 30 days", the second counts them from the day of the sign-up, so **the end of the old trial is the day of 2027-01-01, at an hour that nobody has given**.

| What | What the pages say | What it means here |
| ---- | ------------------ | ------------------ |
| The paid E5 machine | "Paid resources that were provisioned with your credits during your free trial are reclaimed by Oracle unless you upgrade your account" ([Free Tier](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm)). [What happens when the promotion expires](https://docs.oracle.com/iaas/Content/GSG/Tasks/signingup_topic-What_Happens_When_the_Promotion_Expires.htm) adds a grace of 30 days in which paid resources go on and no new paid ones can be made, and then they "will be reclaimed". The credit may also end sooner, when it is used up | The first page gives no grace and the second does; count on the day itself. A removed E5 does not come back, and with it the way back of the move |
| The account | "Your account remains active"; a free account stays active "as long as the account has been used within the past 60 days" (same two pages) | the account that holds the micro VM of `0.1.1` and the buckets stays |
| The micro VMs, the Ampere VM | Always Free, in the home region only; "no interruption to the availability of the Always Free Resources you have provisioned" ([Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)). The VM of `0.1.1` stays. Idle ones "may be reclaimed" (7 days under 20% of CPU and of the network, and of memory for Ampere), which is not a matter of the trial | nothing to do for the trial's end; the idle rule holds for the VM of `0.1.1` as it did before |
| Networks | A tenancy with no trial credit and no payment "can have up to 2 virtual cloud networks" (same page) | the old account has two (`0.1.0`'s and production's), so nothing is lost and none can be added there. The pages do not say what becomes of a reserved address that nothing uses; none of the pages read says it is charged, and none says it is free |
| **The buckets** | Free: "20 GB of combined Standard tier, Infrequent Access tier, and Archive tier data" and 50,000 requests a month. "If you are using more than the 20-GB limit when your Free Trial ends, **all of your objects will be deleted**" (same page) | **under 20 GB, nothing happens**: the state, the photos and 30 days of backups are a few tens of MB. Above it, all is deleted, so the sum is read once before the day (step 6 of the list below) |

What is not said: whether the 50,000 requests a month are a limit that refuses requests once the trial has ended (the API reads a photo from its bucket for each view of it), and whether a reserved address with nothing on it is charged.

### The buckets: they stay in the old account

**Decision (16.12):** the three buckets (the state of Terraform, the users' files, the backups) stay where they are, with their users, groups and keys. Reasons: they outlive the trial under 20 GB; **nothing in the service's values changes** (`FILES_*` of the GitHub environment, `BACKUP_*` of the server's `state/monitoring.env`, the profile of the state), so the new server needs no new key, no copy and no second source of truth; a copy of the photos is a risk of its own for a gain that does not exist tonight. The costs: the new server reaches Object Storage in the old account over the internet (a few milliseconds more, free), and the old account has to stay used. It is: the VM of `0.1.1` is there, and a backup is put there every night, which is a use of the account.

**When it changes:** when `0.1.1` goes out of support and its VM is removed, or when the 50,000 requests prove too few, or when the new account is no longer on credit, the buckets are copied to the new account (where an empty set exists after the first plan, below), the copy is compared by the count and the sizes, and `FILES_*` and `BACKUP_*` change in one deployment. That is a task of its own, not 16.12.

### The code in a second account

- **The files of the account:** `production-b.tfvars` and `production-b.backend.hcl` (git ignores both), the names the owner's list gives. `oci_profile` names the new profile of `~/.oci/config`, and `region` the new home region, in the tfvars: nothing else of the code holds either. In the first plan `capacity = "e5"`; for the retry for the free VM `capacity = "e5-and-ampere"`, from the first day, with the profile also in `OCI_CLI_PROFILE`.
- **A state of its own:** the backend stays the state's bucket of the old account (its endpoint, its region and its profile `news-service-state`, which are the old account's and not the new region's), and only `key` changes: `hosting/production-b.tfstate`. The two states never meet. The working folder of Terraform remembers one backend, so a terminal of the new account says `export TF_DATA_DIR=.terraform/second` before `init`: with it a plan of one account cannot be made against the state of the other, and the old folder is not touched. Every command of the new account is in a terminal that has both variables, and every `terraform` command of the old account in one that has neither.
- **What the first plan in the new account makes:** `23 to add, 0 to change, 0 to destroy`: the 9 of the network, the E5 and the budget (the two of the budget are the new account's alarm, wanted), and also a second set of what the old account holds: the two buckets (with the lifecycle rule and its policy), the two users, their groups, memberships and policies. **This is harmless:** an empty bucket costs nothing and counts as nothing of the 20 GB; a user with no key can do nothing; the names are free in a new account (below); and the set is where the buckets go when they are copied. It is left in on purpose, because leaving it out means `count` on 14 resources and `moved` blocks in the code of the account that serves production, a risk that tonight's date does not pay for. **The one danger** is that the outputs `FILES_*` and `BACKUP_*` of the new state name the new, empty buckets: **never run step 3 of section 3, nor step 3 of section 7 of the service's guide, in the new account**, or the photos would go to a bucket that has none of them. The two emails of the users must be different from every email that the new account already has (the owner's list says how).
- **The availability domain.** Milan has one; Frankfurt and London have three, and Oracle's page on the free resources says that an "out of host capacity" is answered by trying another domain. The code took the first for ever, so two variables are new (tests in `tests/domains.tftest.hcl`): `availability_domain_number` (1 to 3, default 1) for the machines, and `ampere_availability_domain_number` for the Ampere VM alone (empty: the same). A VM that exists never moves for a change of either (`ignore_changes`), so asking the second domain for the free VM cannot replace the E5. Set the first before the first apply and leave it; change the second between two tries of the retry.
- **Which names must be unique, and where.** Within a tenancy (so not between two accounts): the name of a bucket (in the Object Storage namespace, which is the whole account, whatever the region), of a user, a group and a policy, and a user's email. Nowhere: the display names of the network, the VM and the reserved address (the code finds the address by its name inside one compartment). Across regions of one account: a bucket's name is still the account's. The key of the state is unique in the state's bucket, which is why it differs.
- **Limits in the new account.** The check of section 1, step 5, wants 2 or more reserved addresses because the old account holds the address of `0.1.0`; the new account holds none, so **1 is enough there**. The second answer (Ampere's free processors) is still 2 or 4.
- **The end of the new trial** is the end of the 30 days from its sign-up; the guide's table above holds again then, for the E5 of the new account. Its date is written here by the task once the account exists: **new trial ends: not yet known**, with a reminder two weeks before it.

### What the owner does

At most ten steps, in one sitting; the agent does the rest, and each plan is read and confirmed by the owner before it is applied. What comes back is "done" for each step, never a value.

1. **Make the account** at <https://www.oracle.com/cloud/free/> ("Start for free") with your own email, phone and card; Oracle may refuse a card, phone or name it already knows: if so, copy its words to the agent. The card is entered on Oracle's page alone, and nothing is charged unless you upgrade. **What cannot be changed later**, as far as Oracle's pages and form say: the **home region** (the Always Free VMs are made there alone, [the page](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm) says "choose the home region carefully"); and read the form for the **country** (it fixes the currency and the taxes) and the **cloud account name** (part of the sign-in address): treat all three as for ever, and use a plain account name.
2. **Choose the home region: Frankfurt (`eu-frankfurt-1`)**, unless the form offers it as unavailable. Why: the database is at Neon in Frankfurt, and every request of the service reads it several times, so the same city is the nearest; and Frankfurt has [three availability domains](https://docs.oracle.com/en-us/iaas/Content/General/Concepts/regions.htm) (Milan, Zurich, Amsterdam, Paris, Stockholm and Madrid have one each), which gives the free Ampere VM three chances where Oracle says capacity is asked by domain. **The room for Ampere cannot be seen before:** no page of Oracle's shows it, and the one on shapes only says that "capacity might be limited for A1 shapes". Frankfurt is also, by what people write of it (not by an Oracle page), a region that many ask for, so room there may be scarce; Zurich and Amsterdam are near too, with one domain each, and their room is as unseen. The paid E5 is made at once in any of them, which is what tonight needs. Choose Frankfurt and, if the retry for Ampere finds no room for weeks, ask for the free VM again after the buckets are copied; the region itself cannot be changed.
3. **Wait for Oracle's email** that the account is ready, sign in on the Console and open Billing: it shows the free credit ($300) and its last day. Tell the agent that day.
4. **Make an API key as a new profile.** Console: your profile (top right), My profile, API keys, Add API key, Generate, download the private key into `~/.oci/second.pem` (`chmod 600 ~/.oci/second.pem`), and copy the configuration file preview that the Console shows. Add it to the **end** of `~/.oci/config` and **change its first line from `[DEFAULT]` to `[SECOND]`**, with `key_file=/Users/<you>/.oci/second.pem`. Never replace the old block: the old account's profile `DEFAULT` stays as it is.
5. **Check it,** which prints names and no secret; it answers with a list of regions: `oci iam region-subscription list --profile SECOND --query 'data[].{region:"region-name",home:"is-home-region"}'`. Tell the agent "done" and which region is the home one.
6. **Look at the old account's buckets once:** Console of the old account, Storage, Buckets, each of the three (the state, the files, the backups): the "Approximate size" of all three together is far less than 20 GB. Tell the agent "done", or the sum if it is above 1 GB.
7. **Make the two git-ignored files** in `deploy/terraform/hosting`. The backend is the old one with another key (it prints nothing):

   ```bash
   sed 's#^key .*#key     = "hosting/production-b.tfstate"#' production.backend.hcl > production-b.backend.hcl
   ```

   ```bash
   cp production.tfvars production-b.tfvars
   ```

   Then open `production-b.tfvars` and change four things: `tenancy_ocid` to the new account's (`oci iam availability-domain list --profile SECOND --query 'data[0]."compartment-id"' --raw-output`), add the lines `oci_profile = "SECOND"` and `region = "<the home region's name, for example eu-frankfurt-1>"`, and set `capacity = "e5"`. Make the three emails (`alert_email`, `files_user_email`, `backups_user_email`) such that no two are the same and the last two are not an email that the new account's own user has. Tell the agent "done".
8. **In Cloudflare, lower the time to live** of the two `A` records (the domain and `www`) to the least it allows (1 minute), and tell the agent the old value it showed (a time, not an address). Today, as early as you can.
9. **Say "go"** to the agent, which then plans in the new account and shows you the plan: you read it, and say "yes" to apply it. It will say when the move's window is, from the schedules of the bots; that hour is yours to accept.
10. **Put a reminder** in your calendar for two weeks before the end of the new account's credit (the day of step 3), to decide then: Ampere found, or Pay As You Go (the card of step 1), or the site offline. The agent writes the day into this section.

**If it goes wrong:** the old server is not touched until the window of the move, so any step above can be abandoned with nothing changed on the site; the way back of the window itself is in the service's guide.
