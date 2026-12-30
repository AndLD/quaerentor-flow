output "website_address" {
  description = "The static address of the website, for the domain's A records and for SSH (user ubuntu)."
  value       = aws_lightsail_static_ip.website.ip_address
}

output "instance_name" {
  description = "The machine, for the CLI of AWS (aws lightsail ... --instance-name)."
  value       = aws_lightsail_instance.host.name
}

output "deletion" {
  description = "When the machine is deleted by the scheduler, and what it costs until then at the bundle's price (about, before the credit), against the credit."
  value = {
    day               = "${var.deletion_date} at 12:00 UTC"
    cost_until_usd    = local.cost_until_usd
    credit_usd        = var.credit_usd
    bundle_usd_month  = local.bundle_usd_month
    credit_ends       = local.credit_last_day
    reminder_by_email = local.reminder_pending ? "30 days before" : "already sent"
  }
}
