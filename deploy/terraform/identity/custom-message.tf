# The function that writes the pool's emails (the codes) in the language the person signed up in

data "archive_file" "custom_message" {
  type        = "zip"
  source_file = "${path.module}/custom-message/index.mjs"
  output_path = "${path.module}/.build/custom-message.zip"
}

resource "aws_iam_role" "custom_message" {
  name = "${local.name}-custom-message"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_cloudwatch_log_group" "custom_message" {
  name              = "/aws/lambda/${local.name}-custom-message"
  retention_in_days = 14
}

# It may write its own log and nothing else
resource "aws_iam_role_policy" "custom_message_log" {
  name = "write-its-log"
  role = aws_iam_role.custom_message.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
      Resource = "${aws_cloudwatch_log_group.custom_message.arn}:*"
    }]
  })
}

resource "aws_lambda_function" "custom_message" {
  function_name    = "${local.name}-custom-message"
  role             = aws_iam_role.custom_message.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.custom_message.output_path
  source_code_hash = data.archive_file.custom_message.output_base64sha256
  memory_size      = 128
  # Cognito waits five seconds at most
  timeout = 5

  depends_on = [aws_iam_role_policy.custom_message_log]
}

resource "aws_lambda_permission" "custom_message" {
  statement_id  = "the-user-pool"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.custom_message.function_name
  principal     = "cognito-idp.amazonaws.com"
  source_arn    = aws_cognito_user_pool.users.arn
}
