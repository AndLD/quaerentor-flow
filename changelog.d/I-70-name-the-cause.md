Fixed: one failed connection to the store during a deployment no longer takes the whole release back. A failed job, a failed run and the
operator's commands now name the cause of an error whose message was empty, such as `ECONNREFUSED`, and never the store's address. A run's reason
no longer starts with `Error:`.
