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

# None without the sign-in with Google, and the API then shows no button
output "COGNITO_DOMAIN" {
  value = local.google ? "https://${aws_cognito_user_pool_domain.users[0].domain}.auth.${var.region}.amazoncognito.com" : null
}

output "SITE_URL" {
  value = local.google ? var.site_url : null
}
