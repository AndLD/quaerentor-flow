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
    condition     = aws_cognito_user_pool_client.api.refresh_token_validity == 62 && one(aws_cognito_user_pool_client.api.token_validity_units).refresh_token == "days"
    error_message = "A refresh token lives 62 days: a session lasts 30, and the token a deletion keeps must outlive its 30 days of window, from a session of any age."
  }

  assert {
    condition     = aws_cognito_user_pool.users.mfa_configuration == "OPTIONAL" && one(aws_cognito_user_pool.users.software_token_mfa_configuration).enabled
    error_message = "The code of an authenticator app is a person's own choice."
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

# Applied to the mock providers only, so that the ARNs they make up are known
run "links_the_sign_ins_of_one_email" {
  command = apply

  assert {
    condition     = one(aws_cognito_user_pool.users.lambda_config).pre_sign_up == aws_lambda_function.pre_sign_up.arn
    error_message = "The pre-sign-up trigger links a sign-in with Google into the account of its email."
  }

  assert {
    condition     = toset(jsondecode(aws_iam_role_policy.pre_sign_up.policy).Statement[1].Action) == toset(["cognito-idp:ListUsers", "cognito-idp:AdminLinkProviderForUser", "cognito-idp:AdminDeleteUser"])
    error_message = "The trigger may find, link and drop users, and nothing else of the pool."
  }
}

run "has_no_google_without_the_owners_client" {
  command = plan

  assert {
    condition     = length(aws_cognito_identity_provider.google) == 0 && length(aws_cognito_user_pool_domain.users) == 0
    error_message = "Without a client of Google there is no provider and no domain."
  }

  assert {
    condition     = aws_cognito_user_pool_client.api.allowed_oauth_flows_user_pool_client != true && output.COGNITO_DOMAIN == null
    error_message = "Without Google the client has no sign-in through the pool's pages, and the API gets no domain."
  }
}

run "signs_in_with_google_by_the_owners_client" {
  command = plan

  variables {
    google_client_id     = "the-client.apps.googleusercontent.com"
    google_client_secret = "the-secret"
    site_url             = "https://example.com"
  }

  assert {
    condition     = aws_cognito_identity_provider.google[0].provider_details["authorize_scopes"] == "openid email profile"
    error_message = "Only who the person is and their email are asked of Google."
  }

  assert {
    condition     = aws_cognito_identity_provider.google[0].attribute_mapping == tomap({ username = "sub", name = "email", nickname = "email_verified" })
    error_message = "Google's email and whether Google verified it reach the trigger, and never the account's own email (I-45)."
  }

  assert {
    condition     = contains(aws_cognito_user_pool_client.api.allowed_oauth_scopes, "aws.cognito.signin.user.admin")
    error_message = "The access token of a Google sign-in makes the calls of the settings."
  }

  assert {
    condition     = aws_cognito_user_pool_client.api.callback_urls == toset(["https://example.com/api/session/google/callback"]) && aws_cognito_user_pool_client.api.allowed_oauth_flows == toset(["code"])
    error_message = "The pool sends a code back to the API's own address only."
  }

  assert {
    condition     = output.COGNITO_DOMAIN == "https://quaerentor-development.auth.eu-central-1.amazoncognito.com"
    error_message = "The API gets the address of the pool's pages."
  }
}

run "needs_the_whole_client_of_google" {
  command = plan

  variables {
    google_client_id = "the-client.apps.googleusercontent.com"
  }

  expect_failures = [var.google_client_secret, var.site_url]
}
