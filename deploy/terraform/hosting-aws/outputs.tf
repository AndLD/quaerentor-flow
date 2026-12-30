output "website_address" {
  description = "The elastic address of the website, for the domain's A records and for SSH (user ubuntu)."
  value       = aws_eip.website.public_ip
}

output "instance_id" {
  description = "The machine, for the CLI of AWS."
  value       = aws_instance.host.id
}
