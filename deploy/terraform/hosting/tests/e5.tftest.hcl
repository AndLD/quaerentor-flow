# The paid machine and the way from it to Ampere, one plan at a time, checked without an account. Each run goes on from the state of the one before
# it, as the owner's plans do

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
  capacity           = "e5"
  environment        = "production"
  tenancy_ocid       = "ocid1.tenancy.oc1..mock"
  ssh_public_key     = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMOCK owner"
  alert_email        = "owner@example.com"
  files_user_email   = "owner+files@example.com"
  backups_user_email = "owner+backups@example.com"
}

run "one_paid_machine_of_a_fixed_size" {
  command = apply

  # What the Ampere VM may have does not enlarge the paid one
  variables {
    ocpus     = 2
    memory_gb = 12
  }

  override_data {
    target = data.oci_core_private_ips.edge
    values = { private_ips = [{ id = "ocid1.privateip.e5", availability_domain = "", cidr_prefix_length = 32, compartment_id = "", defined_tags = {}, display_name = "", freeform_tags = {}, hostname_label = "", ip_address = "", ip_state = "", ipv4subnet_cidr_at_creation = "", is_primary = false, is_reserved = false, lifetime = "", route_table_id = "", subnet_id = "", time_created = "", vlan_id = "", vnic_id = "" }] }
  }

  assert {
    condition     = keys(oci_core_instance.host) == ["e5"] && oci_core_instance.host["e5"].shape == "VM.Standard.E5.Flex"
    error_message = "One machine holds the whole service, and it is the only paid shape."
  }

  assert {
    condition     = one(oci_core_instance.host["e5"].shape_config).ocpus == 1 && one(oci_core_instance.host["e5"].shape_config).memory_in_gbs == 6 && one(oci_core_instance.host["e5"].source_details).boot_volume_size_in_gbs == "50"
    error_message = "The paid machine has 1 OCPU, 6 GB and 50 GB of disk, whatever the variables say."
  }

  assert {
    condition     = keys(data.oci_core_images.ubuntu) == ["VM.Standard.E5.Flex"] && strcontains(base64decode(oci_core_instance.host["e5"].metadata.user_data), "\"443\"")
    error_message = "It has the image of its own shape, and the same first start."
  }

  assert {
    condition     = oci_core_public_ip.edge.private_ip_id == "ocid1.privateip.e5" && one(oci_core_instance.host["e5"].create_vnic_details).assign_public_ip == "false" && length(oci_core_public_ip.temporary) == 0
    error_message = "It has the reserved address, and no other."
  }

  assert {
    condition     = keys(oci_core_subnet.subnet) == ["edge"]
    error_message = "It stands behind the same list of open ports as the Ampere VM."
  }

  assert {
    condition     = oci_budget_budget.account.amount == 35 && oci_budget_alert_rule.spent.threshold == 100
    error_message = "The alarm is above a month of the paid machine, about 31 USD, and not far above."
  }
}

run "only_the_e5_is_paid" {
  command = plan

  assert {
    condition     = toset([for name, machine in local.machines : machine.shape if !contains(["VM.Standard.A1.Flex", "VM.Standard.E2.1.Micro"], machine.shape)]) == toset(["VM.Standard.E5.Flex"])
    error_message = "No other paid shape can be made."
  }

  assert {
    condition     = toset([for name, layout in local.layouts : name if contains(layout.hosts, "e5")]) == toset(["e5", "e5-and-ampere", "ampere-and-e5", "e5-again"])
    error_message = "The paid machine comes only with a capacity that names it."
  }
}

