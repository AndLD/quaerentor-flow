# Everything here is free, so the first unit of the account's currency that is spent is a mistake, and the owner hears of it. An alarm only: it
# stops nothing
resource "oci_budget_budget" "nothing" {
  compartment_id = var.tenancy_ocid
  display_name   = local.name
  description    = "The service runs on what is free"
  target_type    = "COMPARTMENT"
  targets        = [var.tenancy_ocid]
  amount         = 1
  reset_period   = "MONTHLY"
}

resource "oci_budget_alert_rule" "spent" {
  budget_id      = oci_budget_budget.nothing.id
  display_name   = "${local.name}-spent"
  type           = "ACTUAL"
  threshold      = 1
  threshold_type = "ABSOLUTE"
  recipients     = var.alert_email
  message        = "Something in the Oracle account of the service is no longer free: see Billing, Cost analysis."
}
