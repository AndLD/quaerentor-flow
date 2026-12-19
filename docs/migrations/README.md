# Migration notes of Quaerentor Flow

Every version of Quaerentor Flow, a development version included, has a note here (`<version>.md`, the procedure `release`): what changed for a place that runs
the process (the owner's machine, the VM of the [deployment guide](../operations/deployment.md)) when it takes the version from the previous one, the
required actions with the check of each, the optional ones, and how to verify. `harness release` refuses a version without its note. The development
versions before `0.1.0-dev.5` have none: the project ran only on the owner's machine then.

## The notes

- [0.1.0-dev.5](./0.1.0-dev.5.md): the environment files per environment and four new variables, `sources.json` and the `queries` of the search criteria, the first deployment to the VM by hand
- [0.1.0-dev.6](./0.1.0-dev.6.md): Google News and the outlets' feeds as sources (shipped off), the outlets the runs find, the fixed items of a topic with the NBU's rates (copied into an edited `topics.json`)
- [0.1.0-dev.7](./0.1.0-dev.7.md): a long post split by Telegram's limit of 100 formatting entities too, and `/resend <post id>` for a post that reached no channel; no settings, owner files or data change
- [0.1.0-dev.8](./0.1.0-dev.8.md): a long post split by the size of its formatting data too (link addresses in bytes plus 20 an entity, at most 8,000 a message); no settings, owner files or data change
- [0.1.0-dev.9](./0.1.0-dev.9.md): the runs work again (Gemini's 400 mended, a second model, the new variable `GEMINI_FALLBACK_MODEL`), the admin chat is told of failed scheduled runs, and the schedule's log field is `scheduledAt`
- [0.1.0-dev.10](./0.1.0-dev.10.md): the post (the start of the news and each item's time, new kind words in the spoiler, no empty lines, corrected titles, weekday fixed items, IT under the economy), secrets out of the log; three owner files change, no settings or data migration
- [0.1.0-dev.11](./0.1.0-dev.11.md): the outlets by their registrable domain (stored ones merged at the first start), their feeds searched weekly and managed with `/feeds`, a clearer `/breakdown`, a new excluding group, notices tried again, fewer tries in an overload; `sources.json` and the search criteria change
- [0.1.0-dev.12](./0.1.0-dev.12.md): a few wrong references in the model's answers corrected instead of failing the run (the second model after two unusable answers, «Без оцінки» in `/breakdown`), feeds with comments after their end read; no settings, owner files or data migration
- [0.1.0-dev.13](./0.1.0-dev.13.md): the admin command `/clear <run id>`, which clears a run with everything it left; it needs MongoDB as a replica set; outlets get `addedByRun`; no settings, owner files or data migration
- [0.1.0-dev.14](./0.1.0-dev.14.md): the line under the post's header shows both ends of the run's window; `post-template.json` changes, and `0.1.0-dev.13` does not start with the new one; no settings or data migration
- [0.1.0](./0.1.0.md): the first final version: the product, a new installation by the guides, and the move of the VM from `0.1.0-dev.14`, where the merge into `main` deploys by the workflow Deploy for the first time
- [0.1.1](./0.1.1.md): the owner's findings after `0.1.0` (the subheader's wording, the footer's prompt told the moment, later tries of the model, the rest of a partly delivered post, the feed search); `post-template.json` changes; no new variable or data migration
- [0.2.0-dev.1](./0.2.0-dev.1.md): the skeleton of the service for many users beside the running process (web app, API, runner, store, queue, one command in containers); the process is unchanged, nothing is required and the VM stays on `0.1.1`
- [0.2.0-dev.2](./0.2.0-dev.2.md): a user's bots run in the service (API only), the process frozen and out of the root scripts (build it with `-w packages/bot`), Node.js 24, the repository renamed; the VM stays on `0.1.1`
- [0.2.0-dev.3](./0.2.0-dev.3.md): accounts with Amazon Cognito and the user cabinet, plan limits, the service's runs closer to `0.1.x`; required on a machine that runs the service: the sign-in's settings and a stop of the old-named stack; the VM stays on `0.1.1`
- [0.2.0-dev.4](./0.2.0-dev.4.md): the service's servers as code, HTTPS by Caddy and the deployment of every service with a rollback, the new settings of `deploy/service/.env.example`; required of the owner only: the first deployment by the guide of the service; nothing for a machine that only runs the process; the VM stays on `0.1.1`
- [0.2.0-dev.5](./0.2.0-dev.5.md): the core of the admin area (roles, users, bots and runs, the sign-up), the daily encrypted backup with the alarm, the sign-in with Google on the server, three database migrations; required of the owner of the service: the deployment, then section 7 of its guide and the first super-admin; nothing for a machine that only runs the process; the VM stays on `0.1.1`
- [0.2.0-dev.6](./0.2.0-dev.6.md): the fixes found on production and in the acceptance (the user menu, the Security page, the admin area's tables and role sections, the closed area's reason; the watch with Podman, `age` 1.4.0, stateless open ports); no database migration or new setting; required of the owner of the service: the deployment, then the watch turned on again and the alarm tried; nothing but taking the version for a machine that only runs the process; the VM stays on `0.1.1`
