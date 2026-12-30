# The server of the service in AWS (task 16.12): one Lightsail machine with a static address, in the account that holds the sign-in, and the
# scheduler that deletes it on a day given. Read by Terraform and by OpenTofu alike; only the owner applies a plan. The guide:
# docs/operations/hosting.md, the section on AWS.

terraform {
  required_version = ">= 1.8.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "6.75.0"
    }
  }

  # The state's bucket of the other hosting code (it holds the state in Oracle's Object Storage), under a key of its own (backend.example.hcl)
  backend "s3" {}
}

# The login is the owner's (`aws login`, then the profile of the sign-in's guide, quaerentor-aws, in AWS_PROFILE): no key is here, and none is in
# the state
provider "aws" {
  region = var.region

  default_tags {
    tags = {
      service     = "quaerentor"
      environment = var.environment
      managed-by  = "terraform"
    }
  }
}

data "aws_caller_identity" "me" {}
