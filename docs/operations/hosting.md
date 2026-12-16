[← README](../../README.md)

# The servers of the service in Oracle Cloud

How the owner makes the servers of an environment, by record [0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md). They are code in
[`deploy/terraform/hosting`](../../deploy/terraform/hosting): a network with the ports 22, 80 and 443 open, the VM with a reserved address, the private bucket of the users' files
with a user that may touch nothing else, and an alarm of the budget. **Only the owner applies it**, after reading the plan. The micro VM of 0.1.0 is not part of it and is
never touched by it.

**Cost:** nothing. Read from [Oracle's page](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) on 2026-12-17:

| What is free in the whole account | What this takes for an environment | Who else takes it |
| --------------------------------- | ---------------------------------- | ----------------- |
| Ampere: 2 OCPU and 12 GB | 1 OCPU and 6 GB (`ocpus`, `memory_gb`) | the other environment: **the sum is yours to keep**, a plan sees only its own |
| two AMD micro VMs | none; both, when `capacity` is `micro` | the VM of 0.1.0 has one until [16.5](../development-plan/phases/phase-16-service-hosting/16.5.md) |
| 200 GB of disks | 50 GB a VM | the VM of 0.1.0, 47 GB |
| files: 20 GB (10 GB on a Pay As You Go account), 50,000 requests a month | the photos, small pictures | the state of Terraform |
| two networks on a free account | one | 0.1.0 has the other one |
| reserved addresses: the account's limit, read in section 1 | one | 0.1.0 has one |

**Status:** the code is checked in CI by Terraform and OpenTofu without an account. Nothing of it exists yet: the result of the first apply goes to
[the log of 16.1](../development-plan/phases/phase-16-service-hosting/16.1.log.md).

The commands are for `production`; for `development` put that word in its place everywhere.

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
and ICMP; the bucket's `access_type` is `NoPublicAccess`. Anything else, stop and ask. Then apply exactly what you read:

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

The choices and their costs are in [the log of 16.1](../development-plan/phases/phase-16-service-hosting/16.1.log.md#without-ampere-capacity); the owner picks. The two that cost nothing and that this code makes:

- **Ask again until there is room.** This runs on your machine and asks every ten minutes; leave it running. `Ctrl+C`, pressed once, lets the call that runs end well and stops it; do not close
  the terminal instead, which could leave a VM that the state does not know. It applies only a plan that adds the one free VM and its address, and stops at anything else. Your start of it is the confirmation of that one VM:

  ```bash
  caffeinate -i node retry-capacity.mjs --var-file production.tfvars
  ```

- **The two micro VMs**, after [16.5](../development-plan/phases/phase-16-service-hosting/16.5.md) has retired the VM of 0.1.0, **and not before**: a free account has two of them in all, so Oracle would make one and refuse the other.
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