run "refuses_to_remove_it_before_ampere_is_there" {
  command = plan

  variables {
    capacity = "ampere"
  }

  override_data {
    target = data.oci_core_instances.now
    values = { instances = [for name in ["quaerentor-production-e5", "news-bot-vm"] : { display_name = name, state = "RUNNING", agent_config = [], async = false, availability_config = [], availability_domain = "", boot_volume_id = "", capacity_reservation_id = "", cluster_placement_group_id = "", compartment_id = "", compute_cluster_id = "", create_vnic_details = [], dedicated_vm_host_id = "", defined_tags = {}, extended_metadata = {}, fault_domain = "", freeform_tags = {}, hostname_label = "", id = "", image = "", instance_configuration_id = "", instance_options = [], ipxe_script = "", is_ai_enterprise_enabled = false, is_cross_numa_node = false, is_local_nvme_data_loss_acknowledged = false, is_pv_encryption_in_transit_enabled = false, launch_mode = "", launch_options = [], launch_volume_attachments = [], licensing_configs = [], metadata = {}, placement_constraint_details = [], platform_config = [], preemptible_instance_config = [], preserve_boot_volume = false, preserve_data_volumes_created_at_launch = false, private_ip = "", public_ip = "", region = "", security_attributes = {}, security_attributes_state = "", shape = "", shape_config = [], source_details = [], subnet_id = "", system_tags = {}, time_created = "", time_maintenance_reboot_due = "", update_operation_constraint = "" }] }
  }

  expect_failures = [oci_core_instance.host]
}

run "refuses_to_remove_it_when_it_is_stopped" {
  command = plan

  variables {
    capacity = "ampere"
  }

  override_data {
    target = data.oci_core_instances.now
    values = { instances = [for name in ["quaerentor-production-e5", "news-bot-vm"] : { display_name = name, state = "STOPPED", agent_config = [], async = false, availability_config = [], availability_domain = "", boot_volume_id = "", capacity_reservation_id = "", cluster_placement_group_id = "", compartment_id = "", compute_cluster_id = "", create_vnic_details = [], dedicated_vm_host_id = "", defined_tags = {}, extended_metadata = {}, fault_domain = "", freeform_tags = {}, hostname_label = "", id = "", image = "", instance_configuration_id = "", instance_options = [], ipxe_script = "", is_ai_enterprise_enabled = false, is_cross_numa_node = false, is_local_nvme_data_loss_acknowledged = false, is_pv_encryption_in_transit_enabled = false, launch_mode = "", launch_options = [], launch_volume_attachments = [], licensing_configs = [], metadata = {}, placement_constraint_details = [], platform_config = [], preemptible_instance_config = [], preserve_boot_volume = false, preserve_data_volumes_created_at_launch = false, private_ip = "", public_ip = "", region = "", security_attributes = {}, security_attributes_state = "", shape = "", shape_config = [], source_details = [], subnet_id = "", system_tags = {}, time_created = "", time_maintenance_reboot_due = "", update_operation_constraint = "" }] }
  }

  expect_failures = [oci_core_instance.host]
}

run "forgets_a_machine_that_oracle_has_removed" {
  command = plan

  variables {
    capacity = "ampere"
  }

  override_data {
    target = data.oci_core_instances.now
    values = { instances = [for name in ["quaerentor-production-e5", "news-bot-vm"] : { display_name = name, state = "TERMINATED", agent_config = [], async = false, availability_config = [], availability_domain = "", boot_volume_id = "", capacity_reservation_id = "", cluster_placement_group_id = "", compartment_id = "", compute_cluster_id = "", create_vnic_details = [], dedicated_vm_host_id = "", defined_tags = {}, extended_metadata = {}, fault_domain = "", freeform_tags = {}, hostname_label = "", id = "", image = "", instance_configuration_id = "", instance_options = [], ipxe_script = "", is_ai_enterprise_enabled = false, is_cross_numa_node = false, is_local_nvme_data_loss_acknowledged = false, is_pv_encryption_in_transit_enabled = false, launch_mode = "", launch_options = [], launch_volume_attachments = [], licensing_configs = [], metadata = {}, placement_constraint_details = [], platform_config = [], preemptible_instance_config = [], preserve_boot_volume = false, preserve_data_volumes_created_at_launch = false, private_ip = "", public_ip = "", region = "", security_attributes = {}, security_attributes_state = "", shape = "", shape_config = [], source_details = [], subnet_id = "", system_tags = {}, time_created = "", time_maintenance_reboot_due = "", update_operation_constraint = "" }] }
  }

  assert {
    condition     = length(local.leaving) == 0
    error_message = "A machine that is gone holds nothing back."
  }
}

