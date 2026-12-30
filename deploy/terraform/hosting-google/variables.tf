variable "environment" {
  description = "The environment whose server this is: each has its own server and its own state."
  type        = string
  default     = "production"

  validation {
    condition     = contains(["development", "production"], var.environment)
    error_message = "The environment is development or production."
  }
}

variable "project" {
  description = "The id of the Google Cloud project that holds everything here (not its number, and not its name)."
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project))
    error_message = "A project's id is 6 to 30 lowercase letters, digits and hyphens, and starts with a letter."
  }
}

variable "region" {
  description = "The region of the network and of the reserved address: Frankfurt, which is nearest to the database."
  type        = string
  default     = "europe-west3"
}

variable "zone" {
  description = "The zone of the VM, which must be in the region: another one when the first has no room for it."
  type        = string
  default     = "europe-west3-a"

  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+-[a-z]$", var.zone))
    error_message = "A zone is a region and a letter, such as europe-west3-a."
  }
}

variable "machine_type" {
  description = <<-EOT
    The VM's type, of two only:
    e2-medium: 2 shared processors (one of them sustained) and 4 GB, the default; the service needs 1.8 GB at most.
    e2-standard-2: 2 processors of their own and 8 GB, for when the shared one is not enough.
  EOT
  type        = string
  default     = "e2-medium"

  validation {
    condition     = contains(["e2-medium", "e2-standard-2"], var.machine_type)
    error_message = "The type is e2-medium or e2-standard-2; no other is made."
  }
}

variable "ssh_public_key" {
  description = "The public key that opens the server over SSH, for the user ubuntu; its private half stays with the owner."
  type        = string

  validation {
    condition     = can(regex("^ssh-ed25519 [A-Za-z0-9+/=]+( [^\\r\\n]*)?$", var.ssh_public_key))
    error_message = "Give the one line of an ed25519 public key (the .pub file)."
  }
}
