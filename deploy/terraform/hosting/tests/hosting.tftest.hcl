# Checked without an account: the provider is a mock, and an apply here makes nothing anywhere

mock_provider "oci" {
  mock_data "oci_identity_availability_domains" {
    defaults = { availability_domains = [{ id = "mock", name = "mock:EU-MILAN-1-AD-1", compartment_id = "mock" }] }
  }
  # OpenTofu wants every field of a mocked object, where Terraform fills in the rest
  mock_data "oci_core_private_ips" {
    defaults = { private_ips = [{ id = "ocid1.privateip.mock", availability_domain = "", cidr_prefix_length = 32, compartment_id = "", defined_tags = {}, display_name = "", freeform_tags = {}, hostname_label = "", ip_address = "", ip_state = "", ipv4subnet_cidr_at_creation = "", is_primary = false, is_reserved = false, lifetime = "", route_table_id = "", subnet_id = "", time_created = "", vlan_id = "", vnic_id = "" }] }
  }
  mock_data "oci_objectstorage_namespace" {
    defaults = { namespace = "mockspace" }
  }
  mock_data "oci_core_images" {
    defaults = { images = [{ id = "ocid1.image.mock", agent_features = [], base_image_id = "", billable_size_in_gbs = "", compartment_id = "", create_image_allowed = false, defined_tags = {}, display_name = "", freeform_tags = {}, image_source_details = [], instance_id = "", launch_mode = "", launch_options = [], listing_type = "", operating_system = "", operating_system_version = "", size_in_mbs = "", state = "", time_created = "" }] }
  }
}

variables {
  environment        = "production"
  tenancy_ocid       = "ocid1.tenancy.oc1..mock"
  ssh_public_key     = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMOCK owner"
  alert_email        = "owner@example.com"
  files_user_email   = "owner+files@example.com"
  backups_user_email = "owner+backups@example.com"
}

run "one_free_ampere_vm" {
  command = apply

  assert {
    condition     = keys(oci_core_instance.host) == ["service"] && oci_core_instance.host["service"].shape == "VM.Standard.A1.Flex"
    error_message = "One Ampere VM holds the whole service."
  }

  assert {
    condition     = one(oci_core_instance.host["service"].shape_config).ocpus == 1 && one(oci_core_instance.host["service"].shape_config).memory_in_gbs == 6
    error_message = "Half of the free Ampere allowance: the other half is the other environment's."
  }

  assert {
    condition     = one(oci_core_instance.host["service"].source_details).boot_volume_size_in_gbs == "50" && !oci_core_instance.host["service"].preserve_boot_volume
    error_message = "The disks stay within the free 200 GB, and a removed VM leaves none behind."
  }

  assert {
    condition     = one(oci_core_instance.host["service"].instance_options).are_legacy_imds_endpoints_disabled
    error_message = "The metadata answers only a request with its header."
  }

  assert {
    condition     = one(oci_core_instance.host["service"].create_vnic_details).assign_public_ip == "false" && oci_core_public_ip.edge.lifetime == "RESERVED" && oci_core_public_ip.edge.private_ip_id == "ocid1.privateip.mock"
    error_message = "The website has the reserved address, which outlives the VM."
  }
}

# The state of the run above stays, so this is the owner's next plan, when Ubuntu has a newer image and the file another key
run "a_later_plan_keeps_the_vm" {
  command = plan

  variables {
    ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOTHER owner"
  }

  override_data {
    target = data.oci_core_images.ubuntu
    values = { images = [{ id = "ocid1.image.newer", agent_features = [], base_image_id = "", billable_size_in_gbs = "", compartment_id = "", create_image_allowed = false, defined_tags = {}, display_name = "", freeform_tags = {}, image_source_details = [], instance_id = "", launch_mode = "", launch_options = [], listing_type = "", operating_system = "", operating_system_version = "", size_in_mbs = "", state = "", time_created = "" }] }
  }

  assert {
    condition     = data.oci_core_images.ubuntu["VM.Standard.A1.Flex"].images[0].id == "ocid1.image.newer"
    error_message = "This plan has to see another image, or it proves nothing."
  }

  assert {
    condition     = one(oci_core_instance.host["service"].source_details).source_id == "ocid1.image.mock" && strcontains(oci_core_instance.host["service"].metadata.ssh_authorized_keys, "IMOCK")
    error_message = "A newer image or another key must not replace the VM."
  }
}