run "plans_ampere_without_touching_the_address" {
  command = plan

  variables {
    capacity = "e5-and-ampere"
  }

  override_data {
    target = data.oci_core_private_ips.edge
    values = { private_ips = [{ id = "ocid1.privateip.e5", availability_domain = "", cidr_prefix_length = 32, compartment_id = "", defined_tags = {}, display_name = "", freeform_tags = {}, hostname_label = "", ip_address = "", ip_state = "", ipv4subnet_cidr_at_creation = "", is_primary = false, is_reserved = false, lifetime = "", route_table_id = "", subnet_id = "", time_created = "", vlan_id = "", vnic_id = "" }] }
  }

  # An address that this plan would move, or might, is not known yet here, and the check fails
  assert {
    condition     = oci_core_public_ip.edge.private_ip_id == "ocid1.privateip.e5"
    error_message = "The plan that adds the Ampere VM leaves the reserved address alone."
  }
}

run "adds_ampere_beside_it" {
  command = apply

  variables {
    capacity = "e5-and-ampere"
  }

  override_data {
    target = data.oci_core_private_ips.edge
    values = { private_ips = [{ id = "ocid1.privateip.e5", availability_domain = "", cidr_prefix_length = 32, compartment_id = "", defined_tags = {}, display_name = "", freeform_tags = {}, hostname_label = "", ip_address = "", ip_state = "", ipv4subnet_cidr_at_creation = "", is_primary = false, is_reserved = false, lifetime = "", route_table_id = "", subnet_id = "", time_created = "", vlan_id = "", vnic_id = "" }] }
  }
  override_data {
    target = data.oci_core_private_ips.temporary
    values = { private_ips = [{ id = "ocid1.privateip.ampere", availability_domain = "", cidr_prefix_length = 32, compartment_id = "", defined_tags = {}, display_name = "", freeform_tags = {}, hostname_label = "", ip_address = "", ip_state = "", ipv4subnet_cidr_at_creation = "", is_primary = false, is_reserved = false, lifetime = "", route_table_id = "", subnet_id = "", time_created = "", vlan_id = "", vnic_id = "" }] }
  }
  override_data {
    target = data.oci_core_instances.now
    values = { instances = [for name in ["quaerentor-production-e5"] : { display_name = name, state = "RUNNING", agent_config = [], async = false, availability_config = [], availability_domain = "", boot_volume_id = "", capacity_reservation_id = "", cluster_placement_group_id = "", compartment_id = "", compute_cluster_id = "", create_vnic_details = [], dedicated_vm_host_id = "", defined_tags = {}, extended_metadata = {}, fault_domain = "", freeform_tags = {}, hostname_label = "", id = "", image = "", instance_configuration_id = "", instance_options = [], ipxe_script = "", is_ai_enterprise_enabled = false, is_cross_numa_node = false, is_local_nvme_data_loss_acknowledged = false, is_pv_encryption_in_transit_enabled = false, launch_mode = "", launch_options = [], launch_volume_attachments = [], licensing_configs = [], metadata = {}, placement_constraint_details = [], platform_config = [], preemptible_instance_config = [], preserve_boot_volume = false, preserve_data_volumes_created_at_launch = false, private_ip = "", public_ip = "", region = "", security_attributes = {}, security_attributes_state = "", shape = "", shape_config = [], source_details = [], subnet_id = "", system_tags = {}, time_created = "", time_maintenance_reboot_due = "", update_operation_constraint = "" }] }
  }

  assert {
    condition     = keys(oci_core_instance.host) == ["e5", "service"] && oci_core_instance.host["service"].shape == "VM.Standard.A1.Flex" && one(oci_core_instance.host["service"].shape_config).ocpus == 1 && one(oci_core_instance.host["service"].shape_config).memory_in_gbs == 6
    error_message = "The free Ampere VM stands beside the paid one."
  }

  assert {
    condition     = oci_core_public_ip.edge.private_ip_id == "ocid1.privateip.e5" && data.oci_core_private_ips.edge.ip_address == oci_core_instance.host["e5"].private_ip
    error_message = "The website's address stays on the E5."
  }

  assert {
    condition     = oci_core_public_ip.temporary[0].lifetime == "EPHEMERAL" && oci_core_public_ip.temporary[0].private_ip_id == "ocid1.privateip.ampere" && data.oci_core_private_ips.temporary[0].ip_address == oci_core_instance.host["service"].private_ip
    error_message = "The Ampere VM has a temporary address, for its deployment."
  }

  assert {
    condition     = one(oci_core_instance.host["service"].create_vnic_details).assign_public_ip == "false" && output.hosts["service"].public == oci_core_public_ip.temporary[0].ip_address && output.hosts["e5"].public == oci_core_public_ip.edge.ip_address
    error_message = "The temporary address is a resource of its own, and the outputs tell the two machines apart."
  }

  assert {
    condition     = oci_budget_budget.account.amount == 35
    error_message = "The paid machine still runs."
  }
}

