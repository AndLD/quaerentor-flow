# The sign-in of the service in AWS (records 0005 and 0006): a user pool per environment, its client and the function that writes its emails.
# Read by Terraform and by OpenTofu alike; only the owner applies a plan. The guide: docs/operations/identity.md.

terraform {
  required_version = ">= 1.8.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "6.75.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "2.8.1"
    }
  }

  # The state holds the client's secret: a private, versioned bucket of Oracle's Object Storage, named by a file of the owner's machine
  # (backend.example.hcl)
  backend "s3" {}
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      service     = "news-service"
      environment = var.environment
      managed-by  = "terraform"
    }
  }
}
