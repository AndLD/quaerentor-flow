[← Flow 6](./flow-6-service-opened-to-everyone.md)

# Flow 6 — what the next orchestrator needs beside the log

Written on 2026-12-23, when the flow was paused to go on from another account, and brought up to date on 2026-12-26 and on 2026-12-31, when it was written for another account again. It gathers what was spread over the log, the tasks' logs and the orchestrator's own notes. What is done and what comes next is
read from the [log](./flow-6-service-opened-to-everyone.log.md)'s tail and from `npm run --silent flow-waves -- 6`. Take a line out when it is settled; delete the file when the flow ends.

## To go on from here (2026-12-31, evening)

The flow goes on in a **new session on the owner's second account**, since the week of account 1 stands at 99%. Nothing is half done: no worker runs, and nothing of 0.2.17 is built.

- **The owner's word, of 2026-12-31 18:16:** "to do the checks you prevented to launch and to continue flow 6, start and cut of 0.2.17 without asking me". It ends the hold of 0.2.17: its eight tasks (I-243 to I-250, step 10v), then its cut (10w) with the merge into `main` and the deployment, on the terms of `0.2.15` and `0.2.16`: every required check green, no bypass, away from the runs of the bots, the look at production after it. It covers nothing else. The flow stops after it; **flow 3 (`0.3.0`) starts only when the owner asks**.
- **Where it stands:** `0.2.16` is on production since 2026-12-31 09:54 (the tag `v0.2.16`), on one Lightsail machine in AWS at `https://quaerentor.com`. The old Oracle server is deleted, so there is no way back to it.

**First, the checks that were left:**

