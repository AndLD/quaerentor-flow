# The server of the service in Google Cloud (task 16.12): one VM, its network and its reserved address. Read by Terraform and by OpenTofu alike;
# only the owner applies a plan. The guide: docs/operations/hosting.md, the section on Google Cloud.

terraform {
  required_version = ">= 1.8.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
  }

  # The state's bucket of the other hosting code (it holds the state in Oracle's Object Storage), under a key of its own (backend.example.hcl)
  backend "s3" {}
}

# The login is the owner's: gcloud under CLOUDSDK_CONFIG="$HOME/.config/gcloud-quaerentor", and GOOGLE_APPLICATION_CREDENTIALS in the same
# folder. No key is here, and none is in the state
provider "google" {
  project = var.project
  region  = var.region
  zone    = var.zone
}
