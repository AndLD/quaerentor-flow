locals {
  name = "quaerentor-${var.environment}"

  # The one bundle that is made: 2 processors, 4 GB, 80 GB of disk, 4 TB of transfer and a public address, for 24 USD a month in all
  bundle            = "medium_3_0"
  bundle_usd_month  = 24
  blueprint         = "ubuntu_24_04" # x86_64
  tcp_ports         = [22, 80, 443]
  udp_ports         = [443] # HTTP/3
  deletion_at       = "${var.deletion_date}T12:00:00"
  release_at        = formatdate("YYYY-MM-DD'T'hh:mm:ss", timeadd("${var.deletion_date}T12:00:00Z", "10m")) # after the machine is gone: its address is released alone
  reminder_at       = formatdate("YYYY-MM-DD'T'hh:mm:ss", timeadd("${var.deletion_date}T12:00:00Z", "-720h"))
  reminder_pending  = timecmp("${local.reminder_at}Z", plantimestamp()) > 0
  credit_first_day  = "2027-01-01"
  credit_last_day   = "2027-09-18"
  budget_thresholds = [50, 75, 90]

  # About, by days of 30.4 to the month: the price of the bundle from the day of the plan to the day of the deletion
  days_to_deletion = max(0, (tonumber(formatdate("YYYY", "${var.deletion_date}T00:00:00Z")) - tonumber(formatdate("YYYY", plantimestamp()))) * 365 + (tonumber(formatdate("M", "${var.deletion_date}T00:00:00Z")) - tonumber(formatdate("M", plantimestamp()))) * 30.4 + (tonumber(formatdate("D", "${var.deletion_date}T00:00:00Z")) - tonumber(formatdate("D", plantimestamp()))))
  cost_until_usd   = ceil(local.days_to_deletion / 30.4 * local.bundle_usd_month)
}

resource "aws_lightsail_key_pair" "service" {
  name       = local.name
  public_key = var.ssh_public_key
}

resource "aws_lightsail_instance" "host" {
  # Lightsail wants one name for one thing of a region, whatever its kind: the key, the machine and the address may not share theirs
  name              = "${local.name}-server"
  availability_zone = "${var.region}${var.zone_letter}"
  blueprint_id      = local.blueprint
  bundle_id         = local.bundle
  key_pair_name     = aws_lightsail_key_pair.service.name
  ip_address_type   = "ipv4"

  # Once, at the first start: a swap file of 2 GB as a safety net. Ubuntu's image opens no port of its own: the rules below are the only firewall,
  # and the deployment brings the rest
  user_data = <<-EOT
    #!/bin/sh
    [ -e /swapfile ] || { fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab; }
  EOT

  # No add_on: the automatic snapshot costs, and nothing here wants one (the database is at Neon, the files and the backups are in Oracle's storage)

  tags = { Name = "${local.name}-server" }

  lifecycle {
    # A newer blueprint, another key or another first start would replace the machine with everything on it
    ignore_changes = [blueprint_id, user_data, key_pair_name]
  }
}

# The website's address: free while it is attached, and released by the scheduler after the machine goes (it costs when it stands alone)
resource "aws_lightsail_static_ip" "website" {
  name = "${local.name}-address"
}

resource "aws_lightsail_static_ip_attachment" "website" {
  static_ip_name = aws_lightsail_static_ip.website.name
  instance_name  = aws_lightsail_instance.host.name
}

# These ports, and no other: the resource sets the whole list (the machine's default is 22 and 80)
resource "aws_lightsail_instance_public_ports" "website" {
  instance_name = aws_lightsail_instance.host.name

  dynamic "port_info" {
    for_each = local.tcp_ports

    content {
      protocol  = "tcp"
      from_port = port_info.value
      to_port   = port_info.value
      cidrs     = ["0.0.0.0/0"]
    }
  }

  dynamic "port_info" {
    for_each = local.udp_ports

    content {
      protocol  = "udp"
      from_port = port_info.value
      to_port   = port_info.value
      cidrs     = ["0.0.0.0/0"]
    }
  }
}

# The end of the money. The credit is used up in a few months and the account is on the paid plan with no hard limit, and a stopped machine
# costs as much as a running one, so the machine is deleted on a day given, by AWS's own scheduler and not by a program of ours. Nothing is lost
# with it: the database is at Neon, the files and the backups in Oracle's storage
resource "aws_iam_role" "scheduler" {
  name        = "${local.name}-scheduler"
  description = "Lets the scheduler delete the one machine and release its one address, and send the reminder, and nothing else"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "scheduler.amazonaws.com" }
      Condition = { StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.me.account_id } }
    }]
  })
}

