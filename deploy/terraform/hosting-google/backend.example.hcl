# Where the state of the Google server is: copy it to `production.backend.hcl` beside this file (git ignores it). The bucket, the region, the profile
# and the endpoint are the other hosting code's (deploy/terraform/hosting/backend.example.hcl), the same bucket of Oracle's Object Storage and the
# same profile of ~/.aws/credentials; only the key is another, so that the two states never meet. Fill in what stands in <>.

bucket  = "news-service-terraform-state"
key     = "hosting-google/production.tfstate"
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
