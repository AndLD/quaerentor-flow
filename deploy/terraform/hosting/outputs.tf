output "website_address" {
  description = "The reserved address of the website, for the domain's A records."
  value       = oci_core_public_ip.edge.ip_address
}

output "hosts" {
  description = "Where each server answers SSH (user ubuntu), and its address inside the network."
  value = {
    for name, host in oci_core_instance.host : name => {
      public = (
        name == local.layout.edge ? oci_core_public_ip.edge.ip_address :
        name == "service" ? one(oci_core_public_ip.temporary[*].ip_address) :
        name == "backend" ? host.public_ip : null # an E5 that waits has none, though the state may still show its old one
      )
      private = host.private_ip
    }
  }
}

output "files_user_id" {
  description = "Whose customer secret key the API holds; the guide makes the key."
  value       = oci_identity_user.files.id
}

# The values of the API's environment, by the names it reads them by (apps/api/.env.example). The two of the key are not here: Terraform never
# sees them

output "FILES_ENDPOINT" {
  value = "https://${data.oci_objectstorage_namespace.account.namespace}.compat.objectstorage.${var.region}.oraclecloud.com"
}

output "FILES_REGION" {
  value = var.region
}

output "FILES_BUCKET" {
  value = oci_objectstorage_bucket.files.name
}

output "backups_user_id" {
  description = "Whose customer secret key the server holds for its backups; the guide makes the key."
  value       = oci_identity_user.backups.id
}

# The values that the server's backup reads (deploy/service/server/backup.sh); the two of the key and the age recipient are not here: Terraform
# never sees them

output "BACKUP_ENDPOINT" {
  value = "https://${data.oci_objectstorage_namespace.account.namespace}.compat.objectstorage.${var.region}.oraclecloud.com"
}

output "BACKUP_REGION" {
  value = var.region
}

output "BACKUP_BUCKET" {
  value = oci_objectstorage_bucket.backups.name
}
