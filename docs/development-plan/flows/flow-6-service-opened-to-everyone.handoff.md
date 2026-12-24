[← Flow 6](./flow-6-service-opened-to-everyone.md)

# Flow 6 — what the next orchestrator needs beside the log

Written on 2026-12-23, when the flow was paused to go on from another account. It gathers what was spread over the log, the tasks' logs and the orchestrator's own notes. What is done and what comes next is
read from the [log](./flow-6-service-opened-to-everyone.log.md)'s tail and from `npm run --silent flow-waves -- 6`. Take a line out when it is settled; delete the file when the flow ends.

## How the owner wants the flow run

- **By waves**, with wide rows ([run-flow-waves](../../engineering/procedures/run-flow-waves.md)). "Continue flow 6" goes on in that mode.
- **Start workers without asking**, as sessions of the app; the command line only when the app refuses one, logged as a D0. The app refuses a start on a turn that an automated event began.
- **A worker reports once, at its end.** Its worktree is cleared after its row; an env file in it never keeps it.
- **Production's values** are all in `deploy/service/.env.flow-6` of the owner's main checkout. No agent reads that file unless the owner allows the exact command, and none asks the owner for the values again. A task that adds a
  setting first compares its name with the [owner's list](../../operations/owner-preparation.md): 14.5 and 14.12 invented names and cost I-155 and I-162.
- **One record pull request per row,** not pushed again while it waits, since each push starts its checks over.
- **The repository stays public** (2026-12-23), the social project's material in it included, though the organisation is asked later.
- **The weekly stop of 90%** was lifted by the owner for rows 11 and 12 only, on the account of that time. Another account starts with the flow's own stops.

## Notes that every worker's brief carries, beside `harness flow prompt`

- The units that run at the same time, and that conflicts in shared files are expected: merge `origin/develop`, resolve, `npm ci`, push; never wait for another unit.
- Node 24 in every shell; first `npm ci`, `npm run generate -w packages/modules`, `npm run build`. The push hook needs Docker and runs every workspace's tests: group the pushes, and never run two full test runs at once.
- A new migration comes after the newest one on `develop` (`20261231200000_legal_versions` on 2026-12-23; give each unit of a row a stamp of its own) and raises `REQUIRED_MIGRATION` in `database/schema-version.ts`.
- Prettier runs from the repository's root. `harness plan summary` also rewrites links in three `apps/*/README.md` and may touch `14.4.log.md`: revert that part.
- A change that touches secrets, sign-in, sessions or permissions is read by one Opus reviewer before its merge. An admin route that changes something is `@Audited`. What a user or an admin sees leaves a fragment in `changelog.d`.
- Changed pages are checked at 360 px and on the desktop, in both languages.
- Docker is started when off and never quit by a worker; the owner's local service, its images and its volumes are not touched, and the compose file is never built. The VM of `0.1.1` is never stopped, cleared or reused.
- Commit and push each working part, with the log's next step exact.
- The auto-merge is turned on after the last push, when the pull request's head is the branch's last commit; never on the claim, whose empty commit is green at once (#606 merged without its fix).
- A push with media may fail with HTTP 400: `git -c http.postBuffer=524288000 push` (14.2).

## After `0.2.5`, released on 2026-12-23

- **Still to look at:** the first hourly pass of the retention; the guide of the owner's copied bot, whose step "Post" now reads not done (I-159); the runner's lines about the service's Telegram bot (I-150);
  the script and the statistics address of Umami against its own Edit page (I-162 took them from an example).
- **After `0.2.7`, released on 2026-12-24:** going back to `0.2.6` is safe only while no bot was saved by `0.2.7` ([note](../../migrations/0.2.7.md), I-179); otherwise the way is forward. To look at: the service's runs from 16:00 and the run of `0.1.1` at 19:00 on that day.
- **After `0.2.6`, released on 2026-12-24:** a short planned maintenance is still to be tried on production by an admin; the admin pages need the owner's sign-in. **At a later cut:** the clean-up of the candidates can be turned on by `SERVICE_CANDIDATES_CLEANUP_ENABLED=true` in the environment `production` (I-176), which deletes old records and so is the owner's word; `SEARCH_INDEXING=on` is still the owner's choice of the day, `SUPPORT_URL` waits for Q23. Going back to `0.2.5` leaves the minute's job of the maintenance in Redis, which `0.2.5` fails each minute ([note](../../migrations/0.2.6.md)). A second proxy in front needs `API_PROXY_HOPS=2`, a name to add to `OPTIONAL` in `deploy/service/env.mjs` on that day. The pull request that brings `main` back comes from a branch of its own that joins `develop`, since `main` cannot be updated (#634, replaced by #635).
  The tag is pushed from a worktree with `npm ci` and `generate` done, since the hook runs the tests; `main` goes back into `develop` by its own pull request, a merge commit. A push of an image that ends in "unknown blob" is the
  registry's: `gh run rerun <run id> --failed`.
- **The guide of the samples** (service-deployment, section 8) and the text of 21.11 still describe the landing page's samples as made from runs, while they are written by hand.

## The owner's, at a time of their choice

- **For the social project's page:** the organisation's consent, then the switch in the admin area; the Telegram link, if there will be one; whether `x.com/KukurikaMykola` is
  the organisation's or the leader's own, and the leader's name under the video, both read before the page is made visible.
- **For the landing page:** the six sample posts, written by hand and kept so by the owner on 2026-12-23, made again from real test runs some day ([the guide](../../operations/service-deployment.md#8-the-samples-of-the-landing-page)); they block no release; its texts read, the two videos (I-166), testimonials, the address of "Support us".
- **For 16.10:** "Run now" of the copied bot, its post in the test topic, its item limit raised from 100 to 300, and three days later that no post of the real channel is gone.
- **In the sitting of 16.7, in AWS:** the key that resets a person's multi-factor sign-in ([identity, section 11](../../operations/identity.md)), its two values sent to production by I-171.
- **For `0.1.1`:** Tavily answers its searches with status 432 since 2026-12-22 at the latest; its plan's limit is the likely cause, to be read in the account.
- **In other places:** Bot Management Mode in BotFather; the domain in Search Console; a merge queue for `develop` on GitHub, which would spare most of the repeated checks of a wide row.
- **At 16.9, beside its own list:** the legal drafts (the cookie notice of 14.11, new; data kept after erasure, liability, the words on Umami); the new colours of the buttons, the red and the green text; the waiting options of 24.4, among them that a user's Discard frees the items too when the bot frees them; a real post reviewed before publishing; the
  fix of I-144 against the real model, which no one has run yet (no worker holds a key); ten real posts in Russian (I-92), by the two commands in [its log](../issues/archived/I-92.log.md), with the owner's key.

## Not taken, and why

- Upstream, not reported yet: `harness plan summary` rewriting the links of `apps/*/README.md`, and `harness flow status` reading a merged `Plan:` line as a start. Reported: AndLD/harness-framework 278 (waves), 279 (a place for a project's own settings), 280 (the plan folder as documentation).
- From row 19: `POST /session` has no limit for an address (Cognito's own limit and the notice of I-105 stand); a legal notice that failed to go out is logged and not tried again (I-154); a stored secret that does not open stops its whole store in `rotate-secrets` (I-124).
- From row 22: the editor of the legal versions has no field for Russian, so a version published there shows its Ukrainian text to a reader in Russian (I-91); outlets whose country was not established are named in the log of [I-94](../issues/archived/I-94.log.md) and are not left out.
- From row 21: the count of data requests "held back" of a day lives in the memory of one process, so a restart loses it (I-172).
- Step 12 could stop needing step 11 (the worker of I-157): not taken, since 16.9 accepts the emails of 16.7 too.
