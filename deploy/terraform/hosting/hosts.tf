locals {
  # Always Free shapes only, and no variable can name another. An Ampere VM and a micro one are different machines, so each has a key of its own:
  # one is made and the other removed, never changed into it
  ampere = { service = { shape = "VM.Standard.A1.Flex", subnet = "edge" } }
  micro = {
    web     = { shape = "VM.Standard.E2.1.Micro", subnet = "edge" }
    backend = { shape = "VM.Standard.E2.1.Micro", subnet = "backend" }
  }
  hosts = merge(var.capacity != "micro" ? local.ampere : {}, var.capacity != "ampere" ? local.micro : {})

  # The website's address moves only once the Ampere VM is made
  edge_host = var.capacity == "micro" ? "web" : "service"

  # 200 GB of disks are free in all, and the micro VM of 0.1.0 has 47 of them
  disk_gb = 50

  protocol_names = { (local.tcp) = "tcp", (local.udp) = "udp" }
}

data "oci_identity_availability_domains" "all" {
  compartment_id = var.tenancy_ocid
}

data "oci_core_images" "ubuntu" {
  for_each = toset([for host in local.hosts : host.shape])

  compartment_id           = var.tenancy_ocid
  operating_system         = "Canonical Ubuntu"
  operating_system_version = "24.04"
  shape                    = each.key
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

resource "oci_core_instance" "host" {
  for_each = local.hosts

  compartment_id       = local.compartment
  availability_domain  = data.oci_identity_availability_domains.all.availability_domains[0].name
  display_name         = "${local.name}-${each.key}"
  shape                = each.value.shape
  preserve_boot_volume = false

  dynamic "shape_config" {
    for_each = each.value.shape == "VM.Standard.A1.Flex" ? [true] : []

    content {
      ocpus         = var.ocpus
      memory_in_gbs = var.memory_gb
    }
  }

  source_details {
    source_type             = "image"
    source_id               = data.oci_core_images.ubuntu[each.value.shape].images[0].id
    boot_volume_size_in_gbs = local.disk_gb
  }

  create_vnic_details {
    subnet_id = oci_core_subnet.subnet[each.value.subnet].id
    # A VM that can be the website's takes the reserved address below; the backend's is only its way out, and SSH's way in
    assign_public_ip = each.value.subnet == "backend"
  }

  # A request that the service is tricked into making cannot read the VM's own metadata without its header
  instance_options {
    are_legacy_imds_endpoints_disabled = true
  }

  metadata = {
    ssh_authorized_keys = var.ssh_public_key

    # Once, at the first start, and without the network: a swap file as a safety net, and Ubuntu's own firewall, which Oracle's image closes to
    # all but SSH, opened to the ports of the subnet. The deployment brings the rest
    user_data = base64encode(join("\n", ["#cloud-config", yamlencode({
      swap = { filename = "/swapfile", size = 2147483648, maxsize = 2147483648 }
      runcmd = concat(
        [for rule in local.subnets[each.value.subnet].open : [
          "iptables", "-I", "INPUT", "1", "-p", local.protocol_names[rule.protocol], "-s", rule.source, "--dport", tostring(rule.port), "-j", "ACCEPT"
        ]],
        [["netfilter-persistent", "save"]]
      )
    })]))
  }

  lifecycle {
    # A newer image, another key or another first start would replace the VM with everything on it
    ignore_changes = [source_details[0].source_id, metadata]
  }
}

data "oci_core_private_ips" "edge" {
  subnet_id  = oci_core_subnet.subnet["edge"].id
  ip_address = oci_core_instance.host[local.edge_host].private_ip
}

# The address of the website: it outlives the VM behind it, so the domain's records stay
resource "oci_core_public_ip" "edge" {
  compartment_id = local.compartment
  display_name   = local.name
  lifetime       = "RESERVED"
  private_ip_id  = data.oci_core_private_ips.edge.private_ips[0].id
}