run "refuses_to_remove_it_while_it_has_the_website" {
  command = plan

  variables {
    capacity = "ampere"
  }

  override_data {
    target = data.oci_core_public_ips.now
    values = { public_ips = [{ display_name = "quaerentor-production", private_ip_id = "ocid1.privateip.e5", assigned_entity_id = "", assigned_entity_type = "", availability_domain = "", compartment_id = "", defined_tags = {}, freeform_tags = {}, id = "", ip_address = "", lifetime = "", public_ip_pool_id = "", scope = "", state = "", time_created = "" }] }
  }
  override_data {
    target = data.oci_core_private_ips.edge
    values = { private_ips = [{ id = "ocid1.privateip.ampere", availability_domain = "", cidr_prefix_length = 32, compartment_id = "", defined_tags = {}, display_name = "", freeform_tags = {}, hostname_label = "", ip_address = "", ip_state = "", ipv4subnet_cidr_at_creation = "", is_primary = false, is_reserved = false, lifetime = "", route_table_id = "", subnet_id = "", time_created = "", vlan_id = "", vnic_id = "" }] }
  }
  override_data {
    target = data.oci_core_instances.now
    values = { instances = [for name in ["quaerentor-production-e5", "quaerentor-production-service"] : { display_name = name, state = "RUNNING", agent_config = [], async = false, availability_config = [], availability_domain = "", boot_volume_id = "", capacity_reservation_id = "", cluster_placement_group_id = "", compartment_id = "", compute_cluster_id = "", create_vnic_details = [], dedicated_vm_host_id = "", defined_tags = {}, extended_metadata = {}, fault_domain = "", freeform_tags = {}, hostname_label = "", id = "", image = "", instance_configuration_id = "", instance_options = [], ipxe_script = "", is_ai_enterprise_enabled = false, is_cross_numa_node = false, is_local_nvme_data_loss_acknowledged = false, is_pv_encryption_in_transit_enabled = false, launch_mode = "", launch_options = [], launch_volume_attachments = [], licensing_configs = [], metadata = {}, placement_constraint_details = [], platform_config = [], preemptible_instance_config = [], preserve_boot_volume = false, preserve_data_volumes_created_at_launch = false, private_ip = "", public_ip = "", region = "", security_attributes = {}, security_attributes_state = "", shape = "", shape_config = [], source_details = [], subnet_id = "", system_tags = {}, time_created = "", time_maintenance_reboot_due = "", update_operation_constraint = "" }] }
  }

  expect_failures = [oci_core_public_ip.edge]
}

