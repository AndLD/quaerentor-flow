# What the plan needs to know: copy it to `production.tfvars` beside this file (git ignores it) and fill in what stands in <>.
# Nothing here is a secret, but the project is the owner's, so it stays on the owner's machine.

environment = "production"

# The id of the project: gcloud projects list --format='value(projectId)' (with CLOUDSDK_CONFIG set as the guide says)
project = "<the project's id>"

# The public half of the key made for the server: cat ~/.ssh/quaerentor-production.pub
ssh_public_key = "<ssh-ed25519 ...>"

# region = "europe-west3"
# Another zone of the region when the first has no room: europe-west3-b or europe-west3-c
# zone = "europe-west3-a"

# e2-medium (the default) or e2-standard-2
# machine_type = "e2-medium"
