# The pool's own pages at a name of the site (task 16.14), such as auth.example.com, beside Cognito's address, which stays: Google's screen then
# names a domain that is proved to be ours. One apply makes the certificate, waits until the DNS host has its record, and gives the name to
# the pool; the site uses it only once the output COGNITO_DOMAIN has reached the deployment. Without `sign_in_domain` none of this exists.

locals {
  own_domain = var.sign_in_domain != ""
  # What the DNS host gets so that the certificate is issued: one name, so one record
  certificate_record = local.own_domain ? one(aws_acm_certificate.sign_in[0].domain_validation_options) : null
}

# Cognito serves the name through CloudFront, which takes a certificate of this region alone
provider "aws" {
  alias  = "certificates"
  region = "us-east-1"

  default_tags {
    tags = {
      service     = "quaerentor"
      environment = var.environment
      managed-by  = "terraform"
    }
  }
}

resource "aws_acm_certificate" "sign_in" {
  count    = local.own_domain ? 1 : 0
  provider = aws.certificates

  domain_name       = var.sign_in_domain
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

# Makes nothing in AWS: waits until the certificate is issued
resource "aws_acm_certificate_validation" "sign_in" {
  count    = local.own_domain ? 1 : 0
  provider = aws.certificates

  certificate_arn = aws_acm_certificate.sign_in[0].arn

  timeouts {
    create = "30m"
  }
}

resource "aws_cognito_user_pool_domain" "own" {
  count = local.own_domain ? 1 : 0

  domain          = var.sign_in_domain
  certificate_arn = aws_acm_certificate_validation.sign_in[0].certificate_arn
  user_pool_id    = aws_cognito_user_pool.users.id
}