run "opens_only_ssh_and_the_website" {
  command = apply

  assert {
    condition     = keys(oci_core_security_list.subnet) == ["edge"] && keys(oci_core_subnet.subnet) == ["edge"]
    error_message = "One subnet, with one list of open ports."
  }

  assert {
    condition = toset([
      for rule in oci_core_security_list.subnet["edge"].ingress_security_rules :
      join(" ", [rule.protocol, rule.source, jsonencode([for ports in concat(tolist(rule.tcp_options), tolist(rule.udp_options)) : [ports.min, ports.max]])])
      ]) == toset([
      "6 0.0.0.0/0 [[22,22]]",
      "6 0.0.0.0/0 [[80,80]]",
      "6 0.0.0.0/0 [[443,443]]",
      "17 0.0.0.0/0 [[443,443]]",
      "1 0.0.0.0/0 []",
    ])
    error_message = "22, 80 and 443 are open, 443 over UDP too, and no other port."
  }

  assert {
    condition     = alltrue([for rule in oci_core_security_list.subnet["edge"].ingress_security_rules : coalesce(rule.stateless, false) == (rule.protocol != "1")])
    error_message = "Oracle remembers no visitor's connection: its table is small, and a full one closes the website (I-72)."
  }

  assert {
    condition = toset([
      for rule in oci_core_security_list.subnet["edge"].egress_security_rules :
      join(" ", [rule.protocol, rule.destination, jsonencode([for ports in concat(tolist(rule.tcp_options), tolist(rule.udp_options)) : [for source in ports.source_port_range : [source.min, source.max]]])])
      if rule.stateless == true
      ]) == toset([
      "6 0.0.0.0/0 [[[22,22]]]",
      "6 0.0.0.0/0 [[[80,80]]]",
      "6 0.0.0.0/0 [[[443,443]]]",
      "17 0.0.0.0/0 [[[443,443]]]",
    ])
    error_message = "Each open port's answers have a rule of their own, or nobody gets one."
  }

  assert {
    condition     = [for rule in oci_core_security_list.subnet["edge"].egress_security_rules : "${rule.protocol} ${rule.destination}" if rule.stateless != true] == ["all 0.0.0.0/0"]
    error_message = "What the VM starts itself is remembered, or its answers would not come in."
  }

  assert {
    condition     = one([for rule in oci_core_security_list.subnet["edge"].ingress_security_rules : rule if rule.protocol == "1"]).icmp_options == tolist([{ type = 3, code = 4 }])
    error_message = "Of ICMP only the word that a packet is too large comes in."
  }

  assert {
    condition     = oci_core_subnet.subnet["edge"].security_list_ids == toset([oci_core_security_list.subnet["edge"].id])
    error_message = "The subnet has this list, and not the network's default one."
  }

  assert {
    condition     = one(oci_core_route_table.service.route_rules).destination == "0.0.0.0/0" && one(oci_core_route_table.service.route_rules).network_entity_id == oci_core_internet_gateway.service.id && oci_core_subnet.subnet["edge"].route_table_id == oci_core_route_table.service.id
    error_message = "The subnet has its way to the world."
  }
}

run "the_first_start_opens_the_same_ports_and_adds_a_swap_file" {
  command = apply

  assert {
    condition = yamldecode(base64decode(oci_core_instance.host["service"].metadata.user_data)) == {
      swap = { filename = "/swapfile", size = 2147483648, maxsize = 2147483648 }
      runcmd = [
        ["iptables", "-I", "INPUT", "1", "-p", "tcp", "-s", "0.0.0.0/0", "--dport", "80", "-j", "ACCEPT"],
        ["iptables", "-I", "INPUT", "1", "-p", "tcp", "-s", "0.0.0.0/0", "--dport", "443", "-j", "ACCEPT"],
        ["iptables", "-I", "INPUT", "1", "-p", "udp", "-s", "0.0.0.0/0", "--dport", "443", "-j", "ACCEPT"],
        ["netfilter-persistent", "save"],
      ]
    }
    error_message = "The firewall of the VM opens what the network opens, and nothing else runs at the first start."
  }

  assert {
    condition     = startswith(base64decode(oci_core_instance.host["service"].metadata.user_data), "#cloud-config\n")
    error_message = "cloud-init reads the file only with its first line."
  }

  assert {
    condition     = toset(keys(oci_core_instance.host["service"].metadata)) == toset(["ssh_authorized_keys", "user_data"])
    error_message = "The metadata holds the public key and the first start, and no secret."
  }
}

