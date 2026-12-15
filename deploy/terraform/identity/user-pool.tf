locals {
  name = "news-service-${var.environment}"
}

resource "aws_cognito_user_pool" "users" {
  name           = local.name
  user_pool_tier = "ESSENTIALS"

  # A pool that is deleted takes every account with it
  deletion_protection = var.environment == "production" ? "ACTIVE" : "INACTIVE"

  # A person is known by their email, whatever its case, and it is confirmed before the account is used
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  username_configuration {
    case_sensitive = false
  }

  # A new email takes the place of the old one only once it is confirmed
  user_attribute_update_settings {
    attributes_require_verification_before_update = ["email"]
  }

  # Length counts, not kinds of characters; the same length is in the contract of the API
  password_policy {
    minimum_length    = 10
    require_lowercase = false
    require_numbers   = false
    require_symbols   = false
    require_uppercase = false
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  admin_create_user_config {
    allow_admin_create_user_only = false
  }

  # Cognito's own sender, 50 emails a day, until the domain is verified in SES and out of its sandbox (record 0005)
  email_configuration {
    email_sending_account = "COGNITO_DEFAULT"
  }

  lambda_config {
    custom_message = aws_lambda_function.custom_message.arn
  }
}

# The API's client: it proves itself with its secret, so a sign-in comes only through the API
resource "aws_cognito_user_pool_client" "api" {
  name         = "${local.name}-api"
  user_pool_id = aws_cognito_user_pool.users.id

  generate_secret               = true
  explicit_auth_flows           = ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true

  # The days of the refresh token are those of a session (packages/modules/src/accounts/domain/session.ts)
  access_token_validity  = 15
  id_token_validity      = 15
  refresh_token_validity = 30

  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }
}
