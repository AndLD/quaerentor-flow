# The availability domain of the machines, for a region that has several (Frankfurt has three), checked without an account

mock_provider "oci" {
  mock_data "oci_identity_availability_domains" {
    defaults = {
      availability_domains = [
        { id = "mock1", name = "mock:EU-FRANKFURT-1-AD-1", compartment_id = "mock" },
        { id = "mock2", name = "mock:EU-FRANKFURT-1-AD-2", compartment_id = "mock" },
        { id = "mock3", name = "mock:EU-FRANKFURT-1-AD-3", compartment_id = "mock" },
      ]
    }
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
  region             = "eu-frankfurt-1"
  tenancy_ocid       = "ocid1.tenancy.oc1..mock"
  ssh_public_key     = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMOCK owner"
  alert_email        = "owner@example.com"
  files_user_email   = "owner+files@example.com"
  backups_user_email = "owner+backups@example.com"
}

run "the_first_domain_is_the_default" {
  command = plan

  variables {
    capacity = "e5"
  }

  assert {
    condition     = oci_core_instance.host["e5"].availability_domain == "mock:EU-FRANKFURT-1-AD-1"
    error_message = "With no number the machine is in the first domain, as before."
  }
}

run "the_e5_has_the_number_and_ampere_may_ask_another" {
  command = plan

  variables {
    capacity                          = "e5-and-ampere"
    availability_domain_number        = 2
    ampere_availability_domain_number = 3
  }

  assert {
    condition     = oci_core_instance.host["e5"].availability_domain == "mock:EU-FRANKFURT-1-AD-2" && oci_core_instance.host["service"].availability_domain == "mock:EU-FRANKFURT-1-AD-3"
    error_message = "The E5 is in the domain of the number, the Ampere VM in the one it asked for."
  }
}

run "ampere_follows_the_number_when_it_asks_for_none" {
  command = plan

  variables {
    capacity                   = "e5-and-ampere"
    availability_domain_number = 2
  }

  assert {
    condition     = oci_core_instance.host["service"].availability_domain == "mock:EU-FRANKFURT-1-AD-2"
    error_message = "Without a number of its own the Ampere VM is where the others are."
  }
}

run "a_region_with_fewer_domains_is_refused" {
  command = plan

  variables {
    capacity                   = "e5"
    availability_domain_number = 3
  }

  override_data {
    target = data.oci_identity_availability_domains.all
    values = { availability_domains = [{ id = "mock1", name = "mock:EU-MILAN-1-AD-1", compartment_id = "mock" }] }
  }

  expect_failures = [oci_core_instance.host]
}

run "no_other_number_is_taken" {
  command = plan

  variables {
    capacity                          = "e5"
    ampere_availability_domain_number = 4
  }

  expect_failures = [var.ampere_availability_domain_number]
}
