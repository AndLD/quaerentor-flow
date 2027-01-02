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
  mock_resource "aws_sesv2_email_identity" {
    defaults = {
      arn                     = "arn:aws:ses:eu-central-1:123456789012:identity/example.com"
      dkim_signing_attributes = { tokens = ["tokena", "tokenb", "tokenc"] }
    }
  }
  mock_resource "aws_sesv2_configuration_set" {
    defaults = { arn = "arn:aws:ses:eu-central-1:123456789012:configuration-set/quaerentor-production-events" }
  }
  mock_resource "aws_sns_topic" {
    defaults = { arn = "arn:aws:sns:eu-central-1:123456789012:quaerentor-production-email-events" }
  }
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }
}
# The provider of the certificate's region
mock_provider "aws" {
  alias = "certificates"

  mock_resource "aws_acm_certificate" {
    defaults = {
      arn = "arn:aws:acm:us-east-1:123456789012:certificate/mock"
      domain_validation_options = [{
        domain_name           = "auth.example.com"
        resource_record_name  = "_proof.auth.example.com."
        resource_record_type  = "CNAME"
        resource_record_value = "_value.acm-validations.aws."
      }]
    }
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

run "has_no_name_of_its_own_until_it_is_given" {
  command = plan

  variables {
    google_client_id     = "the-client.apps.googleusercontent.com"
    google_client_secret = "the-secret"
    site_url             = "https://example.com"
  }

  assert {
    condition     = length(aws_cognito_user_pool_domain.own) == 0 && length(aws_acm_certificate.sign_in) == 0 && length(output.SIGN_IN_DNS_RECORDS) == 0
    error_message = "Without a name there is no certificate and no second domain, so a plan of today's pool changes nothing."
  }
}

# Applied to the mock providers only, so that the certificate's record is known
run "serves_the_pools_pages_at_a_name_of_the_site_too" {
  command = apply

  variables {
    google_client_id     = "the-client.apps.googleusercontent.com"
    google_client_secret = "the-secret"
    site_url             = "https://example.com"
    sign_in_domain       = "auth.example.com"
  }

  assert {
    condition     = aws_cognito_user_pool_domain.own[0].domain == "auth.example.com" && aws_cognito_user_pool_domain.own[0].certificate_arn == aws_acm_certificate_validation.sign_in[0].certificate_arn
    error_message = "The pool gets the name with the certificate once it is issued."
  }

  assert {
    condition     = aws_cognito_user_pool_domain.users[0].domain == "quaerentor-development"
    error_message = "Cognito's address stays beside the new one, so that nobody's sign-in stops at the switch."
  }

  assert {
    condition     = output.COGNITO_DOMAIN == "https://auth.example.com"
    error_message = "The API gets the name of our own."
  }

  assert {
    condition     = output.SIGN_IN_DNS_RECORDS[0] == "CNAME _proof.auth.example.com _value.acm-validations.aws" && startswith(output.SIGN_IN_DNS_RECORDS[1], "CNAME auth.example.com ")
    error_message = "The DNS host gets the certificate's proof and the name itself."
  }
}

run "needs_google_for_a_name_of_its_own" {
  command = plan

  variables {
    sign_in_domain = "auth.example.com"
  }

  expect_failures = [var.sign_in_domain]
}

run "refuses_a_name_that_is_not_a_subdomain" {
  command = plan

  variables {
    google_client_id     = "the-client.apps.googleusercontent.com"
    google_client_secret = "the-secret"
    site_url             = "https://example.com"
    sign_in_domain       = "https://example.com"
  }

  expect_failures = [var.sign_in_domain]
}

run "needs_the_whole_client_of_google" {
  command = plan

  variables {
    google_client_id = "the-client.apps.googleusercontent.com"
  }

  expect_failures = [var.google_client_secret, var.site_url]
}

# The emails through SES (task 16.7, record 0005)

run "keeps_cognitos_sender_and_makes_no_ses_without_a_domain" {
  command = plan

  assert {
    condition     = one(aws_cognito_user_pool.users.email_configuration).email_sending_account == "COGNITO_DEFAULT" && one(aws_cognito_user_pool.users.email_configuration).source_arn == null
    error_message = "A pool with no domain sends with Cognito's own sender, as before."
  }

  assert {
    condition     = length(aws_sesv2_email_identity.domain) == 0 && length(aws_iam_user.email_sender) == 0 && length(aws_sns_topic.email_events) == 0 && length(aws_sesv2_configuration_set.events) == 0
    error_message = "Without a domain there is nothing of SES, so a plan of today's pool changes nothing."
  }

  assert {
    condition     = output.EMAIL_FROM == null && output.SES_REGION == null && output.EMAIL_EVENTS_TOPIC_ARN == null && length(output.EMAIL_DNS_RECORDS) == 0
    error_message = "The API gets none of the names of SES, and only logs its emails."
  }
}

run "verifies_the_domain_and_keeps_the_pool_on_cognitos_sender_until_it_is_moved" {
  command = apply

  variables {
    environment  = "production"
    email_domain = "example.com"
  }

  assert {
    condition     = aws_sesv2_email_identity.domain[0].email_identity == "example.com" && one(aws_sesv2_email_identity.domain[0].dkim_signing_attributes).next_signing_key_length == "RSA_2048_BIT"
    error_message = "The domain is the identity, signed with a 2048-bit DKIM key."
  }

  assert {
    condition     = aws_sesv2_email_identity_mail_from_attributes.domain[0].mail_from_domain == "mail.example.com" && aws_sesv2_email_identity_mail_from_attributes.domain[0].behavior_on_mx_failure == "USE_DEFAULT_VALUE"
    error_message = "The MAIL FROM name is a subdomain of the domain, so that SPF aligns with the From address."
  }

  assert {
    condition     = one(aws_cognito_user_pool.users.email_configuration).email_sending_account == "COGNITO_DEFAULT"
    error_message = "The pool's sender is moved by its own variable, after AWS has given production access, and not by verifying the domain."
  }

  assert {
    condition     = output.EMAIL_FROM == "no-reply@example.com" && output.SES_REGION == "eu-central-1" && output.SES_CONFIGURATION_SET == "quaerentor-production-events"
    error_message = "The API gets the sender, the region and the set by the names it reads."
  }

  assert {
    condition     = output.EMAIL_EVENTS_TOPIC_ARN == aws_sns_topic.email_events[0].arn && startswith(output.EMAIL_EVENTS_TOPIC_ARN, "arn:aws:sns:eu-central-1:")
    error_message = "The API gets the ARN of the topic whose messages it takes (I-180), the topic that is already made."
  }

  assert {
    condition = output.EMAIL_DNS_RECORDS == tolist([
      "CNAME tokena._domainkey.example.com tokena.dkim.amazonses.com",
      "CNAME tokenb._domainkey.example.com tokenb.dkim.amazonses.com",
      "CNAME tokenc._domainkey.example.com tokenc.dkim.amazonses.com",
      "MX mail.example.com 10 feedback-smtp.eu-central-1.amazonses.com",
      "TXT mail.example.com \"v=spf1 include:amazonses.com ~all\"",
      "TXT _dmarc.example.com \"v=DMARC1; p=none;\""
    ])
    error_message = "The records to add are the three of DKIM, the MX and the SPF of the MAIL FROM name, and a DMARC policy that only watches."
  }

  assert {
    condition     = length(aws_sns_topic_subscription.api) == 0
    error_message = "Without the secret of the events there is no subscription: the API that holds it is deployed first."
  }
}

run "publishes_bounces_complaints_and_deliveries_to_a_topic_that_only_the_set_may_publish_to" {
  command = apply

  variables {
    environment  = "production"
    email_domain = "example.com"
  }

  assert {
    condition     = toset(one(aws_sesv2_configuration_set_event_destination.events[0].event_destination).matching_event_types) == toset(["BOUNCE", "COMPLAINT", "DELIVERY"]) && one(aws_sesv2_configuration_set_event_destination.events[0].event_destination).enabled
    error_message = "The log of the emails learns of a bounce, a complaint and a delivery."
  }

  assert {
    condition     = toset(one(aws_sesv2_configuration_set.events[0].suppression_options).suppressed_reasons) == toset(["BOUNCE", "COMPLAINT"])
    error_message = "An address that bounced or complained is not mailed again."
  }

  assert {
    condition = (
      jsondecode(aws_sns_topic_policy.email_events[0].policy).Statement[0].Principal.Service == "ses.amazonaws.com" &&
      jsondecode(aws_sns_topic_policy.email_events[0].policy).Statement[0].Action == "sns:Publish" &&
      jsondecode(aws_sns_topic_policy.email_events[0].policy).Statement[0].Condition.StringEquals["aws:SourceAccount"] == "123456789012" &&
      jsondecode(aws_sns_topic_policy.email_events[0].policy).Statement[0].Condition.ArnEquals["aws:SourceArn"] == aws_sesv2_configuration_set.events[0].arn
    )
    error_message = "Only the configuration set of this account publishes to the topic."
  }
}

run "gives_the_api_a_key_that_sends_from_one_address_and_does_nothing_else" {
  command = apply

  variables {
    environment  = "production"
    email_domain = "example.com"
  }

  assert {
    condition     = length(jsondecode(aws_iam_user_policy.email_sender[0].policy).Statement) == 1 && jsondecode(aws_iam_user_policy.email_sender[0].policy).Statement[0].Action == "ses:SendEmail"
    error_message = "The key may send emails and nothing else of SES or of the account."
  }

  assert {
    condition = (
      toset(jsondecode(aws_iam_user_policy.email_sender[0].policy).Statement[0].Resource) == toset([aws_sesv2_email_identity.domain[0].arn, aws_sesv2_configuration_set.events[0].arn]) &&
      jsondecode(aws_iam_user_policy.email_sender[0].policy).Statement[0].Condition.StringEquals["ses:FromAddress"] == "no-reply@example.com"
    )
    error_message = "The key sends through the domain's identity and the set, from the one address."
  }

  assert {
    condition     = nonsensitive(output.SES_ACCESS_KEY_ID) != null && output.SES_SECRET_ACCESS_KEY != null
    error_message = "The key's two values are outputs, and the secret is sensitive."
  }
}

run "subscribes_the_api_to_the_events_by_its_secret_once_that_is_given" {
  command = apply

  variables {
    environment         = "production"
    email_domain        = "example.com"
    site_url            = "https://example.com"
    email_events_secret = "0123456789abcdef0123456789abcdef"
  }

  assert {
    condition     = aws_sns_topic_subscription.api[0].protocol == "https" && !aws_sns_topic_subscription.api[0].endpoint_auto_confirms
    error_message = "SNS posts over https, and the API confirms the subscription itself."
  }

  assert {
    condition     = nonsensitive(aws_sns_topic_subscription.api[0].endpoint) == "https://sns:0123456789abcdef0123456789abcdef@example.com/api/notifications/email-events"
    error_message = "The address of the subscription holds the secret as its basic-auth password, as the route of the API expects."
  }
}

run "refuses_a_subscription_to_an_address_that_is_not_https" {
  command = plan

  variables {
    environment         = "production"
    email_domain        = "example.com"
    site_url            = "http://example.com"
    email_events_secret = "0123456789abcdef0123456789abcdef"
  }

  expect_failures = [aws_sns_topic_subscription.api[0]]
}

run "refuses_a_short_secret_and_one_with_no_domain" {
  command = plan

  variables {
    environment         = "production"
    site_url            = "https://example.com"
    email_events_secret = "short"
  }

  expect_failures = [var.email_events_secret]
}

run "moves_the_pools_sender_to_ses_by_its_variable" {
  command = apply

  variables {
    environment       = "production"
    email_domain      = "example.com"
    pool_email_sender = "SES"
  }

  assert {
    condition     = one(aws_cognito_user_pool.users.email_configuration).email_sending_account == "DEVELOPER" && one(aws_cognito_user_pool.users.email_configuration).from_email_address == "Quaerentor Flow <no-reply@example.com>"
    error_message = "The pool's emails come from the domain."
  }

  assert {
    condition     = one(aws_cognito_user_pool.users.email_configuration).source_arn == aws_sesv2_email_identity.domain[0].arn
    error_message = "The pool sends through the domain's identity."
  }

  assert {
    condition     = one(aws_cognito_user_pool.users.email_configuration).configuration_set == aws_sesv2_configuration_set.events[0].configuration_set_name && one(aws_cognito_user_pool.users.email_configuration).configuration_set == "quaerentor-production-events"
    error_message = "The pool sends through the service's own configuration set (I-253), so that the bounces and deliveries of the codes reach the topic and the page Emails counts them."
  }

  assert {
    condition     = aws_cognito_user_pool.users.deletion_protection == "ACTIVE" && aws_cognito_user_pool.users.username_attributes == toset(["email"]) && aws_cognito_user_pool.users.name == "quaerentor-production"
    error_message = "The switch changes the sender and nothing that would replace the pool and take its accounts."
  }
}

run "keeps_the_sandbox_of_development_by_default" {
  command = plan

  variables {
    email_domain = "example.com"
  }

  assert {
    condition     = one(aws_cognito_user_pool.users.email_configuration).email_sending_account == "COGNITO_DEFAULT"
    error_message = "Development keeps Cognito's sender until its own variable says SES (Q33)."
  }

  assert {
    condition     = one(aws_cognito_user_pool.users.email_configuration).configuration_set == null
    error_message = "Cognito's own sender has no configuration set: only a pool that sends through SES takes the set (I-253)."
  }
}

run "moves_to_ses_only_for_a_domain" {
  command = plan

  variables {
    pool_email_sender = "SES"
  }

  expect_failures = [var.pool_email_sender]
}

run "knows_two_senders" {
  command = plan

  variables {
    pool_email_sender = "SENDGRID"
  }

  expect_failures = [var.pool_email_sender]
}

run "refuses_a_domain_that_is_not_a_name" {
  command = plan

  variables {
    email_domain = "https://example.com/"
  }

  expect_failures = [var.email_domain]
}

run "makes_no_mailbox_user_until_its_variable_says_so" {
  command = plan

  variables {
    environment  = "production"
    email_domain = "example.com"
  }

  assert {
    condition     = length(aws_iam_user.support_mailbox) == 0 && length(aws_iam_user_policy.support_mailbox) == 0
    error_message = "The owner's mailbox has no user by default, with a domain too."
  }
}

run "gives_the_owners_mailbox_a_user_that_sends_as_support_and_does_nothing_else" {
  command = apply

  variables {
    environment            = "production"
    email_domain           = "example.com"
    support_mailbox_sender = true
  }

  assert {
    condition     = length(jsondecode(aws_iam_user_policy.support_mailbox[0].policy).Statement) == 1 && jsondecode(aws_iam_user_policy.support_mailbox[0].policy).Statement[0].Effect == "Allow"
    error_message = "One allowing statement, and no other right."
  }

  assert {
    condition     = jsondecode(aws_iam_user_policy.support_mailbox[0].policy).Statement[0].Action == "ses:SendRawEmail"
    error_message = "The mailbox sends by SMTP (SendRawEmail), nothing else of SES or of the account."
  }

  assert {
    condition = (
      jsondecode(aws_iam_user_policy.support_mailbox[0].policy).Statement[0].Resource == aws_sesv2_email_identity.domain[0].arn &&
      jsondecode(aws_iam_user_policy.support_mailbox[0].policy).Statement[0].Condition.StringEquals["ses:FromAddress"] == "support@example.com"
    )
    error_message = "The mailbox sends through the domain's identity, from the address of support alone."
  }

  assert {
    condition     = aws_iam_user.support_mailbox[0].name == "quaerentor-production-support-mailbox"
    error_message = "The user is named for the environment."
  }

  assert {
    condition     = length(aws_iam_user.email_sender) == 1 && length(aws_iam_access_key.email_sender) == 1
    error_message = "The API's user and key stay as they were."
  }
}

run "takes_the_address_of_support_from_its_own_variable" {
  command = plan

  variables {
    environment            = "production"
    email_domain           = "example.com"
    support_mailbox_sender = true
    support_sender         = "help"
  }

  assert {
    condition     = jsondecode(aws_iam_user_policy.support_mailbox[0].policy).Statement[0].Condition.StringEquals["ses:FromAddress"] == "help@example.com"
    error_message = "The condition follows the variable."
  }
}

run "needs_a_domain_for_the_mailbox" {
  command = plan

  variables {
    support_mailbox_sender = true
  }

  expect_failures = [var.support_mailbox_sender]
}

run "keeps_the_address_of_support_apart_from_the_services" {
  command = plan

  variables {
    email_domain   = "example.com"
    support_sender = "no-reply"
  }

  expect_failures = [var.support_sender]
}
