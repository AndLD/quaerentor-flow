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

variable "ssh_public_key" {
  description = "The public key that opens the server over SSH, for the user ubuntu; its private half stays with the owner."
  type        = string

  validation {
    condition     = can(regex("^ssh-ed25519 [A-Za-z0-9+/=]+( [^\\r\\n]*)?$", var.ssh_public_key))
    error_message = "Give the one line of an ed25519 public key (the .pub file)."
  }
}

variable "alert_email" {
  description = "Where the alarms of the budget and the reminder of the deletion go. AWS asks this address to confirm, once each, by a link in an email."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s,;<>]+@[^@\\s,;<>]+$", var.alert_email))
    error_message = "Give one email address."
  }
}

variable "deletion_date" {
  description = <<-EOT
    The day, as YYYY-MM-DD, on which AWS's own scheduler deletes the machine and releases its address, at 12:00 UTC. It has no default: a machine
    that costs money is never left with no end. A stopped Lightsail machine costs its full price, so deleting is the only way that it stops costing.
    The credit of the account ends on 2027-09-18, so a day after 2027-09-11 is refused; so is one in the past, and one that the credit does not pay
    for at the price of the bundle (see credit_usd).
  EOT
  type        = string

  validation {
    condition     = can(regex("^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$", var.deletion_date))
    error_message = "Give the day as YYYY-MM-DD."
  }

  validation {
    condition     = !can(regex("^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$", var.deletion_date)) || timecmp("${var.deletion_date}T12:00:00Z", "2027-09-11T23:59:59Z") <= 0
    error_message = "The credit ends on 2027-09-18: a day after 2027-09-11 is refused."
  }

  validation {
    condition     = !can(regex("^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$", var.deletion_date)) || timecmp("${var.deletion_date}T12:00:00Z", plantimestamp()) > 0
    error_message = "The day is in the past."
  }
}

variable "credit_usd" {
  description = "What the account's credit pays, in USD: the plan is refused when the machine up to its deletion costs more (at the bundle's price)."
  type        = number
  default     = 120

  validation {
    condition     = var.credit_usd > 0
    error_message = "The credit is a positive amount."
  }
}
