# What the plan needs to know: copy it to `production.tfvars` beside this file (git ignores it) and fill in what stands in <>.
# Nothing here is a secret, but the address is the owner's, so it stays on the owner's machine.

environment = "production"

# The public half of the key made for the server: cat ~/.ssh/quaerentor-production.pub
ssh_public_key = "<ssh-ed25519 ...>"

# Where the alarms of the budget and the reminder of the deletion go; AWS asks it to confirm each by a link
alert_email = "<your email>"

# The day on which the scheduler deletes the machine and releases its address (12:00 UTC). No default, on purpose; not after 2027-09-11, and not
# a day that the credit does not pay for: with 120 USD and the bundle at 24 USD a month, about 5 months from the day of the plan
deletion_date = "<YYYY-MM-DD>"

# region = "eu-central-1"
# Another zone of the region when the first has no room: b or c
# zone_letter = "a"