run "the_fallback_is_two_micro_vms" {
  command = apply

  variables {
    capacity = "micro"
  }

  assert {
    condition     = { for name, host in oci_core_instance.host : name => host.shape } == { web = "VM.Standard.E2.1.Micro", backend = "VM.Standard.E2.1.Micro" }
    error_message = "The fallback of record 0006 is the two free micro VMs."
  }

  assert {
    condition     = alltrue([for host in oci_core_instance.host : length(host.shape_config) == 0])
    error_message = "A micro VM has one size."
  }

  assert {
    condition = toset([
      for rule in oci_core_security_list.subnet["backend"].ingress_security_rules :
      join(" ", [rule.protocol, rule.source, jsonencode([for ports in concat(tolist(rule.tcp_options), tolist(rule.udp_options)) : [ports.min, ports.max]])])
      ]) == toset([
      "6 0.0.0.0/0 [[22,22]]",
      "6 10.0.0.0/24 [[3001,3001]]",
      "1 0.0.0.0/0 []",
    ])
    error_message = "The backend answers the world on SSH only, and the API only to the VM of the website; Redis to no one."
  }

  assert {
    condition     = strcontains(base64decode(oci_core_instance.host["backend"].metadata.user_data), "\"10.0.0.0/24\"") && !strcontains(base64decode(oci_core_instance.host["backend"].metadata.user_data), "\"443\"")
    error_message = "The backend's own firewall opens the API to the VM of the website only."
  }

  assert {
    condition     = one(oci_core_instance.host["web"].create_vnic_details).assign_public_ip == "false" && one(oci_core_instance.host["backend"].create_vnic_details).assign_public_ip == "true"
    error_message = "The website has the reserved address; the backend has one of its own to reach the world."
  }

  assert {
    condition     = data.oci_core_private_ips.edge.ip_address == oci_core_instance.host["web"].private_ip && data.oci_core_private_ips.edge.subnet_id == oci_core_subnet.subnet["edge"].id
    error_message = "The reserved address leads to the VM of the website."
  }
}

run "the_step_to_ampere_keeps_the_micro_vms" {
  command = apply

  variables {
    capacity = "both"
  }

  assert {
    condition     = keys(oci_core_instance.host) == ["backend", "service", "web"] && keys(oci_core_subnet.subnet) == ["backend", "edge"]
    error_message = "Nothing is removed before the Ampere VM is there."
  }

  assert {
    condition     = data.oci_core_private_ips.edge.ip_address == oci_core_instance.host["service"].private_ip && one(oci_core_instance.host["service"].create_vnic_details).assign_public_ip == "false"
    error_message = "The address goes to the Ampere VM."
  }
}

run "the_files_are_private_to_one_user" {
  command = apply

  assert {
    condition     = oci_objectstorage_bucket.files.access_type == "NoPublicAccess" && oci_objectstorage_bucket.files.name == "quaerentor-production-files"
    error_message = "Nobody reads the bucket without a key."
  }

  assert {
    condition     = oci_identity_policy.files.statements == tolist(["Allow group quaerentor-production-files to manage objects in tenancy where target.bucket.name = 'quaerentor-production-files'"])
    error_message = "The API's user has the objects of one bucket, and nothing else."
  }

  assert {
    condition     = oci_identity_user_group_membership.files.user_id == oci_identity_user.files.id && oci_identity_user_group_membership.files.group_id == oci_identity_group.files.id
    error_message = "The API's user is in the group of the policy, and in no other."
  }

  assert {
    condition = (
      oci_identity_user_capabilities_management.files.can_use_customer_secret_keys &&
      !oci_identity_user_capabilities_management.files.can_use_api_keys &&
      !oci_identity_user_capabilities_management.files.can_use_auth_tokens &&
      !oci_identity_user_capabilities_management.files.can_use_console_password &&
      !oci_identity_user_capabilities_management.files.can_use_smtp_credentials
    )
    error_message = "The API's user has no way in but the key of the bucket."
  }

  assert {
    condition     = output.FILES_ENDPOINT == "https://mockspace.compat.objectstorage.eu-milan-1.oraclecloud.com" && output.FILES_REGION == "eu-milan-1" && output.FILES_BUCKET == "quaerentor-production-files"
    error_message = "The outputs are the values that the API reads."
  }
}

