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
- A new migration comes after the newest one on `develop` (`20261231120000_review_wait_rules` on 2026-12-23) and raises `REQUIRED_MIGRATION` in `database/schema-version.ts`.
- Prettier runs from the repository's root. `harness plan summary` also rewrites links in three `apps/*/README.md` and may touch `14.4.log.md`: revert that part.
- A change that touches secrets, sign-in, sessions or permissions is read by one Opus reviewer before its merge. An admin route that changes something is `@Audited`. What a user or an admin sees leaves a fragment in `changelog.d`.
- Changed pages are checked at 360 px and on the desktop, in both languages.
- Docker is started when off and never quit by a worker; the owner's local service, its images and its volumes are not touched, and the compose file is never built. The VM of `0.1.1` is never stopped, cleared or reused.
- Commit and push each working part, with the log's next step exact.
- The auto-merge is turned on after the last push, when the pull request's head is the branch's last commit; never on the claim, whose empty commit is green at once (#606 merged without its fix).
- A push with media may fail with HTTP 400: `git -c http.postBuffer=524288000 push` (14.2).

## Row 13 and row 14

- Before row 13: the worktrees of rows 11 and 12 that are still there are held only by their idle sessions in the app of the first account. Once those sessions are archived or that app is closed, `npm run --silent worktrees-clear -- <paths>`
  removes them; all of their work is merged. The disk had 25 GB free with them, and a worktree takes about 1.2 GB.
- 14.14 adds permissions, so it takes the Opus review. I-163 and 14.14 both change the sitemap's list: hidden content is never in it.
- 14.2 comes after 14.14, and its page stays hidden after the release.

## The cut of `0.2.5` (step 6)

- **Migrations:** `drop_delivery_retention_days` (it drops a column nobody reads before the new code runs; no user's data is lost), `written_posts_deleted_at`, `legal_acceptances`, `request_counts`, `waitlist_groups`, `review_wait_rules` (columns added to `run_reviews` and `items`, nothing rewritten), and `content_visibility` of 14.14 (a new table).
- **Before it:** the posts of previews, tests and channel tests start to be
  deleted after their days: count them first with the queries of [I-151](../issues/archived/I-151.log.md).
- **Values:** `LEGAL_OPERATOR_NAME` and `LEGAL_CONTACT_EMAIL`, without which nobody new can sign up, and `UMAMI_WEBSITE_ID` go from the owner's file to GitHub by `sync-github-env.mjs`. `SUPPORT_URL` stays empty until Q23 is answered.
  `SEARCH_INDEXING=on`, with `SEARCH_CONSOLE_CODE` optional, is the owner's choice of the day.
- **For the release note:** the testimonials are empty; `admit` needs `REDIS_URL`, which the API's container has; the API is reached through one proxy, and a second one in front needs `API_PROXY_HOPS=2`, a name that the deployment does not send yet
  (add it to `OPTIONAL` in `deploy/service/env.mjs` on that day); the content of 14.14 is hidden.
- **After it:** the guide of the owner's copied bot, whose step "Post" now reads not done (I-159); `/api/ready`; the runner's lines about the service's Telegram bot (I-150); the script and the statistics address of Umami against its own Edit page (I-162 took them from an example); the next run of `0.1.1` on the VM,
  whose log is kept before the release.

## The owner's, at a time of their choice

- **For the social project's page:** the organisation's consent, then the switch in the admin area; the Telegram link, if there will be one; whether `x.com/KukurikaMykola` is
  the organisation's or the leader's own, and the leader's name under the video, both read before the page is made visible.
- **For the landing page:** the six sample posts, written by hand and kept so by the owner on 2026-12-23, made again from real test runs some day ([the guide](../../operations/service-deployment.md#8-the-samples-of-the-landing-page)); they block no release; its texts read, the two videos (I-166), testimonials, the address of "Support us".
- **For 16.10:** "Run now" of the copied bot, its post in the test topic, its item limit raised from 100 to 300, and three days later that no post of the real channel is gone.
- **In other places:** Bot Management Mode in BotFather; the domain in Search Console; a merge queue for `develop` on GitHub, which would spare most of the repeated checks of a wide row.
- **At 16.9, beside its own list:** the legal drafts (data kept after erasure, liability, the words on Umami); the new colours of the buttons, the red and the green text; the waiting options of 24.4, among them that a user's Discard frees the items too when the bot frees them; a real post reviewed before publishing; the
  fix of I-144 against the real model, which no one has run yet (no worker holds a key).

## Not taken, and why

- Upstream, not reported yet: `harness plan summary` rewriting the links of `apps/*/README.md`, and `harness flow status` reading a merged `Plan:` line as a start. Reported: AndLD/harness-framework 278 (waves), 279 (a place for a project's own settings), 280 (the plan folder as documentation).
- Step 12 could stop needing step 11 (the worker of I-157): not taken, since 16.9 accepts the emails of 16.7 too.
