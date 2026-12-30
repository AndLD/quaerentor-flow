# Where the state of one environment is (record 0006): copy it to `development.backend.hcl` or `production.backend.hcl` beside this file
# (git ignores them) and fill in what stands in <>. The keys are a profile of ~/.aws/credentials, never in this file.
# For a second Oracle account (docs/operations/hosting.md, section 6) the bucket, the region, the profile and the endpoint stay these, which are
# the state bucket's, and only the key is another: hosting/production-b.tfstate, so that the two states never meet.

bucket  = "news-service-terraform-state"
key     = "hosting/<development or production>.tfstate"
region  = "eu-milan-1"
profile = "news-service-state"

endpoints = {
  s3 = "https://<namespace>.compat.objectstorage.eu-milan-1.oraclecloud.com"
}

# Oracle's bucket speaks S3 but is not AWS
use_path_style              = true
skip_credentials_validation = true
skip_metadata_api_check     = true
skip_region_validation      = true
skip_requesting_account_id  = true
skip_s3_checksum            = true
