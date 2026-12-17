# The servers of the service in Oracle Cloud (record 0006): the network, the VM or VMs, the reserved address, the bucket of the users' files and
# the budget's alarm. Read by Terraform and by OpenTofu alike; only the owner applies a plan. The guide: docs/operations/hosting.md.

terraform {
  required_version = ">= 1.8.0"

  required_providers {
    oci = {
      source  = "oracle/oci"
      version = "9.16.0"
    }
  }

  # The same private, versioned bucket as the sign-in's state, under a key of its own (backend.example.hcl)
  backend "s3" {}
}

# The keys of Oracle are in the owner's ~/.oci/config, never here
provider "oci" {
  config_file_profile = var.oci_profile
  region              = var.region
}