run "the_backups_are_kept_thirty_days_and_not_read_by_the_server" {
  command = apply

  assert {
    condition     = oci_objectstorage_bucket.backups.access_type == "NoPublicAccess" && oci_objectstorage_bucket.backups.name == "quaerentor-production-backups" && oci_objectstorage_bucket.backups.versioning == "Disabled"
    error_message = "The bucket of the backups is private and has no versions."
  }

  assert {
    condition = (
      length(oci_objectstorage_object_lifecycle_policy.backups.rules) == 2 &&
      length([for r in oci_objectstorage_object_lifecycle_policy.backups.rules : r if r.action == "DELETE" && r.target == "objects" && tostring(r.time_amount) == "30" && r.time_unit == "DAYS" && r.is_enabled]) == 1 &&
      length([for r in oci_objectstorage_object_lifecycle_policy.backups.rules : r if r.action == "ABORT" && r.target == "multipart-uploads" && tostring(r.time_amount) == "7" && r.time_unit == "DAYS" && r.is_enabled]) == 1
    )
    error_message = "A backup goes after 30 days, and an upload that did not finish after 7."
  }

  assert {
    condition     = oci_identity_policy.backups.statements == tolist(["Allow group quaerentor-production-backups to {OBJECT_CREATE, OBJECT_INSPECT} in tenancy where target.bucket.name = 'quaerentor-production-backups'"])
    error_message = "The server's user creates and inspects the objects of one bucket: it reads none and deletes none."
  }

  assert {
    condition     = oci_identity_policy.backups_lifecycle.statements == tolist(["Allow service objectstorage-eu-milan-1 to manage object-family in tenancy where target.bucket.name = 'quaerentor-production-backups'"])
    error_message = "Object Storage deletes the old backups in their bucket, and in no other."
  }

  assert {
    condition     = oci_identity_user_group_membership.backups.user_id == oci_identity_user.backups.id && oci_identity_user_group_membership.backups.group_id == oci_identity_group.backups.id && oci_identity_user.backups.name == "quaerentor-production-backups" && oci_identity_user.backups.name != oci_identity_user.files.name
    error_message = "The server's user is in the group of its policy, and is not the API's user."
  }

  assert {
    condition = (
      oci_identity_user_capabilities_management.backups.can_use_customer_secret_keys &&
      !oci_identity_user_capabilities_management.backups.can_use_api_keys &&
      !oci_identity_user_capabilities_management.backups.can_use_auth_tokens &&
      !oci_identity_user_capabilities_management.backups.can_use_console_password &&
      !oci_identity_user_capabilities_management.backups.can_use_smtp_credentials
    )
    error_message = "The server's user has no way in but the key of the bucket."
  }

  assert {
    condition     = output.BACKUP_ENDPOINT == "https://mockspace.compat.objectstorage.eu-milan-1.oraclecloud.com" && output.BACKUP_REGION == "eu-milan-1" && output.BACKUP_BUCKET == "quaerentor-production-backups"
    error_message = "The outputs are the values that the backup reads."
  }
}

run "a_compartment_holds_the_policy_too" {
  command = apply

  variables {
    compartment_ocid = "ocid1.compartment.oc1..mock"
  }

  assert {
    condition     = strcontains(oci_identity_policy.files.statements[0], "in compartment id ocid1.compartment.oc1..mock where") && oci_identity_policy.files.compartment_id == "ocid1.compartment.oc1..mock"
    error_message = "With a compartment the policy reaches no further than it."
  }

  assert {
    condition     = strcontains(oci_identity_policy.backups.statements[0], "in compartment id ocid1.compartment.oc1..mock where") && strcontains(oci_identity_policy.backups_lifecycle.statements[0], "in compartment id ocid1.compartment.oc1..mock where")
    error_message = "With a compartment the backups' policies reach no further than it."
  }
}

run "the_owner_hears_of_the_first_cost" {
  command = apply

  assert {
    condition     = oci_budget_budget.account.amount == 1 && oci_budget_budget.account.targets == tolist([var.tenancy_ocid]) && oci_budget_alert_rule.spent.threshold == 100 && oci_budget_alert_rule.spent.threshold_type == "PERCENTAGE"
    error_message = "The alarm covers the whole account and rings at 1."
  }

  assert {
    condition     = oci_budget_alert_rule.spent.recipients == "owner@example.com" && oci_budget_alert_rule.spent.type == "ACTUAL"
    error_message = "The owner hears it, when it is spent."
  }
}

run "refuses_another_shape" {
  command = plan

  variables {
    capacity = "VM.Standard.E4.Flex"
  }

  expect_failures = [var.capacity]
}

run "refuses_more_than_is_free" {
  command = plan

  variables {
    ocpus     = 3
    memory_gb = 18
  }

  expect_failures = [var.ocpus, var.memory_gb]
}

run "refuses_a_private_key" {
  command = plan

  variables {
    ssh_public_key = "-----BEGIN OPENSSH PRIVATE KEY-----"
  }

  expect_failures = [var.ssh_public_key]
}
