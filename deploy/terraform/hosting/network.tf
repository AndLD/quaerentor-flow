locals {
  name        = "quaerentor-${var.environment}"
  compartment = var.compartment_ocid == "" ? var.tenancy_ocid : var.compartment_ocid

  anywhere = "0.0.0.0/0"
  tcp      = "6"
  udp      = "17"
  icmp     = "1"

  edge_cidr    = "10.0.0.0/24"
  backend_cidr = "10.0.1.0/24"

  # Every port that is open, and to whom. SSH is open everywhere because the deployment comes from GitHub, whose addresses change; it takes a
  # key only. The database is outside Oracle, and Redis answers only inside its VM
  ssh = { protocol = local.tcp, port = 22, source = local.anywhere }
  website = [
    { protocol = local.tcp, port = 80, source = local.anywhere },
    { protocol = local.tcp, port = 443, source = local.anywhere },
    { protocol = local.udp, port = 443, source = local.anywhere },
  ]
  api = [{ protocol = local.tcp, port = 3001, source = local.edge_cidr }]

  # The fallback's second VM is reached by the first one only
  subnets = merge(
    { edge = { cidr = local.edge_cidr, open = local.website } },
    contains(local.layout.hosts, "backend") ? { backend = { cidr = local.backend_cidr, open = local.api } } : {}
  )
}

resource "oci_core_vcn" "service" {
  compartment_id = local.compartment
  display_name   = local.name
  cidr_blocks    = ["10.0.0.0/16"]
}

resource "oci_core_internet_gateway" "service" {
  compartment_id = local.compartment
  vcn_id         = oci_core_vcn.service.id
  display_name   = local.name
}

resource "oci_core_route_table" "service" {
  compartment_id = local.compartment
  vcn_id         = oci_core_vcn.service.id
  display_name   = local.name

  route_rules {
    destination       = local.anywhere
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_internet_gateway.service.id
  }
}

resource "oci_core_security_list" "subnet" {
  for_each = local.subnets

  compartment_id = local.compartment
  vcn_id         = oci_core_vcn.service.id
  display_name   = "${local.name}-${each.key}"

  # What the VM starts itself; Oracle remembers these connections, to let their answers in
  egress_security_rules {
    protocol    = "all"
    destination = local.anywhere
  }

  # The open ports are stateless: Oracle keeps a small table of the connections it remembers, and once the visitors fill it every new one is
  # dropped (I-72). So the answers need rules of their own, and the firewall of the VM is the one that follows the connections
  dynamic "egress_security_rules" {
    for_each = [for rule in concat([local.ssh], each.value.open) : rule if rule.protocol == local.tcp]

    content {
      protocol    = local.tcp
      destination = egress_security_rules.value.source
      stateless   = true

      tcp_options {
        source_port_range {
          min = egress_security_rules.value.port
          max = egress_security_rules.value.port
        }
      }
    }
  }

  dynamic "egress_security_rules" {
    for_each = [for rule in each.value.open : rule if rule.protocol == local.udp]

    content {
      protocol    = local.udp
      destination = egress_security_rules.value.source
      stateless   = true

      udp_options {
        source_port_range {
          min = egress_security_rules.value.port
          max = egress_security_rules.value.port
        }
      }
    }
  }

  dynamic "ingress_security_rules" {
    for_each = [for rule in concat([local.ssh], each.value.open) : rule if rule.protocol == local.tcp]

    content {
      protocol  = local.tcp
      source    = ingress_security_rules.value.source
      stateless = true

      tcp_options {
        min = ingress_security_rules.value.port
        max = ingress_security_rules.value.port
      }
    }
  }

  dynamic "ingress_security_rules" {
    for_each = [for rule in each.value.open : rule if rule.protocol == local.udp]

    content {
      protocol  = local.udp
      source    = ingress_security_rules.value.source
      stateless = true

      udp_options {
        min = ingress_security_rules.value.port
        max = ingress_security_rules.value.port
      }
    }
  }

  # Not a port: a router's word that a packet is too large for the way, without which some visitors' pages never finish
  ingress_security_rules {
    protocol = local.icmp
    source   = local.anywhere

    icmp_options {
      type = 3
      code = 4
    }
  }
}

resource "oci_core_subnet" "subnet" {
  for_each = local.subnets

  compartment_id    = local.compartment
  vcn_id            = oci_core_vcn.service.id
  display_name      = "${local.name}-${each.key}"
  cidr_block        = each.value.cidr
  route_table_id    = oci_core_route_table.service.id
  security_list_ids = [oci_core_security_list.subnet[each.key].id]
}
