locals {
  # In the account's currency. Without the paid machine everything here is free, so the first unit spent is a mistake; with it a full month is
  # about 31 USD or 29 EUR before tax (Oracle's price list, 2026-12-17), and 35 leaves no room for anything else
  monthly_budget = contains(local.layout.hosts, "e5") ? 35 : 1
}

# An alarm only: it stops nothing
resource "oci_budget_budget" "account" {
  compartment_id = var.tenancy_ocid
  display_name   = local.name
  description    = "What the servers of the service may cost in a month"
  target_type    = "COMPARTMENT"
  targets        = [var.tenancy_ocid]
  amount         = local.monthly_budget
  reset_period   = "MONTHLY"
}

resource "oci_budget_alert_rule" "spent" {
  budget_id      = oci_budget_budget.account.id
  display_name   = "${local.name}-spent"
  type           = "ACTUAL"
  threshold      = 100
  threshold_type = "PERCENTAGE"
  recipients     = var.alert_email
  message        = "The Oracle account of the service has spent more this month than its servers should cost: see Billing, Cost analysis."
}