run "moves_the_address_to_ampere" {
  command = apply

  variables {
    capacity = "ampere-and-e5"
  }

  override_data {
    target = data.oci_core_private_ips.edge
    values = { private_ips = [{ id = "ocid1.privateip.ampere", availability_domain = "", cidr_prefix_length = 32, compartment_id = "", defined_tags = {}, display_name = "", freeform_tags = {}, hostname_label = "", ip_address = "", ip_state = "", ipv4subnet_cidr_at_creation = "", is_primary = false, is_reserved = false, lifetime = "", route_table_id = "", subnet_id = "", time_created = "", vlan_id = "", vnic_id = "" }] }
  }
  override_data {
    target = data.oci_core_instances.now
    values = { instances = [for name in ["quaerentor-production-e5", "quaerentor-production-service"] : { display_name = name, state = "RUNNING", agent_config = [], async = false, availability_config = [], availability_domain = "", boot_volume_id = "", capacity_reservation_id = "", cluster_placement_group_id = "", compartment_id = "", compute_cluster_id = "", create_vnic_details = [], dedicated_vm_host_id = "", defined_tags = {}, extended_metadata = {}, fault_domain = "", freeform_tags = {}, hostname_label = "", id = "", image = "", instance_configuration_id = "", instance_options = [], ipxe_script = "", is_ai_enterprise_enabled = false, is_cross_numa_node = false, is_local_nvme_data_loss_acknowledged = false, is_pv_encryption_in_transit_enabled = false, launch_mode = "", launch_options = [], launch_volume_attachments = [], licensing_configs = [], metadata = {}, placement_constraint_details = [], platform_config = [], preemptible_instance_config = [], preserve_boot_volume = false, preserve_data_volumes_created_at_launch = false, private_ip = "", public_ip = "", region = "", security_attributes = {}, security_attributes_state = "", shape = "", shape_config = [], source_details = [], subnet_id = "", system_tags = {}, time_created = "", time_maintenance_reboot_due = "", update_operation_constraint = "" }] }
  }

  assert {
    condition     = keys(oci_core_instance.host) == ["e5", "service"] && oci_core_public_ip.edge.private_ip_id == "ocid1.privateip.ampere" && data.oci_core_private_ips.edge.ip_address == oci_core_instance.host["service"].private_ip
    error_message = "The website's address is on the Ampere VM, and the E5 is still there."
  }

  assert {
    condition     = length(oci_core_public_ip.temporary) == 0 && alltrue([for host in oci_core_instance.host : one(host.create_vnic_details).assign_public_ip == "false"])
    error_message = "The temporary address has made room, and no VM's own switch was touched: that would delete the reserved address."
  }

  assert {
    condition     = output.hosts["e5"].public == null && output.hosts["service"].public == oci_core_public_ip.edge.ip_address
    error_message = "The outputs do not send the owner to the E5 at an address that is the Ampere VM's now."
  }
}

run "has_a_way_back" {
  command = apply

  variables {
    capacity = "e5-again"
  }

  override_data {
    target = data.oci_core_private_ips.edge
    values = { private_ips = [{ id = "ocid1.privateip.e5", availability_domain = "", cidr_prefix_length = 32, compartment_id = "", defined_tags = {}, display_name = "", freeform_tags = {}, hostname_label = "", ip_address = "", ip_state = "", ipv4subnet_cidr_at_creation = "", is_primary = false, is_reserved = false, lifetime = "", route_table_id = "", subnet_id = "", time_created = "", vlan_id = "", vnic_id = "" }] }
  }
  override_data {
    target = data.oci_core_instances.now
    values = { instances = [for name in ["quaerentor-production-e5", "quaerentor-production-service"] : { display_name = name, state = "RUNNING", agent_config = [], async = false, availability_config = [], availability_domain = "", boot_volume_id = "", capacity_reservation_id = "", cluster_placement_group_id = "", compartment_id = "", compute_cluster_id = "", create_vnic_details = [], dedicated_vm_host_id = "", defined_tags = {}, extended_metadata = {}, fault_domain = "", freeform_tags = {}, hostname_label = "", id = "", image = "", instance_configuration_id = "", instance_options = [], ipxe_script = "", is_ai_enterprise_enabled = false, is_cross_numa_node = false, is_local_nvme_data_loss_acknowledged = false, is_pv_encryption_in_transit_enabled = false, launch_mode = "", launch_options = [], launch_volume_attachments = [], licensing_configs = [], metadata = {}, placement_constraint_details = [], platform_config = [], preemptible_instance_config = [], preserve_boot_volume = false, preserve_data_volumes_created_at_launch = false, private_ip = "", public_ip = "", region = "", security_attributes = {}, security_attributes_state = "", shape = "", shape_config = [], source_details = [], subnet_id = "", system_tags = {}, time_created = "", time_maintenance_reboot_due = "", update_operation_constraint = "" }] }
  }

  assert {
    condition     = keys(oci_core_instance.host) == ["e5", "service"] && oci_core_public_ip.edge.private_ip_id == "ocid1.privateip.e5" && data.oci_core_private_ips.edge.ip_address == oci_core_instance.host["e5"].private_ip && length(oci_core_public_ip.temporary) == 0
    error_message = "The address is on the E5 again, and both machines are kept."
  }
}

