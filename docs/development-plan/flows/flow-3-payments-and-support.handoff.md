[← Flow 3](./flow-3-payments-and-support.md)

# Flow 3 — what the workers and the next orchestrator need beside the log

Written on 2027-01-01, when the owner approved `0.3.0`. Take a line out when it is settled; delete the file when the flow ends. What is done and what comes next is read from the [log](./flow-3-payments-and-support.log.md)'s tail and from `npm run --silent flow-waves -- 3`.

The orchestrator's ways, the cut of a release and the points still open after `0.2.17` stand in the [handoff file of flow 6](./flow-6-service-opened-to-everyone.handoff.md).

## Two heavy runs at once

The owner's machine (32 GB, 12 of them for Docker) stopped by itself twice in flow 6, under several whole test runs. So the units of a row are written at once, and only two of them at a time go through the whole tests to their merge (the owner's word of 2027-01-01: two, three at most). The owner allows a third, but it does not pay: on 2027-01-01 three whole runs began with 81% of the memory free, and all three failed by timeouts of the database tests. And a worker never judges for itself whether there is room, since several begin within the same minutes. **A message reaches a worker only when its turn ends,** so a worker at work cannot be told to wait: its first brief must say that it ends its turn before the whole tests. A third push that began all the same is paused before its tests (the first 4 minutes are the documents, the types and the lint) with SIGSTOP on its processes, and goes on with SIGCONT when one of the two is through:

1. A worker claims its task, writes it with its tests, runs lint, typecheck and single test files, has it reviewed where its brief asks for it, and commits. It runs **no** whole test run, no chain of end-to-end specs and no push with the full hook before its turn; the claim's empty commit may be pushed.
2. With only those left it ends its turn with "Ready to push" and what is left to verify.
3. The orchestrator gives the turns by a message, two at a time. That worker merges `origin/develop`, runs what is left, pushes with the hook, turns on the auto-merge and sees its pull request merged. The message of the turn is a plain word to go on: nobody had stopped the work. The next turn is given as soon as one is free, without waiting for the owner (their word of 2027-01-01). The app does not wake the orchestrator while another worker still runs, so with each turn it starts a background wait of its own, which ends when that pull request is merged or that worker's turn has ended.

## Notes that every worker's brief carries, beside `harness flow prompt`

- The units that run at the same time, and that conflicts in shared files are expected: merge `origin/develop`, resolve, `npm ci`, push; never wait for another unit.
- Node 24 in every shell; first `npm ci`, `npm run generate -w packages/modules`, `npm run build`. The push hook needs Docker and runs every workspace's tests: group the pushes, and never run two full test runs at once in one worktree.
- A new migration comes after the newest one on `develop` (look at it again right before the push: another unit may have brought a later one) and raises `REQUIRED_MIGRATION` in `database/schema-version.ts`.
- Prettier runs from the repository's root. `harness plan summary` also rewrites links in three `apps/*/README.md` and may touch `14.4.log.md`: revert that part.
- A change that touches secrets, sign-in, sessions or permissions is read by one Opus reviewer before its merge. An admin route that changes something is `@Audited`. What a user or an admin sees leaves a fragment in `changelog.d`.
- Changed pages are checked at 360 px and on the desktop, in the six languages; `apps/web/e2e/phone-width.spec.ts` fails for a new page with no visit in it. The web's typecheck, lint and build make the types of the API client (I-175); `npm run generate:api-client` does it by hand.
- One integration test of the notices fails now and then by chance (I-178): push again, never skip the hook.
- Docker is started when off and never quit by a worker; the owner's local service, its images and its volumes are not touched, and the compose file is never built. The VM of `0.1.1` is never stopped, cleared or reused.
- Commit each working part, with the log's next step exact, so that a break loses nothing; the push waits for the turn.
- Stop the test servers that your end-to-end runs started. Do it by the port: only a `node` process that holds the named port. Never kill every listening process of your worktree, since the session's own `claude` process listens there too (I-193 ended itself so twice), and no `pkill -f`.
- In auto mode the app refuses the CI auto-fix (`set_monitor`): go on without it, turn on `gh pr merge <n> --auto --squash` after the last push, and see the pull request merged. A refused permission is not got around; it is said in the report.
- Never `--no-verify`, never git's hooks pointed elsewhere, no force-push, no attribution lines in commits or pull requests.
- `playwright.config.ts` matches `bots-library\.spec\.ts` unanchored: a spec whose name ends so joins the chain of the public library, whose two projects run one after the other.
- The auto-merge is turned on after the last push, when the pull request's head is the branch's last commit; never on the claim, whose empty commit is green at once (#606 merged without its fix).
- A push with media may fail with HTTP 400: `git -c http.postBuffer=524288000 push` (14.2).

## The gateway

- **The test store only.** The gateway's command line on the owner's machine is signed in to the test store; its own folder in the home is never opened or printed. Nothing is made, read or asked for in a live store: the live store, the review and a real payment are 17.13, the owner's.
- **The key of the test store** is in `deploy/service/.env.creem` of the owner's main checkout (`CREEM_TEST_API_KEY`). No agent opens, prints or copies it. A test that needs it takes it from the environment and is skipped without it; a run with it is left to the orchestrator, who asks the owner for the exact command.
- **Buying is closed** on production with `0.3.0`, and only an admin opens it.
