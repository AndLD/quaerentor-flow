[← Flow 6](./flow-6-service-opened-to-everyone.md)

# Flow 6 — what the next orchestrator needs beside the log

Written on 2026-12-23, when the flow was paused to go on from another account, and brought up to date on 2026-12-26, when the owner went on from a new session. It gathers what was spread over the log, the tasks' logs and the orchestrator's own notes. What is done and what comes next is
read from the [log](./flow-6-service-opened-to-everyone.log.md)'s tail and from `npm run --silent flow-waves -- 6`. Take a line out when it is settled; delete the file when the flow ends.

## To go on from here (2026-12-26, 17:34)

- **The owner's word that governs:** "Continue flow 6 by waves, without asking me, through the cut and release of 0.2.9" (2026-12-26). They approved the merge of the release pull request into `main` by a merge commit once its required checks are green, the tag `v0.2.9`, the deployment with its migrations, and `main` back into `develop`; there is **no stop before the cut** any more. `0.2.9` is complete once 26.7 is merged. After the release: both servers, the first scheduled runs on `0.2.9`, and that the limits count each visitor separately (I-214). **Nothing starts after `0.2.9`.**
- **What is left:** I-217 and I-218 (not started), 26.2, 26.3 and 26.4 (below), then 26.7 (row 40), then the cut (10e). Neither 26.7 nor 10e has a session.
- **26.2 (#759), 26.3 (#757) and 26.4 (#756) were started on account 1,** whose week was at 95% then and resets on 2026-12-29 at 09:00 (Kyiv). They push part by part and merge by themselves if the week lets them. **Before anything else, look at the three pull requests:** a merged one is recorded in the log by its own report in `26.<n>.log.md`; an open one is taken over by a new worker on its branch only when the owner says that its old session is stopped, since two sessions must not write one branch. The new worker goes on from the next step in that log.
- **Start new sessions,** Sonnet 5.5 at high effort, permissions auto, a worktree each, `source_branch: "develop"`. A session for a later row is opened on a turn that the owner's message begins, and held until "Go:".
- **Usage:** the gate reckons too little. The rows 35 to 39 took 4 to 5% of a 5-hour window and 0.5 to 0.7% of a week a point, on the plan Pro. The owner let account 1 pass the weekly stop of 90%; for account 2 they said nothing.
- **The brief of each worker:** the unit alone, of step 10d; a fetch and a branch from `origin/develop`; then `AGENTS.md`, the output of `harness flow prompt 6 10d` narrowed to the unit, the section "Notes that every worker's brief carries" below, its own task or issue file, `start-task` (the claim first); done means merged with green checks and recorded; it waits for the checks in the foreground and reports once.
  - **I-217:** the branch `bugfix/I-217-sources-in-search-fold`. No new words, so it does not wait for the translations and they do not wait for it; it is merged before 26.7.
  - **I-218:** the branch `bugfix/I-218-private-in-every-version`. No text, no migration; one Opus reviewer reads what the admin's history still tells of a private source. It needs nothing of the others.
  - **26.2, 26.3, 26.4:** the log of 26.1 names the places of each language, the glossary (`docs/product/translation-glossary.md`) and the log of I-91 give the pattern. Each fills its own language only, in shared tables too; it translates by itself, part by part, a push for each part, with no outside service. The words that joined later are translated as well: I-166 (`AdminWebsite.videos`, `Errors`, `Landing.intro.play`), I-215 (`PublicBot.settings.sourcesMore`, with the plural forms), I-205, 26.5 (`AdminLanguages`, `AdminNotices.field` and `optionalHint`, `AdminLegal.editor.optionalLanguage`). The language stays hidden: `PREVIEW_LANGUAGES` is 26.7's. The log says that no person has read the translation yet.
  - **26.7:** alone in its row; the logs of 26.1 to 26.6 with what each left open, and the line "For 26.7" below; `finish-phase` after its merge. It holds no key of a real model: what needs one, or a person who reads the languages, is named as not done, for the acceptance (16.9).
- **A look at production that nobody has made yet,** after 21:15 of 2026-12-26 (Kyiv), by selects and logs only: the service's scheduled runs of 16:00, 20:07 and 21:09, the first on `0.2.8` (their states, errors in the logs of the API and the runner, notices of the kind `admin.bot_unreadable`), and the run of `0.1.1` at 19:00 on its VM (`podman logs news-bot`). The result goes into the log and to the owner.
- **Worktrees to clear with those of row 39:** `awesome-dijkstra-81394e` (I-205), which a shell still held, and `recursing-bassi-e02bb4` (I-216).
- **For the note of `0.2.9`, from I-216:** the web and the API are deployed together; an old web against the new API fails on the admin's page of a bot (`configuration.destinations`).
- **From I-216's review, no issue yet:** the address that an old version shows is I-218, by the owner's word; points 1 to 3 of its log are the host of a private feed alone, and 4, 6 and 7 are the owner's.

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
- **The weekly stop of 90%** was lifted by the owner for rows 11 and 12 only, on the account of that time. Another account starts with the flow's own stops.

## Notes that every worker's brief carries, beside `harness flow prompt`

- The units that run at the same time, and that conflicts in shared files are expected: merge `origin/develop`, resolve, `npm ci`, push; never wait for another unit.
- Node 24 in every shell; first `npm ci`, `npm run generate -w packages/modules`, `npm run build`. The push hook needs Docker and runs every workspace's tests: group the pushes, and never run two full test runs at once.
- A new migration comes after the newest one on `develop` (`20270102093000_legal_summary_languages` on 2026-12-26; give each unit of a row a later stamp of its own) and raises `REQUIRED_MIGRATION` in `database/schema-version.ts`.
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

## The orchestrator's own ways

- **A record** is made in a worktree of its own, on a fresh branch from `origin/develop`, documents only, one pull request for a row: its starts are logged at once in the branch, and it is pushed when the row is done. After its squash merge the next branch starts from `origin/develop` again.
- **A merge is checked** by comparing the merge commit with the pull request's head (`git diff --shortstat` of the two is empty) and by its checks; then the unit's end is logged and what it leaves for the note of the release goes into this file.
- **The log's times** are read from the clock at the moment of writing. After the unit's end the worktrees are cleared by `npm run --silent worktrees-clear -- <paths>`, never that of a held session.
- **Production is read** by `ssh -o BatchMode=yes -i ~/.ssh/quaerentor-production ubuntu@quaerentor.dpdns.org` and by selects through `podman exec -i -w /app quaerentor-server-api-1 node -` with `pg`; never an email, a token, a key or a channel is printed, and nothing is changed without the owner's word.

## The cut of a release: what the worker's brief says beside `harness flow prompt 6 <step>`

- A worktree of its own, the branch `release/<version>` from `origin/develop` after a fetch. Read the procedure `release`, `docs/operations/releasing.md` and the note of `0.2.8`, whose form, readers and one ordered list for going back the next note follows.
- The note is written against the code and not only the fragments; it settles every point marked "For the note" below, each checked and not assumed, and what an existing user notices at once. A fragment that is out of date is corrected.
- `SEARCH_INDEXING` and `SUPPORT_URL` stay unset. The worker runs nothing on production or in AWS and opens no env file but `.env.example`. It opens the release pull request into `main`, ready, waits for its checks in the foreground and reports once; it never merges, never turns on auto-merge there, never tags.
- **Then the orchestrator:** writes its own list first and checks the note against it, reads production (the legal versions, runs at work), syncs values only when the version needs one (`deploy/sync-github-env.mjs --exclude SUPPORT_URL`, dry first, names only), **keeps the VM's log** (`podman logs news-bot > ~/news-bot-<old version>.log 2>&1` on the VM, by `~/.ssh/news-bot-vm`; missed at `0.2.8`), merges by a merge commit between two scheduled runs (`0.1.1` at 07:00 and 19:00, the service's bots at 16:00, 20:07 and 21:09, the time of Kyiv), tags, watches the deployment, brings `main` back into `develop` by a merge commit, and looks at the first runs.
- **The tag** is pushed from the orchestrator's own worktree (`npm ci`, `generate` and a build first), in one push with the branch that brings `main` back, whose tree is the same: one run of the hook for both, under `caffeinate -i`.

