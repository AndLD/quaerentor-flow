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
