locals {
  # Every machine that can be made; no variable can name another shape or enlarge the paid one. Each has a key of its own: one is made and
  # another removed, never changed into it
  machines = {
    service = { shape = "VM.Standard.A1.Flex", subnet = "edge", size = { ocpus = var.ocpus, memory_gb = var.memory_gb } }
    e5      = { shape = "VM.Standard.E5.Flex", subnet = "edge", size = { ocpus = 1, memory_gb = 6 } } # paid, about 31 USD a month
    web     = { shape = "VM.Standard.E2.1.Micro", subnet = "edge", size = null }
    backend = { shape = "VM.Standard.E2.1.Micro", subnet = "backend", size = null }
  }

  # The machines of each capacity, and the one that has the website's address
  layouts = {
    ampere          = { hosts = ["service"], edge = "service" }
    e5              = { hosts = ["e5"], edge = "e5" }
    "e5-and-ampere" = { hosts = ["e5", "service"], edge = "e5" }
    "ampere-and-e5" = { hosts = ["e5", "service"], edge = "service" }
    "e5-again"      = { hosts = ["e5", "service"], edge = "e5" }
    micro           = { hosts = ["web", "backend"], edge = "web" }
    both            = { hosts = ["web", "backend", "service"], edge = "service" }
  }
  layout = local.layouts[var.capacity]
  hosts  = { for name in local.layout.hosts : name => local.machines[name] }

  # The availability domain of each machine; only the Ampere VM may ask for another (Oracle's capacity is by domain)
  domain_number = { for name, machine in local.machines : name => name == "service" ? coalesce(var.ampere_availability_domain_number, var.availability_domain_number) : var.availability_domain_number }

  # What Oracle has now, whatever the state says: a machine that is stopped is still lost when it is removed
  present = [for instance in data.oci_core_instances.now.instances : instance.display_name if !contains(["TERMINATED", "TERMINATING"], instance.state)]
  running = [for instance in data.oci_core_instances.now.instances : instance.display_name if instance.state == "RUNNING"]
  leaving = [for name in keys(local.machines) : name if contains(local.present, "${local.name}-${name}") && !contains(local.layout.hosts, name)]
  staying = alltrue([for name in local.layout.hosts : contains(local.running, "${local.name}-${name}")])

  # 200 GB of disks are free in all, and the micro VM of 0.1.0 has 47 of them
  disk_gb = 50

  protocol_names = { (local.tcp) = "tcp", (local.udp) = "udp" }
}

data "oci_identity_availability_domains" "all" {
  compartment_id = var.tenancy_ocid
}

data "oci_core_instances" "now" {
  compartment_id = local.compartment
}

data "oci_core_public_ips" "now" {
  compartment_id = local.compartment
  scope          = "REGION"
  lifetime       = "RESERVED"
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
  availability_domain  = data.oci_identity_availability_domains.all.availability_domains[local.domain_number[each.key] - 1].name
  display_name         = "${local.name}-${each.key}"
  shape                = each.value.shape
  preserve_boot_volume = false

  dynamic "shape_config" {
    for_each = each.value.size == null ? [] : [each.value.size]

    content {
      ocpus         = shape_config.value.ocpus
      memory_in_gbs = shape_config.value.memory_gb
    }
  }

  source_details {
    source_type             = "image"
    source_id               = data.oci_core_images.ubuntu[each.value.shape].images[0].id
    boot_volume_size_in_gbs = local.disk_gb
  }

  create_vnic_details {
    subnet_id = oci_core_subnet.subnet[each.value.subnet].id
    # A VM that can be the website's takes the reserved address below; the backend's is only its way out, and SSH's way in. This never changes
    # for a VM that exists: switched off, the provider deletes whatever address the VM has, the reserved one too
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
    # A VM stays in the domain it was made in: the number of the domain matters for the one that is not made yet
    ignore_changes = [source_details[0].source_id, metadata, availability_domain]

    precondition {
      condition     = local.domain_number[each.key] <= length(data.oci_identity_availability_domains.all.availability_domains)
      error_message = "This region has ${length(data.oci_identity_availability_domains.all.availability_domains)} availability domain(s), and ${each.key} asks for number ${local.domain_number[each.key]}."
    }

    # Oracle may have no room for the new VM, and Terraform would remove the old one all the same
    precondition {
      condition     = length(local.leaving) == 0 || local.staying
      error_message = "This would remove a server before those that take its place run: ${join(", ", local.leaving)}. Go one capacity at a time (docs/operations/hosting.md, section 4)."
    }
  }
}

# By way of this map, and not from the machines directly: Terraform puts off a lookup that names a resource of which any part is about to change,
# and adding one VM would then show the reserved address of the other as changed
locals {
  private_ips = { for name, host in oci_core_instance.host : name => host.private_ip }

  # Where the website's address is now
  holders = [for address in data.oci_core_public_ips.now.public_ips : address.private_ip_id if address.display_name == local.name]
}

data "oci_core_private_ips" "edge" {
  subnet_id  = oci_core_subnet.subnet["edge"].id
  ip_address = local.private_ips[local.layout.edge]
}

# The address of the website: it outlives the VM behind it, so the domain's records stay
resource "oci_core_public_ip" "edge" {
  compartment_id = local.compartment
  display_name   = local.name
  lifetime       = "RESERVED"
  private_ip_id  = data.oci_core_private_ips.edge.private_ips[0].id

  # A VM has room for one address: the temporary one goes before this one comes
  depends_on = [oci_core_public_ip.temporary]

  lifecycle {
    # A new VM has nothing on it: the one with the website goes only after the address has moved in a plan of its own. The way back from `both`
    # to the micro VMs is the exception, as it has no step between
    precondition {
      condition     = length(local.leaving) == 0 || var.capacity == "micro" || contains(local.holders, data.oci_core_private_ips.edge.private_ips[0].id)
      error_message = "This would remove a server while the website's address is not yet on ${local.layout.edge}: ${join(", ", local.leaving)}. Go one capacity at a time (docs/operations/hosting.md, section 4)."
    }
  }
}

data "oci_core_private_ips" "temporary" {
  count = var.capacity == "e5-and-ampere" ? 1 : 0

  subnet_id  = oci_core_subnet.subnet["edge"].id
  ip_address = local.private_ips["service"]
}

# The Ampere VM's way out, and SSH's way in, while the website is still on the E5: free, and gone with the next step
resource "oci_core_public_ip" "temporary" {
  count = var.capacity == "e5-and-ampere" ? 1 : 0

  compartment_id = local.compartment
  display_name   = "${local.name}-temporary"
  lifetime       = "EPHEMERAL"
  private_ip_id  = data.oci_core_private_ips.temporary[0].private_ips[0].id
}
