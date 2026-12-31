# Checked without an account: the provider is a mock, and an apply here makes nothing anywhere. The days are counted from today, so the tests
# never grow old

mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }

  # The provider checks the form of an ARN that it is given
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/mock" }
  }

  mock_resource "aws_sns_topic" {
    defaults = { arn = "arn:aws:sns:eu-central-1:123456789012:mock" }
  }

  mock_resource "aws_lightsail_instance" {
    defaults = { arn = "arn:aws:lightsail:eu-central-1:123456789012:Instance/mock" }
  }

  mock_resource "aws_lightsail_static_ip" {
    defaults = { arn = "arn:aws:lightsail:eu-central-1:123456789012:StaticIp/mock" }
  }
}

variables {
  ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMOCK owner"
  alert_email    = "owner@example.com"
  deletion_date  = formatdate("YYYY-MM-DD", timeadd(timestamp(), "1440h")) # in 60 days
}

run "one_small_machine_in_frankfurt" {
  command = apply

  assert {
    condition     = aws_lightsail_instance.host.bundle_id == "medium_3_0" && aws_lightsail_instance.host.blueprint_id == "ubuntu_24_04" && aws_lightsail_instance.host.availability_zone == "eu-central-1a"
    error_message = "One medium_3_0 (2 processors, 4 GB, 80 GB) of Ubuntu 24.04 in Frankfurt holds the whole service."
  }

  assert {
    condition     = length(toset([aws_lightsail_key_pair.service.name, aws_lightsail_instance.host.name, aws_lightsail_static_ip.website.name])) == 3
    error_message = "Lightsail wants one name for one thing of a region, whatever its kind: the key, the machine and the address differ."
  }

  assert {
    condition     = length(aws_lightsail_instance.host.add_on) == 0
    error_message = "No add-on: the automatic snapshot costs."
  }

  assert {
    condition     = strcontains(aws_lightsail_instance.host.user_data, "/swapfile") && startswith(aws_lightsail_instance.host.user_data, "#!/bin/sh")
    error_message = "The first start makes a swap file of 2 GB."
  }

  assert {
    condition     = aws_lightsail_static_ip_attachment.website.instance_name == aws_lightsail_instance.host.name && aws_lightsail_static_ip_attachment.website.static_ip_name == aws_lightsail_static_ip.website.name
    error_message = "The website has the static address, which is a resource of its own."
  }

  assert {
    condition     = aws_lightsail_key_pair.service.public_key == "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMOCK owner" && aws_lightsail_instance.host.key_pair_name == aws_lightsail_key_pair.service.name
    error_message = "The owner's key is the way in."
  }
}

run "opens_only_ssh_and_the_website" {
  command = plan

  assert {
    condition = (
      length(aws_lightsail_instance_public_ports.website.port_info) == 4 &&
      toset([for rule in aws_lightsail_instance_public_ports.website.port_info : "${rule.protocol}/${rule.from_port}-${rule.to_port}"]) == toset(["tcp/22-22", "tcp/80-80", "tcp/443-443", "udp/443-443"])
    )
    error_message = "22, 80 and 443 over TCP and 443 over UDP, each one port, and nothing else."
  }

  assert {
    condition     = alltrue([for rule in aws_lightsail_instance_public_ports.website.port_info : toset(rule.cidrs) == toset(["0.0.0.0/0"])])
    error_message = "To everybody: the deployment comes from GitHub, whose addresses change."
  }
}

run "the_machine_is_deleted_on_the_day_and_the_address_after_it" {
  command = plan

  assert {
    condition     = aws_scheduler_schedule.delete_machine.schedule_expression == "at(${var.deletion_date}T12:00:00)" && aws_scheduler_schedule.delete_machine.schedule_expression_timezone == "UTC"
    error_message = "The scheduler deletes the machine at 12:00 UTC on the day given."
  }

  assert {
    condition     = one(aws_scheduler_schedule.delete_machine.target).arn == "arn:aws:scheduler:::aws-sdk:lightsail:deleteInstance" && jsondecode(one(aws_scheduler_schedule.delete_machine.target).input).InstanceName == "quaerentor-production-server" && jsondecode(one(aws_scheduler_schedule.delete_machine.target).input).ForceDeleteAddOns
    error_message = "It calls Lightsail's own API for the one machine."
  }

  assert {
    condition     = aws_scheduler_schedule.release_address.schedule_expression == "at(${formatdate("YYYY-MM-DD'T'hh:mm:ss", timeadd("${var.deletion_date}T12:00:00Z", "10m"))})" && one(aws_scheduler_schedule.release_address.target).arn == "arn:aws:scheduler:::aws-sdk:lightsail:releaseStaticIp"
    error_message = "The address is released ten minutes later: one that stands alone is charged."
  }

  assert {
    condition     = length(aws_scheduler_schedule.reminder) == 1 && strcontains(aws_scheduler_schedule.reminder[0].schedule_expression, "T12:00:00") && aws_sns_topic_subscription.reminder.protocol == "email" && aws_sns_topic_subscription.reminder.endpoint == "owner@example.com"
    error_message = "A month before, an email goes to the owner."
  }
}

