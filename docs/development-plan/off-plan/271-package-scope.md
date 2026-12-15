# Rename the scope of the service's packages to `@quaerentor`

**What changed:** the workspaces of the service are `@quaerentor/…` in place of `@news-bot/…`, with the export condition `@quaerentor/source`, and the queue's keys on Redis start with `quaerentor`. No behaviour changes.

**Why and who asked:** the owner, on 2026-12-15, as the rest of #270.

**What keeps its old name:** `@news-bot/bot`, the frozen 0.1.0, retired when production moves (16.5).

**What it leaves to do:** nothing.
