# The sign-in with Google (task 12.12): Google is an identity provider of the pool, and its sign-in passes through the pool's own pages
# (its domain) back to the API. Without the owner's Google client none of this exists, and the service has no Google button.

locals {
  google = var.google_client_id != ""
}

resource "aws_cognito_identity_provider" "google" {
  count = local.google ? 1 : 0

  user_pool_id  = aws_cognito_user_pool.users.id
  provider_name = "Google"
  provider_type = "Google"

  # Only who the person is and their email; the secret comes from the environment of the plan, never from the repository
  provider_details = {
    client_id        = var.google_client_id
    client_secret    = var.google_client_secret
    authorize_scopes = "openid email profile"
  }

  # The id at Google is the federated user's name. Cognito writes the mapped attributes at every sign-in with Google, to a linked account
  # too, so Google's email and whether Google has verified it never go to `email` and `email_verified`, which the sign-in and the reset of
  # the password use (I-45). They go to two attributes that nothing else here uses: `name`, which the pool can be searched by, as it cannot
  # by a custom one, and `nickname`. The trigger (pre-sign-up) and the API (google-user.ts) read them there.
  attribute_mapping = {
    username = "sub"
    name     = "email"
    nickname = "email_verified"
  }
}

# The pool's own pages, at an address of Cognito's under the pool's name
resource "aws_cognito_user_pool_domain" "users" {
  count = local.google ? 1 : 0

  domain       = local.name
  user_pool_id = aws_cognito_user_pool.users.id
}
