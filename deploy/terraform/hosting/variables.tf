variable "environment" {
  description = "The environment whose servers these are: each has its own servers and its own state."
  type        = string

  validation {
    condition     = contains(["development", "production"], var.environment)
    error_message = "The environment is development or production."
  }
}

variable "oci_profile" {
  description = "The profile of ~/.oci/config that applies; development's fallback is a second account, so a profile of its own."
  type        = string
  default     = "DEFAULT"
}

variable "region" {
  description = "The home region of the account: the only one where the free shapes are free."
  type        = string
  default     = "eu-milan-1"
}

variable "availability_domain_number" {
  description = "Which availability domain of the region the machines are made in, counted from 1. Milan and most other regions have one; Frankfurt and London have three. Set before the first apply: a VM that exists is never moved by it."
  type        = number
  default     = 1

  validation {
    condition     = contains([1, 2, 3], var.availability_domain_number)
    error_message = "A region has one to three availability domains."
  }
}

variable "ampere_availability_domain_number" {
  description = "The same for the Ampere VM alone, to ask another domain for it when the first has no room (Oracle's own advice for \"out of host capacity\"); empty for the number above. A subnet is of the whole region, so the VM needs nothing else."
  type        = number
  default     = null

  validation {
    condition     = var.ampere_availability_domain_number == null || contains([1, 2, 3], coalesce(var.ampere_availability_domain_number, 1))
    error_message = "A region has one to three availability domains."
  }
}

variable "tenancy_ocid" {
  description = "The account (the tenancy), which holds the budget, the user of the files and, unless compartment_ocid says otherwise, everything."
  type        = string

  validation {
    condition     = startswith(var.tenancy_ocid, "ocid1.tenancy.")
    error_message = "The id of a tenancy starts with ocid1.tenancy."
  }
}

variable "compartment_ocid" {
  description = "The compartment of the servers and the bucket; empty for the root of the account."
  type        = string
  default     = ""

  validation {
    condition     = var.compartment_ocid == "" || startswith(var.compartment_ocid, "ocid1.compartment.")
    error_message = "The id of a compartment starts with ocid1.compartment."
  }
}

variable "capacity" {
  description = <<-EOT
    Which machines there are, and which one has the website's address:
    ampere: one free Ampere VM.
    e5: one PAID machine, while Oracle has no free one (the owner's choice of 2026-12-17); the only paid thing here.
    e5-and-ampere: the Ampere VM added beside it, with an address of its own for the deployment; the website stays on the E5.
    ampere-and-e5: the website's address on the Ampere VM; the E5 waits, for a way back.
    e5-again: that way back, the website's address on the E5 again; the Ampere VM waits.
    micro: the fallback of record 0006, two free AMD micro VMs.
    both: the step from micro to ampere, which adds the Ampere VM and gives it the address before the next plan removes the two.
  EOT
  type        = string
  default     = "ampere"

  validation {
    condition     = contains(["ampere", "e5", "e5-and-ampere", "ampere-and-e5", "e5-again", "micro", "both"], var.capacity)
    error_message = "The capacity is ampere, e5, e5-and-ampere, ampere-and-e5, e5-again, micro or both; no other shape is made."
  }
}

# Oracle gives 2 OCPU and 12 GB of Ampere free in all (1,500 OCPU hours and 9,000 GB hours a month, read on 2026-12-17), which production and
# development share. A plan sees one environment only, so the sum of the two is the owner's to keep

variable "ocpus" {
  description = "The processors of the Ampere VM."
  type        = number
  default     = 1

  validation {
    condition     = contains([1, 2], var.ocpus)
    error_message = "Ampere is free up to 2 OCPU in all."
  }
}

variable "memory_gb" {
  description = "The memory of the Ampere VM, in GB; the service needs 2."
  type        = number
  default     = 6

  validation {
    condition     = var.memory_gb >= 2 && var.memory_gb <= 12 && floor(var.memory_gb) == var.memory_gb
    error_message = "The service needs 2 GB, and Ampere is free up to 12 GB in all."
  }
}

variable "ssh_public_key" {
  description = "The public key that opens the servers over SSH; its private half stays with the owner."
  type        = string

  validation {
    condition     = can(regex("^ssh-ed25519 [A-Za-z0-9+/=]+( [^\\r\\n]*)?$", var.ssh_public_key))
    error_message = "Give the one line of an ed25519 public key (the .pub file)."
  }
}

variable "alert_email" {
  description = "Where the alarm of the budget goes."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s,;<>]+@[^@\\s,;<>]+$", var.alert_email))
    error_message = "Give one email address."
  }
}

variable "files_user_email" {
  description = "The email of the user whose key the API holds: Oracle wants one for every user, and no two alike."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s,;<>]+@[^@\\s,;<>]+$", var.files_user_email))
    error_message = "Give one email address."
  }
}

variable "backups_user_email" {
  description = "The email of the user whose key the server holds for its backups: Oracle wants one for every user, and no two alike."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s,;<>]+@[^@\\s,;<>]+$", var.backups_user_email)) && var.backups_user_email != var.files_user_email
    error_message = "Give one email address, other than the one of the files' user."
  }
}
