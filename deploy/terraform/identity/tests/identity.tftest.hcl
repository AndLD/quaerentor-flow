# Checked without an account: the providers are mocks, and nothing is applied

mock_provider "aws" {
  # OpenTofu makes up a computed value at the plan, and the provider takes only an ARN where one belongs
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/mock" }
  }
  mock_resource "aws_lambda_function" {
    defaults = { arn = "arn:aws:lambda:eu-central-1:123456789012:function:mock" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:eu-central-1:123456789012:log-group:mock" }
  }
  mock_resource "aws_cognito_user_pool" {
    defaults = { arn = "arn:aws:cognito-idp:eu-central-1:123456789012:userpool/mock" }
  }
}
mock_provider "archive" {}

variables {
  environment = "development"
}

run "keeps_the_decisions_of_record_0005" {
  command = plan

  assert {
    condition     = aws_cognito_user_pool.users.user_pool_tier == "ESSENTIALS"
    error_message = "The free monthly users are the Essentials plan's."
  }

  assert {
    condition     = aws_cognito_user_pool.users.username_attributes == toset(["email"]) && aws_cognito_user_pool.users.auto_verified_attributes == toset(["email"])
    error_message = "A person signs in by a confirmed email."
  }

  assert {
    condition     = one(aws_cognito_user_pool.users.user_attribute_update_settings).attributes_require_verification_before_update == toset(["email"])
    error_message = "A new email is confirmed before it is used."
  }

  assert {
    condition     = aws_cognito_user_pool_client.api.generate_secret && aws_cognito_user_pool_client.api.enable_token_revocation
    error_message = "The client has a secret, and its tokens can be revoked."
  }

  assert {
    condition     = aws_cognito_user_pool_client.api.access_token_validity == 15 && one(aws_cognito_user_pool_client.api.token_validity_units).access_token == "minutes"
    error_message = "An access token lives 15 minutes."
  }

  assert {
    condition     = aws_cognito_user_pool_client.api.refresh_token_validity == 30 && one(aws_cognito_user_pool_client.api.token_validity_units).refresh_token == "days"
    error_message = "A refresh token lives as long as a session, 30 days."
  }

  assert {
    condition     = aws_cognito_user_pool.users.deletion_protection == "INACTIVE"
    error_message = "Development's pool can be taken down."
  }
}

run "protects_the_pool_of_production" {
  command = plan

  variables {
    environment = "production"
  }

  assert {
    condition     = aws_cognito_user_pool.users.deletion_protection == "ACTIVE"
    error_message = "Production's pool cannot be deleted by a plan."
  }
}

run "knows_two_environments" {
  command = plan

  variables {
    environment = "staging"
  }

  expect_failures = [var.environment]
}
