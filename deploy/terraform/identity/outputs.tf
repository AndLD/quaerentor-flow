# The values of the API's environment, by the names it reads them by (apps/api/.env.example)

output "COGNITO_USER_POOL_ID" {
  value = aws_cognito_user_pool.users.id
}

output "COGNITO_CLIENT_ID" {
  value = aws_cognito_user_pool_client.api.id
}

output "COGNITO_CLIENT_SECRET" {
  value     = aws_cognito_user_pool_client.api.client_secret
  sensitive = true
}

# None without the sign-in with Google, and the API then shows no button. The name of our own when there is one; Cognito's address works beside it
output "COGNITO_DOMAIN" {
  value = !local.google ? null : local.own_domain ? "https://${aws_cognito_user_pool_domain.own[0].domain}" : "https://${aws_cognito_user_pool_domain.users[0].domain}.auth.${var.region}.amazoncognito.com"
}

# What the DNS host gets for the name of our own, one record a line as `TYPE name value`: the proof for the certificate, which the apply waits for,
# and the name itself, which leads to Cognito's pages and is never proxied
output "SIGN_IN_DNS_RECORDS" {
  value = !local.own_domain ? [] : [
    "${local.certificate_record.resource_record_type} ${trimsuffix(local.certificate_record.resource_record_name, ".")} ${trimsuffix(local.certificate_record.resource_record_value, ".")}",
    "CNAME ${var.sign_in_domain} ${aws_cognito_user_pool_domain.own[0].cloudfront_distribution}"
  ]
}

output "SITE_URL" {
  value = local.google ? var.site_url : null
}

# The emails through SES (task 16.7): none without `email_domain`, and the API then only logs them
output "EMAIL_FROM" {
  value = local.ses ? local.from_address : null
}

output "SES_REGION" {
  value = local.ses ? var.region : null
}

output "SES_CONFIGURATION_SET" {
  value = local.ses ? aws_sesv2_configuration_set.events[0].configuration_set_name : null
}

# The topic whose messages the API's route of the events takes, and only those (I-180): a new output of what is already made, so a plan changes nothing
output "EMAIL_EVENTS_TOPIC_ARN" {
  value = local.ses ? aws_sns_topic.email_events[0].arn : null
}

output "SES_ACCESS_KEY_ID" {
  value = local.ses ? aws_iam_access_key.email_sender[0].id : null
}

output "SES_SECRET_ACCESS_KEY" {
  value     = local.ses ? aws_iam_access_key.email_sender[0].secret : null
  sensitive = true
}

# What the DNS host of the domain gets, one record a line as `TYPE name value`: three of DKIM, the MX and the SPF of the MAIL FROM name, and a DMARC policy
# that only watches (`p=none`), which the big mailboxes ask of a sender
output "EMAIL_DNS_RECORDS" {
  value = !local.ses ? [] : concat(
    [for token in aws_sesv2_email_identity.domain[0].dkim_signing_attributes[0].tokens : "CNAME ${token}._domainkey.${var.email_domain} ${token}.dkim.amazonses.com"],
    [
      "MX ${local.mail_from_domain} 10 feedback-smtp.${var.region}.amazonses.com",
      "TXT ${local.mail_from_domain} \"v=spf1 include:amazonses.com ~all\"",
      "TXT _dmarc.${var.email_domain} \"v=DMARC1; p=none;\""
    ]
  )
}
