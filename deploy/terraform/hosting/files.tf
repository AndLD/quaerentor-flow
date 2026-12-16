data "oci_objectstorage_namespace" "account" {
  compartment_id = var.tenancy_ocid
}

# The users' files (FILES_* of the API), private: the API alone reads them and serves them from the site's own address
resource "oci_objectstorage_bucket" "files" {
  compartment_id = local.compartment
  namespace      = data.oci_objectstorage_namespace.account.namespace
  name           = "${local.name}-files"
  access_type    = "NoPublicAccess"
  storage_tier   = "Standard"
  # A photo that its owner deleted is gone, with no version left behind
  versioning = "Disabled"
}

# The API's user: it may do one thing, with one key, in one bucket. The key itself is made by the owner's command (the guide), because a key made
# here would be kept in the state
resource "oci_identity_user" "files" {
  compartment_id = var.tenancy_ocid
  name           = "${local.name}-files"
  description    = "The API of ${var.environment} at the bucket of the users' files"
  email          = var.files_user_email
}

resource "oci_identity_user_capabilities_management" "files" {
  user_id                      = oci_identity_user.files.id
  can_use_api_keys             = false
  can_use_auth_tokens          = false
  can_use_console_password     = false
  can_use_customer_secret_keys = true
  can_use_smtp_credentials     = false
}

resource "oci_identity_group" "files" {
  compartment_id = var.tenancy_ocid
  name           = "${local.name}-files"
  description    = "Who may use the bucket of the users' files of ${var.environment}"
}

resource "oci_identity_user_group_membership" "files" {
  group_id = oci_identity_group.files.id
  user_id  = oci_identity_user.files.id
}

resource "oci_identity_policy" "files" {
  compartment_id = local.compartment
  name           = "${local.name}-files"
  description    = "The objects of one bucket, and nothing else"
  statements = [join(" ", [
    "Allow group ${oci_identity_group.files.name} to manage objects",
    "in ${var.compartment_ocid == "" ? "tenancy" : "compartment id ${var.compartment_ocid}"}",
    "where target.bucket.name = '${oci_objectstorage_bucket.files.name}'",
  ])]
}
