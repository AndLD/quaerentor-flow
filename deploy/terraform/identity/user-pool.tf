locals {
  name = "quaerentor-${var.environment}"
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

  # Each person may ask for the code of an authenticator app at their own sign-in (task 12.17); no one has to
  mfa_configuration = "OPTIONAL"

  software_token_mfa_configuration {
    enabled = true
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

  # Cognito's own sender (50 emails a day for the whole pool) until the domain is verified in SES and the account is out of its sandbox, and SES's
  # after it (record 0005, task 16.7): the pool's emails then come from the domain, and the accounts of the pool stay as they are.
  # The pool sends through the same configuration set as the service (I-253), so that the page Emails counts its codes from SES's events too.
  email_configuration {
    email_sending_account = local.pool_ses ? "DEVELOPER" : "COGNITO_DEFAULT"
    from_email_address    = local.pool_ses ? "Quaerentor Flow <${local.from_address}>" : null
    source_arn            = local.pool_ses ? aws_sesv2_email_identity.domain[0].arn : null
    configuration_set     = local.pool_ses ? aws_sesv2_configuration_set.events[0].configuration_set_name : null
  }

  lambda_config {
    custom_message = aws_lambda_function.custom_message.arn
    pre_sign_up    = aws_lambda_function.pre_sign_up.arn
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

  # A sign-in with Google comes back to the API with a code, which the API exchanges with the client's secret (task 12.12); the last
  # scope lets the person's access token make the calls of the settings
  allowed_oauth_flows_user_pool_client = local.google ? true : null
  allowed_oauth_flows                  = local.google ? ["code"] : null
  allowed_oauth_scopes                 = local.google ? ["openid", "email", "profile", "aws.cognito.signin.user.admin"] : null
  callback_urls                        = local.google ? ["${var.site_url}/api/session/google/callback"] : null
  supported_identity_providers         = local.google ? ["COGNITO", aws_cognito_identity_provider.google[0].provider_name] : null

  # A session of the service ends at 30 days (`SESSION_DAYS`, packages/modules/src/accounts/domain/session.ts), whatever the token's days are.
  # The token lives longer on purpose: a deletion keeps the refresh token of the session that asked it, to delete the person's user at the pool
  # when the 30 days of its window have passed (task 12.18), and a session up to 30 days old has then 32 days left, two more than it needs
  access_token_validity  = 15
  id_token_validity      = 15
  refresh_token_validity = 62

  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }
}
