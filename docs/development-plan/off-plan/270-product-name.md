# Name the project and its containers after the product, Quaerentor Flow

**What changed:** the containers, images and volumes of the service on the owner's machine are `quaerentor…` in place of `news-service…` (`deploy/service/compose.yaml`); the titles of the README, the entry file, the product specification and the plan, the project's name in the profile and the root package say Quaerentor Flow.

**Why and who asked:** the owner, on 2026-12-15, after the user pool took the name (#267).

**What keeps its old name:** everything of 0.1.0 that runs on the VM (`packages/bot`, its unit, its image, its databases and the workflow that deploys it), retired when production moves (16.5); the bucket of Terraform's state and its key in Oracle, which hold a state; the past logs, the changelog and the migration notes.

**What it leaves to do:** the scope of the workspaces' packages, `@news-bot/…`, and the prefix of the queue's keys.
