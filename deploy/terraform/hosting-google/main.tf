locals {
  name = "quaerentor-${var.environment}"

  # Every port that is open, and to whom. SSH is open everywhere because the deployment comes from GitHub, whose addresses change; it takes a
  # key only. The database is outside Google, and Redis answers only inside its VM. Nothing else is opened: a rule that this list does not name
  # does not exist
  tcp_ports = ["22", "80", "443"]
  udp_ports = ["443"]
}

# A new project has the Compute Engine API off; the apply turns it on, and a removal of this code does not turn it off
resource "google_project_service" "compute" {
  service            = "compute.googleapis.com"
  disable_on_destroy = false
}

# A network of its own: the project's default one comes with rules that open more than the service wants, and the server is not in it
resource "google_compute_network" "service" {
  name                    = local.name
  auto_create_subnetworks = false

  depends_on = [google_project_service.compute]
}

resource "google_compute_subnetwork" "service" {
  name          = local.name
  region        = var.region
  network       = google_compute_network.service.id
  ip_cidr_range = "10.0.0.0/24"
}

resource "google_compute_firewall" "website" {
  name      = "${local.name}-ingress"
  network   = google_compute_network.service.name
  direction = "INGRESS"
  priority  = 1000

  source_ranges = ["0.0.0.0/0"]

  allow {
    protocol = "tcp"
    ports    = local.tcp_ports
  }

  # HTTP/3
  allow {
    protocol = "udp"
    ports    = local.udp_ports
  }
}

# The website's address: it outlives the VM behind it, so the domain's records stay
resource "google_compute_address" "website" {
  name         = local.name
  region       = var.region
  address_type = "EXTERNAL"
  network_tier = "PREMIUM"

  depends_on = [google_project_service.compute]
}

resource "google_compute_instance" "host" {
  name         = local.name
  zone         = var.zone
  machine_type = var.machine_type

  # A removal has to be asked for twice, here and in the plan: the server holds the queue, the certificates and the releases
  deletion_protection = true

  boot_disk {
    # The disk goes with the VM, as a removal of the server is a removal of what is on it
    auto_delete = true

    initialize_params {
      image = "ubuntu-os-cloud/ubuntu-2404-lts-amd64"
      size  = 50
      type  = "pd-balanced"
    }
  }

  network_interface {
    subnetwork = google_compute_subnetwork.service.id

    access_config {
      nat_ip       = google_compute_address.website.address
      network_tier = "PREMIUM"
    }
  }

  # No service account: the server calls no Google API, so it has no identity that a request tricked out of it could use (the metadata server
  # of Google answers only a request with the header Metadata-Flavor, which a simple request forwarded by the service cannot carry)

  shielded_instance_config {
    enable_secure_boot          = true
    enable_vtpm                 = true
    enable_integrity_monitoring = true
  }

  scheduling {
    automatic_restart   = true
    on_host_maintenance = "MIGRATE"
    provisioning_model  = "STANDARD"
  }

  metadata = {
    # One key, for the user ubuntu, and no key of the project or of a login of Google: OS Login is off, as the key is the only way in
    ssh-keys               = "ubuntu:${var.ssh_public_key}"
    enable-oslogin         = "FALSE"
    block-project-ssh-keys = "TRUE"

    # Once, at the first start, and without the network: a swap file as a safety net. Google's Ubuntu opens no port of its own: the firewall
    # above is the only one, and the deployment brings the rest
    user-data = join("\n", ["#cloud-config", yamlencode({
      swap = { filename = "/swapfile", size = 2147483648, maxsize = 2147483648 }
    })])
  }

  lifecycle {
    # A newer image, another key or another first start would replace the VM with everything on it
    ignore_changes = [boot_disk[0].initialize_params[0].image, metadata]
  }

  depends_on = [google_compute_firewall.website]
}
