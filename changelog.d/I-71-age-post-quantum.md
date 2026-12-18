Fixed: the server installs `age` 1.4.0 from its project's release, checked by SHA-256, in place of Ubuntu's 1.1.1, which could not encrypt the
backups to a post-quantum key (`age1pq1…`). Run `prepare.sh` again on a server that already runs.
