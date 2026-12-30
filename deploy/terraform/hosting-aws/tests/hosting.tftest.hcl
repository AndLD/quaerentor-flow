# Checked without an account: the provider is a mock, and an apply here makes nothing anywhere

mock_provider "aws" {
  mock_data "aws_ami" {
    defaults = { id = "ami-0123456789abcdef0" }
  }
}

variables {
  ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMOCK owner"
  alert_email    = "owner@example.com"
}

run "one_small_arm_machine_in_frankfurt" {
  command = apply

  assert {
    condition     = aws_instance.host.instance_type == "t4g.medium" && aws_subnet.service.availability_zone == "eu-central-1a"
    error_message = "One t4g.medium in Frankfurt holds the whole service."
  }

  assert {
    condition     = aws_instance.host.ami == "ami-0123456789abcdef0" && one(aws_instance.host.root_block_device).volume_type == "gp3" && one(aws_instance.host.root_block_device).volume_size == 40 && one(aws_instance.host.root_block_device).encrypted
    error_message = "Canonical's Ubuntu, with an encrypted gp3 disk of 40 GB."
  }

  assert {
    condition     = one(aws_instance.host.credit_specification).cpu_credits == "standard"
    error_message = "Credits that run out hold the processor to its baseline; they never bill a surcharge."
  }

  assert {
    condition     = one(aws_instance.host.metadata_options).http_tokens == "required" && one(aws_instance.host.metadata_options).http_put_response_hop_limit == 1 && one(aws_instance.host.metadata_options).http_endpoint == "enabled"
    error_message = "The metadata answers only a request with a session token, one hop away."
  }

  assert {
    condition     = aws_instance.host.disable_api_termination && !aws_instance.host.associate_public_ip_address
    error_message = "The machine cannot be removed by one plan, and its only public address is the elastic one."
  }

  assert {
    condition     = strcontains(aws_instance.host.user_data, "/swapfile") && startswith(aws_instance.host.user_data, "#cloud-config")
    error_message = "The first start makes a swap file of 2 GB."
  }

  assert {
    condition     = aws_eip_association.website.instance_id == aws_instance.host.id && aws_eip_association.website.allocation_id == aws_eip.website.id && aws_eip.website.domain == "vpc"
    error_message = "The website has the elastic address, which is a resource of its own and outlives the machine."
  }

  assert {
    condition     = aws_key_pair.service.public_key == "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMOCK owner" && aws_instance.host.key_name == aws_key_pair.service.key_name
    error_message = "The owner's key is the way in."
  }
}

run "opens_only_ssh_and_the_website" {
  command = plan

  assert {
    condition     = keys(aws_vpc_security_group_ingress_rule.tcp) == ["22", "443", "80"] && keys(aws_vpc_security_group_ingress_rule.udp) == ["443"]
    error_message = "22, 80 and 443 over TCP and 443 over UDP, and nothing else."
  }

  assert {
    condition     = alltrue([for rule in values(aws_vpc_security_group_ingress_rule.tcp) : rule.cidr_ipv4 == "0.0.0.0/0" && rule.ip_protocol == "tcp" && rule.from_port == rule.to_port]) && alltrue([for rule in values(aws_vpc_security_group_ingress_rule.udp) : rule.cidr_ipv4 == "0.0.0.0/0" && rule.ip_protocol == "udp" && rule.from_port == rule.to_port])
    error_message = "Each rule is one port, to everybody: the deployment comes from GitHub, whose addresses change."
  }

  assert {
    condition     = aws_vpc_security_group_egress_rule.all.ip_protocol == "-1" && aws_vpc_security_group_egress_rule.all.cidr_ipv4 == "0.0.0.0/0"
    error_message = "The server reaches the outside."
  }
}

run "a_later_plan_keeps_the_machine" {
  command = plan

  # When Canonical has a newer image
  override_data {
    target = data.aws_ami.ubuntu
    values = { id = "ami-0fedcba9876543210" }
  }

  assert {
    condition     = aws_instance.host.ami == "ami-0123456789abcdef0"
    error_message = "A newer image does nothing to a machine that runs: it would replace it."
  }
}

run "the_budget_is_an_alarm_of_45_dollars" {
  command = plan

  assert {
    condition     = aws_budgets_budget.account.limit_amount == "45" && aws_budgets_budget.account.limit_unit == "USD" && aws_budgets_budget.account.time_unit == "MONTHLY"
    error_message = "45 USD a month."
  }

  assert {
    condition     = length(aws_budgets_budget.account.notification) == 1 && one(aws_budgets_budget.account.notification).notification_type == "ACTUAL" && one(aws_budgets_budget.account.notification).threshold == 100 && one(aws_budgets_budget.account.notification).subscriber_email_addresses == toset(["owner@example.com"])
    error_message = "It rings by email when 45 are spent."
  }
}

run "the_bigger_type_and_another_zone" {
  command = plan

  variables {
    instance_type = "t4g.large"
    zone_letter   = "b"
  }

  assert {
    condition     = aws_instance.host.instance_type == "t4g.large" && aws_subnet.service.availability_zone == "eu-central-1b"
    error_message = "The two types and the zone are the choices."
  }
}

run "refuses_another_type" {
  command = plan

  variables {
    instance_type = "m7i.2xlarge"
  }

  expect_failures = [var.instance_type]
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
