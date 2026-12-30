# Checked without an account: the provider is a mock, and an apply here makes nothing anywhere

mock_provider "google" {}

variables {
  project        = "quaerentor-example"
  ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMOCK owner"
}

run "one_small_server_in_frankfurt" {
  command = apply

  assert {
    condition     = google_compute_instance.host.machine_type == "e2-medium" && google_compute_instance.host.zone == "europe-west3-a" && google_compute_address.website.region == "europe-west3"
    error_message = "One e2-medium in Frankfurt holds the whole service."
  }

  assert {
    condition     = one(google_compute_instance.host.boot_disk).initialize_params[0].image == "ubuntu-os-cloud/ubuntu-2404-lts-amd64" && one(google_compute_instance.host.boot_disk).initialize_params[0].size == 50 && one(google_compute_instance.host.boot_disk).initialize_params[0].type == "pd-balanced"
    error_message = "Ubuntu 24.04 on x86_64, with a balanced disk of 50 GB."
  }

  assert {
    condition     = google_compute_instance.host.deletion_protection && length(google_compute_instance.host.service_account) == 0
    error_message = "The server cannot be removed by one plan, and it has no identity in Google."
  }

  assert {
    condition     = google_compute_instance.host.metadata["enable-oslogin"] == "FALSE" && google_compute_instance.host.metadata["block-project-ssh-keys"] == "TRUE" && google_compute_instance.host.metadata["ssh-keys"] == "ubuntu:ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMOCK owner"
    error_message = "The one key for the user ubuntu is the only way in: OS Login is off and the project's keys are not taken."
  }

  assert {
    condition     = strcontains(google_compute_instance.host.metadata["user-data"], "/swapfile") && startswith(google_compute_instance.host.metadata["user-data"], "#cloud-config")
    error_message = "The first start makes a swap file of 2 GB."
  }

  assert {
    condition     = one(google_compute_instance.host.network_interface).access_config[0].nat_ip == google_compute_address.website.address && google_compute_address.website.address_type == "EXTERNAL"
    error_message = "The website has the reserved address, which is a resource of its own and outlives the VM."
  }

  assert {
    condition     = one(google_compute_instance.host.shielded_instance_config).enable_secure_boot && one(google_compute_instance.host.shielded_instance_config).enable_vtpm
    error_message = "The boot is checked."
  }
}

run "opens_only_ssh_and_the_website" {
  command = plan

  assert {
    condition     = google_compute_firewall.website.direction == "INGRESS" && toset(google_compute_firewall.website.source_ranges) == toset(["0.0.0.0/0"])
    error_message = "One rule of ingress, to everybody: the deployment comes from GitHub, whose addresses change."
  }

  assert {
    condition = (
      length(google_compute_firewall.website.allow) == 2 &&
      anytrue([for rule in google_compute_firewall.website.allow : rule.protocol == "tcp" && toset(rule.ports) == toset(["22", "80", "443"])]) &&
      anytrue([for rule in google_compute_firewall.website.allow : rule.protocol == "udp" && toset(rule.ports) == toset(["443"])])
    )
    error_message = "22, 80 and 443 over TCP and 443 over UDP, and nothing else."
  }

  assert {
    condition     = google_compute_network.service.auto_create_subnetworks == false
    error_message = "A network of its own, with no rules that the project's default one comes with."
  }
}

run "a_later_plan_keeps_the_vm" {
  command = plan

  variables {
    ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOTHER other"
  }

  assert {
    condition     = google_compute_instance.host.metadata["ssh-keys"] == "ubuntu:ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMOCK owner"
    error_message = "Another key in the file does nothing to a VM that runs: it would replace it."
  }
}

run "the_bigger_type_and_another_zone" {
  command = plan

  variables {
    machine_type = "e2-standard-2"
    zone         = "europe-west3-b"
  }

  assert {
    condition     = google_compute_instance.host.machine_type == "e2-standard-2" && google_compute_instance.host.zone == "europe-west3-b"
    error_message = "The two types and the zone are the choices."
  }
}

run "refuses_another_type" {
  command = plan

  variables {
    machine_type = "n2-standard-8"
  }

  expect_failures = [var.machine_type]
}

run "refuses_a_private_key" {
  command = plan

  variables {
    ssh_public_key = "-----BEGIN OPENSSH PRIVATE KEY-----"
  }

  expect_failures = [var.ssh_public_key]
}

run "refuses_a_name_that_is_not_an_id" {
  command = plan

  variables {
    project = "My Project"
  }

  expect_failures = [var.project]
}
