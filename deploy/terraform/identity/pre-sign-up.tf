# The function that links a sign-in with Google into the password account of the same confirmed email (task 12.12)

data "archive_file" "pre_sign_up" {
  type        = "zip"
  source_file = "${path.module}/pre-sign-up/index.mjs"
  output_path = "${path.module}/.build/pre-sign-up.zip"
}

resource "aws_iam_role" "pre_sign_up" {
  name = "${local.name}-pre-sign-up"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_cloudwatch_log_group" "pre_sign_up" {
  name              = "/aws/lambda/${local.name}-pre-sign-up"
  retention_in_days = 14
}

# It may write its own log, and find, link and drop the users of this pool only
resource "aws_iam_role_policy" "pre_sign_up" {
  name = "link-the-users-of-its-pool"
  role = aws_iam_role.pre_sign_up.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.pre_sign_up.arn}:*"
      },
      {
        Effect   = "Allow"
        Action   = ["cognito-idp:ListUsers", "cognito-idp:AdminLinkProviderForUser", "cognito-idp:AdminDeleteUser"]
        Resource = aws_cognito_user_pool.users.arn
      }
    ]
  })
}

resource "aws_lambda_function" "pre_sign_up" {
  function_name    = "${local.name}-pre-sign-up"
  role             = aws_iam_role.pre_sign_up.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.pre_sign_up.output_path
  source_code_hash = data.archive_file.pre_sign_up.output_base64sha256
  memory_size      = 128
  # Cognito waits five seconds at most
  timeout = 5

  depends_on = [aws_cloudwatch_log_group.pre_sign_up]
}

resource "aws_lambda_permission" "pre_sign_up" {
  statement_id  = "the-user-pool"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.pre_sign_up.function_name
  principal     = "cognito-idp.amazonaws.com"
  source_arn    = aws_cognito_user_pool.users.arn
}