run "removes_the_paid_machine_last" {
  command = apply

  variables {
    capacity = "ampere"
  }

  override_data {
    target = data.oci_core_public_ips.now
    values = { public_ips = [{ display_name = "quaerentor-production", private_ip_id = "ocid1.privateip.ampere", assigned_entity_id = "", assigned_entity_type = "", availability_domain = "", compartment_id = "", defined_tags = {}, freeform_tags = {}, id = "", ip_address = "", lifetime = "", public_ip_pool_id = "", scope = "", state = "", time_created = "" }] }
  }
  override_data {
    target = data.oci_core_private_ips.edge
    values = { private_ips = [{ id = "ocid1.privateip.ampere", availability_domain = "", cidr_prefix_length = 32, compartment_id = "", defined_tags = {}, display_name = "", freeform_tags = {}, hostname_label = "", ip_address = "", ip_state = "", ipv4subnet_cidr_at_creation = "", is_primary = false, is_reserved = false, lifetime = "", route_table_id = "", subnet_id = "", time_created = "", vlan_id = "", vnic_id = "" }] }
  }
  override_data {
    target = data.oci_core_instances.now
    values = { instances = [for name in ["quaerentor-production-e5", "quaerentor-production-service"] : { display_name = name, state = "RUNNING", agent_config = [], async = false, availability_config = [], availability_domain = "", boot_volume_id = "", capacity_reservation_id = "", cluster_placement_group_id = "", compartment_id = "", compute_cluster_id = "", create_vnic_details = [], dedicated_vm_host_id = "", defined_tags = {}, extended_metadata = {}, fault_domain = "", freeform_tags = {}, hostname_label = "", id = "", image = "", instance_configuration_id = "", instance_options = [], ipxe_script = "", is_ai_enterprise_enabled = false, is_cross_numa_node = false, is_local_nvme_data_loss_acknowledged = false, is_pv_encryption_in_transit_enabled = false, launch_mode = "", launch_options = [], launch_volume_attachments = [], licensing_configs = [], metadata = {}, placement_constraint_details = [], platform_config = [], preemptible_instance_config = [], preserve_boot_volume = false, preserve_data_volumes_created_at_launch = false, private_ip = "", public_ip = "", region = "", security_attributes = {}, security_attributes_state = "", shape = "", shape_config = [], source_details = [], subnet_id = "", system_tags = {}, time_created = "", time_maintenance_reboot_due = "", update_operation_constraint = "" }] }
  }

  assert {
    condition     = keys(oci_core_instance.host) == ["service"] && oci_core_public_ip.edge.private_ip_id == "ocid1.privateip.ampere"
    error_message = "Only the free VM is left, with the website's address."
  }

  assert {
    condition     = oci_budget_budget.account.amount == 1
    error_message = "Without the paid machine the alarm rings at the first unit again."
  }
}
