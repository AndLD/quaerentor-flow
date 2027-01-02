# The emails of the service through Amazon SES (task 16.7, record 0005), in the region of the pool: the domain's identity with DKIM and a MAIL FROM of its
# own, the configuration set that publishes bounces, complaints and deliveries to SNS, the subscription of the API to that topic, the key the API sends
# with, and the pool's own sender. Without `email_domain` none of it exists and the pool keeps Cognito's sender. The guide: docs/operations/identity.md, section 12.

locals {
  ses              = var.email_domain != ""
  from_address     = "${var.email_sender}@${var.email_domain}"
  mail_from_domain = "mail.${var.email_domain}"
  pool_ses         = var.pool_email_sender == "SES"
  subscribes       = local.ses && var.email_events_secret != ""
  support_mailbox  = local.ses && var.support_mailbox_sender
  support_address  = "${var.support_sender}@${var.email_domain}"
}

data "aws_caller_identity" "current" {}

# DKIM is Easy DKIM with a 2048-bit key: three CNAME records, which the output EMAIL_DNS_RECORDS lists
resource "aws_sesv2_email_identity" "domain" {
  count = local.ses ? 1 : 0

  email_identity = var.email_domain

  dkim_signing_attributes {
    next_signing_key_length = "RSA_2048_BIT"
  }
}

# The bounces of the domain come back to a name of its own, so that SPF holds for the From address too
resource "aws_sesv2_email_identity_mail_from_attributes" "domain" {
  count = local.ses ? 1 : 0

  email_identity         = aws_sesv2_email_identity.domain[0].email_identity
  mail_from_domain       = local.mail_from_domain
  behavior_on_mx_failure = "USE_DEFAULT_VALUE"
}

resource "aws_sesv2_configuration_set" "events" {
  count = local.ses ? 1 : 0

  configuration_set_name = "${local.name}-events"

  reputation_options {
    reputation_metrics_enabled = true
  }

  sending_options {
    sending_enabled = true
  }

  # An address that bounced or complained is not mailed again by the account
  suppression_options {
    suppressed_reasons = ["BOUNCE", "COMPLAINT"]
  }

  lifecycle {
    # SES gives every set a delivery_options block (max_delivery_seconds = 0) that the code does not name: each plan would take it out. It is left alone, so
    # that a plan of production shows the one change that is meant
    ignore_changes = [delivery_options]
  }
}

resource "aws_sns_topic" "email_events" {
  count = local.ses ? 1 : 0

  name = "${local.name}-email-events"
}

# Only this configuration set of this account may publish to the topic
resource "aws_sns_topic_policy" "email_events" {
  count = local.ses ? 1 : 0

  arn = aws_sns_topic.email_events[0].arn

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "OnlyTheConfigurationSetPublishes"
      Effect    = "Allow"
      Principal = { Service = "ses.amazonaws.com" }
      Action    = "sns:Publish"
      Resource  = aws_sns_topic.email_events[0].arn
      Condition = {
        StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id }
        ArnEquals    = { "aws:SourceArn" = aws_sesv2_configuration_set.events[0].arn }
      }
    }]
  })
}

resource "aws_sesv2_configuration_set_event_destination" "events" {
  count = local.ses ? 1 : 0

  configuration_set_name = aws_sesv2_configuration_set.events[0].configuration_set_name
  event_destination_name = "to-the-api"

  event_destination {
    enabled              = true
    matching_event_types = ["BOUNCE", "COMPLAINT", "DELIVERY"]

    sns_destination {
      topic_arn = aws_sns_topic.email_events[0].arn
    }
  }

  depends_on = [aws_sns_topic_policy.email_events]
}

# The API takes the subscription's confirmation by itself, at an address of SNS alone; the password in the address is its own EMAIL_EVENTS_SECRET.
# Made only once the API that has the secret is deployed: SNS asks for the confirmation once, and a route that is not there leaves it waiting.
resource "aws_sns_topic_subscription" "api" {
  count = local.subscribes ? 1 : 0

  topic_arn              = aws_sns_topic.email_events[0].arn
  protocol               = "https"
  endpoint               = "https://sns:${var.email_events_secret}@${trimprefix(var.site_url, "https://")}/api/notifications/email-events"
  endpoint_auto_confirms = false

  lifecycle {
    # SNS gives the address back with the password masked, so a plan would take the subscription for changed (and the provider replaces it for a new
    # address) every time; the secret is rotated on purpose, by replacing the subscription (identity.md, section 12)
    ignore_changes = [endpoint]

    precondition {
      condition     = startswith(var.site_url, "https://")
      error_message = "SNS posts to an https address: site_url starts with https://."
    }
  }
}

# The key the API sends with, since its server is not in AWS and has no role: it may send from the one address, through the identity and the set, and nothing else
resource "aws_iam_user" "email_sender" {
  count = local.ses ? 1 : 0

  name = "${local.name}-email-sender"
}

resource "aws_iam_user_policy" "email_sender" {
  count = local.ses ? 1 : 0

  name = "send-from-the-one-address"
  user = aws_iam_user.email_sender[0].name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = "ses:SendEmail"
      Resource = [
        aws_sesv2_email_identity.domain[0].arn,
        aws_sesv2_configuration_set.events[0].arn
      ]
      Condition = {
        StringEquals = { "ses:FromAddress" = local.from_address }
      }
    }]
  })
}

resource "aws_iam_access_key" "email_sender" {
  count = local.ses ? 1 : 0

  user = aws_iam_user.email_sender[0].name
}

# The owner's mailbox sends as the address of support (task 16.7, docs/product/support.md) through SES's SMTP server, by a user of its own: it may send from that one
# address through the domain's identity and do nothing else, and has no console. Its access key is NOT made here, so that no secret is in the state: the guide (section 12a)
# says how the owner makes it, turns it into the SMTP password, and takes it back. Off by default; the domain's identity is the one above.
resource "aws_iam_user" "support_mailbox" {
  count = local.support_mailbox ? 1 : 0

  name = "${local.name}-support-mailbox"

  # The key is made by the owner, outside Terraform: a destroy of the user takes the keys that it holds with it, and does not stop at them
  force_destroy = true
}

# SMTP sends by SendRawEmail alone, so that is the one action. No configuration set: the mailbox's emails are not the service's events
resource "aws_iam_user_policy" "support_mailbox" {
  count = local.support_mailbox ? 1 : 0

  name = "send-as-support-from-the-mailbox"
  user = aws_iam_user.support_mailbox[0].name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "ses:SendRawEmail"
      Resource = aws_sesv2_email_identity.domain[0].arn
      Condition = {
        StringEquals = { "ses:FromAddress" = local.support_address }
      }
    }]
  })
}