resource "aws_iam_role_policy" "scheduler" {
  name = "delete-only-this"
  role = aws_iam_role.scheduler.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "lightsail:DeleteInstance", Resource = aws_lightsail_instance.host.arn },
      { Effect = "Allow", Action = "lightsail:ReleaseStaticIp", Resource = aws_lightsail_static_ip.website.arn },
      { Effect = "Allow", Action = "sns:Publish", Resource = aws_sns_topic.reminder.arn },
    ]
  })
}

resource "aws_scheduler_schedule" "delete_machine" {
  name                         = "${local.name}-delete-machine"
  description                  = "Deletes the machine on ${var.deletion_date}: nothing is charged after it"
  schedule_expression          = "at(${local.deletion_at})"
  schedule_expression_timezone = "UTC"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = "arn:aws:scheduler:::aws-sdk:lightsail:deleteInstance"
    role_arn = aws_iam_role.scheduler.arn
    input    = jsonencode({ InstanceName = aws_lightsail_instance.host.name, ForceDeleteAddOns = true })

    retry_policy {
      maximum_retry_attempts = 5
    }
  }

  lifecycle {
    precondition {
      condition     = local.cost_until_usd <= var.credit_usd
      error_message = "The machine up to ${var.deletion_date} would cost about ${local.cost_until_usd} USD at ${local.bundle_usd_month} a month, and the credit pays ${var.credit_usd}: choose an earlier day."
    }
  }
}

resource "aws_scheduler_schedule" "release_address" {
  name                         = "${local.name}-release-address"
  description                  = "Releases the address ten minutes after the machine: one that stands alone is charged"
  schedule_expression          = "at(${local.release_at})"
  schedule_expression_timezone = "UTC"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = "arn:aws:scheduler:::aws-sdk:lightsail:releaseStaticIp"
    role_arn = aws_iam_role.scheduler.arn
    input    = jsonencode({ StaticIpName = aws_lightsail_static_ip.website.name })

    retry_policy {
      maximum_retry_attempts = 5
    }
  }
}

# A month before: an email to the owner, who moves the day or goes on by paying. It exists while its time is in the future; once it has been
# sent, a later plan takes the finished schedule away, which is harmless
resource "aws_sns_topic" "reminder" {
  name = "${local.name}-deletion"
}

resource "aws_sns_topic_subscription" "reminder" {
  topic_arn = aws_sns_topic.reminder.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_scheduler_schedule" "reminder" {
  count = local.reminder_pending ? 1 : 0

  name                         = "${local.name}-deletion-reminder"
  description                  = "Tells the owner that the machine is deleted in 30 days"
  schedule_expression          = "at(${local.reminder_at})"
  schedule_expression_timezone = "UTC"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = "arn:aws:scheduler:::aws-sdk:sns:publish"
    role_arn = aws_iam_role.scheduler.arn
    input = jsonencode({
      TopicArn = aws_sns_topic.reminder.arn
      Subject  = "Quaerentor: the server is deleted on ${var.deletion_date}"
      Message  = "The server of the service is deleted by the scheduler on ${var.deletion_date} at 12:00 UTC, which is in 30 days. To move the day or to go on by paying, see docs/operations/hosting.md, the section on AWS."
    })

    retry_policy {
      maximum_retry_attempts = 5
    }
  }
}

# Alarms only: they stop nothing. They count what is used before the credit takes any of it, over the whole life of the credit (a budget of one
# year, which ends on the credit's last day), in the account as a whole, so the small things of the sign-in count too. Each email is asked to
# confirm once, by a link
resource "aws_budgets_budget" "credit" {
  name              = "${local.name}-credit"
  budget_type       = "COST"
  limit_amount      = tostring(var.credit_usd)
  limit_unit        = "USD"
  time_unit         = "ANNUALLY"
  time_period_start = "${local.credit_first_day}_00:00"
  time_period_end   = "${local.credit_last_day}_00:00"

  cost_types {
    include_credit = false
    include_refund = false
  }

  dynamic "notification" {
    for_each = local.budget_thresholds

    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value
      threshold_type             = "PERCENTAGE"
      notification_type          = "ACTUAL"
      subscriber_email_addresses = [var.alert_email]
    }
  }
}