run "the_role_may_do_these_things_and_no_others" {
  command = plan

  assert {
    condition = (
      toset([for statement in jsondecode(aws_iam_role_policy.scheduler.policy).Statement : statement.Action]) ==
      toset(["lightsail:DeleteInstance", "lightsail:ReleaseStaticIp", "sns:Publish"]) &&
      alltrue([for statement in jsondecode(aws_iam_role_policy.scheduler.policy).Statement : statement.Resource != "*"])
    )
    error_message = "The role deletes one machine, releases one address and sends to one topic; no action has a wildcard for a resource."
  }

  assert {
    condition     = jsondecode(aws_iam_role.scheduler.assume_role_policy).Statement[0].Principal.Service == "scheduler.amazonaws.com" && jsondecode(aws_iam_role.scheduler.assume_role_policy).Statement[0].Condition.StringEquals["aws:SourceAccount"] == "123456789012"
    error_message = "Only the scheduler of this account takes the role."
  }
}

run "the_budget_counts_the_use_before_the_credit" {
  command = plan

  assert {
    condition     = aws_budgets_budget.credit.limit_amount == "120" && aws_budgets_budget.credit.limit_unit == "USD" && aws_budgets_budget.credit.time_period_end == "2027-09-18_00:00"
    error_message = "The credit's 120 USD, until the day that it ends."
  }

  assert {
    condition     = one(aws_budgets_budget.credit.cost_types).include_credit == false
    error_message = "Credits are not taken off what is counted."
  }

  assert {
    condition     = toset([for rule in aws_budgets_budget.credit.notification : rule.threshold]) == toset([50, 75, 90]) && alltrue([for rule in aws_budgets_budget.credit.notification : rule.notification_type == "ACTUAL" && rule.subscriber_email_addresses == toset(["owner@example.com"])])
    error_message = "It rings by email at 50, 75 and 90%."
  }
}

run "tells_the_cost_up_to_the_day" {
  command = plan

  assert {
    condition     = output.deletion.cost_until_usd >= 46 && output.deletion.cost_until_usd <= 50 && output.deletion.credit_usd == 120 && output.deletion.bundle_usd_month == 24
    error_message = "Sixty days at 24 USD a month are about 48."
  }
}

run "refuses_a_day_that_the_credit_does_not_pay_for" {
  command = plan

  variables {
    deletion_date = "2027-09-10"
  }

  expect_failures = [aws_scheduler_schedule.delete_machine]
}

run "refuses_a_day_after_the_credit_ends" {
  command = plan

  variables {
    deletion_date = "2027-09-12"
  }

  expect_failures = [var.deletion_date]
}

run "refuses_a_day_in_the_past" {
  command = plan

  variables {
    deletion_date = "2026-12-01"
  }

  expect_failures = [var.deletion_date]
}

run "refuses_a_text_that_is_not_a_day" {
  command = plan

  variables {
    deletion_date = "soon"
  }

  expect_failures = [var.deletion_date]
}

run "refuses_no_day_at_all" {
  command = plan

  variables {
    deletion_date = ""
  }

  expect_failures = [var.deletion_date]
}

run "refuses_a_private_key" {
  command = plan

  variables {
    ssh_public_key = "-----BEGIN OPENSSH PRIVATE KEY-----"
  }

  expect_failures = [var.ssh_public_key]
}

run "refuses_a_text_that_is_not_an_email" {
  command = plan

  variables {
    alert_email = "owner"
  }

  expect_failures = [var.alert_email]
}
