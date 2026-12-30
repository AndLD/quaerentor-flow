# What the plan needs to know: copy it to `production.tfvars` beside this file (git ignores it) and fill in what stands in <>.
# Nothing here is a secret, but the address is the owner's, so it stays on the owner's machine.

environment = "production"

# The public half of the key made for the server: cat ~/.ssh/quaerentor-production.pub
ssh_public_key = "<ssh-ed25519 ...>"

# Where the alarm of the budget goes (45 USD a month); AWS asks it to confirm by a link
alert_email = "<your email>"

# region = "eu-central-1"
# Another zone of the region when the first has no room: b or c
# zone_letter = "a"

# t4g.medium (the default) or t4g.large
# instance_type = "t4g.medium"
