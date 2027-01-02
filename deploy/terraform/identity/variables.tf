variable "environment" {
  description = "The environment whose user pool this is: each has its own pool and its own state."
  type        = string

  validation {
    condition     = contains(["development", "production"], var.environment)
    error_message = "The environment is development or production."
  }
}

variable "region" {
  description = "The region of the pool, beside the database (record 0006)."
  type        = string
  default     = "eu-central-1"
}

variable "google_client_id" {
  description = "The id of the owner's OAuth client at Google (docs/operations/identity.md); empty for no sign-in with Google."
  type        = string
  default     = ""
}

variable "google_client_secret" {
  description = "The secret of that client, given to the plan by TF_VAR_google_client_secret and never written in a file of the repository."
  type        = string
  default     = ""
  sensitive   = true

  validation {
    condition     = (var.google_client_secret != "") == (var.google_client_id != "")
    error_message = "The client of Google needs its id and its secret, or neither."
  }
}

variable "site_url" {
  description = "The site's address, such as https://example.com: a sign-in with Google comes back to its /api/session/google/callback."
  type        = string
  default     = ""

  validation {
    condition     = var.site_url == "" || can(regex("^https?://[^/]+$", var.site_url))
    error_message = "The site's address is its scheme and host, with no path and no trailing slash."
  }

  validation {
    condition     = var.google_client_id == "" || var.site_url != ""
    error_message = "A sign-in with Google needs the site's address to come back to."
  }
}

variable "sign_in_domain" {
  description = "A name of the site for the pool's own pages, such as auth.example.com (task 16.14), whose parent has an A record; empty for Cognito's address alone. Its records are the output SIGN_IN_DNS_RECORDS."
  type        = string
  default     = ""

  validation {
    condition     = var.sign_in_domain == "" || can(regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.){2,}[a-z]{2,63}$", var.sign_in_domain))
    error_message = "The name is a lower-case subdomain such as auth.example.com: no scheme, path or port."
  }

  validation {
    condition     = var.sign_in_domain == "" || var.google_client_id != ""
    error_message = "The pool's own pages serve the sign-in with Google alone: a name for them needs Google's client."
  }
}

variable "email_domain" {
  description = "The domain whose emails SES sends (task 16.7, record 0005), such as example.com: it is verified in SES by its DNS records (the output EMAIL_DNS_RECORDS). Empty for no SES at all."
  type        = string
  default     = ""

  validation {
    condition     = var.email_domain == "" || can(regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$", var.email_domain))
    error_message = "The domain is a lower-case name such as example.com: no scheme, path or port."
  }
}

variable "email_sender" {
  description = "The local part of the address the emails come from, at the domain."
  type        = string
  default     = "no-reply"

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9._-]{0,63}$", var.email_sender))
    error_message = "The local part of an address: lower-case letters, digits, dots, hyphens and underscores."
  }
}

variable "pool_email_sender" {
  description = "Who sends the pool's own emails, the codes: COGNITO is Cognito's own sender (50 a day for the whole pool), SES is the domain's. Move it to SES only when AWS has given the account production access: a sandbox sends to verified addresses only, and no one else gets a code."
  type        = string
  default     = "COGNITO"

  validation {
    condition     = contains(["COGNITO", "SES"], var.pool_email_sender)
    error_message = "The pool's sender is COGNITO or SES."
  }

  validation {
    condition     = var.pool_email_sender == "COGNITO" || var.email_domain != ""
    error_message = "SES sends the pool's emails only for a domain: set email_domain."
  }
}

variable "email_events_secret" {
  description = "The password of the subscription that SES's bounces and complaints reach the API by, the same as EMAIL_EVENTS_SECRET of the API; given by TF_VAR_email_events_secret and never written in a file of the repository. Empty for no subscription: it is made after the API with that secret is deployed, or SNS's confirmation finds no route."
  type        = string
  default     = ""
  sensitive   = true

  validation {
    condition     = var.email_events_secret == "" || (can(regex("^[A-Za-z0-9_-]{32,}$", var.email_events_secret)) && var.email_domain != "" && var.site_url != "")
    error_message = "The secret is at least 32 letters, digits, hyphens or underscores (it stands in an address), and a subscription needs email_domain and site_url."
  }
}

variable "support_mailbox_sender" {
  description = "Makes the IAM user of the owner's mailbox, which sends through SES's SMTP server as the address of support (task 16.7, docs/product/support.md): from that one address alone, with no console and no other right. It has no access key here; the guide says how the owner makes it. Off by default."
  type        = bool
  default     = false

  validation {
    condition     = !var.support_mailbox_sender || var.email_domain != ""
    error_message = "The mailbox sends through the domain's identity: set email_domain."
  }
}

variable "support_sender" {
  description = "The local part of the address of support, at the domain: the only address the mailbox's user may send from (SUPPORT_EMAIL of the service is this address)."
  type        = string
  default     = "support"

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9._-]{0,63}$", var.support_sender))
    error_message = "The local part of an address: lower-case letters, digits, dots, hyphens and underscores."
  }

  validation {
    condition     = var.support_sender != var.email_sender
    error_message = "The address of support is not the address the service sends from."
  }
}
