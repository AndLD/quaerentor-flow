# What the plan needs to know: copy it to `production.tfvars` beside this file (git ignores it) and fill in what stands in <>.
# Nothing here is a secret, but the ids and the addresses are the owner's, so they stay on the owner's machine.

environment = "production"

# oci iam availability-domain list --query 'data[0]."compartment-id"' --raw-output
tenancy_ocid = "<ocid1.tenancy...>"

# The public half of a key made for these servers: cat ~/.ssh/quaerentor-production.pub
ssh_public_key = "<ssh-ed25519 ...>"

# Which machines there are (variables.tf lists the choices). Without this line it is the free Ampere VM; "e5" is a PAID machine for the time
# when Oracle has no free one (docs/operations/hosting.md, section 4)
# capacity = "e5"

# Where the alarm of the budget goes
alert_email = "<your email>"

# Oracle wants an email for every user, and one that no other user of the account has: yours with +files before the @ will do
files_user_email = "<your email with +files>"

# The same for the user of the server's backups: yours with +backups before the @
backups_user_email = "<your email with +backups>"
