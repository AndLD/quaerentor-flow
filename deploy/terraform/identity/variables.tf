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
