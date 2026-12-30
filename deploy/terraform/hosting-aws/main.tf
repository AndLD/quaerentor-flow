locals {
  name = "quaerentor-${var.environment}"

  # Every port that is open, and to whom. SSH is open everywhere because the deployment comes from GitHub, whose addresses change; it takes a
  # key only. The database is outside AWS, and Redis answers only inside its VM. A rule that this list does not name does not exist
  tcp_ports = [22, 80, 443]
  udp_ports = [443] # HTTP/3

  monthly_budget_usd = 45
}

# Canonical's own image, by its name; a newer one never replaces the machine (ignore_changes below)
data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"]

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-arm64-server-*"]
  }

  filter {
    name   = "architecture"
    values = ["arm64"]
  }
}

resource "aws_vpc" "service" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true

  tags = { Name = local.name }
}

resource "aws_internet_gateway" "service" {
  vpc_id = aws_vpc.service.id

  tags = { Name = local.name }
}

resource "aws_subnet" "service" {
  vpc_id                  = aws_vpc.service.id
  cidr_block              = "10.0.0.0/24"
  availability_zone       = "${var.region}${var.zone_letter}"
  map_public_ip_on_launch = false # the elastic address below is its only one

  tags = { Name = local.name }
}

resource "aws_route_table" "service" {
  vpc_id = aws_vpc.service.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.service.id
  }

  tags = { Name = local.name }
}

resource "aws_route_table_association" "service" {
  subnet_id      = aws_subnet.service.id
  route_table_id = aws_route_table.service.id
}

resource "aws_security_group" "service" {
  name        = local.name
  description = "SSH, HTTP and HTTPS of the service, and nothing else"
  vpc_id      = aws_vpc.service.id

  tags = { Name = local.name }
}

resource "aws_vpc_security_group_ingress_rule" "tcp" {
  for_each = toset([for port in local.tcp_ports : tostring(port)])

  security_group_id = aws_security_group.service.id
  ip_protocol       = "tcp"
  from_port         = tonumber(each.key)
  to_port           = tonumber(each.key)
  cidr_ipv4         = "0.0.0.0/0"
}

resource "aws_vpc_security_group_ingress_rule" "udp" {
  for_each = toset([for port in local.udp_ports : tostring(port)])

  security_group_id = aws_security_group.service.id
  ip_protocol       = "udp"
  from_port         = tonumber(each.key)
  to_port           = tonumber(each.key)
  cidr_ipv4         = "0.0.0.0/0"
}

# Terraform removes the group's own rule of egress: the server reaches the database, the registry, Let's Encrypt and the bucket of the backups
resource "aws_vpc_security_group_egress_rule" "all" {
  security_group_id = aws_security_group.service.id
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"
}

resource "aws_key_pair" "service" {
  key_name   = local.name
  public_key = var.ssh_public_key
}

resource "aws_instance" "host" {
  ami                         = data.aws_ami.ubuntu.id
  instance_type               = var.instance_type
  subnet_id                   = aws_subnet.service.id
  vpc_security_group_ids      = [aws_security_group.service.id]
  key_name                    = aws_key_pair.service.key_name
  associate_public_ip_address = false

  # A removal has to be asked twice, here and in the plan: the server holds the queue, the certificates and the releases
  disable_api_termination = true

  # No role: the server calls no AWS API (the buckets are Oracle's, with their own keys), so a request that the service is tricked into making has
  # no identity to take. And the metadata answers only a request with a session token, which one hop reaches: the containers' network is a hop more
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }

  # "standard": when the credits of the burst are spent the processor is held to its baseline, and nothing is charged for more
  # ("unlimited", the default of this family, is billed)
  credit_specification {
    cpu_credits = "standard"
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = 40
    encrypted             = true
    delete_on_termination = true
  }

  # Once, at the first start, and without the network: a swap file as a safety net. Ubuntu's image on AWS opens no port of its own: the group above
  # is the only firewall, and the deployment brings the rest
  user_data = join("\n", ["#cloud-config", yamlencode({
    swap = { filename = "/swapfile", size = 2147483648, maxsize = 2147483648 }
  })])

  tags = { Name = local.name }

  lifecycle {
    # A newer image, another key or another first start would replace the machine with everything on it
    ignore_changes = [ami, user_data, key_name]
  }
}

# The website's address: it outlives the machine behind it, so the domain's records stay
resource "aws_eip" "website" {
  domain = "vpc"

  tags = { Name = local.name }

  depends_on = [aws_internet_gateway.service]
}

resource "aws_eip_association" "website" {
  instance_id   = aws_instance.host.id
  allocation_id = aws_eip.website.id
}

# An alarm only: it stops nothing. The email is asked to confirm it once, by a link
resource "aws_budgets_budget" "account" {
  name         = local.name
  budget_type  = "COST"
  limit_amount = tostring(local.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.alert_email]
  }
}