1. **The runs of the evening of 2026-12-31,** from 18:06 (published, seen; `sud.ua` answers 403 to AWS, which is known): 19:06, 20:09 and 21:09, the last with the most searches of Google News, then 11:12 of each day. By the read-only access to production (the owner's leave: SSH, selects, the runners' logs; never an email, a token or a channel printed): each run published on its minute, the searches left out by source and reason, the memory of the runner. More than one search in five refused by Google News goes to the owner with a proposal.
2. **The night's backups** of 2027-01-01 and later, by themselves at 03:15 UTC.
3. **A restore of one backup,** by the owner, since it needs their login at Oracle and their `age` key: [section 7, step 7](../../operations/service-deployment.md#7-backups-and-the-watch) of the guide, into a scratch Postgres on their machine, never the real database. Give them the exact commands; the date goes into the log.
4. Then the facts of the move are filled in the guide and **16.12 is closed**. 16.13 has only HSTS left (not before 2027-01-07): move it to a small task and close 16.13.

**Then `0.2.17`,** by waves:

- **The checks do not hold it up:** step 10v needs 10s alone, which is done. The command shows row 65 as the current one until 16.12 is closed, and that waits for the owner's restore: start row 70 (I-243, I-244, I-246 to I-249) all the same, then row 71 (I-245, I-250), and log it as a D0 decision. Read I-243 to I-250 themselves; the owner's answers are in them.
- **Start new sessions for all of them.** The five held ones (I-243 to I-246 and the cut) belong to account 1, have built nothing and cannot be reached from another account; their worktrees (`i-243-…`, `i-244-…`, `i-245-…`, `i-246-…`, `cut-0-2-17-…`) are cleared by `worktrees-clear`, which looks before it removes, once the owner has archived those sessions. The brief of the cut names all eight ids.
- The gate of account 2 is read anew: its stops are 95% of 5 hours and 98% of a week.

**Waits for others, and holds up nothing of `0.2.17`:**

- **AWS on the emails (16.7):** it asked for more on 2026-12-31, and the owner answered in the support case; they paste its answer. A grant: the plan of step 11 of [the guide](../../operations/identity.md) is shown to the owner before it is applied. A refusal: Resend, about 3 SP. No second request while the case is open.
- **The preparation of flow 3** is done but for that; its state is in [flow 3](./flow-3-payments-and-support.md). The connectors of Cloudflare and Sentry belong to account 1: connect them anew only when a step needs them, and every change of DNS is shown to the owner first.

- **If Google News refuses AWS in the runs:** first the limits of the page of outside reads and Bing News of `0.2.16`; a machine at another provider is the owner's decision.
- **The machine in AWS deletes itself** on 2027-05-24 at 12:00 UTC, with a reminder by email on 2027-04-24; before it the owner chooses the next place, and on the same day whether the emails stay at Amazon SES or move to a free provider (16.7). That AWS's scheduler really does it is not proven by any test ([the guide](../../operations/hosting.md#6-a-server-in-aws)): look on that day.
- **Never apply a whole plan of `deploy/terraform/hosting`:** the owner's values still name the E5, and it would be made again.
- **A release leaves the bot 0.1.1 alone** (the owner, 2026-12-31): from the merge of `0.2.17` into `main` on, `deploy.yml` updates and restarts it only by hand on `main` with `what=news-bot`. Until that merge `main` has the old workflow, so no run of Deploy is started there by hand. At the cut of `0.2.17`, see the job `deploy` skipped and the bot's start time unchanged.
- **Before going back to `0.2.15`:** the way back to `0.2.15` needs **two** scripts, `docs/operations/going-back-bing-news.sql` (28.6, 28.7) and `docs/operations/going-back-taking-sources.sql` (28.8); the log of 28.9 names the first alone; Bing News is off in new bots, and the starter sets are empty.
- **Waits for the owner's word:** a bot made from a sentence starts with one search a run whatever the number of its queries, so its runs fail until its search settings are saved once (the log, 2026-12-29); the fix was offered for `0.2.13`, which goes out without it.
- **Open, from the look of 2026-12-28, no issue yet:** the alarm `jobs-piling-up` since 20:15 (ten failed jobs in the queues): which they are is read in the admin area, on the page of the queues; a failed job leaves no line in the runner's log.
- **Google News answers 429** (too many requests) to some bots in their scheduled runs, about 2% of the requests; measured in [record 0015](../cross-cutting/decisions/0015-reading-from-outside.md) and answered by `0.2.15`. Until then each such bot goes on with its other sources and raises an alarm of its own.
- **Before going back to `0.2.13`:** nothing to undo ([the note](../../migrations/0.2.14.md#how-to-go-back)).
- **Before going back to `0.2.12`:** the ordered list of [the note](../../migrations/0.2.13.md#how-to-go-back); two intro videos were kept at the release, so its step of the ten videos is not needed.
- **After `0.2.13`:** a release drops `bot_profiles.landing_order` and its index, which are kept only for the way back (I-234).
- **By hand, the owner's:** the look of I-224 in their own Chrome, with a sign-in saved for the website; the four steps are in [its log](../issues/archived/I-224.log.md), with the fallback if a form still fills.
- **Open, no issue yet, from `0.2.10`:** two tests that fail now and then (the "too many pages" test of `bots-library.spec.ts`, `bot-drafts.test.ts`), and the push hook's 30 s, which several workers at once run out of; the open state of `BOT_HISTORY_FOR_USERS` is not tested over HTTP.
- **Start new sessions,** Sonnet 5.5 at high effort, permissions auto, a worktree each, `source_branch: "develop"`. A session for a later row is opened on a turn that the owner's message begins, and held until "Go:".
- **Usage:** the gate reckons too little. The rows 35 to 39 took 4 to 5% of a 5-hour window and 0.5 to 0.7% of a week a point, on the plan Pro. The owner let account 1 pass the weekly stop of 90%; for account 2 the weekly stop is 98% since 2026-12-27, by their word (`usage.stopAt.weekly` of the flow); the 5-hour stop is 95% since the same day.
- **The brief of each worker:** the unit alone, of its step (10p or 10r); a fetch and a branch from `origin/develop`; then `AGENTS.md`, the output of `harness flow prompt 6 <step>` narrowed to the unit, the section "Notes that every worker's brief carries" below, its own task or issue file, `start-task` (the claim first); done means merged with green checks and recorded; it waits for the checks in the foreground and reports once.
- **The look at production of the evening of 2026-12-26 is made** (the log, 21:19): the first three runs on `0.2.8` and that of `0.1.1` are published, no errors.
- **Worktree to clear:** `27-3-admin-readers-cd2262` (27.3, merged), when no shell holds it any more.
- **From I-216's review, no issue yet:** the address that an old version shows is I-218, by the owner's word; points 1 to 3 of its log are the host of a private feed alone, and 4, 6 and 7 are the owner's.
- **From I-218's review** ([log](../issues/archived/I-218.log.md)): points 1 to 3 are [I-219](../issues/archived/I-219.md), for `0.2.10` (step 10f), by the owner's word of 2026-12-27. Point 4, a public feed on the host of a private outlet, is the owner's to decide.

## How the owner wants the flow run

- **By waves**, with wide rows ([run-flow-waves](../../engineering/procedures/run-flow-waves.md)). "Continue flow 6" goes on in that mode.
- **Start workers without asking**, as sessions of the app; the command line only when the app refuses one, logged as a D0. The app refuses a start on a turn that an automated event began, and auto mode
  has denied some starts by the command line, which are then not tried another way. What works: on a turn begun by the owner's message, start the sessions of the later rows too, each told to answer "Ready" and to wait for a message
  that starts with "Go:", and release them by a message on any turn. A held session has its whole brief from the start; "Go:" adds only the facts of the moment.
- **Usage** is counted for each account: the week of account 1 stood at 87% after row 31 on 2026-12-25 (it resets on 2026-12-29), and says nothing of account 2. A point took about half a percent of a week on the plan Pro, and in row 30 about 3.5% of a 5-hour window, twice what the gate reckons.
- **A worker reports once, at its end.** Its worktree is cleared after its row; an env file in it never keeps it.
- **Production's values** are all in `deploy/service/.env.flow-6` of the owner's main checkout. No agent reads that file unless the owner allows the exact command, and none asks the owner for the values again. A task that adds a
  setting first compares its name with the [owner's list](../../operations/owner-preparation.md): 14.5 and 14.12 invented names and cost I-155 and I-162.
- **One record pull request per row,** not pushed again while it waits, since each push starts its checks over.
- **The repository stays public** (2026-12-23), the social project's material in it included, though the organisation is asked later.
- **The weekly stop of 90%** was lifted by the owner for rows 11 and 12 only, on the account of that time. Another account starts with the flow's own stops, whose weekly one is 98% since 2026-12-27.

## Notes that every worker's brief carries, beside `harness flow prompt`

- The units that run at the same time, and that conflicts in shared files are expected: merge `origin/develop`, resolve, `npm ci`, push; never wait for another unit.
- Node 24 in every shell; first `npm ci`, `npm run generate -w packages/modules`, `npm run build`. The push hook needs Docker and runs every workspace's tests: group the pushes, and never run two full test runs at once.
- A new migration comes after the newest one on `develop` (`20270107130000_starter_sets` on 2026-12-31; give each unit of a row a later stamp of its own) and raises `REQUIRED_MIGRATION` in `database/schema-version.ts`.
- Prettier runs from the repository's root. `harness plan summary` also rewrites links in three `apps/*/README.md` and may touch `14.4.log.md`: revert that part.
- A change that touches secrets, sign-in, sessions or permissions is read by one Opus reviewer before its merge. An admin route that changes something is `@Audited`. What a user or an admin sees leaves a fragment in `changelog.d`.
- Changed pages are checked at 360 px and on the desktop, in the six languages; `apps/web/e2e/phone-width.spec.ts` fails for a new page with no visit in it. The web's typecheck, lint and build make the types of the API client (I-175); `npm run generate:api-client` does it by hand.
- "You build ONE id only, <id>, of step <step>; the other ids are other workers'", since the prompt of the step lists all of its ids. One integration test of the notices fails now and then by chance (I-178): push again, never skip the hook.
- Docker is started when off and never quit by a worker; the owner's local service, its images and its volumes are not touched, and the compose file is never built. The VM of `0.1.1` is never stopped, cleared or reused.
- Commit and push each working part, with the log's next step exact.
- Before a push, read the machine's load and wait while it is above 25, for up to 10 minutes: with several workers the hook's tests run out of time and fail though they pass alone. Stop the test servers that your end-to-end runs started. Do it by the port: only a `node` process that holds the named port. Never kill every listening process of your worktree, since the session's own `claude` process listens there too (I-193 ended itself so twice), and no `pkill -f`.
- In auto mode the app refuses the CI auto-fix (`set_monitor`): go on without it, turn on `gh pr merge <n> --auto --squash` after the last push, and see the pull request merged. A refused permission is not got around; it is said in the report.
- Never `--no-verify`, never git's hooks pointed elsewhere, no force-push, no attribution lines in commits or pull requests.
- `playwright.config.ts` matches `bots-library\.spec\.ts` unanchored: a spec whose name ends so joins the chain of the public library, whose two projects run one after the other.
- The auto-merge is turned on after the last push, when the pull request's head is the branch's last commit; never on the claim, whose empty commit is green at once (#606 merged without its fix).
- A push with media may fail with HTTP 400: `git -c http.postBuffer=524288000 push` (14.2).

## The orchestrator's own ways

- **A record** is made in a worktree of its own, on a fresh branch from `origin/develop`, documents only, one pull request for a row: its starts are logged at once in the branch, and it is pushed when the row is done. After its squash merge the next branch starts from `origin/develop` again.
- **A merge is checked** by comparing the merge commit with the pull request's head (`git diff --shortstat` of the two is empty) and by its checks; then the unit's end is logged and what it leaves for the note of the release goes into this file.
- **The log's times** are read from the clock at the moment of writing. After the unit's end the worktrees are cleared by `npm run --silent worktrees-clear -- <paths>`, never that of a held session.
- **Production is read** by `ssh -o BatchMode=yes -i ~/.ssh/quaerentor-production ubuntu@quaerentor.com` and by selects through `podman exec -i -w /app quaerentor-server-api-1 node -` with `pg`; never an email, a token, a key or a channel is printed, and nothing is changed without the owner's word.

## The cut of a release: what the worker's brief says beside `harness flow prompt 6 <step>`

- A worktree of its own, the branch `release/<version>` from `origin/develop` after a fetch. Read the procedure `release`, `docs/operations/releasing.md` and the note of `0.2.8`, whose form, readers and one ordered list for going back the next note follows.
- The note is written against the code and not only the fragments; it settles every point marked "For the note" below, each checked and not assumed, and what an existing user notices at once. A fragment that is out of date is corrected.
- `SEARCH_INDEXING` and `SUPPORT_URL` stay unset. The worker runs nothing on production or in AWS and opens no env file but `.env.example`. It opens the release pull request into `main`, ready, waits for its checks in the foreground and reports once; it never merges, never turns on auto-merge there, never tags.
- **Then the orchestrator:** writes its own list first and checks the note against it, reads production (the legal versions, runs at work), syncs values only when the version needs one (`deploy/sync-github-env.mjs --exclude SUPPORT_URL`, dry first, names only), **keeps the VM's log** (`podman logs news-bot > ~/news-bot-<old version>.log 2>&1` on the VM, by `~/.ssh/news-bot-vm`; missed at `0.2.8`), merges by a merge commit between two scheduled runs (no more those of `0.1.1`, which a release leaves alone from `0.2.17` on; the service's active bots at 18:06, 19:06, 20:09 and 21:09 on 2026-12-30, the time of Kyiv; their users change them, so read the schedules first), tags, watches the deployment, brings `main` back into `develop` by a merge commit, and looks at the first runs.
- **The tag** is pushed from the orchestrator's own worktree (`npm ci`, `generate` and a build first), in one push with the branch that brings `main` back, whose tree is the same: one run of the hook for both, under `caffeinate -i`.

## Open since `0.2.8`, `0.2.9`, `0.2.10` and `0.2.11`

- **Open, from 22.4, no issue yet:** an editor sees the limits of their own plan on the pages of the schedule, the search and the items, while the API holds the owner's: it matters once there is more than one plan (`0.3.0`); "who saved last" may name the service after a refused save. The same holds for a manager. **From 22.6 and I-233:** a take-down or an admin's clearing under way is not seen by the accept of a handover; the export lists nothing of what a user gave to the bots of others; `bots-library-auto-update.test.ts` failed three times by chance under load. **From I-232:** the page that asks to accept names the terms and the policy, though only the one that changed is recorded. **From 22.5:** the history would say "Made by you" to a guest for the owner's versions, once it is open to users.
- **Open, from 22.2, no issue yet:** a date variable in the host of a data request's address should be refused by the schema: such a request never matches its key's origin.
- **The bots library is open to everyone since 2026-12-26, 08:59** (an admin switched its page on, one bot is public), so the first two points of the reading of 2026-12-26 below matter now; the owner was told.
- **For the acceptance (16.9), from phase 26:** no person has read the French, German and Polish texts; the real model's posts in the three languages, by the command in the log of 26.6, are read by a person who knows the language; the emails of the sign-up codes come in English in them until 16.7. **For the owner to confirm:** an admin who edits a legal page in Ukrainian and English alone keeps the shipped text of the other languages, which may be stale (26.5).
- **Open, from 26.7, no issue yet:** the message "Published" of a draft goes away when the page refreshes; its spec was made independent of it.
- **Open, from row 38, no issue yet:** the preview of a bot's page in the cabinet cannot be pressed, so "+ N more sources" does not open there (I-215); a version keeps neither the bot's name nor its public page, so its history says only "changed" (I-204; a column of `bot_versions`); I-205 can name the admin of a change only from the audit log; a video that was uploaded and never saved stays in the bucket (I-166); `search-schedule-log.test.ts` failed once under load (I-214).
- **After the first page views of `0.2.8`:** Umami measures them (I-181); an admin's own words for the social project's page may hide its new texts (I-182).

- **Settled by the owner on 2026-12-25:** the posts of the public run history are never filtered by their sources, private or not published yet; the author hides the whole history instead. Not a defect, and not to be raised again.
- **Keep to a few big releases** (the owner): what is found goes into the open release, and is not split off for its size.
- **Asked and not answered:** what the owner did, or what the page said, when the password of a sign-up did not work (I-183). The worker starts without it.
- **"Support us" stays hidden** (the owner, 2026-12-24): the environment `production` has no `SUPPORT_URL`. The owner's file of production's values may still name it, so a sync at the cut passes `--exclude SUPPORT_URL` until the owner says otherwise. The page is `https://ko-fi.com/quaerentor`.
- **Open, from the reviews of row 35, no issue yet:** an admin's change of a domain entry's address leaves the old address in a snapshot that waits (I-210); the fingerprint of a version could be stored, for bots with very many versions (I-209); a decision whose notice fails to send stands, and its user stays untold (I-213); a look of an admin between the read and the commit may leave a snapshot unmarked (I-208).
- **Open, from the review of I-207, no issue yet** (the fourth point, an admin's approval that may undo a mark "private", is I-213)**:** a private feed added in a draft is saved in the draft before its use, so a failure between the two leaves it not private; a second press of a copy may write sources outside a version (`CopiedSources.attach`); `Library.useBy` is called by tests alone and can go.
- **A session that the app starts is cut from `main`** when no `source_branch` is named: pass `source_branch: "develop"`, and let the brief begin with `git fetch origin` and a branch from `origin/develop`. A message to a worker that is busy is read late, after a merge even: a change of scope is an issue of its own.
- **Open, for after `0.2.8`, from the reading of the bots library of 2026-12-26** (told to the owner, no issue yet; the first two before the library opens to everyone): anyone may copy a public bot and publish it unchanged under their own name, with no word of the original; a block is of one bot, so its user may duplicate it and publish the duplicate; the people who copied a bot are not told when it is blocked; a copy that reads the author's own feed or data address goes on depending on the author, and the box of the copy warns of the secrets alone; switching a bot off and on makes it the newest again, and its likes stay whatever it becomes; a copy that is published before it has a channel shows no templates, and a copy of it has none (`keptTemplates` is hidden in `PUBLIC_FIELDS`).
- **Open:** the landing page's kept list may show the card of a bot that was taken out once more, on the first visit after a quiet while (I-194); told to the owner, not an issue yet.
- **At the cut, from I-193:** look at the page of one real bot and at its copy at 360 px.
- **Low risks not taken, from row 30:** an outside service may redirect to a host whose name holds a value it was sent, and the log would name that host (I-196); the search of the library matches the raw name and description (I-199); a source that an admin rejects stays in a snapshot until the next update (I-199).
- **Open, for after `0.2.8`, from 25.9:** `admin-legal.spec.ts` failed twice beside other tests and passed alone.
- **For the acceptance (16.9), from I-190:** one real post with a flag and with an emoji of a skin tone, sent to a test channel.
- **For the acceptance (16.9), from 13.21:** the switch tried once on production with a test user and a real key of the service.
- **Open, for after `0.2.8`:** the open routes of the bots library get a limit by I-198, the others have none (25.1). Nor has the route of a bot's profile, and with the review on each asking tells the admins again, so a script could fill their bell (25.10).
- Umami measured nothing before I-181, so its numbers begin with `0.2.8`.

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
- **For the landing page:** the six sample posts, written by hand and kept so by the owner on 2026-12-23, made again from real test runs some day ([the guide](../../operations/service-deployment.md#8-the-samples-of-the-landing-page)); they block no release; its texts read, the intro videos, which the owner uploads once I-166 is released, testimonials.
- **In the sitting of 16.7, in AWS (flow 3, step 5b):** the key that resets a person's multi-factor sign-in ([identity, section 11](../../operations/identity.md)), its two values sent to production by I-171.
- **For `0.1.1`:** Tavily answers its searches with status 432 since 2026-12-22 at the latest; its plan's limit is the likely cause, to be read in the account.
- **In other places:** Bot Management Mode in BotFather; the domain in Search Console; a merge queue for `develop` on GitHub, which would spare most of the repeated checks of a wide row.
- **At 16.9, beside its own list:** the legal drafts (the cookie notice of 14.11, new; data kept after erasure, liability, the words on Umami); the new colours of the buttons, the red and the green text; the waiting options of 24.4, among them that a user's Discard frees the items too when the bot frees them; a real post reviewed before publishing; the
  fix of I-144 against the real model, which no one has run yet (no worker holds a key); ten real posts in Russian (I-92), by the two commands in [its log](../issues/archived/I-92.log.md), with the owner's key.

## Not taken, and why

- Upstream, not reported yet: `harness plan summary` rewriting the links of `apps/*/README.md`, and `harness flow status` reading a merged `Plan:` line as a start. Reported: AndLD/harness-framework 278 (waves), 279 (a place for a project's own settings), 280 (the plan folder as documentation).
- From row 19: `POST /session` has no limit for an address (Cognito's own limit and the notice of I-105 stand); a legal notice that failed to go out is logged and not tried again (I-154); a stored secret that does not open stops its whole store in `rotate-secrets` (I-124).
- From row 22: the editor of the legal versions has no field for Russian, so a version published there shows its Ukrainian text to a reader in Russian (I-91); outlets whose country was not established are named in the log of [I-94](../issues/archived/I-94.log.md) and are not left out.
- From row 21: the count of data requests "held back" of a day lives in the memory of one process, so a restart loses it (I-172).
- The emails of 16.7 are not part of the acceptance: they have their own sitting, before flow 3 starts.
