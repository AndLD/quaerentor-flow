output "website_address" {
  description = "The reserved address of the website, for the domain's A records and for SSH (user ubuntu)."
  value       = google_compute_address.website.address
}

output "instance" {
  description = "The VM, for gcloud (the project, the zone and the name)."
  value       = { project = var.project, zone = var.zone, name = google_compute_instance.host.name }
}
