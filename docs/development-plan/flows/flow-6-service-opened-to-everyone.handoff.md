[← Flow 6](./flow-6-service-opened-to-everyone.md)

# Flow 6 — what the next orchestrator needs beside the log

Written on 2026-12-23, when the flow was paused to go on from another account, and brought up to date on 2026-12-25 for the same reason. It gathers what was spread over the log, the tasks' logs and the orchestrator's own notes. What is done and what comes next is
read from the [log](./flow-6-service-opened-to-everyone.log.md)'s tail and from `npm run --silent flow-waves -- 6`. Take a line out when it is settled; delete the file when the flow ends.

## How the owner wants the flow run

- **By waves**, with wide rows ([run-flow-waves](../../engineering/procedures/run-flow-waves.md)). "Continue flow 6" goes on in that mode.
- **Start workers without asking**, as sessions of the app; the command line only when the app refuses one, logged as a D0. The app refuses a start on a turn that an automated event began, and auto mode
  has denied some starts by the command line, which are then not tried another way. What works: on a turn begun by the owner's message, start the sessions of the later rows too, each told to answer "Ready" and to wait for a message
  that starts with "Go:", and release them by a message on any turn. A held session has its whole brief from the start; "Go:" adds only the facts of the moment.
- **Usage** is counted for each account: the week of account 1 stood at 80% on 2026-12-25 and says nothing of account 2. A point took about half a percent of a week on the plan Pro, and in row 30 about 3.5% of a 5-hour window, twice what the gate reckons.
- **A worker reports once, at its end.** Its worktree is cleared after its row; an env file in it never keeps it.
- **Production's values** are all in `deploy/service/.env.flow-6` of the owner's main checkout. No agent reads that file unless the owner allows the exact command, and none asks the owner for the values again. A task that adds a
  setting first compares its name with the [owner's list](../../operations/owner-preparation.md): 14.5 and 14.12 invented names and cost I-155 and I-162.
- **One record pull request per row,** not pushed again while it waits, since each push starts its checks over.
- **The repository stays public** (2026-12-23), the social project's material in it included, though the organisation is asked later.
- **The weekly stop of 90%** was lifted by the owner for rows 11 and 12 only, on the account of that time. Another account starts with the flow's own stops.

## Notes that every worker's brief carries, beside `harness flow prompt`

- The units that run at the same time, and that conflicts in shared files are expected: merge `origin/develop`, resolve, `npm ci`, push; never wait for another unit.
- Node 24 in every shell; first `npm ci`, `npm run generate -w packages/modules`, `npm run build`. The push hook needs Docker and runs every workspace's tests: group the pushes, and never run two full test runs at once.
- A new migration comes after the newest one on `develop` (`20270101080000_bot_source_private` on 2026-12-25; give each unit of a row a later stamp of its own) and raises `REQUIRED_MIGRATION` in `database/schema-version.ts`.
- Prettier runs from the repository's root. `harness plan summary` also rewrites links in three `apps/*/README.md` and may touch `14.4.log.md`: revert that part.
- A change that touches secrets, sign-in, sessions or permissions is read by one Opus reviewer before its merge. An admin route that changes something is `@Audited`. What a user or an admin sees leaves a fragment in `changelog.d`.
- Changed pages are checked at 360 px and on the desktop, in the three languages; `apps/web/e2e/phone-width.spec.ts` fails for a new page with no visit in it. The web's typecheck, lint and build make the types of the API client (I-175); `npm run generate:api-client` does it by hand.
- "You build ONE id only, <id>, of step 10b; the other ids are other workers'", since the prompt of the step lists all of its ids. One integration test of the notices fails now and then by chance (I-178): push again, never skip the hook.
- Docker is started when off and never quit by a worker; the owner's local service, its images and its volumes are not touched, and the compose file is never built. The VM of `0.1.1` is never stopped, cleared or reused.
- Commit and push each working part, with the log's next step exact.
- Before a push, read the machine's load and wait while it is above 25, for up to 10 minutes: with several workers the hook's tests run out of time and fail though they pass alone. Stop the test servers that your end-to-end runs started. Do it by the port: only a `node` process that holds the named port. Never kill every listening process of your worktree, since the session's own `claude` process listens there too (I-193 ended itself so twice), and no `pkill -f`.
- In auto mode the app refuses the CI auto-fix (`set_monitor`): go on without it, turn on `gh pr merge <n> --auto --squash` after the last push, and see the pull request merged. A refused permission is not got around; it is said in the report.
- Never `--no-verify`, never git's hooks pointed elsewhere, no force-push, no attribution lines in commits or pull requests.
- `playwright.config.ts` matches `bots-library\.spec\.ts` unanchored: a spec whose name ends so joins the chain of the public library, whose two projects run one after the other.
- The auto-merge is turned on after the last push, when the pull request's head is the branch's last commit; never on the claim, whose empty commit is green at once (#606 merged without its fix).
- A push with media may fail with HTTP 400: `git -c http.postBuffer=524288000 push` (14.2).

## Row 31: what each brief says

Beside `harness flow prompt 6 10b` narrowed to the one id, and the notes above. The four run at once; the workers branch from `origin/develop` after a fetch, since the app cuts a worktree from `main`. The sessions held for this row by account 2 are given up.

- **For all:** the newest migration on `develop` is `20270101080000_bot_source_private`. The end-to-end specs run on this machine with the installed Chrome (`playwright.config.ts`); a missing Chromium is no reason to leave them to the CI. What the public sees is said in one place (`snapshotSettingsOf` and `SNAPSHOT_SETTING_KEYS` in the contracts, `snapshot-content.ts` and `public-view.ts` of the module), and whether a bot is public in another (`isPublic` in `public-rule.ts`, `publicBotWhere`); see the [log of I-199](../issues/archived/I-199.log.md).
- **I-193** (8 SP, stamp `20270101090000`, an Opus review of what may leak): widen `SNAPSHOT_SETTING_KEYS`, which the fingerprint follows; the names of the secrets by `secretUsesOf` and `secretNamesOfRequest` of the contracts. A feed whose use or entry is private (`BotEntry.private`) is left out of every list of the configuration, since `PublicSources` covers the library's sources alone. A copy says to which host the value of each secret goes before it asks for it, and fills in none (D2 of 2026-12-25). The search matches the raw name and description: once the texts are shown as typed, say in the log whether that still tells anything hidden. Keep the roles and test ids of the publishing page where possible, for I-195. Say what `0.2.7` does with what is stored, and the way back.
- **I-194** (2 SP, stamp `20270101100000`, an Opus review): a picture is served while a public snapshot of its bot shows its key. The limit of I-198 counts the pictures too.
- **I-195** (2 SP, no migration): read `library-snapshot.spec.ts` of I-199 first, so that nothing is written twice. Approving and rejecting send `{snapshotId, decidedAt}`. Find things by role and test id and not by long sentences, since I-193 changes the words; merge `develop` and run the spec once more before the last push. A defect found is fixed when small, else it becomes an issue; no test is weakened.
- **I-200** (2 SP, stamp `20270101110000`): the notice names the bot by the name of its public snapshot, never the admin; the log of 25.7 says what `0.2.7` does with an unknown kind.

## The orchestrator's own ways

- **A record** is made in a worktree of its own, on a fresh branch from `origin/develop`, documents only, one pull request for a row: its starts are logged at once in the branch, and it is pushed when the row is done. After its squash merge the next branch starts from `origin/develop` again.
- **A merge is checked** by comparing the merge commit with the pull request's head (`git diff --shortstat` of the two is empty) and by its checks; then the unit's end is logged and what it leaves for the note of the release goes into this file.
- **The log's times** are read from the clock at the moment of writing. After the unit's end the worktrees are cleared by `npm run --silent worktrees-clear -- <paths>`, never that of a held session.
- **Production is read** by `ssh -o BatchMode=yes -i ~/.ssh/quaerentor-production ubuntu@quaerentor.dpdns.org` and by selects through `podman exec -i -w /app quaerentor-server-api-1 node -` with `pg`; never an email, a token, a key or a channel is printed, and nothing is changed without the owner's word.

## The cut of `0.2.8`: what the worker's brief says beside `harness flow prompt 6 10c`

- A worktree of its own, the branch `release/0.2.8` from `origin/develop` after a fetch. Read the procedure `release`, `docs/operations/releasing.md` and the note of `0.2.7`, whose form and three readers this one follows; the release is a big one. If `origin/main` holds commits that `develop` lacks, merge it into the release branch; nothing else but fixes is merged there.
- The note is written against the code and not only the fragments; it settles every point of the part below, each checked and not assumed, and what an existing user notices at once (everyone accepts the legal texts again). A fragment that is out of date is corrected.
- `SEARCH_INDEXING` and `SUPPORT_URL` stay unset; the samples of the landing page are written by hand and block nothing. The worker runs nothing on production or in AWS and opens no env file but `.env.example`.
- The worker opens the release pull request into `main`, ready, waits for its checks in the foreground and reports once. It never merges, never turns on auto-merge there, never tags.
- **Then the orchestrator:** checks the note against the changes, reads production's legal versions once more, syncs the values by `deploy/sync-github-env.mjs` with `--exclude SUPPORT_URL` (a dry run first, names only), merges by a merge commit between two scheduled runs (`0.1.1` at 07:00 and 19:00, the service's bots at 16:00, 20:07 and 21:09, the time of Kyiv), tags from a worktree with `npm ci` and `generate` done, watches the deployment, brings `main` back into `develop` from a branch of its own by a merge commit, and looks at the first runs.

## `0.2.8`, planned with the owner on 2026-12-24

- **Read the entries of 2026-12-25 in the log,** from the stop at 09:28 on: the owner's decisions on the bots library, which I-193 to I-200 hold. The owner calls the two rows left "the first wave" and "the second wave"; in the map they are rows 30 and 31.
- **The rows run by the owner's word of 2026-12-25** ("Run both remaining waves of `0.2.8` without asking me, then stop before the cut"): row 30 is done, row 31 follows. **One word is still waited for:** that `0.2.8` is complete, before its cut (10c). The owner may add more points before it.
- **Settled by the owner on 2026-12-25:** the posts of the public run history are never filtered by their sources, private or not published yet; the author hides the whole history instead. Not a defect, and not to be raised again.
- **Keep to a few big releases** (the owner): what is found goes into the open release, and is not split off for its size.
- **Asked and not answered:** what the owner did, or what the page said, when the password of a sign-up did not work (I-183). The worker starts without it.
- **At the cut,** beside what the procedure asks, the note settles: the emails of 16.7, which are only logged until the owner sets the values; each optional name of the emails, with the combinations that stop the API or the deployment; going back to `0.2.7`, whose strict reading refuses each new field of a bot's settings (the tags of 25.1, the limit of I-189) and knows none of the new kinds of notices (`admin.bot_unreadable` and those of phase 25), and what then becomes of the keys of a bot; that the reading of I-179 helps only from `0.2.8` on; that the new legal texts of 25.9 ask everyone to accept again (version `2026-12-25`; production stored no legal version of its own on 2026-12-25, to be read once more before the cut); the migrations; whether the process of the VM of `0.1.1` changed; and whether the storage of files is set on production, since the images of 25.2 need it.
- **Known for the note already:** every bot saved by `0.2.8` holds `tags`, even empty, and `0.2.7` refuses it, so going back needs `jsonb - 'tags'` on `bot_versions` and `bot_drafts` (the [log of 25.1](../phases/phase-25-bots-library/25.1.log.md)). After the cut: the first page views in Umami (I-181), and whether an admin's override hides the new texts of the social project's page (I-182).
- **"Support us" stays hidden** (the owner, 2026-12-24): the environment `production` has no `SUPPORT_URL`. The owner's file of production's values may still name it, so a sync at the cut passes `--exclude SUPPORT_URL` until the owner says otherwise. The page is `https://ko-fi.com/quaerentor`.
- **For the note, from I-192:** at a deployment the API and the runner end about a second after the stop signal with code 0, and no longer after 10 s by a kill, so a deployment is up to about 20 s shorter; no setting and no migration, and going back to `0.2.7` brings the wait back.
- **For the note and the cut, from row 26:** the images of the bots need `FILES_*`, which production has (the five names are set, read on 2026-12-25) (25.2). A topic's limit is stored only when set, and `0.2.7` refuses just those bots; the SQL is in the log of I-189 and was never run on a copy. After going back to `0.2.7` a bot with keys of its own runs silently on the account's, and the old private key is kept until `0.2.8` has rotated `bot_api_keys` (I-188). The migration `20270101000000_bots_library_search` makes the extension `pg_trgm`; read on production on 2026-12-25 by selects: the database offers version 1.6, it is a trusted extension, and the service's user may create in the database, so the migration can make it (25.3).
- **For the note, from row 27:** an admin who is not a super-admin sees the page of the bots library only after a super-admin gives their role `bots_library.view` and `bots_library.manage` (25.7). `0.2.7` does not know the four new notices of 25.7: a row with no words in the bell, and an email job that may fail; read from its code, not run. After going back to `0.2.7` every bot of a user on the service's keys runs on that user's own keys again, silently, or fails with "no key"; and the limits of the test mode saved by `0.2.8` are ignored until an admin saves them again (13.21, its log).
- **For the note, from row 28:** `0.2.7` reads nothing of the review (25.10) nor of the hidden samples (25.8), so going back needs no SQL for them; three more notices are unknown to it (`bot.library_approved`, `bot.library_rejected`, `admin.bot_awaits_library_review`), as the four of 25.7. The migration `20270101050000_bots_library_review` drops the column `changed_since_approval`, which only `develop` had. A bot marked for the landing page stands there within a minute.
- **For the note, from row 30:** a request with `{secret:NAME}` in its address, query or body makes the bot unreadable to `0.2.7`, which then stops the schedules and the retention of **every** bot; the SQL that turns the braces into brackets, to be run before `0.2.7` starts, is in the [log of I-196](../issues/archived/I-196.log.md) and was never run on a copy. The snapshots (I-199), the private mark (I-197: `0.2.7` shows such a source as any other) and the limit (I-198) need nothing. No new value is needed on production; `LIBRARY_PAGES_PER_MINUTE` and `LIBRARY_REQUESTS_PER_MINUTE` are optional. The secret headers are gone: a stored one is read as a header with a variable.
- **After the cut, from I-198:** see behind the real Caddy that the limit counts the visitor's address and not the web's, or everyone shares one limit of 120 pages a minute.
- **Low risks not taken, from row 30:** an outside service may redirect to a host whose name holds a value it was sent, and the log would name that host (I-196); the search of the library matches the raw name and description (I-199); a source that an admin rejects stays in a snapshot until the next update (I-199).
- **Open, for after `0.2.8`, from 25.9:** `admin-legal.spec.ts` failed twice beside other tests and passed alone.
- **For the acceptance (16.9), from I-190:** one real post with a flag and with an emoji of a skin tone, sent to a test channel.
- **For the acceptance (16.9), from 13.21:** the switch tried once on production with a test user and a real key of the service.
- **Open, for after `0.2.8`:** the open routes of the bots library get a limit by I-198, the others have none (25.1). Nor has the route of a bot's profile, and with the review on each asking tells the admins again, so a script could fill their bell (25.10).
- **After it:** steps 7 to 12 of the owner's sitting in AWS ([identity, section 12](../../operations/identity.md#12-the-emails-through-amazon-ses-the-owners-sitting-task-167)); then the acceptance (step 12). Umami measured nothing before I-181, so its numbers begin with `0.2.8`.

## After `0.2.5`, released on 2026-12-23

- **Still to look at:** the first hourly pass of the retention; the guide of the owner's copied bot, whose step "Post" now reads not done (I-159); the runner's lines about the service's Telegram bot (I-150);
  the script and the statistics address of Umami against its own Edit page (I-162 took them from an example).
- **After `0.2.7`, released on 2026-12-24:** going back to `0.2.6` is safe only while no bot was saved by `0.2.7` ([note](../../migrations/0.2.7.md), I-179); otherwise the way is forward. Looked at on 2026-12-25: the service's three runs of that day (16:00, 20:07, 21:09) were published, and so were those of `0.1.1` at 19:00 and at 07:00 the next day; Tavily still answers `0.1.1` with status 432.
- **After `0.2.6`, released on 2026-12-24:** a short planned maintenance is still to be tried on production by an admin; the admin pages need the owner's sign-in. **At a later cut:** the clean-up of the candidates can be turned on by `SERVICE_CANDIDATES_CLEANUP_ENABLED=true` in the environment `production` (I-176), which deletes old records and so is the owner's word; `SEARCH_INDEXING=on` is still the owner's choice of the day, `SUPPORT_URL` stays unset (below). Going back to `0.2.5` leaves the minute's job of the maintenance in Redis, which `0.2.5` fails each minute ([note](../../migrations/0.2.6.md)). A second proxy in front needs `API_PROXY_HOPS=2`, a name to add to `OPTIONAL` in `deploy/service/env.mjs` on that day. The pull request that brings `main` back comes from a branch of its own that joins `develop`, since `main` cannot be updated (#634, replaced by #635).
  The tag is pushed from a worktree with `npm ci` and `generate` done, since the hook runs the tests; `main` goes back into `develop` by its own pull request, a merge commit. A push of an image that ends in "unknown blob" is the
  registry's: `gh run rerun <run id> --failed`.
- **The guide of the samples** (service-deployment, section 8) and the text of 21.11 still describe the landing page's samples as made from runs, while they are written by hand.

## The owner's, at a time of their choice

- **For the social project's page:** the organisation's consent, then the switch in the admin area; the Telegram link, if there will be one; whether `x.com/KukurikaMykola` is
  the organisation's or the leader's own, and the leader's name under the video, both read before the page is made visible.
- **For the landing page:** the six sample posts, written by hand and kept so by the owner on 2026-12-23, made again from real test runs some day ([the guide](../../operations/service-deployment.md#8-the-samples-of-the-landing-page)); they block no release; its texts read, the two videos (I-166), testimonials.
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
