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
