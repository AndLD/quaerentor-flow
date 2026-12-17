locals {
  backup_days        = 30
  backup_upload_days = 7
}

# The daily backups of the database (16.4), encrypted before they leave the server. The bucket is private; the objects go after 30 days
resource "oci_objectstorage_bucket" "backups" {
  compartment_id = local.compartment
  namespace      = data.oci_objectstorage_namespace.account.namespace
  name           = "${local.name}-backups"
  access_type    = "NoPublicAccess"
  storage_tier   = "Standard"
  # The lifecycle rule below is the only history that is kept
  versioning = "Disabled"
}

# Object Storage deletes the old objects as itself, and it may do that only when a policy says so, for this bucket alone
resource "oci_objectstorage_object_lifecycle_policy" "backups" {
  namespace = data.oci_objectstorage_namespace.account.namespace
  bucket    = oci_objectstorage_bucket.backups.name

  rules {
    name        = "delete-after-${local.backup_days}-days"
    action      = "DELETE"
    is_enabled  = true
    target      = "objects"
    time_amount = local.backup_days
    time_unit   = "DAYS"
  }

  # The server's key cannot abort an upload that failed half way, and its parts would stay (and be paid for) for ever
  rules {
    name        = "abort-unfinished-uploads-after-${local.backup_upload_days}-days"
    action      = "ABORT"
    is_enabled  = true
    target      = "multipart-uploads"
    time_amount = local.backup_upload_days
    time_unit   = "DAYS"
  }

  depends_on = [oci_identity_policy.backups_lifecycle]
}

resource "oci_identity_policy" "backups_lifecycle" {
  compartment_id = local.compartment
  name           = "${local.name}-backups-lifecycle"
  description    = "Object Storage may delete the old backups, in their bucket"
  statements = [join(" ", [
    "Allow service objectstorage-${var.region} to manage object-family",
    "in ${var.compartment_ocid == "" ? "tenancy" : "compartment id ${var.compartment_ocid}"}",
    "where target.bucket.name = '${oci_objectstorage_bucket.backups.name}'",
  ])]
}

# The server's user: it may put a backup and look for it, and it can neither read nor delete one, so a server that is taken over loses
# nobody's backup. The key is made by the owner's command (the guide), because a key made here would be kept in the state
resource "oci_identity_user" "backups" {
  compartment_id = var.tenancy_ocid
  name           = "${local.name}-backups"
  description    = "The server of ${var.environment} at the bucket of its backups"
  email          = var.backups_user_email
}

resource "oci_identity_user_capabilities_management" "backups" {
  user_id                      = oci_identity_user.backups.id
  can_use_api_keys             = false
  can_use_auth_tokens          = false
  can_use_console_password     = false
  can_use_customer_secret_keys = true
  can_use_smtp_credentials     = false
}

resource "oci_identity_group" "backups" {
  compartment_id = var.tenancy_ocid
  name           = "${local.name}-backups"
  description    = "Who may put a backup into the bucket of ${var.environment}"
}

resource "oci_identity_user_group_membership" "backups" {
  group_id = oci_identity_group.backups.id
  user_id  = oci_identity_user.backups.id
}

resource "oci_identity_policy" "backups" {
  compartment_id = local.compartment
  name           = "${local.name}-backups"
  description    = "Create and inspect the objects of one bucket, and nothing else"
  statements = [join(" ", [
    "Allow group ${oci_identity_group.backups.name} to {OBJECT_CREATE, OBJECT_INSPECT}",
    "in ${var.compartment_ocid == "" ? "tenancy" : "compartment id ${var.compartment_ocid}"}",
    "where target.bucket.name = '${oci_objectstorage_bucket.backups.name}'",
  ])]
}
