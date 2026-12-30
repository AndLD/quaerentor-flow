variable "environment" {
  description = "The environment whose server this is: each has its own server and its own state."
  type        = string
  default     = "production"

  validation {
    condition     = contains(["development", "production"], var.environment)
    error_message = "The environment is development or production."
  }
}

variable "region" {
  description = "The region of everything here: Frankfurt, which is nearest to the database."
  type        = string
  default     = "eu-central-1"
}

variable "zone_letter" {
  description = "The availability zone of the machine, as a letter of the region (eu-central-1a is a): another one when the first has no room for it."
  type        = string
  default     = "a"

  validation {
    condition     = contains(["a", "b", "c"], var.zone_letter)
    error_message = "Frankfurt has the zones a, b and c."
  }
}

variable "instance_type" {
  description = <<-EOT
    The machine's type, of two only, both Arm (the images of the service exist for arm64):
    t4g.medium: 2 processors, 4 GB, the default; the service needs 1.8 GB at most.
    t4g.large: 2 processors, 8 GB, for when 4 GB is not enough.
  EOT
  type        = string
  default     = "t4g.medium"

  validation {
    condition     = contains(["t4g.medium", "t4g.large"], var.instance_type)
    error_message = "The type is t4g.medium or t4g.large; no other is made."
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

variable "alert_email" {
  description = "Where the alarm of the budget goes. AWS asks this address to confirm, once, by a link in an email."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s,;<>]+@[^@\\s,;<>]+$", var.alert_email))
    error_message = "Give one email address."
  }
}