## `0.2.8`, released on 2026-12-26, and `0.2.9`

- **`0.2.8` is on production** (#739, the tag `v0.2.8`); its [note](../../migrations/0.2.8.md) holds what was gathered here for it. **Next: `0.2.9`** (step 10d: I-204, I-205, I-214 and phase 26), by the owner's word of 2026-12-26 ("without asking me until 0.2.9 cut off"); its cut (10e) needs no other word of theirs (the section "To go on from here").
- **The bots library is open to everyone since 2026-12-26, 08:59** (an admin switched its page on, one bot is public), so the first two points of the reading of 2026-12-26 below matter now; the owner was told.
- **Every visitor is `127.0.0.1` on production** (I-214): until it is fixed, the library's pages, the sign-up and the test runs without a key have one limit for all. After the cut of `0.2.9`, check again as its file says: 120 searches from one machine, then one from another (`~/.ssh/news-bot-vm`).
- **For the note of `0.2.9`, from I-214:** the first deployment is run by the `service.sh` of `0.2.8`, so Caddy listens on IPv4 alone until the second one; going back to `0.2.8` makes every visitor `127.0.0.1` again, and `/api` answers 502 for a short while. **Before the cut**, look that the ports 2019, 3000 and 3001 are free on the server's loopback; **after it**, `ss -ltnup` shows Caddy on 80 and 443. Caddy's admin port has no login and any local user of the server reaches it.
- **For the note of `0.2.9`, from 26.1:** a bot saved in French, German or Polish cannot be read by `0.2.8`; the SQL of the way back is in the log of 26.1 and was not run on a copy. An account in a new language is shown in Ukrainian by `0.2.8`.
- **For the note of `0.2.9`, from I-166:** `0.2.8` ignores the document `intro-videos`, and the files under `site-videos/` stay in the bucket; `requestTimeout` is 15 minutes for every route.
- **For the note of `0.2.9`, from 26.5:** the migration `20270102093000_legal_summary_languages` (one nullable column, which `0.2.8` ignores). `0.2.8` cannot read a site document that has the keys `fr`, `de` or `pl` and shows the shipped words instead; the SQL that takes them out before going back is in the log of 26.5.
- **For 26.7, from row 39:** once the legal files of the three languages exist, the legal editor would put the old French text into a new version made before the languages are offered (26.5); a quoted English title in a German or French feed (26.6); `bot-latin-languages.spec.ts` skips in the CI until then. **For the owner:** the real model's posts in the three languages, by the command in the log of 26.6, read by a person who knows the language.
- **For 26.7, from 26.1:** it empties `PREVIEW_LANGUAGES` and turns on the preview half of `languages-offered.spec.ts` in the CI. Run lint and `check:boundaries` before a push.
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
- **`0.2.9`, planned on 2026-12-25** (steps 10d and 10e, rows 38 to 41): the history of a bot's versions (I-204, I-205) and French, German and Polish (phase 26). It comes after the cut of `0.2.8`; the owner may add to it, and its cut waits for their word. The Telegram channels are `0.2.10` (flow 7).
- **Open:** the landing page's kept list may show the card of a bot that was taken out once more, on the first visit after a quiet while (I-194); told to the owner, not an issue yet.
- **At the cut, from I-193:** look at the page of one real bot and at its copy at 360 px.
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
- **For the landing page:** the six sample posts, written by hand and kept so by the owner on 2026-12-23, made again from real test runs some day ([the guide](../../operations/service-deployment.md#8-the-samples-of-the-landing-page)); they block no release; its texts read, the intro videos, which the owner uploads once I-166 is released, testimonials.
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
