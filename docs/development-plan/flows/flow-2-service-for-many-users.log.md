[← Flow 2 — The service for many users](./flow-2-service-for-many-users.md)

# Flow 2 — The service for many users — log

Append-only log of this flow, written by its orchestrator (the procedure `run-flow`); newest entry at the bottom. It is the record of the flow: a
session that continues the flow reads the flow file, the tail of this log and the current step report, nothing older.

## Entry templates

```markdown
### YYYY-MM-DD HH:MM — running
- **Orchestrator:** <the session that runs the flow (the claim: one orchestrator per flow)> · **Mode:** <brainstorm | seamless> · **Steps:** <from> to <last>
- **Usage:** <5-hour and weekly window, in %, with their reset times, or "not read"; `harness flow sample <n> flow-start` prints the line>

### YYYY-MM-DD HH:MM — step <#> started
- **Executor:** <session | cli | subagent | manual> <, reused from step <#>> <, the fallback of <the planned executor>: <why>, when it is not the step's own> · **Worker:** <the worker's id, which continues it> · **Account:** <the account it runs on, or —> · **Model:** <model and effort> · **Permissions:** <the permission mode it starts in, the mode of the flow's `permissions` setting; left out when the flow sets none> · **Estimate:** <SP, % of the weekly window>
- **Usage before:** <the line `harness flow sample <n> step-start <#>` prints: each window's percent and reset time>

### YYYY-MM-DD HH:MM — step <#> ended: <done | partial | blocked>
- **Usage after:** <the line `harness flow sample <n> step-end <#>` prints> · **Measured:** <what the step used, against its estimate> · **Pull requests merged:** <links> · **Ids done:** <ids>
- **Report:** <the worker's step report, in short: deviations, reports filed, the next step>

### YYYY-MM-DD HH:MM — decision <D0–D4>: <the question>
- **Options:** <a, b, c>
- **Own analysis** (written before the worker's recommendation was read): <the pick and why, from the plan and the design>
- **Worker's recommendation:** <the pick and its argument>
- **Choice:** <the option> · **Decided by:** <orchestrator | owner> <; when the picks differ: why the worker's argument does or does not hold>

### YYYY-MM-DD HH:MM — handoff: <why: the context limit, or a restart between flows>
- **State:** <the steps done and the one running, as `harness flow status <n>` shows them> · **Decisions:** <those of this session, each with a link to its entry, or none>
- **Next step:** <the exact next step: its number and the command that starts it> · **Waiting for:** <what the session waited for (a worker, the owner, a usage reset), or nothing>
- **Context:** <the orchestrator's context in percent of its window, or "not read"> · **Continued by:** <the new orchestrator session, by the executor of the order that started it>

### YYYY-MM-DD HH:MM — stop: <waits for the owner | finished | usage | escalation>
- **Digest:** done <…>; decided alone <the D2–D4 decisions, each with a link to its entry>; usage <…>; next <the exact next step>
```

## Entries

### 2026-12-10 13:40 — running
- **Orchestrator:** the owner's desktop-app session that planned the flow (PR #188) · **Mode:** brainstorm · **Steps:** 1 only, at the owner's request ("complete step 1 and stop")
- **Usage:** 5-hour 8% (resets 2026-12-10T18:20Z) · weekly 36% (resets 2026-12-15T07:00Z)

### 2026-12-10 13:40 — decision D0: flow 1 counts as finished
- **Options:** treat flow 1 as finished; wait until `flow status 1` shows step 11 ✅
- **Own analysis:** `flow status 2` says flow 2 waits for flow 1, but only because task 7.1 was live work on the VM with no pull request of its own. Flow 1's log closes step 11 as done and stops the flow as finished
- **Choice:** treat flow 1 as finished · **Decided by:** orchestrator

### 2026-12-10 13:40 — decision D2: where the answers of step 1 come from
- **Options:** the owner answers Q9–Q35 and T1–T16 with the orchestrator before the worker starts; the worker drafts the specification and the records from the suggestions of the registers, as `proposed`, for the owner to correct
- **Own analysis:** the owner answers first. Every task of phase 9 is accepted by the owner, and a draft that answers these questions for them would mostly be rework
- **Choice:** the owner answers first · **Decided by:** owner (2026-12-10)

### 2026-12-10 13:40 — stop: waits for the owner
- **Digest:** done: PR #188 merged at the owner's request, the flow claimed, the gate GO for step 1 (5-hour 8% + 54%, weekly 36% + 7.6%); decided alone: no D2–D4 decision; usage 5-hour 8%, weekly 36%; next: the owner answers the open questions in this session, then step 1 is dispatched (`harness flow dispatch 2 1`) with the answers in its prompt

### 2026-12-10 16:30 — decision D2: the tasks take the owner's answers to the engineering questions
- **Options:** write the answers into the tasks now; leave them to the design records of step 1
- **Own analysis:** now, at the owner's request ("record the risks and solutions to relevant tasks"), so that the records of step 1 and the tasks agree
- **Choice:** the rules of T2 into 9.2, 10.4, 11.1, 11.3 and 11.6; the `JobQueue` port and the schedules in the store (T7) into 10.5 and 11.3; the hybrid encryption of the secrets (T13) into 11.2, 3 to 5 SP; the `FileStorage` port (T16) into 12.3; sign-in with Google with linked accounts (T12) as the new task 12.12, 3 SP, in step 6 (19 to 22 SP); step 4 34 to 36 SP · **Decided by:** owner

### 2026-12-11 18:00 — decision D2: the plan takes the owner's answers to Q9–Q35
- **Options:** add the tasks of the new scope now; leave them to the specification of step 1
- **Own analysis:** now, at the owner's request ("update plan"), so that step 1's specification and the tasks agree and the flow's estimates count the real scope
- **Choice:** 25 new tasks: 10.9 (the ports of outside services), 10.10 (the brand); 11.10 (users' data requests), 11.11 (the library of sources); 12.13 to 12.18 (keys, fixed items, library, sign-up's gate, account security, export and deletion); 13.9 to 13.13 (sign-up, data requests, user security and deletions, queues and runners, the library's review); 14.10 to 14.13 (content, legal versions, Umami with the cookie notice, Search Console); 15.4, 15.5 (notification settings, email); 17.9, 17.10 (what stays active, "Contact sales"); 18.7 (Sentry); 19.5 (development closed). 9.1 5 to 8 SP, 14.6 3 to 5 SP, 17.2 3 to 5 SP. Steps 4 and 9 split in two (46 and 60 SP would not fit one 5-hour window), so flow 2 has 16 steps: step 1 28 SP, step 2 29 SP. Flow 3: steps 1, 3 and 5 at 11, 31 and 18 SP. T17 (the hosting when Ampere has no capacity) stays open for record 0006 · **Decided by:** owner

### 2026-12-12 10:00 — decision D2: flow 2 waits for release `0.1.1`
- **Options:** flow 2 needs the new flow 5 (release `0.1.1`); flow 2 runs beside it
- **Own analysis:** the owner wants `0.1.1` implemented and deployed before the development of `0.2.0` starts, so flow 2 needs flow 5, and step 1 is dispatched after flow 5's cut
- **Choice:** flow 2 needs flow 5 · **Decided by:** owner (2026-12-12)

### 2026-12-12 11:00 — decision D2: the mode is seamless
- **Options:** brainstorm (the orchestrator asks the owner from `askAt` up); seamless (it decides every level and keeps a "review later" digest of its D2 to D4 decisions)
- **Own analysis:** the owner's choice; the stops of the Steps table hold whatever the mode, and so do the hard limits of the procedure `run-flow`
- **Choice:** seamless · **Decided by:** owner (2026-12-12)

### 2026-12-12 03:30 — decision D2: step 1 is re-rated, 28 to 16 SP
- **Options:** keep phase 9 at 28 SP, all C3; re-rate it now that the owner has answered Q9–Q35 and T1–T16
- **Own analysis:** re-rate: the tasks now write recorded decisions down; 9.1, 9.2 and 9.6 stay C3 (the whole specification, the bounded contexts, and T17 still open), the other five become C2 ([phase 9's log](../phases/phase-9-service-design/log.md)). Step 1's estimate falls from 7% to 4% of the weekly window; its stops for the owner stay
- **Choice:** re-rate · **Decided by:** owner (2026-12-12)

### 2026-12-12 04:50 — running
- **Orchestrator:** the owner's desktop-app session of 2026-12-12 ("Run flow 2") · **Mode:** seamless · **Steps:** from 1, to the first stop for the owner
- **Usage:** 5-hour 6% (resets 2026-12-12T06:39Z) · weekly 57% (resets 2026-12-15T06:59Z)

### 2026-12-12 04:50 — decision D0: flow 5 counts as finished
- **Options:** treat flow 5 as finished; wait until `flow status 5` shows step 1 ✅
- **Own analysis:** `flow status 2` says flow 2 waits for flow 5, only because I-33 to I-36 wait for their checks on the VM after the owner's `/resume`. `v0.1.1` is tagged and deployed and flow 5's log stops it as done, which is what the owner asked before `0.2.0` starts (the decision of 2026-12-12 10:00); the same call as flow 1's on 2026-12-10
- **Choice:** treat flow 5 as finished · **Decided by:** orchestrator

### 2026-12-12 04:50 — decision D0: step 1 runs on one Opus 5.5 session, and its pull requests wait for the owner
- **Options:** one session on Opus 5.5; a session per model
- **Own analysis:** a session has one model, and the first task (9.1) and 9.2 and 9.6 are C3. The step's stop ("the acceptance of each design record") holds in seamless mode, so the prompt's notes tell the worker to mark each pull request ready, leave the record `proposed`, and neither enable auto-merge nor merge; Q23 and T17 come back as open decisions
- **Choice:** one session on Opus 5.5 · **Decided by:** orchestrator

### 2026-12-12 04:50 — step 1 started
- **Executor:** session · **Worker:** local_bf77a3dc-dfa0-4dc5-9940-22e6d30cffbf · **Account:** andrey.larionov.me@gmail.com · **Model:** Opus 5.5 · **Permissions:** auto · **Estimate:** 16 SP, 4% (gate GO: 5-hour 6% + 34.6%, weekly 57% + 4.8%)
- **Usage before:** 5-hour 6% (resets 2026-12-12T06:39Z) · weekly 57% (resets 2026-12-15T06:59Z)

### 2026-12-12 05:10 — step 1 ended: partial
- **Usage after:** 5-hour 29% (resets 2026-12-12T06:39Z) · weekly 60% (resets 2026-12-15T06:59Z) · **Used:** 5-hour +23%, weekly +3% against 28.8% and 4%; worker context 70%
- **Report:** 9.1–9.8 written and ready for the owner as #207–#214, none merged (the step's stop); #208, #211 and #214 branch from #207's branch and are retargeted after it merges; #207 also moves twelve links of older phases to the specification's renamed headings; 9.6 stays 🟡 until T17 is answered; each task's log lists what its record proposes without an owner's answer. Checks green on the five pull requests into `develop`

### 2026-12-12 05:10 — decision D3: T17, the hosting when the region has no Ampere capacity
- **Options:** Pay As You Go; a CI job that retries until it gets the capacity; the work split across free services
- **Own analysis** (the worker's note was seen first): the first two now and the split as the fallback, as the register suggests; it is the owner's, since record 0006 is accepted by the owner
- **Worker's recommendation:** the same · **Choice:** waits for the owner (#212)

### 2026-12-12 05:10 — decision D2: Q23, and the open parts of Q17, Q18, Q22 and Q27
- **Options:** keep them in the register; answer them in the specification
- **Own analysis:** keep them; product answers are the owner's · **Worker's recommendation:** the same · **Choice:** waits for the owner

### 2026-12-12 05:10 — decision D2: what the records propose beyond the owner's answers
- **Items:** record 0002 locks the user's row as well as the bot's (the run limit counts all of a user's bots); record 0008 moves the new workspaces to Node.js 24 LTS for ML-KEM, `@noble/post-quantum` the fallback; record 0005 keeps Google sessions out of the admin area (Cognito asks no second factor there)
- **Own analysis** (the worker's note was seen first): all three hold, from the run limit of the specification, T13's hybrid encryption and the admin area's second factor; they are part of each record's acceptance
- **Worker's recommendation:** the same · **Choice:** waits for the owner (#208, #214, #211)

### 2026-12-12 05:10 — stop: waits for the owner
- **Digest:** done: step 1's eight pull requests #207–#214, ready for review; decided alone: D0 flow 5 counts as finished, D0 one Opus session; usage 5-hour 29%, weekly 60%; next: the owner reviews and merges #207 first, then retargets #208, #211 and #214 to `develop` (`harness branch update`), merges the rest keeping both sides of the shared registers, answers T17 in #212; then "Continue flow 2" starts step 2 (`harness flow dispatch 2 2`)

### 2026-12-12 06:00 — decision D3: T17, answered by the owner
- **Choice:** Pay As You Go on the main Oracle account (free shapes only, the 1 USD budget alert) plus a scheduled CI job that retries the Ampere VM. Fallback for production: the main account's two AMD micro VMs, Caddy and Next.js on one, the API, the runner and Redis on the other (about 920 MB, a 2 GB swap file); for development: the same on two micro VMs of a second Oracle account (Q33 kept), with the new risk R20 (one free account per person). Written into record 0006 by the worker (#212) · **Decided by:** owner (2026-12-12)

### 2026-12-12 06:00 — decision D3: Redis, not Valkey
- **Choice:** Redis 8, the open-source AGPLv3 release, run unmodified; Valkey was the worker's proposal, not an answer of the owner's to T7. Records 0003, 0004, 0006 and 0007 changed by the worker (#209, #210, #212, #213); checked: no Valkey left outside the logs and record 0004's options but T7's old row, which #210 deletes · **Decided by:** owner (2026-12-12)

### 2026-12-12 06:00 — stop: waits for the owner
- **Digest:** done: the owner's answers to T17 and the queue's store are in #209, #210, #212 and #213; 9.6 is no longer held by T17; next: the owner reviews and merges #207–#214 (#207 first, then #208, #211 and #214 retargeted with `harness branch update`), then "Continue flow 2" starts step 2

### 2026-12-12 04:40 — decision D0: the times of this session's entries
- **Options:** keep the times of the entries of 04:50, 05:10 and 06:00; correct them by this entry
- **Own analysis:** they were written ahead of the clock: the session's entries ran from about 02:50 to 04:10 Kyiv time. The log is append-only, so this entry corrects them rather than an edit
- **Choice:** correct them by this entry · **Decided by:** orchestrator

### 2026-12-12 04:40 — decision D2: phase 9 closes with five product questions open
- **Options:** close phase 9 and carry Q17, Q18, Q22, Q23 and Q27 to the website (phase 14); hold the flow until the owner answers them
- **Own analysis:** carry them: all five concern the website, whose tasks (14.1, 14.2, 14.5, 14.8, 14.11, 14.12) cite them and whose step 13 stops for the owner's texts; only Q27 (the name) touches step 2, where 10.10 builds the name as one constant until it is answered
- **Choice:** carry them · **Decided by:** orchestrator (review later)

### 2026-12-12 04:40 — step 1 ended: done
- **Report:** the owner had #207–#214 merged in order (squash, green checks): #208, #211 and #214 retargeted with `harness branch update`, the conflicts of the shared index and registers resolved by keeping both sides; records 0002–0008 set to `accepted` and phase 9 closed in this pull request. Usage 5-hour 41% (resets 2026-12-12T06:39Z) · weekly 61%

### 2026-12-12 04:40 — stop: usage
- **Digest:** done step 1; decided alone D0 the times, D2 the open questions carried to phase 14 ([above](#2026-12-12-0440--decision-d2-phase-9-closes-with-five-product-questions-open)); usage 5-hour 41%, weekly 61%; the gate says WAIT for step 2 (52.2% to come) until 2026-12-12T06:39Z, inside `maxWaitMinutes`; next: after the reset, `harness flow dispatch 2 2`, by the owner's standing request to continue without a new command

### 2026-12-12 04:50 — decision D3: Q27, the name of the service
- **Choice:** Quaerentor Flow; the domain stays the name without "flow". Written into the website's specification and deleted from the product register; 10.10 (step 2) applies it · **Decided by:** owner (2026-12-12)

### 2026-12-12 05:53 — running
- **Orchestrator:** the owner's desktop-app session of 2026-12-12 ("Continue flow 2") · **Mode:** seamless · **Steps:** from 2, to the first stop for the owner
- **Usage:** 5-hour 49% (resets 2026-12-12T06:39Z) · weekly 62% (resets 2026-12-15T06:59Z)

### 2026-12-12 05:53 — decision D0: step 2 runs on Sonnet 5.5
- **Options:** Sonnet 5.5; Opus 5.5
- **Own analysis:** the ten tasks of phase 10 are all C2, so the step's "Opus 5.5 for the C3 tasks" applies to none of them; `flow dispatch` reads the Model cell as one model id, so the orchestrator passes `claude-sonnet-5-5` itself
- **Choice:** Sonnet 5.5 · **Decided by:** orchestrator

### 2026-12-12 05:53 — stop: usage
- **Digest:** done: step 1 (its record above); decided alone: D0 the model of step 2; usage 5-hour 49%, weekly 62%; the gate says WAIT for step 2 (62.6% to come with the safety factor) until 2026-12-12T06:39Z, 169 minutes, inside `maxWaitMinutes`; next: after the reset, `harness flow dispatch 2 2` and the step started on a fresh Sonnet 5.5 session, by the owner's "Continue flow 2"

### 2026-12-12 05:53 — decision D2: start step 2 before the usage reset
- **Options:** wait for the reset of 06:39Z, as the gate says; start now
- **Own analysis:** the gate's WAIT keeps the 5-hour window under 85%; starting now may cut the step at the window's limit, and the worker then resumes after the reset
- **Choice:** start now · **Decided by:** owner (2026-12-12, "Do not wait for reset, continue")

### 2026-12-12 05:53 — step 2 started
- **Executor:** session · **Worker:** local_b9ee0ac9-2072-4090-b02d-be3751fa06b6 · **Account:** andrey.larionov.me@gmail.com · **Model:** Sonnet 5.5 · **Permissions:** auto · **Estimate:** 29 SP, 7.3% (gate WAIT, overridden by the owner: 5-hour 49% + 62.6%, weekly 62% + 8.8%)
- **Usage before:** 5-hour 49% (resets 2026-12-12T06:39:59Z) · weekly 62% (resets 2026-12-15T06:59:59Z)

### 2026-12-12 07:32 — step 2 ended: partial
- **Usage after:** 5-hour 80% (resets 2026-12-12T06:39:59Z) · weekly 67% (resets 2026-12-15T06:59:59Z) · **Used:** 5-hour +31%, weekly +5% against 62.6% and 8.8%; worker context 43%
- **Report:** 10.1–10.5 and 10.7–10.10 done, #220 and #222–#231 merged, `develop` green at b474b52; 10.6 merged and checked under Docker on the owner's machine and under Podman in the CI on Linux, not under Podman on the owner's machine (Podman is not installed there). #228 merged empty (a refused push hidden by a command chain), so `develop` has an empty claim commit of 10.8; its change is in #229. Headings use Inter, not Sora (Sora has no Cyrillic); the themes follow the system setting, without a switch; Nest 12 as ES modules, Prisma 7.10; the example environment files are per app

### 2026-12-12 07:32 — decision D2: the check of 10.6 under Podman
- **Options:** the owner installs Podman on their machine and runs the check of [10.6's log](../phases/phase-10-service-foundation/10.6.log.md); accept the CI's run under Podman on Linux, the same compose file and engine
- **Own analysis** (the worker's pick was seen first, in the notice of its end): accept the CI's run and close 10.6; the exit criterion's "on the owner's machine" is the only part it leaves, and a development version needs no more; the check on the owner's Mac stays in 10.6's log for the owner, and phase 16 runs the same images on the VM
- **Worker's recommendation:** install Podman and run it; the orchestrator keeps its pick, since installing software on the owner's machine is the owner's, and the flow is seamless
- **Choice:** accept the CI's run, 10.6 ✅ · **Decided by:** orchestrator (review later)

### 2026-12-12 07:32 — decision D1: the worker's local choices
- **Items:** `icon0.svg` (2.9 MB) left out of the favicons; the required checks stay `verify` and `pr-title`, `verify` waiting for every job; `JobQueue` retries only `PassingFailure` and adds `scheduleIds` and `isReachable` to record 0004's list
- **Own analysis** (seen first in the notice): keep all three: a 2.9 MB favicon is no favicon, one aggregate check keeps the ruleset stable as jobs change, and the added queries extend the port without changing what 0004 promises
- **Worker's recommendation:** the same · **Choice:** keep · **Decided by:** orchestrator

### 2026-12-12 07:32 — decision D2: the worker's recommendations
- **Items:** an issue for the critical `npm audit` advisory of the `mongodb` 6 driver of `packages/bot`; a report upstream that the framework's local gate matches only one-segment package folders; white on `#0284C7` buttons at about 4.1:1, under WCAG AA for small text
- **Own analysis:** record the advisory as an issue of the queue (the procedure `change-plan`), triaged with I-4, I-5, I-8, I-28 and I-31 when production moves (16.5); the upstream report is a report on the host, the owner's; the button colour is the owner's brand, carried to step 13, the website, whose texts stop for the owner anyway
- **Choice:** the worker records the issue as it closes the step; the other two wait for the owner · **Decided by:** orchestrator (review later)

### 2026-12-12 07:38 — step 2 ended: done
- **Usage after:** 5-hour 84% (resets 2026-12-12T06:39:59Z) · weekly 67% (resets 2026-12-15T06:59:59Z) · **Used:** with the closing, 5-hour +35%, weekly +5% against 62.6% and 8.8%; worker context 46%
- **Report:** the worker closed the step in its session: 10.6 ✅ by the decision above, the advisory of the `mongodb` 6 driver recorded as I-38 (I-28 is archived, so it names I-4, I-5, I-8 and I-31), phase 10 closed (#233, and #234 for 10.7's status and log, which #233 had missed); `develop` at 5e6594e

### 2026-12-12 07:38 — decision D0: step 3 starts before the usage reset
- **Options:** wait for the reset of 06:39Z, as the gate says (5-hour 84% + 4.1%); start now
- **Own analysis:** the owner's "Do not wait for reset, continue" of 05:53 was said of the flow, not of step 2 alone; the cut needs about 4% and the window has 16% left
- **Choice:** start now · **Decided by:** orchestrator, by the owner's instruction

### 2026-12-12 07:40 — step 3 started
- **Executor:** session · **Worker:** local_7ded79ae-f134-49ef-a5b6-e5fc15f1298d · **Account:** andrey.larionov.me@gmail.com · **Model:** Sonnet 5.5 · **Permissions:** auto · **Estimate:** 1 SP, 0.7% (gate WAIT, started by the decision above: 5-hour 84% + 4.1%, weekly 67% + 0.8%)
- **Usage before:** 5-hour 84% (resets 2026-12-12T06:39:59Z) · weekly 67% (resets 2026-12-15T06:59:59Z)

### 2026-12-12 07:58 — step 3 ended: done
- **Usage after:** 5-hour 91% (resets 2026-12-12T06:39:59Z) · weekly 68% (resets 2026-12-15T06:59:59Z) · **Used:** 5-hour +7%, weekly +1% against 4.1% and 0.8%; worker context 15%
- **Report:** `release/0.2.0` cut from `origin/develop` at e17ab20, the version `0.2.0-dev.1` and its [migration note](https://github.com/AndLD/news-bot/blob/0.2.0-dev.1/docs/migrations/0.2.0-dev.1.md) at 9ac38c2, the release pull request #235 into `main` left open until the final `0.2.0` (a merge into `main` deploys to the VM); the changelog fragments stay for `0.2.0`

### 2026-12-12 07:58 — decision D0: rerun the failed end-to-end job of #235
- **Options:** rerun the failed jobs; stop the cut and hand the test to a worker
- **Own analysis:** `controlled-clock` of `packages/bot` saw the process end by a signal (code `null`) at its stop, a race; the release branch changes nothing in `packages/bot`, and `develop` was green at e17ab20, the same code. A second failure would have stopped the cut
- **Choice:** rerun; it passed, 16 checks green · **Decided by:** orchestrator

### 2026-12-12 07:58 — decision D1: the cut of `0.2.0-dev.1`
- **Own list, written before the note:** the bot unchanged; the new workspaces (the web app, the API, the runner, the shared packages) installed by `npm ci`; the compose stack of `deploy/service` with optional environment files per app; a container engine for the integration tests; a CI job per workspace with the same required checks `verify` and `pr-title`; the lint rule on outside SDKs
- **Note reviewed:** [0.2.0-dev.1](https://github.com/AndLD/news-bot/blob/0.2.0-dev.1/docs/migrations/0.2.0-dev.1.md), read in full: it covers the list (the lint rule and the CI as "work on the repository"), adds the Node.js 24.7 warning and the bot's image installing only `packages/bot`; required actions "None", with the reason; no TODO
- **Checks seen:** #235 at 9ac38c2, 16 green after the rerun above
- **Choice:** tag `0.2.0-dev.1` (annotated, no `v`) at 9ac38c2 on `release/0.2.0`; #235 stays open, nothing merged into `main` · **Decided by:** orchestrator

### 2026-12-12 07:58 — stop: usage
- **Digest:** done: steps 2 and 3, `0.2.0-dev.1` tagged; decided alone: D2 10.6 by the CI's Podman run, D2 the recommendations of step 2 (review later), D0 the rerun, D1 the cut; usage 5-hour 91%, weekly 68%; the gate says WAIT for step 4 (64.8% to come) until 2026-12-12T06:39:59Z, and the window has no room left for the owner's "do not wait"; next: after the reset, `harness flow dispatch 2 4`, a fresh Sonnet 5.5 worker for phase 11's first half

### 2026-12-12 08:43 — decision D0: step 4 cannot start on any executor without the owner
- **Options:** session (refused: the app starts a session only on the owner's own words, and this turn was begun by the orchestrator's timer of the usage reset); cli, its fallback (the command line is not signed in, and signing in is the owner's); manual, the fallback of that
- **Own analysis:** the gate said GO (5-hour 0% + 64.8%, weekly 68% + 9%); every task of step 4 is C3, so the worker is Opus 5.5. The session is proposed to the owner as a card ("Flow 2 step 4: phase 11, tasks 11.1–11.6 (Opus)") with the full prompt of `harness flow prompt 2 4`, which a click starts; that is the manual executor in its lightest form
- **Choice:** wait for the owner's start · **Decided by:** orchestrator

### 2026-12-12 08:43 — stop: waits for the owner
- **Digest:** done: steps 1–3, `0.2.0-dev.1` tagged; decided alone since the last stop: none above D0; usage 5-hour 0% (the window reset at 06:39Z), weekly 68%; next: the owner starts the card of step 4 (or says "Continue flow 2"), then the orchestrator logs "step 4 started" with the worker's id and reads its report

### 2026-12-12 11:37 — running
- **Orchestrator:** the same desktop-app session, continued by the owner ("Continue flow 2 here") · **Mode:** seamless · **Steps:** from 4, to the first stop for the owner
- **Usage:** 5-hour 9% (resets 2026-12-12T11:39Z) · weekly 69% (resets 2026-12-15T06:59Z)

### 2026-12-12 11:37 — step 4 started
- **Executor:** session · **Worker:** local_d74eeaf5-d14b-462a-87d6-c28366b1c22b · **Account:** andrey.larionov.me@gmail.com · **Model:** Opus 5.5 (every task of the step is C3) · **Permissions:** auto · **Estimate:** 30 SP, 7.5% (gate GO: 5-hour 9% + 64.8%, weekly 69% + 9%); cold start; the session is the card proposed at 08:43, started on the owner's word; its worktree was cut from `main`, so the orchestrator told it to cut its branches from `origin/develop`
- **Usage before:** 5-hour 9% (resets 2026-12-12T11:39:59Z) · weekly 69% (resets 2026-12-15T06:59:59Z)

### 2026-12-12 14:02 — step 4 ended: done
- **Usage after:** 5-hour 27% (resets 2026-12-12T16:40:00Z) · weekly 85% (resets 2026-12-15T07:00:00Z) · **Used:** weekly +16% against 7.5% (9% with the safety factor), over twice the estimate; the 5-hour window reset during the step, so its part counts for nothing; worker context 77%
- **Report:** 11.1–11.6 merged (#239–#244), CI green on each; deviations: the outlets found by runs and their feed discovery go to 11.11 (record 0002 puts them in the library module), the fixed items of both kinds wait for 11.10's guarded data requests, the post's dates are read in Kyiv time and a bot in English skips the language check, the end-to-end spec of a bot's run sits in the runner's test job; `harness branch update` brought 12 stale copies of moved files into `develop` with #243, removed by #244

### 2026-12-12 14:02 — decision D2: sign-in before 12.1
- **Options:** users' access tokens from `API_ACCESS_TOKENS` behind the `Authenticator` port, a user's record made at the first request, 12.1 swapping the adapter; open routes until 12.1; bring 12.1 forward
- **Own analysis:** the report was read whole before this entry, so the worker's pick was seen; the plan puts sign-up in step 7 (12.1, 12.2 stops for the owner), and nothing of 0.2.0 deploys before its final cut; a port keeps the swap to one adapter, and open routes would leave the runs and the keys without an owner
- **Choice:** the access tokens, as built; 12.1 removes the adapter and `API_ACCESS_TOKENS` (carried to step 7) · **Decided by:** orchestrator (review later)

### 2026-12-12 14:02 — decision D1: the worker's local choices
- **Choice:** kept: auto-pause after 3 failed scheduled runs in a row (`PAUSE_AFTER_FAILED_RUNS`, Q21 names no number); `RUNS_PER_24_HOURS=5` until 12.4, with the user's and the bot's rows locked instead of a fixed job id; the end-to-end spec in the runner's test job; the bot's answer gains `tokens` and `pauseReason` and new error codes, additions to a contract not yet released, not a change of its meaning · **Decided by:** orchestrator

### 2026-12-12 14:02 — decision D2: the scope moved by step 4
- **Options:** accept the moves to 11.10 and 11.11 and the gaps as recorded work; send step 4's worker back to finish them
- **Own analysis:** 11.10 and 11.11 are both in step 5, so the outlets, the feed discovery and the fixed items stay in the same release; the post's dates in Kyiv time go against the product's publishing rules (the bot's time zone, `docs/product/publishing.md`), and `.nvmrc` and `engines` still say Node 22 while the step's code and its pre-push gate need Node 24.7 or later; the language packs stay where record 0002 puts them
- **Choice:** accept the moves; step 5's worker fills both kinds of fixed items in 11.10's writing stage, and files two issues by the procedure `change-plan` before its tasks: the post's dates in the bot's time zone, and the Node version of `.nvmrc` and `engines` · **Decided by:** orchestrator (review later)

### 2026-12-12 14:02 — decision D2: the worker's recommendations
- **Choice:** the defect of `harness branch update` (it keeps the upper branch's side only on a conflict, so a file the lower branch moved comes back) is a report to the framework, which is the owner's to file; workers check for deletions after each update until it is fixed (carried to step 5's prompt); a Node 24 default on the owner's Mac is the owner's choice · **Decided by:** orchestrator (review later)

### 2026-12-12 14:02 — stop: escalation
- **Digest:** done: steps 1–4, `0.2.0-dev.1` tagged, phase 11's first half merged; decided alone since the last stop: D2 sign-in before 12.1, D2 the scope moved by step 4, D2 the recommendations (review later), D1 the worker's choices; usage 5-hour 27%, weekly 85% (resets 2026-12-15T07:00Z); step 4 used 16% of the week against 7.5%, over twice its estimate (the procedure run-flow, step 7, stops for the owner); the gate says GO for step 5 at 85% + 4.8%, within 0.2% of the 90% threshold; next: the owner says whether step 5 (11.7–11.11, Opus 5.5 for 11.10 and 11.11) runs now or after the weekly reset, then a fresh worker (step 4's is at 77% of its context)

### 2026-12-12 14:21 — decision D2: step 5 takes the post's time zone and the Node version
- **Options:** for the post's dates in Kyiv time: a task of phase 11 in step 5, an issue of the queue, or a part of 11.10; for the Node version: an issue now, or one filed by step 5's worker
- **Own analysis:** the gap is a part of phase 11's exit criteria (a bot's run as the product describes it), not a defect found in use, so it is a task of phase 11, `11.12` (C2, 2 SP, needs 11.5); it touches the writing stage that 11.10 fills the fixed items in, so step 5 runs it before 11.10; the Node version is a defect of the checkout's tooling, so an issue, `I-39` (C1, 1 SP), first in step 5, because the step's own gate needs Node 24.7
- **Choice:** step 5 is `I-39`, `11.7`, `11.8`, `11.9`, `11.12`, `11.10`, `11.11` (19 SP, 4.8%); this replaces the two issues that the decision of 14:02 gave step 5's worker to file; phase 11 is 48 SP; `0.2.0-dev.2` holds phase 11 and `I-39` · **Decided by:** the owner ("add this issue to the scope of step 5 or find more appropriate place for it"), the place by the orchestrator

### 2026-12-12 14:21 — decision D4: the defect of `harness branch update` reported to the framework
- **Choice:** filed as [AndLD/harness-framework#273](https://github.com/AndLD/harness-framework/issues/273) with its reproduction and a possible fix; Node 24 is the default of nvm on the owner's Mac · **Decided by:** the owner

### 2026-12-12 15:01 — decision D0: the VM's clone takes the new address after `0.2.0` deploys
- **Choice:** after the merge of `0.2.0` into `main` has deployed (step 16), the orchestrator runs I-41: the VM's clone is pointed at `AndLD/quaerentor-flow`. Doing it earlier would stop that deployment at the pull, because the VM still runs 0.1.1's `update.sh` · **Decided by:** the owner ("After next deploy")

### 2026-12-12 15:03 — running
- **Orchestrator:** the same desktop-app session, continued by the owner ("Continue flow 2: complete steps 5 and 6 and stop") · **Mode:** seamless · **Steps:** 5 and 6, then stop
- **Usage:** 5-hour 39% (resets 2026-12-12T16:40Z) · weekly 86% (resets 2026-12-15T07:00Z)

### 2026-12-12 15:03 — decision D0: steps 5 and 6 run past the weekly threshold, by the owner's instruction
- **Options:** stop for the weekly reset (the gate says STOP for step 5: 86% + 5.8% passes 90%, and the reset is 3958 minutes away, beyond the 300 to wait); run steps 5 and 6 now
- **Own analysis:** the owner was told at the 14:02 stop that step 4 used more than twice its estimate and that step 5 could take the week past 90%, and then named steps 5 and 6; by step 4's measure (0.53% of the week a point on Opus, 0.17% on Sonnet in step 2) step 5 takes about 7% with the split below, so the week ends near 94%
- **Choice:** run steps 5 and 6, then stop · **Decided by:** the owner

### 2026-12-12 15:03 — decision D2: step 5's worker on Opus 5.5, its C1 and C2 tasks by a Sonnet 5.5 subagent
- **Options:** one worker on Opus for every task; one on Sonnet for every task; two workers one after the other; one Opus worker handing the C1 and C2 tasks to a Sonnet subagent
- **Own analysis:** the step's column names Sonnet 5.5 with Opus 5.5 for the C3 tasks, and a session runs one model; 11.10 (the guards against server-side request forgery) and 11.11 are C3 and stay on Opus; the five others (9 SP) cost about a third as much on Sonnet; two workers would need a second start from an automated turn, which the app may refuse
- **Choice:** one Opus worker; I-39, 11.7, 11.8, 11.9 and 11.12 go to a Sonnet subagent one at a time, reviewed by the worker · **Decided by:** orchestrator (review later)

### 2026-12-12 15:03 — step 5 started
- **Executor:** session · **Worker:** local_691cfcf6-b290-4d6f-b5e6-7b0409a0d035 · **Account:** andrey.larionov.me@gmail.com · **Model:** Opus 5.5, with Sonnet 5.5 subagents for the C1 and C2 tasks · **Permissions:** auto · **Estimate:** 19 SP, 4.8% (gate STOP, started by the owner's decision above); cold start; the prompt of `harness flow prompt 2 5` with the orchestrator's notes: branches from `origin/develop` on Node 24, the model split, 11.10 fills both kinds of fixed items, a check for restored files after each `harness branch update` (AndLD/harness-framework#273)
- **Usage before:** 5-hour 39% (resets 2026-12-12T16:40:00Z) · weekly 86% (resets 2026-12-15T07:00:00Z)

### 2026-12-12 16:25 — step 5 ended: partial
- **Usage after:** 5-hour 92% (resets 2026-12-12T16:40:00Z) · weekly 93% (resets 2026-12-15T07:00:00Z) · **Used:** 5-hour +53% against 34.2% (34.6% at the gate), weekly +7% against 4.8%, both under twice the estimate, with 11.11 not built; worker context 32%
- **Report:** I-39, 11.7, 11.8, 11.12 merged (#250, #252, #253, #255); 11.9 (#254) and 11.10 (#256) on auto-merge, CI running; 11.11 not started, the usage left would not hold a C3 task of 5 SP. Deviations: in 11.10 a writing stage retried after the model's outage fills the fixed items again, so a user's request may be sent twice in that run; 11.8 verified on a fixture, not on a real export of 0.1.0, and it leaves the outlets and the feeds' states to 11.11. The update-branches workflow's merge commits left #250, #252 and #254 blocked until the worker pushed a commit of its own

### 2026-12-12 16:25 — decision D1: the worker's choices in step 5
- **Choice:** kept: 11.9 keeps the image of 0.1.0, its Dockerfile and the CI jobs of `packages/bot` until 16.5, since production runs 0.1.0 (record 0002); 11.10's request gains `headers` and `secretHeaders` (encrypted in `request_secrets`) and a field `selector` beside `path`, while 0.1.0's `timeoutMs` and `retries` are accepted and no longer read (the guards fix 10 s and no retry), additions to a contract not yet released; the test of a request and its secrets get their route with 12.14; a bot's runner group is set in the store until the admin area of phase 12, and a run keeps the group it started in; 11.8 reads a `mongoexport` and the files of 0.1.0, not MongoDB (the lint bans the driver), idempotent by UUIDv5 · **Decided by:** orchestrator

### 2026-12-12 16:25 — decision D2: the deviations of step 5
- **Options:** for the request sent twice on a retried writing stage: an issue now, a part of 11.11, or nothing until phase 12; for 11.8 on a fixture only: a run on a real export before `0.2.0`, or none
- **Own analysis:** a user's request sent twice can spend a user's quota at their API, so it is a defect to fix before users have requests, not a part of 11.11's library; the migration is run on the VM's data at `0.2.0`'s deployment, so a dry run on a real export belongs before that cut
- **Choice:** the worker files the double request as an issue (procedure `change-plan`) when it continues; the dry run of 11.8 on a real export of 0.1.0 is carried to step 16, before the final cut · **Decided by:** orchestrator (review later)

### 2026-12-12 16:25 — decision D2: the worker's recommendations
- **Choice:** the blocked pull requests after the update-branches workflow's merge commits, and the secret `AUTO_MERGE_TOKEN` the worker names, are the owner's (the repository's settings and secrets); `harness branch update --previous origin/<branch>` doubling the prefix is a report to the framework, the owner's to file; workers name the branch without `origin/` meanwhile · **Decided by:** orchestrator (review later)

### 2026-12-12 16:25 — decision D0: step 5 continues once in its session after the 5-hour reset
- **Options:** continue the worker for 11.11 after the reset at 16:40Z; move 11.11 to a later version and cut `0.2.0-dev.2` without it; stop for the weekly reset
- **Own analysis:** the owner named steps 5 and 6; a partial step is continued once in its session (the procedure run-flow, step 7); the worker is at 32% of its context, on the step's model for 11.11; by step 4's measure 11.11 takes about 2.7% of the week and the cut about 1%, so the week ends near 97%
- **Choice:** wait for the 5-hour reset, continue the worker for 11.11 and the issue above, then step 6 · **Decided by:** orchestrator, under the owner's instruction

### 2026-12-12 19:00 — step 5 ended: done
- **Usage after:** 5-hour 24% (resets 2026-12-12T21:40:00Z) · weekly 97% (resets 2026-12-15T07:00:00Z) · **Used:** weekly +11% in all against 4.8% (+7% before the 5-hour reset, +4% after it), over twice the estimate, run on by the owner's instruction of steps 5 and 6; the 5-hour part: +53% before the reset, +24% after; worker context 39%
- **Report:** every id built: I-39, 11.7, 11.8, 11.12, 11.10 merged (#250, #252, #253, #255, #256), I-42 filed (#258), 11.9 (#254) and 11.11 (#259) on auto-merge; the worker unblocks them after the update-branches workflow's merge commits and closes phase 11. Deviations: 11.11 did not build the outlets that runs find and their feed discovery (0.1.0's 8.5 and 8.8, moved from 11.4), so 11.8 migrates no outlets; notifications of a review or a dead feed are left to 15.1

### 2026-12-12 19:00 — decision D1: the worker's choices in 11.11
- **Choice:** kept: a feed must be HTTPS (it is read by the guarded requests of 11.10); a public address is one entry of the library for every user who adds it; a source is suggested to others after 3 bots use it; 11.10 and 11.11 have no routes yet, which 12.14, phase 12's bot editor and 13.10 and 13.13 add · **Decided by:** orchestrator

### 2026-12-12 19:00 — decision D2: the outlets of the runs and I-42 in a new step 8b
- **Options:** a task of phase 11 before the cut of `0.2.0-dev.2`; an issue in step 8 with phase 12's second half; an issue in a step of its own before the cut of `0.2.0-dev.3`
- **Own analysis:** a development version is a checkpoint, and phase 11's other exit criteria hold, so `0.2.0-dev.2` need not wait; step 8 with I-43 and I-42 (40 SP, 72% of a 5-hour window, 86.4% with the safety factor) would not fit an empty window; I-42 must be fixed before users send data requests, whose route 12.14 adds in step 8; both are runner work, unrelated to phase 12
- **Choice:** I-43 (C3, 5 SP) filed for the outlets and their feeds; step 8b, `I-43` and `I-42` (7 SP, 1.8%), after step 8 and before the cut of `0.2.0-dev.3`, which holds them; phase 11 closes citing I-43 · **Decided by:** orchestrator (review later)

### 2026-12-12 19:00 — decision D2: the worker's recommendations of step 5
- **Choice:** the update-branches workflow's blocks, and `AUTO_MERGE_TOKEN`, stay the owner's (logged before); the outlets became I-43 above; step 6 runs now, by the owner's instruction, not after the weekly reset as the worker suggests: a cut took 1% of the week in step 3 · **Decided by:** orchestrator

### 2026-12-12 19:00 — decision D0: no escalation stop before step 6
- **Own analysis:** step 5 used more than twice its estimate of the week, which stops a flow for the owner (the procedure run-flow, step 7); the owner, told at the stop of 14:02 that steps run over and that the week would pass 90%, named steps 5 and 6; step 6, a cut, took 1% of the week in step 3, so the week ends near 98%
- **Choice:** run step 6, then stop as the owner said · **Decided by:** the owner's instruction

### 2026-12-12 20:25 — step 6 started
- **Executor:** session, the card proposed when the app refused a start from an automated turn (the command line is not signed in), started by the owner · **Worker:** local_e460e199-3275-4526-97e6-8b487c9da114 · **Model:** Sonnet 5.5 · **Estimate:** 1 SP, 0.7%

### 2026-12-12 20:25 — step 6 ended: done
- **Usage after:** 5-hour 39% (resets 2026-12-12T21:39:59Z) · weekly 99% (resets 2026-12-15T06:59:59Z); the week went from 97% to 99% over the close of phase 11 and the cut
- **Report:** `develop` (with #257 and #260) merged into `release/0.2.0`, the version `0.2.0-dev.2` and its [migration note](https://github.com/AndLD/quaerentor-flow/blob/0.2.0-dev.2/docs/migrations/0.2.0-dev.2.md) at fa5f372; #235 updated and left open

### 2026-12-12 20:25 — decision D1: the cut of `0.2.0-dev.2`
- **Own list, written before the note:** bots on the service (11.1–11.6), runner groups, the migration script of 0.1.0 with its dry run, `packages/bot` frozen, guarded data requests, the library, the bot's time zone, Node.js 24.7 (I-39), the image's name (I-40), the repository's new name, the new settings (`API_ACCESS_TOKENS`, the runs' limits, the keys of record 0008), the database's migrations
- **Note reviewed:** read in full: it covers the list; required actions: none on the VM, Node.js 24.7 and `npm run build -w packages/bot` on a machine; no TODO; the known gaps I-42 and I-43 are not named, both planned for `0.2.0-dev.3`
- **Checks seen:** #235 at fa5f372, 16 green
- **Choice:** tag `0.2.0-dev.2` (annotated, no `v`) at fa5f372; #235 stays open, nothing merged into `main` · **Decided by:** orchestrator

### 2026-12-12 20:25 — stop: the owner's end of steps 5 and 6
- **Digest:** done: steps 5 and 6, phase 11 closed (#260), `0.2.0-dev.2` tagged; decided alone since the 14:02 stop: D2 the model split of step 5, D2 the deviations and recommendations of step 5, D2 I-43 and step 8b, D1 the worker's choices, D1 the cut (review later); usage 5-hour 39%, weekly 99% (resets 2026-12-15T07:00Z); for the owner: the update-branches workflow's merge commits block pull requests until a commit of one's own (`AUTO_MERGE_TOKEN` or the rule), and `harness branch update --previous origin/…` doubling the prefix; next: after the weekly reset, step 7 (phase 12's first half), which stops for the owner's sign-up (12.2)

### 2026-12-15 13:06 — running
- **Session:** the orchestrator of steps 1 to 6, at the owner's "Continue flow 2" · **Mode:** seamless · **Steps:** from 7 on · **Usage:** 5-hour 9% (resets 2026-12-15T15:50:00Z) · weekly 2% (resets 2026-12-22T07:00:00Z); orchestrator context 13%
- **From the owner since the stop:** the secret `AUTO_MERGE_TOKEN` is set (step 7's worker watches whether a waiting pull request now merges with no push, the check of I-31); the command line is signed in, so the fallback `cli` works; the doubled prefix of `harness branch update` is AndLD/harness-framework#274

### 2026-12-15 13:06 — decision D2: step 7 is split into 7 and 7b
- **Options:** run step 7 whole (33 SP), as the gate allows; split it at the owner's sign-up; split it in three
- **Own analysis:** the gate says GO by the table (71.3% of a 5-hour window with the safety factor), but step 5 used 77% of one for 19 SP, about 4% a point, so 33 SP would take about 130%; 12.2 needs the owner's sign-up, for which the owner applies the pool's Terraform (record 0006), so the step stops there in any case
- **Choice:** step 7 is `12.1`, `12.2`, `12.3` (13 SP, 3.3%) and stops for the sign-up; step 7b is `12.4`, `12.5`, `12.12`, `12.16`, `12.17`, `12.18` (20 SP, 5%), and step 8 needs it · **Decided by:** orchestrator (review later)

### 2026-12-15 13:06 — step 7 started
- **Executor:** session · **Worker:** local_8ebd0b56-262a-4677-a67f-d3940db2656d · **Account:** account 1 · **Model:** Opus 5.5, with Sonnet 5.5 subagents for the C2 tasks · **Permissions:** auto · **Estimate:** 13 SP, 3.3% (gate GO); cold start; the prompt of `harness flow prompt 2 7` with the orchestrator's notes: Node 24, the model split, 12.1 removes `API_ACCESS_TOKENS`, nothing applied in AWS, a guide for the owner's apply and sign-up, AndLD/harness-framework#273 and #274, the check of I-31
- **Usage before:** 5-hour 9% (resets 2026-12-15T15:50:00Z) · weekly 2% (resets 2026-12-22T07:00:00Z)

### 2026-12-15 14:27 — step 7 ended: partial
- **Usage after:** 5-hour 74% (resets 2026-12-15T15:50:00Z) · weekly 10% (resets 2026-12-22T07:00:00Z) · **Used:** 5-hour +65% against 23.4%, weekly +8% against 3.3%, over twice the estimate (the orchestrator's own use is in it); worker context 47%
- **Report:** 12.1 (#262), 12.2 (#264) and 12.3 (#265, after the report) merged; the owner's sign-up of 12.2 prepared in [the guide](../../operations/identity.md) and open. Nothing applied in AWS. Deviations: the terms are accepted at sign-up but their version is not stored (14.5 does it); photos are refused until a bucket exists; not checked: a plan against AWS, the state in Oracle's bucket, Oracle as the photos' store. The new CI job `infrastructure` checks the pool's code with Terraform and OpenTofu. I-31 was not observed

### 2026-12-15 14:27 — decision D1: the worker's choices in 12.1 and 12.2
- **Options:** for each, as built or changed: a password of 10 characters with no required kinds; a sign-up that says when the email has an account; the function that writes the code emails in the user's language inside 12.1
- **Own analysis** (the worker's recommendations were seen first, in the note of its end): length over kinds is the usual advice today; the sign-up tells a stranger that an email has an account, which Cognito does by default, and hiding it would leave a returning user without an answer; the emails' language is a promise of 12.2, and the function is part of the pool
- **Choice:** all three as built · **Decided by:** orchestrator

### 2026-12-15 14:27 — decision D3: the API's sign-in is a session cookie, not a bearer token
- **Options:** the cookie alone; the cookie and a bearer token
- **Own analysis:** record 0005, accepted by the owner, says that the browser never holds Cognito's tokens and gets a session cookie; the bearer tokens were the stopgap of 11.1, which no released version has
- **Choice:** the cookie alone, as built; this entry is the approval of the contract's change (#262) · **Decided by:** orchestrator (review later)

### 2026-12-15 14:27 — decision D2: the worker's recommendations of step 7
- **Choice:** taken into the tasks they belong to: the password asked before an email change and the other sessions ended after a password change or reset (12.17); the scope that Google's sign-ins need (12.12); the photos' bucket made by Terraform and tried once (16.1); the owner's sign-up before the migration (16.5). No size changes · **Decided by:** orchestrator (review later)

### 2026-12-15 14:27 — stop: the owner's sign-up against the real user pool (12.2)
- **Digest:** done: 12.1, 12.2 and 12.3 merged; decided alone: D2 the split of step 7, D3 the session cookie, D2 the recommendations taken into 12.12, 12.17, 16.1 and 16.5, D1 the worker's choices (review later); usage 5-hour 74%, weekly 10%; for the owner: [the guide](../../operations/identity.md), sections 1 to 6, then the result to the orchestrator; to know: steps 4, 5 and 7 each used more than twice their estimate of the week (about 0.6% a point), so the 173 points of tasks left take more than one week; next: the result into `12.2.log.md`, then step 7b after the 5-hour reset of 15:50Z

### 2026-12-15 16:40 — step 7 ended: done
- **Report:** the owner's sign-up against the real user pool passed ([the log of 12.2](../phases/phase-12-accounts-and-cabinet/12.2.log.md)): the pool `quaerentor-development` applied by a plan the owner confirmed, its state in Oracle's bucket; before it the pool and its tag took the product's name at the owner's word (#267). I-31 done: #267 fell behind `develop`, the workflow updated it with `AUTO_MERGE_TOKEN`, and it merged with no push
- **Usage after:** 5-hour 86% (resets 2026-12-15T15:50:00Z) · weekly 12% (resets 2026-12-22T07:00:00Z); orchestrator context 23%

### 2026-12-15 16:40 — decision D0: the failed end-to-end check of #266
- **Choice:** rerun once, and passed: `controlled-clock.test.ts` of `packages/bot` found the process killed (no exit code) on a pull request that changes only documents; an issue if it comes back · **Decided by:** orchestrator

### 2026-12-15 16:40 — stop: usage
- **Digest:** done: step 7; next: step 7b, by the gate WAIT until the 5-hour reset of 2026-12-15T15:50:00Z (17:50 Kyiv time), then a fresh worker; usage 5-hour 86%, weekly 12%; nothing waits for the owner

### 2026-12-15 16:49 — decision D2: the email sender becomes task 16.7
- **Options:** a task of its own in phase 16; a part of 15.5 or 16.2; after the release
- **Own analysis:** record 0005 moves the pool's emails from Cognito's sender (50 a day) to Amazon SES once the domain is verified, but no task verified the domain in SES, asked for the production access or moved the pool; 15.5 sends only the service's own emails, before the domain exists
- **Choice:** 16.7 (C2, 3 SP) after 16.2 and before 16.5; a late or refused access does not hold the release; step 15 is 23 SP, 5.8% · **Decided by:** owner

### 2026-12-15 17:53 — running
- **Session:** the same orchestrator, after the 5-hour reset · **Mode:** seamless · **Steps:** from 7b on · **Usage:** 5-hour 0% (resets 2026-12-15T20:50:00Z) · weekly 13% (resets 2026-12-22T07:00:00Z); orchestrator context 29%
- **Since the stop:** the owner asked for the product's name in the containers, the titles and the packages' scope (#270, #271, off-plan)

### 2026-12-15 17:53 — decision D0: step 7b: the app starts no session on a turn that a timer began, so the cli executor runs it
- **Choice:** the fallback of the procedure, in a worktree of its own; the next step goes back to a session · **Decided by:** orchestrator

### 2026-12-15 17:53 — step 7b started
- **Executor:** cli, the fallback of session: the app starts no session on a turn that a timer began · **Worker:** d9ffcaff-7157-4455-bd7b-790a0bd8eb30 · **Account:** account 1 · **Model:** Opus 5.5, with Sonnet 5.5 subagents for the C2 tasks · **Permissions:** auto · **Estimate:** 20 SP, 5% (gate GO); cold start; the prompt of `harness flow prompt 2 7b` with the orchestrator's notes: the new package names, the model split, nothing planned or applied in a cloud, a change that would replace the pool is a decision, the owner's Google client stays open, no new task above 75% of the 5-hour window
- **Usage before:** 5-hour 0% (resets 2026-12-15T20:50:00Z) · weekly 13% (resets 2026-12-22T07:00:00Z)

### 2026-12-15 19:17 — decision D0: step 7b's worker was cut by a refusal of the subscription, and is continued once
- **Options:** continue the same worker; a fresh worker; wait for the reset
- **Own analysis:** the worker ended at 19:04 with a 403 of the subscription (a payment past due, by its text); a trial call at 19:16 was answered, all its work was pushed, and its cache was still warm. The gate said WAIT for the whole step, at 61% of the 5-hour window, but the two open pull requests (#275, #276) needed only fixes of the module boundaries
- **Choice:** the same worker finishes those two, and starts no new task · **Decided by:** orchestrator

### 2026-12-15 19:37 — step 7b ended: partial
- **Report:** 12.4 (#272), 12.5 (#274), 12.16 (#276) and 12.12 (#275) merged; 12.17 and 12.18 open. Nothing planned or applied in AWS. Deviations: the email of an approval from the waiting list is only logged until 15.5; the check with the real Google and the plan of the real pool are open, for the owner. The next apply adds the pre-sign-up trigger and changes the pool in place, with no replacement, by the code
- **Usage after:** 5-hour 67% (resets 2026-12-15T20:50:00Z) · weekly 22% (resets 2026-12-22T07:00:00Z) · **Used:** 5-hour +67% and weekly +9% for 12 of the 20 SP (the orchestrator's own use is in it); no sample until the step's real end; worker context about 384,000 tokens

### 2026-12-15 19:38 — decision D2: 12.17 starts past the usage gate
- **Choice:** the owner asked to go on with 12.17 as soon as 12.12 and 12.16 are merged, without waiting for the reset of 22:50; 12.18 waits for it · **Decided by:** owner

### 2026-12-15 19:38 — decision D2: a person who signed in with Google first, then signs up with a password
- **Options:** refuse the sign-up (409, the email is taken), and let the person add a password in 12.17; delete and link again, with the user's record re-keyed
- **Own analysis** (the worker's report was seen first): re-keying moves the identity under a user's data for a rare case; 12.17 builds the page of the sign-in methods anyway
- **Choice:** refused, as built; 12.17 adds the password to the same account and never unlinks the last method · **Decided by:** orchestrator (review later)

### 2026-12-15 19:38 — decision D1: the worker's choices in 12.4, 12.5, 12.12 and 12.16
- **Choice:** all as built: an unconfirmed password sign-up of an email that Google proves is deleted, and the Google account is made; the accounts made before the plans keep 5 runs a day and their bots; the sign-up is open by default in development until 13.9; a new bot starts with one topic, 09:00, Google News and no channel until 12.6 to 12.8 · **Decided by:** orchestrator

### 2026-12-15 19:38 — decision D2: the worker's recommendations of step 7b so far
- **Choice:** the errors logged for a redirected visitor become I-44, in step 8b (now 8 SP, 2%) and `0.2.0-dev.3`; one plan of the pool for the owner after 12.17, not one before it and one after, since the development pool holds only the owner's account; the updater skipped #272 as designed (it was a draft until 16:10Z and the updater ran at 16:00Z), so nothing changes; the `admin-bot` test of `packages/bot` that timed out once is noted, an issue if it comes back · **Decided by:** orchestrator (review later)

### 2026-12-15 19:38 — step 7b started
- **Executor:** cli, the fallback of session: the turn came from a worker's end, and the same worker goes on · **Worker:** d9ffcaff-7157-4455-bd7b-790a0bd8eb30 · **Account:** account 1 · **Model:** Opus 5.5 · **Permissions:** auto · **Estimate:** 12.17 alone, 5 SP, 1.3%; by the real use of this step about 25% of a 5-hour window; warm start
- **Usage before:** 5-hour 67% (resets 2026-12-15T20:50:00Z) · weekly 22% (resets 2026-12-22T07:00:00Z)

### 2026-12-15 19:56 — step 7b ended: blocked
- **Report:** 12.17 is part done in #277 (the sessions listed and ended, the effect of a password change and a reset on them, the password asked before an email change); the Mac's disk filled up, and Docker's store answered with errors, so no test ran. Open: the authenticator app, the sign-in methods, the security page, and 12.18
- **Usage after:** 5-hour 87% (resets 2026-12-15T20:50:00Z) · weekly 24% (resets 2026-12-22T07:00:00Z); worker context 47%

### 2026-12-15 20:55 — decision D2: the disk is cleared before the flow goes on
- **Choice:** the owner named what to delete (caches, worktrees and Docker resources of other projects), and the orchestrator deleted that: 46 GB free, Docker answers again, the volumes of the service are kept · **Decided by:** owner

### 2026-12-15 23:13 — running
- **Session:** the same orchestrator, at the owner's "Continue flow 2" · **Mode:** seamless · **Steps:** from 7b on · **Usage:** 5-hour 0% · weekly 25% (resets 2026-12-22T07:00:00Z); orchestrator context 20%
- **From the owner:** the orchestration is not handed to another session; at the context limit this session logs its state and goes on

### 2026-12-15 23:13 — decision D2: how Google is unlinked from an account (12.17)
- **Options:** an AWS key for the API with the one admin call that unlinks; a trigger of the pool that does it; the service holds the unlinking itself and refuses the sign-in; leave it to phase 13
- **Own analysis** (the worker's report was seen first; it recommended no option): record 0005 keeps every AWS key out of the API, and every sign-in passes through the API, so a refusal there is enough; the link that stays in the pool gives no way in, and goes with the account
- **Choice:** the service holds it: Google off in the user's record, its sign-in refused and its token ended, linked again from the security page; the last way to sign in stays · **Decided by:** orchestrator (review later)

### 2026-12-15 23:13 — decision D2: how a Google account gets a password (12.17)
- **Options:** the pre-sign-up trigger, with the person's access token as proof; an admin call with an AWS key; no password for such an account
- **Own analysis:** the trigger already links accounts (12.12) and needs no key in the API; the risk is a failure between its steps, which could lock the person out
- **Choice:** the trigger, on the same user record, with that failure tested · **Decided by:** orchestrator (review later)

### 2026-12-15 23:20 — step 7b started
- **Executor:** session · **Worker:** local_0dd72314-3e14-4a91-8156-b78ab4d12ca7 · **Account:** account 1 · **Model:** Opus 5.5, with a Sonnet 5.5 subagent for 12.18 · **Permissions:** auto · **Estimate:** the rest of the step, 12.17 and 12.18 (gate GO for the whole step); cold start; a fresh worker, since the last one's context was 47% and the window was reset. The two last commits of 12.17 were not pushed: the coverage gate refused them (87.5% of the branches of one file, the gate is 90%), so the worker adds the tests first
- **Usage before:** 5-hour 0% · weekly 25% (resets 2026-12-22T07:00:00Z)

### 2026-12-16 00:32 — step 7b ended: done
- **Report:** 12.17 (#277) and 12.18 (#280) merged, so the step's six tasks are done. Nothing tried on the real pool. Deviations: the export is a file made at once; the emails of a deletion and of the security events wait for 15.5; no recovery codes, so a lost phone is an admin's reset (13.11); an account on the waiting list cannot delete itself (13.9 removes it)
- **Usage after:** 5-hour 61% (resets 2026-12-16T02:10:00Z) · weekly 33% (resets 2026-12-22T07:00:00Z) · **Used:** weekly +20% against 5%, four times the estimate, about 1% a point with the orchestrator's use, the cut and the clearing of the disk in it; the 5-hour window reset in between. Worker context 57%

### 2026-12-16 00:40 — decision D2: Google's email on a linked account
- **Options:** Google's email goes where no sign-in or reset uses it; tell the person that the email comes back; refuse an email change while Google is linked
- **Own analysis** (the worker's report was seen first): the pool writes the email before the API sees the sign-in, so the choice of 2026-12-15 to hold the unlinking in the service is not enough by itself: an old Google account could bring its email back and take the reset's code. Telling the person, or refusing the change, does not close that
- **Choice:** the first, as I-45 in step 8b; Google stays off in the real pool until it is merged and applied, and the guide says so · **Decided by:** orchestrator (review later)

### 2026-12-16 00:40 — decision D2: a password added to a Google account by its session alone
- **Options:** leave it; ask for a fresh sign-in with Google first
- **Own analysis:** a session ends, a password stays, so a stolen session would become a lasting way in
- **Choice:** a fresh sign-in first, as I-46 in step 8b, after I-45 · **Decided by:** orchestrator (review later)

### 2026-12-16 00:40 — decision D3: the pool's refresh token lives 62 days, and the erasure runs in the API
- **Options:** as built; an AWS key for the API that deletes the pool's user after the 30 days; the erasure in the runner, as record 0004 said
- **Own analysis:** the kept token deletes the user at the pool with no AWS key in the API (record 0005), and a session still ends at 30 days; the erasure needs the accounts' code, which the API has
- **Choice:** both as built; this entry is the approval of the contract's change (#280) · **Decided by:** orchestrator (review later)

### 2026-12-16 00:40 — decision D2: step 8 is split into 8, 8c and 8d
- **Options:** run step 8 whole (33 SP), as the table allows; split it in two; split it in three
- **Own analysis:** the last steps used 4 to 8% of a 5-hour window a point, over twice the table, so 33 SP would take two windows or more
- **Choice:** step 8 is `12.6`, `12.7` (10 SP); 8c is `12.8`, `12.9`, `12.11` (11 SP); 8d is `12.13`, `12.14`, `12.15`, `12.10` (12 SP, the onboarding last, since it uses the editors); 8b takes I-45 and I-46 first (13 SP) and stays right after 8, since its issues need no editor · **Decided by:** orchestrator (review later)

### 2026-12-16 00:45 — stop: step 7b used over twice its estimate, and the usage
- **Digest:** done: step 7b; decided alone: D2 Google unlinked by the service, D2 a password for a Google account, D2 I-45 and I-46, D3 the refresh token and the erasure, D2 the split of step 8, D1 the worker's choices (review later); usage 5-hour 63%, weekly 33%. The table would let step 8 start (82% with the safety factor), but by the real use its 10 SP would pass 85%, so it waits for the reset of 2026-12-16T02:10:00Z (04:10 Kyiv time)
- **For the owner:** the plan of the pool without Google (5 to add, 2 to change in place, 0 to destroy) waits for a confirmation; at about 1% of the week a point, the 166 SP left take more than one week, and this week's 90% is reached at about the cut of `0.2.0-dev.3`
- **Next step:** step 8 (`12.6`, `12.7`) on a fresh session, at the owner's "Continue flow 2"

### 2026-12-16 00:58 — decision D3: the pool of development takes the changes of 12.12, 12.17 and 12.18
- **Choice:** applied, without Google, by the plan the owner read: 5 added, 2 changed in place, 0 destroyed. Checked: a new plan has nothing to change, the owner's account is there and confirmed, the authenticator app is optional, and the pre-sign-up function answers a made-up sign-up (called alone, no user made). Open, for the owner: the authenticator app and a real sign-up tried once ([the guide](../../operations/identity.md), step 8) · **Decided by:** owner

### 2026-12-16 00:58 — decision D2: the task that makes the production pool
- **Options:** 16.2, when the domain answers; 16.5, with the move; a task of its own
- **Own analysis:** 16.5 and 16.7 both need the pool, and no task made it (found by the owner's question); the code exists, so it is an apply and a check
- **Choice:** 16.2, its size unchanged · **Decided by:** orchestrator (review later)

### 2026-12-16 01:01 — decision D0: the failed end-to-end check of #281
- **Choice:** rerun once, and passed: the same test as on #266. Its cause is found (the process logs `started` before it listens for the stop signal), so it is I-47, in step 8b (now 14 SP, 3.5%) and `0.2.0-dev.3` · **Decided by:** orchestrator

### 2026-12-16 01:15 — running
- **Session:** the same orchestrator, at the owner's "Do not wait for the reset, continue flow 2" · **Mode:** seamless · **Steps:** from 8 on · **Usage:** 5-hour 67% (resets 2026-12-16T02:10:00Z) · weekly 34% (resets 2026-12-22T07:00:00Z); orchestrator context 28%

### 2026-12-16 01:15 — decision D2: step 8 starts past the usage gate
- **Choice:** the gate says WAIT until 04:10 Kyiv time (67% and 21.6% to come pass 85%); the owner starts the step now. The worker pushes after each part that works, since the window may run out · **Decided by:** owner

### 2026-12-16 01:15 — step 8 started
- **Executor:** session · **Worker:** local_228c1434-4a72-4ec5-a5c4-f2ea841c5113 · **Account:** account 1 · **Model:** Opus 5.5 (both tasks are C3) · **Permissions:** auto · **Estimate:** 10 SP, 2.5% (gate WAIT, passed by the owner); cold start; a fresh worker, since the last one's context was 57%
- **Usage before:** 5-hour 67% (resets 2026-12-16T02:10:00Z) · weekly 34% (resets 2026-12-22T07:00:00Z)

### 2026-12-16 02:00 — step 8 ended: done
- **Report:** 12.6 (#283) and 12.7 (#285) merged; no real run, channel or key was used. Deviations: the editors also set the bot's language, its time zone and the blocked sites, which the specification asks for and no task had; a bot with no channel has no template to edit until 12.8; the job `service stack (podman)` failed once on #283 (a binary of Next.js missing after `npm ci`) and passed on a rerun, an issue if it comes back
- **Usage after:** 5-hour 95% (resets 2026-12-16T02:10:00Z) · weekly 38% (resets 2026-12-22T07:00:00Z) · **Used:** 5-hour +28% against 18%, weekly +4% against 2.5% (the orchestrator's own use is in it); worker context 44%

### 2026-12-16 02:02 — decision D3: the contracts of step 8
- **Options:** as built, or changed: a save of a bot with no name keeps its name; a new `POST /post-previews` renders sample items by the code of a run's post
- **Own analysis** (the worker's report was seen first): without the first, an editor left open would undo a rename; the second costs no run and leaves the dry run to 12.11
- **Choice:** both as built; this entry is the approval of the contract's change (#283, #285) · **Decided by:** orchestrator (review later)

### 2026-12-16 02:02 — decision D1: a save raises a source's budget of searches to the bot's number of queries
- **Choice:** as built: a run over its budget fails, and a new bot's budget was 1; the plan's limits still hold the number of queries · **Decided by:** orchestrator

### 2026-12-16 02:02 — decision D2: the worker's recommendations of step 8
- **Choice:** the Ukrainian dates of an English bot are I-48 (1 SP, step 8b); the settings that no page has are 12.19 (2 SP, step 8d), so phase 12 is 68 SP; 12.13 (a user's keys) moves forward into 8c after 12.8, since Tavily cannot be switched on without a key, and 12.11 goes to 8d; 12.8 gives a new channel its first template · **Decided by:** orchestrator (review later)

### 2026-12-16 02:02 — stop: usage
- **Digest:** done: step 8; decided alone: D3 the contracts of step 8, D2 I-48, 12.19 and the order of 8c and 8d, D1 the budget of searches (review later); usage 5-hour 95%, weekly 38%; nothing waits for the owner
- **Next step:** step 8b (`I-45`, `I-46`, `I-43`, `I-42`, `I-44`, `I-47`, `I-48`, 15 SP) after the reset of 2026-12-16T02:10:00Z (04:10 Kyiv time), at the owner's "Continue flow 2"

### 2026-12-16 10:17 — running
- **Orchestrator:** the same session as before, seamless · **Will run:** step 8b, then 8c as the usage allows · **Usage:** 5-hour 8%, weekly 39%

### 2026-12-16 10:17 — step 8b started
- **Executor:** session · **Worker:** local_d3d1f2e5-a64d-4820-8076-713b292d73be · **Account:** account 1 · **Model:** Opus 5.5 for the C3 issues, a Sonnet 5.5 subagent for each C2 issue · **Permissions:** auto · **Estimate:** 15 SP, 3.8% (gate GO); cold start; a fresh worker, since a reset came between and the last one's context was 44%
- **Usage before:** 5-hour 8% (resets 2026-12-16T13:10:00Z) · weekly 39% (resets 2026-12-22T07:00:00Z)

### 2026-12-16 11:59 — step 8b ended: done
- **Report:** I-45 (#287), I-46 (#289), I-43 (#290), I-44 (#291), I-47 (#292), I-42 (#293), I-48 (#294) merged; no real pool, site, run or channel was used. Deviations: I-43 also records the candidates' fates, which nothing did; `service stack (podman)` failed once on #289 as on #283 and passed on a rerun
- **Usage after:** 5-hour 68% (resets 2026-12-16T13:10:00Z) · weekly 47% (resets 2026-12-22T07:00:00Z) · **Used:** 5-hour +60% against 27%, weekly +8% against 3.8%, over twice the estimate (the orchestrator's own use is in it); worker context 76%

### 2026-12-16 11:59 — decision D2: where Google's email goes (I-45)
- **Options:** the pool's unused attributes `name` and `nickname`; custom attributes; a third trigger
- **Own analysis** (the worker's report was seen first): a custom attribute can never be removed from a pool and cannot be searched, and a third trigger is one more way to break a sign-in; the two attributes exist in the live pool, which then stays out of the plan
- **Choice:** as built; that Cognito needs no `email` mapping here is from its documentation, so the owner's first apply with Google checks it ([the guide](../../operations/identity.md), section 7) · **Decided by:** orchestrator (review later)

### 2026-12-16 11:59 — decision D2: a bot's own feeds go through the guarded requests (I-43)
- **Options:** all feeds guarded, or only the found ones; the limit of 1 MB kept for feeds, or one of their own
- **Own analysis** (the worker's report was seen first): a user's address read with no guard could reach the server's own network, so all stay guarded; but the limit was made for API answers: of the nine feeds in `packages/bot/config/sources.json`, rbc.ua's has 6.5 MB and tsn.ua's 1.5 MB (measured today), so the service would lose two outlets that 0.1.0 reads
- **Choice:** guarded as built; a limit of the feeds' own, and an HTTP address refused at the save, are I-49 (2 SP, step 8c, before `0.2.0`) · **Decided by:** orchestrator (review later)

### 2026-12-16 11:59 — decision D3: the contract of a first password (I-46)
- **Options:** as built (403 `google_confirmation_needed`, `passwordAllowed`, `confirm=true`; a new sign-in with Google, 5 minutes old at most), or a longer time
- **Choice:** as built, what I-46 asks for; the worker suggested D1, but a change of a contract's meaning is D3; this entry is its approval (#289) · **Decided by:** orchestrator (review later)

### 2026-12-16 11:59 — decision D2: the worker's other recommendations of step 8b
- **Choice:** the podman job that failed twice the same way is I-50 (1 SP), first in step 8c, since it holds auto-merges; 12.9 adds the group of an excluded candidate and the importance of a kept one; step 8c is 14 SP · **Decided by:** orchestrator (review later)

### 2026-12-16 11:59 — stop: usage, and step 8b used over twice its estimate
- **Digest:** done: step 8b; decided alone: D3 the contract of a first password, D2 Google's email, the feeds' guard with I-49, I-50 and the note on 12.9 (review later); usage 5-hour 68%, weekly 47%; the steps use about 4% of a 5-hour window and 0.5% of the week a point, over twice the table, so step 8c (14 SP) takes about 56% of a window and phase 12 ends near 62% of the week. Nothing waits for the owner but the go-on; Google's sign-in can be turned on when they like (the guide, section 7)
- **Next step:** step 8c (`I-50`, `12.8`, `12.13`, `12.9`, `I-49`) after the reset of 2026-12-16T13:10:00Z (15:10 Kyiv time), at the owner's "Continue flow 2"

### 2026-12-16 12:12 — running
- **Orchestrator:** the same session as before, seamless, at the owner's "Continue flow 2" before the reset · **Will run:** step 8c now, step 8d after the reset · **Usage:** 5-hour 73%, weekly 47%

### 2026-12-16 12:12 — decision D2: I-50 becomes a step of its own
- **Why:** `develop`'s CI is red at 3134ff3 and #295 failed, both on `service stack (podman)`, so it holds the merges; the gate says WAIT for the whole of step 8c and GO for this 1 SP
- **Choice:** step 8c is `I-50`; the rest of it is 8d (`12.8`, `12.13`, `12.9`, `I-49`, 13 SP) and the old 8d is 8e; where the entries above say 8c or 8d, they mean the old numbers · **Decided by:** orchestrator (review later)

### 2026-12-16 12:12 — step 8c started
- **Executor:** session · **Worker:** local_38cd6960-e059-49cd-9cd0-c0aaf14ea21f · **Account:** account 1 · **Model:** Sonnet 5.5 · **Permissions:** auto · **Estimate:** 1 SP, 0.3% (gate GO); cold start; a fresh worker, since the model differs
- **Usage before:** 5-hour 73% (resets 2026-12-16T13:10:00Z) · weekly 47% (resets 2026-12-22T07:00:00Z)

### 2026-12-16 13:02 — step 8c ended: done
- **Report:** I-50 merged (#296): one of three parallel `npm ci` waits 5 minutes on a download and goes on without Next.js's native package, which npm does not report; the image's build now checks for it and installs again, three times at most. The job passed three times in a row, and in the second run the fault came and was recovered. Not tried on a VM of the real deployments
- **Usage after:** 5-hour 82% (resets 2026-12-16T13:10:00Z) · weekly 49% (resets 2026-12-22T07:00:00Z) · **Used:** 5-hour +9% against 1.8%, weekly +2% against 0.3%, over twice the estimate (the orchestrator's own use and seven short turns of waiting for CI are in it); worker context 16%

### 2026-12-16 13:02 — decision D1: a hung download still costs the Podman job 5 minutes
- **Choice:** left as it is (the worker's one recommendation, a shorter `fetch-timeout`): a slow check merges, and a short limit could fail a slow but good download · **Decided by:** orchestrator

### 2026-12-16 13:02 — stop: usage
- **Digest:** done: step 8c; decided alone: D2 I-50 as a step of its own (review later), D1 the download's time; usage 5-hour 82%, weekly 49%; nothing waits for the owner but the go-on
- **Next step:** step 8d (`12.8`, `12.13`, `12.9`, `I-49`, 13 SP) after the reset of 2026-12-16T13:10:00Z (15:10 Kyiv time), at the owner's "Continue flow 2"

### 2026-12-16 14:04 — decision D2: how the steps run from here, to use less of the week
- **Why:** the steps used 2.1 times their estimate (83% of a week against 39.9%). By the transcripts, about 74% of the use was the conversation read again at every action (a third of the use came above 400,000 tokens of context), and Opus sessions led steps made mostly of C2 tasks
- **Choice:** "How the steps run since step 8d" in the flow file: short sessions (`reuse` is now `never`), Sonnet 5.5 at high effort with no Opus lead, Opus for 13.1, 16.1 and 16.5 alone, 15.2 and 14.10 on Sonnet, an Opus review of what touches secrets, sign-in, sessions or permissions, one wait per pull request, one record per step. The steps 8d to 15 are split into steps of one to three tasks, each with one model, so that the estimate takes the right rate (AndLD/harness-framework#275). Kept as it is: high effort, every test and check, no Haiku · **Decided by:** owner
- **Looked at again:** after step 8e, the measured use a point and the fixes that the first two steps needed

### 2026-12-16 14:04 — decision D2: I-51, the Podman check again
- **Why:** #297 failed on it with the fix of I-50 in its branch: the hung download was of a required package, so `npm ci` failed and the script did not repeat it. The decision D1 of 13:02, to leave the hung download as it is, was wrong
- **Choice:** I-51 (1 SP), first in step 8d, before the tasks · **Decided by:** orchestrator (review later)

### 2026-12-16 14:04 — stop: usage
- **Digest:** done: the new way of the steps, I-51; usage 5-hour 90%, weekly 50%
- **Next step:** step 8d (`I-51`, `12.8`, 4 SP) after the reset of 2026-12-16T13:10:00Z (15:10 Kyiv time), at the owner's "Continue flow 2"

### 2026-12-16 14:09 — decision D2: 17 steps in place of 30 for the rest of the flow
- **Why:** the split of the entry before left steps of about 5 points and did not count the orchestrator's own part of a step, measured at 1.2 to 2.4 million units against 0.1 to 0.3 million for a worker's cold start. Simulated on the sessions of steps 2, 4 and 8, a point costs the least at 8 to 15 points a session
- **Choice:** steps of about ten points, the three Opus tasks alone, a hand-over at about 300,000 tokens; no task is added, dropped or moved to another release. The next step, 8d, is `I-51`, `12.8`, `12.13`, `I-49` (9 SP) · **Decided by:** owner

### 2026-12-16 15:25 — running
- **Session:** the orchestrator of the entries before, after the owner's "Continue flow 2" · **Mode:** seamless · **Steps:** 8d and on
- **Usage:** 5-hour 2% (resets 2026-12-16T18:20:00Z) · weekly 50% (resets 2026-12-22T07:00:00Z)
- **What the changes should save:** the 144 points left at about 50% of a week (35% to 60%) instead of about 90%. Over 0.45% of the week a point in steps 8d and 8e, the saving is smaller than expected, and the owner is told. Four connectors that the flow does not use (Shopify, Figma, Notion, draw.io) are turned off for the owner's account, at their word

### 2026-12-16 15:25 — step 8d started
- **Executor:** session · **Worker:** local_c2488cc4-7ac7-4a79-b3ef-5b0a4e5ec3f7 · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 9 SP, 2.3% (gate GO); cold start; a fresh worker (`reuse` is `never`)
- **Usage before:** 5-hour 2% (resets 2026-12-16T18:20:00Z) · weekly 50% (resets 2026-12-22T07:00:00Z)

### 2026-12-16 16:37 — step 8d ended: done
- **Report:** I-51 (#298), 12.8 (#299), 12.13 (#300), I-49 (#301) merged. An Opus subagent reviewed 12.8 and 12.13: no finding, one hardening done. Checked with stubs only: no real Telegram, provider or cloud. Deviation: 12.13 also fixes the forms' buttons that pushed a phone's page sideways. Filed: I-52, I-53. Its "next step: step 9" is wrong, 8e is next
- **Usage after:** 5-hour 37% (resets 2026-12-16T18:20:00Z) · weekly 55% (resets 2026-12-22T07:00:00Z) · **Used:** 5-hour +35% against 16.2%, weekly +5% against 2.3%, over twice the estimate; 0.56% of the week a point, over the 0.45% of the entry of 15:25 (the orchestrator's own use is in it); worker context 47% (474,000 tokens, past the hand-over at 300,000)

### 2026-12-16 16:37 — decision D3: the contract of a bot's channels (12.8)
- **Question:** one new route `POST /bots/{botId}/destinations`, and the `PUT` of the token now also checks the bot's rights in its channel, a change of what it accepts; or the check apart from the save
- **Own analysis (the report's recommendations were already seen, here and below):** a token that cannot post or delete is of no use to a bot, and the refusal at the save tells the user at once; the API has no consumer but the cabinet before `0.2.0`
- **Choice:** as built · **Decided by:** orchestrator (review later)

### 2026-12-16 16:37 — decision D2: what is refused at the save (12.8, 12.13, I-49)
- **Choice:** as built: a group where the bot is no administrator is refused, since it cannot delete old posts there; a key is kept only if its provider answers, one with its quota used up is kept with that state; an HTTP feed is refused only when a save adds it, so that a bot saved before stays editable; feeds are read up to 10 MB · **Decided by:** orchestrator (review later)

### 2026-12-16 16:37 — decision D2: I-52 and I-53 join step 8f
- **Why:** by I-52 a user can make a run ask an address inside the service's network (read in the code, not tried), which has to be closed before the service takes users; both issues are about the requests and the sources that 12.14 and 12.15 work on
- **Choice:** I-52 first and I-53 last in step 8f, which is now 12 SP; both join `0.2.0-dev.3`. One look at a real channel and a real key of each provider joins the acceptance of step 15d (16.6) · **Decided by:** orchestrator (review later)

### 2026-12-16 16:37 — decision D1: the hand-over at 300,000 tokens gets a fixed check
- **Why:** 13.5 of the worker's 19.5 cost units came after 300,000 tokens; a hand-over there would have saved about a fifth of the step
- **Choice:** the worker reads its context after each pull request it opens and before each task, and the brief names the tool · **Decided by:** orchestrator

### 2026-12-16 16:37 — stop: escalation, step 8d used over twice its estimate
- **Digest:** done: step 8d; decided alone: the entries above; usage 5-hour 37%, weekly 55%. The 138 points left take about 55% to 60% of a week with the hand-over kept, about 77% at the rate of 8d
- **Next step:** step 8e (`12.9`, `12.11`, `12.19`, 10 SP, about 5% of the week at the measured rate) at the owner's go-on

### 2026-12-16 17:43 — running
- **Session:** the same orchestrator, seamless · **Steps:** 8e and on · **Usage:** 5-hour 39% (resets 2026-12-16T18:20:00Z) · weekly 55% (resets 2026-12-22T07:00:00Z)

### 2026-12-16 17:43 — decision D2: no stop for the owner between the steps
- **Choice:** the owner's words: "Continue flow 2 without asking me for each step, ask only if needed". A step over twice its estimate is logged and the flow goes on; it still stops for a blocker, a "Stops for" column, what the entry file keeps for the owner and the usage limits · **Decided by:** owner

### 2026-12-16 17:43 — step 8e started
- **Executor:** session · **Worker:** local_3a5cb427-aad0-4772-bf15-70192ff4d3d4 · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 10 SP, 2.5% (gate GO); cold start; a fresh worker (`reuse` is `never`)
- **Usage before:** 5-hour 39% (resets 2026-12-16T18:20:00Z) · weekly 55% (resets 2026-12-22T07:00:00Z)

### 2026-12-16 18:11 — decision D2: a post sent in part has to get its rest, I-54
- **Question:** the worker of 12.9 left a post sent in part without a resend, "as the product says"; keep it so, or offer the rest
- **Own analysis (the recommendations were already seen):** the specification says the opposite: the service sends the rest by itself about 2 and 5 minutes later, and a resend sends it after that. The code is only in `packages/bot` (#194 of 0.1.1); the modules have none of it, so a user would lose a part of a post for good
- **Choice:** I-54 (3 SP), last in step 8e, which is now 13 SP; it joins `0.2.0-dev.3`. It also compares the other fixes of 0.1.1 with the service · **Decided by:** orchestrator (review later)

### 2026-12-16 18:11 — decision D0: step 8e goes on with a fresh worker
- **Why:** the first worker merged 12.9 (#303) and handed over at 258,000 tokens by the rule of the step; 2% of the week for 5 SP (0.4% a point), 5-hour +16%. Its Opus review found nothing of another user's within reach
- **Executor:** session · **Worker:** local_a51218d4-c035-478d-b921-62c233397ffb · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Does:** `12.11`, `12.19`, `I-54` (8 SP, gate GO at 5-hour 55%, weekly 57%); cold start

### 2026-12-16 18:38 — decision D2: what a preview looks at (12.11)
- **Question:** the same window and the same known news as a run started now, so that it may find nothing right after a publication; or the whole look-back limit, with news already published
- **Own analysis (the recommendations were already seen):** a preview answers "what would my bot post now"; news that the channel already had would show a post that will never come. A new bot has published nothing, so its first preview sees the whole look-back limit, and that is when criteria are tried most
- **Choice:** as built; 12.10 makes an empty preview say why it is empty and what to do · **Decided by:** orchestrator (review later, with the owner's acceptance in 16.6)

### 2026-12-16 18:38 — decision D0: step 8e goes on with a third worker, for I-54 alone
- **Why:** the second worker merged 12.11 (#304) and 12.19 (#306) and handed over at 252,000 tokens; 2% of the week for 5 SP, 5-hour +14%. At 5-hour 69% the 3 SP of I-54 fit the window (about 9% at the measured rate), a longer step does not. Its D1 choices stand: the state `previewed`, the route of the preview, no preview of a paused bot
- **Executor:** session · **Worker:** local_be5f7136-f46f-4ce7-bd7e-c330c131d559 · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto; cold start

### 2026-12-16 19:16 — step 8e ended: done
- **Report:** 12.9 (#303), 12.11 (#304), 12.19 (#306), I-54 (#307) merged by three workers in turn. Opus reviewed 12.9 and 12.11 and found nothing; I-54 had no review, as it has no new route and touches no secret. Not tried against the real Telegram. Filed: I-55 to I-59; what else 0.1.1 fixed, the service has (the table in `I-54.log.md`)
- **Usage after:** 5-hour 84% (resets 2026-12-16T18:20:00Z) · weekly 61% (resets 2026-12-22T07:00:00Z) · **Used:** 5-hour +45% against 23.4%, weekly +6% against 3.3%, under twice the estimate; 0.46% of the week a point with the orchestrator's use, against 0.56% in 8d; the workers' cost a point fell by about a fifth. The contexts of the workers: 265,000, 257,000 and 254,000 tokens

### 2026-12-16 19:16 — decision D2: what a resend does with a message that got no answer (I-54)
- **Question:** never sent again, or sent by a resend, as 0.1.x's `/resend` does
- **Own analysis (the recommendations were already seen):** the message may be in the channel, so a resend could post it twice before all its readers; left out, at most that one message is missing, and the user sees on the run's page which channel it is. What comes after it is sent by the resend
- **Choice:** never, as built, and the specification says so now; the D1 choices of the report stand (a run stays in `publishing` while its rest waits) · **Decided by:** orchestrator (review later)

### 2026-12-16 19:16 — decision D2: step 8g for what the service lacks against 0.1.1
- **Why:** one silent channel holds every bot's publishing (I-59), and a large selection fails on the second model (I-58): both show only with more than one user, so they belong before `0.2.0-dev.3`. I-55, I-56 and I-57 are small and in the same code
- **Choice:** a new step 8g of 8 SP, I-59 and I-58 first; I-53 moves there from 8f, which is now 11 SP. All join `0.2.0-dev.3` · **Decided by:** orchestrator (review later)

### 2026-12-16 19:16 — decision D1: the look back after step 8e
- **Choice:** the new way stays: 0.46% of the week a point is near the line of 0.45%, and the hand-over works. The 139 points left take about 63% of a week; about 60 of them fit before the stop at 90% of this one. Flows 3 and 4 take the same way over when flow 2 ends, with its calibration · **Decided by:** orchestrator

### 2026-12-16 19:16 — stop: usage
- **Digest:** done: steps 8d and 8e; usage 5-hour 84%, weekly 61%; nothing waits for the owner
- **Next step:** step 8f (`I-52`, `12.14`, `12.15`, `12.10`, 11 SP) after the reset of 2026-12-16T18:20:00Z (20:20 Kyiv time), by this session on its own

### 2026-12-16 19:41 — running
- **Session:** the same orchestrator, seamless, at the owner's "Continue flow 2 now", 38 minutes before the reset · **Steps:** 8f and on · **Usage:** 5-hour 85% (resets 2026-12-16T18:20:00Z) · weekly 61% (resets 2026-12-22T07:00:00Z)

### 2026-12-16 19:41 — decision D0: step 8f starts over the stop at 85%
- **Why:** the owner's word, where the gate says WAIT. I-52 (2 SP, about 6% of a window) fits before the reset; the worker waits for 20:21 before 12.14 · **Decided by:** owner

### 2026-12-16 19:41 — step 8f started
- **Executor:** session · **Worker:** local_437c1985-6930-4394-baeb-e61ba793449a · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 11 SP, 2.8% (gate WAIT, overruled by the owner); cold start; a fresh worker (`reuse` is `never`)
- **Usage before:** 5-hour 85% (resets 2026-12-16T18:20:00Z) · weekly 61% (resets 2026-12-22T07:00:00Z)

### 2026-12-16 19:58 — decision D0: step 8f goes on before the reset
- **Why:** I-52 is merged (#309, Opus found nothing); the owner wrote "Continue flow 2" at 5-hour 90%, weekly 62%. The worker starts 12.14 now, pushes part by part, and its timer of 20:21 wakes it if the window fills up · **Decided by:** owner

### 2026-12-16 21:04 — decision D1: the test of a fixed item's request (12.14)
- **Choice:** as built: the API cannot open a saved key (record 0008), so a test asks for it again; each request of a test counts as one of the day's tests · **Decided by:** orchestrator

### 2026-12-16 21:04 — decision D0: step 8f goes on with a second worker
- **Why:** the first one merged I-52 (#309) and 12.14 (#310), both reviewed by Opus (one low finding, fixed), and handed over at 290,000 tokens; the usage limit cut it once before the reset, and it went on after it with nothing lost. About 3% of the week for 5 SP. The gate at 5-hour 7% (resets 2026-12-16T23:20:00Z), weekly 64%: GO
- **Executor:** session · **Worker:** local_3f0c46e5-a5e0-4128-a581-148339585a66 · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Does:** `12.15`, `12.10` (6 SP); cold start

### 2026-12-16 21:37 — decision D1: where a bot's chosen source lives (12.15)
- **Choice:** as built: a feed in the bot's configuration, which the runs read already, a site in the bot's set of the library; one feed of a site in a bot, a second one is refused. The new routes are `/library` and `/bots/{id}/sources` · **Decided by:** orchestrator

### 2026-12-16 21:37 — decision D2: I-60 and I-61 join step 8g
- **Why:** a copied bot searches fewer sites than its original and does not say so, against the specification (I-60); `.укр` domains are refused (I-61). Both were found in 12.15 and are 1 SP each
- **Choice:** step 8g is 10 SP now; both join `0.2.0-dev.3` · **Decided by:** orchestrator (review later)

### 2026-12-16 21:37 — decision D0: step 8f goes on with a third worker, for 12.10
- **Why:** the second worker merged 12.15 (#311; Opus found three defects, fixed, and no leak) and handed over at 275,000 tokens; 5-hour 26% (resets 2026-12-16T23:20:00Z), weekly 67%, gate GO
- **Executor:** session · **Worker:** local_aa739884-acdf-45a5-8088-d52e046ca2af · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto; cold start

### 2026-12-16 22:45 — step 8f ended: partial
- **Report:** all built, and 12.10 waits for its checks. I-52 (#309), 12.14 (#310), 12.15 (#311) merged; 12.10 (#312) built, on auto-merge. Its checks fail only at the image pulls: Docker Hub answers GitHub's runners "401 Unauthorized: incorrect username or password", with no sign-in in our CI; from here it answers well, and no status page names a fault. The orchestrator reruns the failed jobs every 20 minutes. No Opus review of 12.10 (no new API route, the sign-up unchanged). Not tried with a real key, channel or model
- **Usage after:** 5-hour 46% (resets 2026-12-16T23:20:00Z) · weekly 70% (resets 2026-12-22T07:00:00Z) · **Used:** weekly +9% against 2.8%, over three times the estimate, 0.8% of the week a point; the 5-hour window reset during the step, so its part counts for nothing. The workers' own cost was 32 units for 11 SP (2.9 a point) against 24 for 13 SP (1.8) in 8e: 12.14, 12.15 and 12.10 are bigger than their 3 SP, and each worker ended near 280,000 tokens

### 2026-12-16 22:45 — decision D1: the guides of 12.10
- **Choice:** as built: `onboardingDone` and `tourDone` on the user, answered and set by `/account` and told by the export; users from before count as past both and can start them from the settings · **Decided by:** orchestrator

### 2026-12-16 22:45 — decision D1: step 8g starts before 12.10 is merged
- **Why:** what holds #312 is not its code, and 8g's issues are in the runner and the modules, apart from the web of 12.10. The worker does not wait for the checks either; the orchestrator watches them
- **Choice:** start now · **Decided by:** orchestrator

### 2026-12-16 22:45 — step 8g started
- **Executor:** session · **Worker:** local_76437486-0796-491b-aa3c-75a80043d1fd · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 10 SP, 2.5% (gate GO); cold start; a fresh worker (`reuse` is `never`)
- **Usage before:** 5-hour 46% (resets 2026-12-16T23:20:00Z) · weekly 70% (resets 2026-12-22T07:00:00Z)

### 2026-12-16 23:25 — decision D3: the checks pull their images without the runner's Docker Hub login (I-62)
- **Why:** from about 22:15 Docker Hub refused the login that GitHub's runners carry (401, then 429), in six attempts over an hour, and held #312 to #316. The log of #317 proves the login: "Removing login credentials for https://index.docker.io/v1/"
- **Choice:** `docker logout` as the first step of the six jobs that pull images (#317, merged with all its checks green); no check is changed. I-62 takes it out again or replaces it by a lasting way · **Decided by:** owner

### 2026-12-16 23:25 — decision D2: a later try of the writing lives over a restart of the service (I-55)
- **Question:** the specification fails a run when the service stops during the wait; the service keeps the try in its queue and makes it after the restart
- **Own analysis (the recommendations were already seen):** the sentence describes 0.1.x, which holds the wait in memory; an update of the service must not cost a user a post
- **Choice:** as built, and the specification is amended for the service. The D1 choices of the report stand (all passing failures of the writing wait 10 and 15 minutes; one job of a run and one post into a chat at a time; `xn--` domains) · **Decided by:** orchestrator (review later)

### 2026-12-16 23:25 — decision D0: the merges of step 8g go to its first worker
- **Why:** it built seven of the eight issues (#313 to #316, Opus found nothing in I-57) and ended at 283,000 tokens; the app starts no session on an automated turn, and this worker knows the conflicts. I-53 waits for a fresh worker

### 2026-12-17 00:04 — step 8f ended: done
- **Report:** 12.10 merged (#312) once `develop` with #317 was in it: step 8f is whole

### 2026-12-17 00:04 — decision D0: I-53 goes with step 9 to one worker
- **Why:** seven of the eight issues of step 8g are merged (#313 to #316, each with its checks green on the first run); I-53 is 1 SP and the cut too, and a worker for each would cost two cold starts. Usage 5-hour 74% (resets 2026-12-16T23:20:00Z), weekly 73%. The app starts no session on an automated turn, so the worker is proposed to the owner as a card

### 2026-12-17 00:29 — step 8g ended: done
- **Report:** I-59 (#313), I-58 and I-55 (#314), I-56 and I-57 (#315), I-60 and I-61 (#316), I-53 (#319) merged. I-53 closed with no code change: sud.ua answers the service's request with 200 again, and what made the 403 is not known; not tried from a server
- **Usage after (with step 9):** 5-hour 84% (resets 2026-12-16T23:20:00Z) · weekly 75% (resets 2026-12-22T07:00:00Z) · **Used:** 5-hour +38% against 18% and the cut's, weekly +5% against 3.2%, under twice the estimate; 0.45% of the week a point

### 2026-12-17 00:29 — step 9 started
- **Executor:** session, the card proposed when the app refused a start from an automated turn, started by the owner · **Worker:** local_6fced1f4-b3d6-4d51-be93-40a8d9611282, with I-53 · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 1 SP, 0.7%

### 2026-12-17 00:29 — step 9 ended: done
- **Report:** phase 12 closed (#320, #321); `develop` merged into `release/0.2.0`, the version `0.2.0-dev.3` and its [migration note](https://github.com/AndLD/quaerentor-flow/blob/0.2.0-dev.3/docs/migrations/0.2.0-dev.3.md) at e192030; #235 updated and left open. Changelog fragments of 12.11, 12.14, 12.15 and 12.19 were missing and are added on the release branch

### 2026-12-17 00:29 — decision D1: the cut of `0.2.0-dev.3`
- **Note reviewed:** read in full, after the report had named its content, so no list of my own came first; compared with the merged pull requests of steps 7 to 8g: accounts, cabinet, limits, sessions in place of the tokens, the changed answers, twelve migrations, the new name of the local stack with its empty database, the gaps (no notices, no admin screens, Google off, nothing tried with a real channel or key); no TODO; the bot of production has one fix, I-47
- **Checks seen:** #235 at e192030, 18 green; `develop` green at 69a11e5
- **Choice:** tag `0.2.0-dev.3` (annotated, no `v`) at e192030; #235 stays open, nothing merged into `main` · **Decided by:** orchestrator
- **For the owner, later:** one more apply of the development pool (0 to add, 1 to change, 0 to destroy), before Google is turned on

### 2026-12-17 00:29 — stop: usage
- **Digest:** done: steps 8d to 9, phase 12, `0.2.0-dev.3`; 45 SP took 25% of the week (0.56% a point). 5-hour 84%, weekly 75%: about 26 points fit before the stop at 90%
- **Next step:** step 10 (`13.1`, 5 SP, Opus 5.5 at high effort) after the reset of 2026-12-16T23:20:00Z (01:20 Kyiv time); the app starts a session only on a turn of the owner

### 2026-12-17 01:01 — decision D3: `0.2.0` is the core, the rest goes to `0.2.1` to `0.2.4`
- **Why:** the owner wants to test the core functions by hand sooner; 119 SP were left before `0.2.0`
- **Options:** hosting alone (17 SP); the core: hosting and the first admin pages (38 SP); hosting and the whole admin area (65 SP)
- **Choice:** the core, 40 SP with the added task and the cuts, hosting first: steps 10 to 16 are rewritten, and the new flow 6 delivers the move of the owner's channel (`0.2.1`), the notifications (`0.2.2`), the website (`0.2.3`) and the rest of the admin area (`0.2.4`). Flow 3 waits for flow 6 · **Decided by:** owner
- **Accepted by the owner with it:** no audit log before `0.2.1`, though the specification asks for one of every admin action; the sign-up closed to the public until the legal pages of `0.2.3`
- **Added:** 13.14 (the default schedule and limits) and 15.6 (a notice to every user), which the specification has and no task had; 13.15 (why the admin area is closed, 1 SP); several roles of one user said and tested in 13.1 and 13.2
- **Kept, not dropped:** 14.7, the stub pages of the plans, is in `0.2.3`; the orchestrator suggested dropping it and the owner has not said so

### 2026-12-17 01:01 — running
- **Session:** the same orchestrator, seamless · **Steps:** 10 and on · **Usage:** 5-hour 90% (resets 2026-12-16T23:20:00Z) · weekly 75% (resets 2026-12-22T07:00:00Z); orchestrator context 36%

### 2026-12-17 01:01 — step 10 started
- **Executor:** session · **Worker:** local_4a202716-6a34-4317-a494-3dacd11a2bc5 · **Account:** account 1 · **Model:** Opus 5.5 at high effort · **Permissions:** auto · **Estimate:** 3 SP, 1.8%; cold start; a fresh worker. The gate says WAIT, so the worker waits for the reset of 2026-12-16T23:20:00Z before it begins; it makes nothing in a cloud
- **Usage before:** 5-hour 90% (resets 2026-12-16T23:20:00Z) · weekly 75% (resets 2026-12-22T07:00:00Z)

### 2026-12-17 01:50 — step 10 ended: partial
- **Report:** the servers as code, their tests and the owner's guide merged (#324); nothing made in a cloud, so 16.1 stays 🟡 until the apply. In the same session an Opus review, its six findings fixed
- **Usage after:** 5-hour 16% (resets 2026-12-17T04:20:00Z) · weekly 78% (resets 2026-12-22T07:00:00Z), with the orchestrator's talks in it: +3% of the week against 1.8%

### 2026-12-17 01:50 — decision D2: the size of an environment's machine
- **Options:** 1 OCPU and 6 GB for each environment; 2 and 12 for production until development exists
- **Choice:** 1 and 6, the code's default: three times the need, and a larger one could look idle to Oracle and be taken back. The worker's recommendation was read before this pick, and is the same · **Decided by:** orchestrator

### 2026-12-17 01:50 — decision D3: the machine while Oracle has no free Ampere (open)
- **Read from the account by the orchestrator, nothing made:** the plan over the real state says 15 to add, 0 to change, 0 to destroy, the values the guide names; reserved addresses 6; Ampere limit 41 OCPU, none used, but the capacity report of Milan says out of capacity for 1 and for 2 OCPU, and for E4 and the micro shape; E5 and Standard3 are available. The account is a trial with credits of 250 EUR, from 2026-12-03 to 2027-01-01
- **Options:** the seven of the log of 16.1; an eighth the worker did not know of: a paid E5 machine now, on the trial's credits, and a move to Ampere when there is room
- **Orchestrator's pick:** the eighth, for tests on a real address now; it needs a small change of the code, which refuses paid shapes. The worker's recommendation (Pay As You Go, then retry) was read before the pick; it did not know of the trial
- **Waits for:** the owner

### 2026-12-17 01:50 — stop: waits for the owner
- **Digest:** step 10 is code, merged and planned against the account; the apply and the machine are the owner's
- **Next step:** the owner's choice of the machine and the confirmation of the apply, then step 10 again in its session

### 2026-12-17 02:03 — decision D3: the machine while Oracle has no free Ampere (open, worked out with the owner)
- **Proposed to the owner, not approved yet:** a paid E5 machine (`VM.Standard.E5.Flex`, 1 OCPU, 4 to 6 GB) now, and beside it `retry-capacity.mjs` on the owner's machine, which goes on asking for the free Ampere one of 1 OCPU and 6 GB
- **Cost:** 28 to 31 USD a month by Oracle's public price list of 2026-12-17, about 15 USD until 2027-01-01, from the trial's credit; no card is needed for that. What is left of the credit was not read
- **By 2027-01-01, the trial's end,** one of: the service moved to Ampere; Pay As You Go with a card; the site offline, the database dumped first. A paid machine is not expected to outlive the trial (Oracle's rules as the orchestrator knows them, not read again)
- **The move to Ampere:** the service deployed there, the database copied, the address moved, the site checked, then the E5 machine removed; within days of getting it, since an idle free machine may be taken back
- **What the code needs, if approved:** the E5 shape beside the Ampere one, the first as the only paid thing it lets through; a retry that works beside it and adds only the free machine, without touching the address; the budget's alarm, now at 1 USD, at an amount that the E5 machine does not reach by itself. The retry is stopped while the servers are changed
- **Goes with step 11:** the images for `arm64` and `amd64`, which record 0006 has and the text of 16.3 does not name
- **After the approval:** a dated note in record 0006 and the guide of the hosting, in the pull request of the code · **Waits for:** the owner

### 2026-12-17 02:16 — decision D3: the machine while Oracle has no free Ampere
- **Choice:** the paid E5 machine now, on the trial's credit, with the retry for the free Ampere one beside it · **Decided by:** owner, who approved with it the SSH key on their machine and the apply of production's servers, as long as the plan says 15 to add, 0 to change, 0 to destroy with the E5 machine as the only paid thing; another plan comes back to them
- **Seen since:** the whole credit of 250 EUR is there, nothing spent; the owner found no card on the account, so nothing can be charged

### 2026-12-17 02:16 — step 10 started
- **Executor:** session, continued once after its partial end · **Worker:** local_4a202716-6a34-4317-a494-3dacd11a2bc5 · **Account:** account 1 · **Model:** Opus 5.5 at high effort · **Permissions:** auto · **Scope:** the E5 machine, the way from it to Ampere, the retry beside it, the budget's alarm, the guide and record 0006; warm start
- **Usage before:** 5-hour 19% (resets 2026-12-17T04:20:00Z) · weekly 79% (resets 2026-12-22T07:00:00Z)

### 2026-12-17 02:44 — step 10 ended: done
- **Report:** the E5 machine, the plans from it to Ampere, the retry beside it, the alarm at 35 (#326); an Opus review, its eight findings fixed. The orchestrator applied it under the owner's approval: 15 added, 0 changed, 0 destroyed; the host has the memory and disk record 0006 counts on ([16.1's log](../phases/phase-16-service-hosting/16.1.log.md))
- **Usage after:** 5-hour 33% (resets 2026-12-17T04:20:00Z) · weekly 81% (resets 2026-12-22T07:00:00Z) · **Used:** the whole step weekly +6% against 1.8%, with the owner's talks and the added machine in it: over twice the estimate, logged and gone on, as the owner asked on 2026-12-16

### 2026-12-17 02:44 — decision D1: the photo through the real bucket is checked with 16.3
- **Why:** it needs the bucket's key and the service against it; the first deployment has both · **Decided by:** orchestrator

### 2026-12-17 02:44 — decision D3: the domain is a free one
- **Choice:** `eu.org` and `pp.ua` both asked for now, `pp.ua` the one that serves until `eu.org` is granted, as record 0006 has it; no bought domain for now · **Decided by:** owner
- **Known:** `quaerentor.pp.ua` was free on 2026-12-17; its owner's data is public and NIC.UA wants a card linked to identify the owner; `eu.org` sends no contact validation to a Gmail address and is approved by hand, in weeks to months

### 2026-12-17 03:19 — decision D3: the first domain is `quaerentor.duckdns.org`
- **Why:** `pp.ua` shows its owner's data to everyone and wants a card linked; the owner asked for another free one. `dedyn.io` is not for a site on a fixed address, by its staff; DigitalPlat's names were the second choice
- **Choice:** DuckDNS until `eu.org` is granted, in place of `pp.ua` (record 0006 is corrected with 16.2) · **Decided by:** owner, who made it; it and `www` lead to production's server, seen from two resolvers
- **Limits:** no email from this domain and no custom domain of Cognito; when `eu.org` is not granted by `0.2.2`, whose notices need a sender, another domain is needed
- **Asked for:** `quaerentor.eu.org`, accepted for validation on 2026-12-17 with its DNS at deSEC; approved by hand

### 2026-12-17 03:19 — step 11 started
- **Executor:** session · **Worker:** local_d517b75d-b7f9-4e18-9e1b-1437053e6aa2 · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 8 SP, 2%; cold start; a fresh worker; it writes the code, the orchestrator runs what touches a cloud or the server
- **Usage before:** 5-hour 38% (resets 2026-12-17T04:20:00Z) · weekly 81% (resets 2026-12-22T07:00:00Z)

### 2026-12-17 04:07 — step 11 ended: partial
- **Report:** the code of 16.2 merged (#328), its Opus review's three findings fixed; 16.3 written and rehearsed in full under Docker (deploy, rollback, a broken release refused, the second server), in the draft #329, not reviewed, its checks never run. The worker stopped at 300,000 tokens, as it should. Nothing run on a cloud or a server
- **Usage after:** 5-hour 55% (resets 2026-12-17T04:20:00Z) · weekly 84% (resets 2026-12-22T07:00:00Z) · **Used:** weekly +3% against 2%
- **Goes on:** a fresh worker finishes #329 and no more; then the orchestrator makes the pool, the bucket's key, the server's preparation and the first deployment, each with the owner's confirmation

### 2026-12-17 04:07 — decision D2: from which branch a development version is deployed
- **Question:** the GitHub environment `production` admits `main` only, so a deployment by hand from `release/0.2.0` is refused. The report was read whole before this pick
- **Options:** admit `release/0.2.0` until `0.2.0` is in `main`; deploy from `main` only
- **Choice:** admit that one branch, and take it out again with the final cut: `main` gets `0.2.0` only after the acceptance, which needs the deployment. It opens the environment's secrets to one more branch, so the change itself waits for the owner's confirmation · **Decided by:** orchestrator

### 2026-12-17 04:07 — decision D2: the job `service deployment` as a required check
- **Choice:** required, once it has been green on a few pull requests: with 16.4 (step 13c), with the owner's confirmation of the repository's rules. Until then a worker who touches `deploy/service` waits for it by hand · **Decided by:** orchestrator

### 2026-12-17 05:15 — step 11 started
- **Executor:** session, the card proposed on an automated turn and started on a turn of the owner · **Worker:** local_52fdcfbd-ba61-439e-8b9c-591bf86b8e51 · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Scope:** #329 reviewed, its checks green, merged; cold start
- **Usage before:** 5-hour 55% (resets 2026-12-17T04:20:00Z) · weekly 84% (resets 2026-12-22T07:00:00Z), as read at 04:07
- **Made by the owner meanwhile:** the Neon project of production, Frankfurt, PostgreSQL 17, empty; both connections answer. The retry for Ampere runs on the owner's machine

### 2026-12-17 05:26 — decision D3: the owner's confirmations of the first deployment, given ahead
- **Choice:** "Approve all six", for this first deployment only; anything that differs comes back to the owner · **Decided by:** owner
- **What they cover:** (1) the production user pool, when the plan says 12 to add, 0 to change, 0 to destroy, with Google off; (2) one key of the photos' bucket for its own user; (3) `prepare.sh` on the new server alone, with a deployment key that can only deploy, roll back and read the status; (4) the service's generated keys and its new secrets in the GitHub environment `production`, nothing deleted, the secrets of `packages/bot` as they are; (5) `release/0.2.0` admitted to that environment, taken out again when `0.2.0` is in `main`; (6) the first deployment, after the review's fixes, green checks and the cut of `0.2.0-dev.4`, into the empty database, with the waiting list on, `packages/bot` untouched
- **Done since, 05:26:** the bucket's key, the first and only one; the pair of the secrets (id `2026-12`, tried by a round trip), the key of the sessions and the site's address, all in the owner's git-ignored file. Not done: the pool, which waits for the owner's sign-in to AWS

### 2026-12-17 06:08 — step 11 ended: partial
- **Report:** #329 merged, all 20 checks green, both `service deployment` jobs among them; the Opus review's findings fixed, and the health check that Podman cut at its first space. 16.2 and 16.3 stay 🟡 until the first deployment
- **Done by the orchestrator under the owner's confirmations:** the pool of production (12 added, 0 changed, 0 destroyed; no changes after); `prepare.sh` on the server; the deployment's key, refused everything but its three commands; 14 values of the service and 4 of its server in the environment `production`, the bot's 9 secrets and its variables as they were; `release/0.2.0` admitted
- **Found:** bots on the internet hold the unauthenticated places of the server's SSH (`MaxStartups` 10:30:100, 120 seconds to sign in, about 240 such connections in an hour), so it turns some connections away, the deployment's too. Nothing but the owner's key was ever accepted. A run that fails so has done nothing and is started again; the lasting fix, stricter limits for who has not signed in, is a change of the server's settings beyond what was confirmed and waits for the owner
- **Usage after:** 5-hour 72% (resets 2026-12-17T04:20:00Z) · weekly 86% (resets 2026-12-22T07:00:00Z)

### 2026-12-17 06:08 — step 12 started
- **Executor:** session, the worker of step 11 continued, its context 17% and its cache warm · **Worker:** local_52fdcfbd-ba61-439e-8b9c-591bf86b8e51 · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 1 SP, 0.7%
- **Before step 11 is closed:** the first deployment runs from `release/0.2.0`, so the cut comes first (D1)

### 2026-12-17 07:01 — step 12 ended: done
- **Report:** `release/0.2.0` took `develop` in at f852ba3a with no conflict; the version `0.2.0-dev.4` and its migration note at 9bce2b08; #235 updated and left open, its 20 checks green, `service deployment (arm64)` once rerun after a clash of port 443 on the runner; `deploy` and `.github` the same as on `develop`
- **Usage after:** 5-hour 10% (resets 2026-12-17T09:20:00Z) · weekly 88% (resets 2026-12-22T07:00:00Z)

### 2026-12-17 07:01 — decision D1: the cut of `0.2.0-dev.4`
- **Note reviewed:** read in full after the report had named its content; it matches #319 to #329: the servers as code, HTTPS, the deployment with its rollback, the new settings of the service, no migration of the store, `packages/bot` unchanged, the gaps named; no TODO · **Checks seen:** #235 at 9bce2b08, 20 green
- **Choice:** the tag `0.2.0-dev.4` (annotated, no `v`) at 9bce2b08; #235 stays open · **Decided by:** orchestrator
- **Not done yet:** the tag is made here but not pushed: the pre-push gate waits on Docker Desktop, which hangs half shut down; it is pushed once Docker answers

### 2026-12-17 07:01 — decision D0: the first deployment, run three times
- **Run:** `Deploy` by hand on `release/0.2.0` at 9bce2b08, under the owner's confirmation (6). Attempt 1: the registry answered "unknown blob" to a push of the `amd64` images while the `arm64` job pushed the same layers; attempt 2: the server's SSH refused the connection (the bots of the internet, step 11's entry); attempt 3, only the server's step again: done. Nothing ran on the server before the third
- **Seen from outside:** `/api/ready` answers `{"status":"ok"}` over HTTPS; a certificate of Let's Encrypt until 2027-03-17; HTTP and `www` sent to HTTPS; the five services up on the server (caddy, web, api, redis, runner); the ports of the API, the web app, Redis and the database closed from outside. `packages/bot` untouched (its job skipped)
- **Not done yet:** the owner's sign-up, with its code by email, then `service.sh account admit`; the photo through the real bucket. 16.2 and 16.3 stay 🟡 until both

### 2026-12-17 07:01 — stop: usage
- **Digest:** done: steps 10, 11 and 12; production's servers, its pool, its database, the deployment of `0.2.0-dev.4` on `quaerentor.duckdns.org`. Decided alone: the cut (D1); the release branch admitted until `0.2.0` (D2); the deployment's check required with 16.4 (D2). Weekly 88%; step 13 (13.1, Opus, 5 SP) does not fit under 90%
- **For the owner:** sign up on the site; the three limits of the server's SSH (asked, not answered); quit the hanging Docker Desktop so that the tag can be pushed; back up `deploy/service/.env.production`
- **Next step:** after the reset of 2026-12-22T07:00:00Z: the tag pushed, 16.2 and 16.3 closed, then step 13 (`p13.txt`); the app starts a session only on a turn of the owner

### 2026-12-17 11:34 — decision D3: the limits of SSH on production's server
- **Choice:** `LoginGraceTime 20`, `PerSourceMaxStartups 3`, `MaxStartups 100:30:300`, on the server by hand and in `prepare.sh` by [I-63](../issues/I-63.md) · **Decided by:** owner ("Approve the SSH limits")
- **Done:** the file checked by `sshd -t` and SSH reloaded over a connection held open; 10 of 10 connections of the owner's key and 5 of 5 of the deployment's got in after it, while the bots' connections were still closed (21 in 3 minutes)

### 2026-12-17 12:25 — running
- **Session:** the same orchestrator, seamless · **Steps:** 13 and on · **Usage:** 5-hour 10% (resets 2026-12-17T09:20:00Z) · weekly 88% (resets 2026-12-22T07:00:00Z); orchestrator context 36%
- **The owner lifted the stop at 90% of the week:** "continue flow 2 now. Do not wait for week reset". The orchestrator stops before 100%, at about 97%, with the work pushed and logged; the gate's STOP for step 13 is passed over by that word

### 2026-12-17 12:25 — step 13 started
- **Executor:** session · **Worker:** local_bf1ae366-d8be-4323-b8cd-acfc64dc4391 · **Account:** account 1 · **Model:** Opus 5.5 at high effort · **Permissions:** auto · **Estimate:** 5 SP, 3%; cold start; a fresh worker
- **Usage before:** 5-hour 10% (resets 2026-12-17T09:20:00Z) · weekly 88% (resets 2026-12-22T07:00:00Z)

### 2026-12-17 12:37 — decision D0: the tag `0.2.0-dev.4` pushed
- **Why:** Docker Desktop answers again, restarted by the worker that had started it; the pre-push gate passed, and the tag is on the host at 9bce2b08. Step 12 is ✅; step 11 stays 🟡 until the owner's sign-up and the photo


### 2026-12-17 12:41 — decision D0: the owner let in on production
- **Why:** the owner signed up on the site (its code came by Cognito's sender, as the sign-up asks for it); the orchestrator ran `service.sh account admit` on the server under the owner's confirmation: let in, 24 runs a day and 5 fixed items. The pool's check of 16.2 holds; the photo of 16.3 waits for the owner
- **Seen:** `pg` warns that `sslmode=require` will mean `verify-full` in its next major version; Neon's certificates pass that, so nothing to do now

### 2026-12-17 12:46 — step 11 ended: done
- **Report:** the owner saved a photo in the cabinet on production; it is in the private bucket, and a read without a key is refused. 16.2 and 16.3 are ✅; their logs say what is still not tried (the certificate's renewal, a WebSocket, a deployment from `main` and a rollback)

### 2026-12-17 13:03 — step 13 ended: done
- **Report:** 13.1 merged (#330): the catalog of permissions, roles made at run time, several roles of one user, every `/admin` route refused without a permission (a test walks them all), permissions read from the store at each request, nobody gives what they lack, the last super-admin kept, the first one made by `service.sh account first-super-admin`. An Opus review, its three findings fixed. No open decision
- **Deviations, taken as they are:** the first super-admin by the server's command and not by a setting (record 0005's one-off command; no address kept anywhere); the second factor of the admin area left to 13.2's sign-in, first in step 13b's brief; the audit log is 13.8's, in `0.2.1`, as the owner accepted
- **Filed:** [I-64](../issues/I-64.md), from the review
- **Usage after:** 5-hour 40% (resets 2026-12-17T14:30:00Z) · weekly 93% (resets 2026-12-22T07:00:00Z) · **Used:** weekly +5% against 3%

### 2026-12-17 13:57 — step 13b started
- **Executor:** session, the card proposed on an automated turn and started by the owner · **Worker:** local_9b45bd20-f5df-4fd7-ba3d-07cc6d87494b · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 7 SP, 1.8%; cold start
- **Usage before:** 5-hour 40% (resets 2026-12-17T14:30:00Z) · weekly 93% (resets 2026-12-22T07:00:00Z)

### 2026-12-17 13:57 — step 13b ended: partial
- **Report:** 13.2 merged (#333): the second factor recorded on the session (a migration), every permission-guarded route refused without it (`second_factor_required`), the shell with the navigation by the union of the admin's permissions, the pages of roles and admins with several roles a user, the texts of 13.1's error codes; an Opus review found nothing high or medium (two low ones in `13.2.log.md`). 13.15 and 13.3 not started: the worker's context passed 250,000 tokens and the week 96%
- **Usage after:** 5-hour 61% (resets 2026-12-17T14:30:00Z) · weekly 96% (resets 2026-12-22T07:00:00Z) · **Used:** weekly +3% for 3 SP

### 2026-12-17 13:57 — stop: usage
- **Digest:** done since the last stop: steps 11, 12 and 13, and 13.2 of 13b; production runs `0.2.0-dev.4`, the owner is let in and has tried a photo; the limits of SSH on the server (I-63 keeps them in code); I-64 filed. Decided alone since: nothing above D1. Weekly 96%: the orchestrator's own stop at 97%, which the owner's word left, comes before another worker
- **Next step:** after the reset of 2026-12-22T07:00:00Z, step 13b again with a fresh worker for 13.15 and 13.3 (the brief `p13b-full.txt` of the scratchpad, less 13.2, with the worker's notes: the e2e helper `?grantRole`, `apps/web/e2e/admin-area.spec.ts`, `lib/admin/pages.ts`; a Sonnet review for 13.15), then 13c, the cut of `0.2.0-dev.5` with its deployment, and the owner's super-admin by `service.sh account first-super-admin`
- **For the owner:** nothing is waiting; the site can be tried meanwhile

### 2026-12-17 13:57 — handoff: a week's reset between two sessions
- **State:** steps 1 to 13 ✅ but 13b (🟡, 13.2 merged); production on `0.2.0-dev.4` at `quaerentor.duckdns.org`, E5 machine on the trial's credit until 2027-01-01, the retry for Ampere stopped; `develop` ahead of production with 13.1 and 13.2
- **Decisions:** in this log since 2026-12-17 01:01; the owner's: the split of `0.2.0`, the E5 machine, the free domains (DuckDNS, `eu.org` asked for), the six confirmations of the first deployment, the limits of SSH, going past 90% of the week
- **Next step:** the one of the stop above; the new orchestrator reads the flow file, this log's tail and nothing older
- **Waiting for:** the reset of the weekly window

### 2026-12-17 14:11 — running
- **Session:** the same orchestrator, seamless · **Steps:** 13b · **Usage:** 5-hour 63% (resets 2026-12-17T14:30:00Z) · weekly 96% (resets 2026-12-22T07:00:00Z); orchestrator context 42%
- **The owner's word:** "Continue step 13b", past the orchestrator's own stop at 97%; the worker pushes after every part and stops at 99%

### 2026-12-17 14:11 — step 13b started
- **Executor:** session · **Worker:** local_5306c11b-77d5-48da-9fbe-9f894afc8410, the second of 13b (13.15, 13.3) · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 4 SP; cold start; a fresh worker
- **Usage before:** 5-hour 63% (resets 2026-12-17T14:30:00Z) · weekly 96% (resets 2026-12-22T07:00:00Z)

### 2026-12-17 14:38 — step 13b ended: partial
- **Report:** 13.15 merged (#335): the closed notice tells each reason in both languages, the admins' page marks who has no authenticator app (a new flag of the user, written at a password sign-in and when the app is added or turned off); a Sonnet review, three low findings in `13.15.log.md`. 13.3's first part in the draft #336: a blocked user refused on every route and at the sign-in. Stopped at 98% of the week
- **Usage after:** weekly 98% (resets 2026-12-22T07:00:00Z)

### 2026-12-17 14:38 — decision D2: what blocking a user does to their bots
- **Choice:** blocking pauses their active bots and ends their sessions; unblocking leaves the bots paused for the user to resume, as the design in `13.3.log.md` says · **Decided by:** orchestrator, agreeing with the worker's design
- **For the owner, later:** a user who added an authenticator app before 13.15 shows as having none until their next password sign-in; an exact answer needs the API to ask the pool (`AdminGetUser`), a change of the cloud that is the owner's

### 2026-12-17 14:38 — stop: usage
- **Next step:** after the reset of 2026-12-22T07:00:00Z, a fresh worker finishes 13.3 on `feature/13.3-admin-users` (#336) by `13.3.log.md`, then 13c, the cut of `0.2.0-dev.5` and its deployment, the owner's super-admin, the acceptance, `0.2.0`

### 2026-12-17 14:58 — decision D3: the sign-in with Google on production, in testing mode
- **Choice:** the owner made the Google client of production (testing mode, test users only, scopes `openid`, `email`, `profile`) and approved the apply: 2 added, 1 changed, 0 destroyed (the provider with no `email` in its mapping, the pool's domain `quaerentor-production`, the client in place); the secret went from the owner's file into the plan and was never shown; the plan file is deleted · **Decided by:** owner ("Apply it")
- **Not yet:** the button, until [I-65](../issues/archived/I-65.md) passes `COGNITO_DOMAIN` and `SITE_URL` to the service. Every later plan of production's pool needs the Google variables, or it removes Google

### 2026-12-17 15:10 — handoff: the week's reset, with no file outside the repository
- **State:** steps 1 to 13 ✅, 13b 🟡 (13.2 #333 and 13.15 #335 merged, 13.3 in the draft #336); production on `0.2.0-dev.4` with the owner let in and Google in its pool (its button waits for I-65); flow 6 and the issues I-63 to I-65 filed
- **Decisions:** in this log; nothing open for the owner
- **Next step:** a new orchestrator reads the flow file and this log's tail; it builds the briefs from `harness flow prompt 2 <step>` and the notes of "How the steps run since step 8d" (the temporary briefs of the scratchpad are not needed). First a fresh worker finishes 13.3 on `feature/13.3-admin-users` by its log; then I-65 with 13c, the cut of `0.2.0-dev.5` and its deployment (`gh workflow run deploy.yml --ref release/0.2.0`), the owner's super-admin by `service.sh account first-super-admin`, the acceptance, `0.2.0`
- **Waiting for:** the reset of the weekly window, 2026-12-22T07:00:00Z

### 2026-12-17 18:14 — running
- **Session:** a new orchestrator on account 2, seamless · **Steps:** 13b, then 13c and on · **Usage:** 5-hour 1% (resets 2026-12-17T21:10:00Z) · weekly 0% (resets 2026-12-20T21:00:00Z); orchestrator context 8%
- **The owner's word:** "Continue flow 2"; account 2's windows are fresh, so the wait for account 1's weekly reset does not bind this session

### 2026-12-17 18:14 — step 13b started
- **Executor:** session · **Worker:** local_11a02844-5402-4809-abd1-922e04f5b963 · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 7 SP, 1.8%; cold start; a fresh worker, the third of 13b, for 13.3 only (#336 by `13.3.log.md`), with an Opus review before its merge
- **Usage before:** 5-hour 1% (resets 2026-12-17T21:10:00Z) · weekly 0% (resets 2026-12-20T21:00:00Z)

### 2026-12-17 19:02 — step 13b ended: done
- **Report:** 13.3 built on `feature/13.3-admin-users` (#336, merged with its 20 checks green): the admin-users module (search, a user's page with bots, usage and limits, block and unblock, limits by override), the pages in both languages, unit, integration and e2e tests; an Opus review found six, three fixed (search paging, a role granted during a block, a second block ending sessions), three low ones in `13.3.log.md`. The worker stopped at 309,000 tokens of context, at the hand-over the orchestrator reminded it of; `admin-area.spec.ts` was not run alone after the last phone-width fix, so CI is its proof
- **Usage after:** 5-hour 28% (resets 2026-12-17T21:10:00Z) · weekly 4% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +27% against 12.6%, weekly +4% against 1.8%, over twice the estimate for 13.3 alone (the orchestrator's use is in it): logged and gone on, as the owner asked on 2026-12-16; worker context 31%

### 2026-12-17 19:02 — decision D1: the worker's choices in 13.3
- **Choice:** the list of users by `POST /admin/users/search` with a body (no email in an address or a log, as `findAdmin`); `PAUSE_REASON.Blocked`, `user_is_admin` and `user_not_active` added to the contracts, which changes no meaning; a user on the waiting list cannot be blocked, as one who holds a role · **Decided by:** orchestrator, agreeing with the worker

### 2026-12-17 19:02 — decision D2: the worker's two follow-ups
- **Own pick (the recommendations were already seen in the app's note):** a blocked user's queued run may still publish once, a gap of the block itself: an issue first in step 13c, beside 13.4, which controls the bots; the Google sign-in of a blocked user has no notice yet, and production has no Google button until I-65: an issue of the queue, not in this flow. I-65 joins 13c, as the handoff of 15:10 said. Step 13c: 14 SP, 3.5% · **Decided by:** orchestrator (review later)
- **Filed:** [I-66](../issues/archived/I-66.md), [I-67](../issues/I-67.md)

### 2026-12-17 19:14 — decision D0: step 13c started from a card
- **Choice:** the app refused the session's start on a turn that a background event began; the fallback on the command line was blocked by the orchestrator's permission mode as undermining oversight, so it was not run and not tried another way; the session went to the owner as a card, which the owner started · **Decided by:** orchestrator

### 2026-12-17 19:14 — step 13c started
- **Executor:** session, started by the owner from the orchestrator's card · **Worker:** local_14fcf117-ff70-43c1-b4e0-ba051b9805fa · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 14 SP, 3.5%; cold start; a fresh worker
- **Usage before:** 5-hour 31% (resets 2026-12-17T21:10:00Z) · weekly 4% (resets 2026-12-20T21:00:00Z)

### 2026-12-17 19:54 — step 13c ended: partial
- **Report:** I-66 merged (#341): a block removes the schedules of the user's bots and a run queued before it ends as skipped at its next stage; I-65 merged (#342): `COGNITO_DOMAIN` an optional value of the service and of the job `service`, `SITE_URL` derived from `SITE_DOMAIN`; 13.4's API in the draft #343 (the module `admin-bots`, acting through the owner's own services), its pages, the clearing of a run and its e2e specs left; 13.9 and 16.4 not started. The worker stopped at 267,000 tokens. I-66's archiving rewrote two links of this log, kept (D0)
- **Usage after:** 5-hour 47% (resets 2026-12-17T21:10:00Z) · weekly 7% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +16%, weekly +3% for 3 SP and a part of 13.4; worker context 27%
- **For the owner:** I-65 shows the Google button on production once the variable `COGNITO_DOMAIN` is set on the host's environment `production` and the service is deployed; that is a repository setting and a deployment, the owner's to confirm

### 2026-12-17 19:54 — decision D1: what clearing a run removes
- **Own pick:** the product's "Clearing a run" (`docs/product/administration.md`) says the run goes with its candidates, items, posts and the outlets it added, all or nothing, after its post's messages are taken down; so the run's row is deleted, not marked; `RUN_STATE.Cleared` stays only if something else needs it · **Worker's recommendation:** give the rest of 13.4 to a fresh worker as one step, the question left open; agreed · **Decided by:** orchestrator

### 2026-12-17 20:11 — decision D3: the variable `COGNITO_DOMAIN` of the environment `production`
- **Choice:** set from `terraform output -raw COGNITO_DOMAIN` of production's pool (`deploy/terraform/identity`) with `gh variable set --env production`, the value never written to a file; nothing else of the environment changed. The Google button shows with the next deployment, the one of `0.2.0-dev.5` (step 14) · **Decided by:** owner ("Set it now")

### 2026-12-17 20:12 — step 13c started
- **Executor:** session · **Worker:** local_47c9ae8b-5c9a-4dbb-8263-ba1d498b3a7b, the second of 13c (13.4's pages, the clearing of a run and its e2e specs, then 13.9 and 16.4) · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 14 SP, 3.5% for the whole step; cold start; a fresh worker
- **Usage before:** 5-hour 47% (resets 2026-12-17T21:10:00Z) · weekly 7% (resets 2026-12-20T21:00:00Z)

### 2026-12-17 20:35 — step 13c ended: partial
- **Report:** 13.4 built and pushed on `feature/13.4-admin-bots-runs` (draft #343, head `27b89aca`, the pre-push gate passing): the clearing of a run as the product's text says, the pages of bots and runs in both languages, `admin-bots.spec.ts` 16 passing on a desktop and a phone; its Opus review, its close-out and its merge left, by `13.4.log.md`; 13.9 and 16.4 not started, the worker at the 300,000 tokens' hand-over
- **Usage after:** 5-hour 64% (resets 2026-12-17T21:10:00Z) · weekly 9% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +17%, weekly +2%; the two workers of 13c so far 5-hour +33%, weekly +5% against 25.2% and 3.5% for the whole step

### 2026-12-17 20:35 — decision D1: the second worker's choices in 13.4
- **Choice:** the runner clears the run, since only it opens the bot's token, and the API shows the run and takes the confirmation; an outlet that goes loses only the bot's use of it, the library's entry stays for the other bots; the confirmation of 10 minutes lives in the API's memory, so a restart shows the run again, which the product's text already allows ("it shows the run again") and which is safe with several instances too · **Decided by:** orchestrator, agreeing with the worker; its recommendations (the review first, 13.9 and 16.4 to fresh workers) agree with the plan of the step

### 2026-12-17 20:35 — stop: usage
- **Digest:** done since the start of this session: step 13b (13.3, #336), I-66 (#341) and I-65 (#342) of 13c, 13.4 built in #343; decided alone: D1 the choices of 13.3 and 13.4 and the clearing of a run, D2 the follow-ups of 13.3 (I-66 into 13c, I-67 to the queue; review later); the owner's D3: `COGNITO_DOMAIN` set on `production`. The gate for the rest of 13c says WAIT: 64% of the 5-hour window and 30% to come pass 85%
- **Next step:** after 2026-12-17T21:10:00Z, a fresh worker of 13c: 13.4's Opus review, close-out and merge (#343, by `13.4.log.md`), then 13.9; then another fresh worker for 16.4; then the cut of `0.2.0-dev.5` with its deployment (the Google button comes with it)
- **For the owner:** a session of the app starts only on the owner's message, so "Continue flow 2" after 23:10 starts the next worker

### 2026-12-17 20:44 — running
- **Session:** the same orchestrator, account 2, seamless · **Steps:** 13c · **Usage:** 5-hour 66% (resets 2026-12-17T21:10:00Z) · weekly 9% (resets 2026-12-20T21:00:00Z); orchestrator context 19%
- **The owner's word:** "Continue flow 2 now", before the reset the gate waited for; the worker pushes, logs and reports "partial" at 90% of the 5-hour window

### 2026-12-17 20:44 — step 13c started
- **Executor:** session · **Worker:** local_c8f2ec6a-5f6d-4677-b89d-b944b1c07449 · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 14 SP, 3.5% for the whole step; cold start; a fresh worker, the third of 13c: 13.4's Opus review, close-out and merge (#343), then 13.9
- **Usage before:** 5-hour 66% (resets 2026-12-17T21:10:00Z) · weekly 9% (resets 2026-12-20T21:00:00Z)

### 2026-12-17 21:23 — step 13c ended: partial
- **Report:** 13.4 merged (#343) and 13.9 merged (#345), each after an Opus review: in 13.4 the clearing deleted the channel's messages before it learnt that a run was working, and took a passing failure (429, 5xx) as final, both fixed and tested; in 13.9 a removal ended a waiting person's sessions before the guarded delete, fixed; two low findings left with their reasons in `13.4.log.md` and `13.9.log.md`. 16.4 not started, as the brief said
- **Usage after:** 5-hour 87% (resets 2026-12-17T21:10:00Z) · weekly 12% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +21%, weekly +3%; the three workers of 13c so far 5-hour +54%, weekly +8% against 25.2% and 3.5% for the whole step, over twice the estimate: logged and gone on, as the owner asked on 2026-12-16; worker context 269,000 tokens

### 2026-12-17 21:23 — decision D1: a waiting person removed at their request
- **Choice:** the removal deletes the service's record and ends their sessions; the identity pool keeps its user, since the service holds no AWS key to remove one, and a sign-in again makes a new account that waits or opens by the day's switches · **Decided by:** orchestrator, agreeing with the worker
- **For the owner, later:** removing the pool's user too needs an admin key of AWS for the API, a change of the cloud that is the owner's

### 2026-12-17 21:23 — stop: usage
- **Digest:** done since the stop of 20:35: 13.4 (#343) and 13.9 (#345) merged at the owner's "now"; decided alone: D1 the removal of a waiting person; 5-hour 87%, weekly 12%
- **Next step:** after 2026-12-17T21:10:00Z, a fresh worker of 13c for 16.4 alone (the backup, the kept logs and the alarm in the repository; the run on the server, a restore there and the alarm's address are the orchestrator's with the owner); then the cut of `0.2.0-dev.5` with its deployment, which brings the Google button
### 2026-12-17 21:26 — running
- **Session:** the same orchestrator, account 2, seamless · **Steps:** 13c · **Usage:** 5-hour 88% (resets 2026-12-17T21:10:00Z) · weekly 12% (resets 2026-12-20T21:00:00Z); orchestrator context 20%
- **The owner's word:** "Continue flow 2 now", again before the reset; 16.4 does not fit what is left of the window, so the worker pushes, logs and reports "partial" at 97% of it

### 2026-12-17 21:26 — step 13c started
- **Executor:** session · **Worker:** local_294de5e7-9555-406e-a9d0-eaad6ee79fc4 · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 14 SP, 3.5% for the whole step; cold start; a fresh worker, the fourth of 13c, for 16.4
- **Usage before:** 5-hour 88% (resets 2026-12-17T21:10:00Z) · weekly 12% (resets 2026-12-20T21:00:00Z)

### 2026-12-17 21:36 — step 13c ended: partial
- **Report:** 16.4 half built in the draft #347 (`feature/16.4-backup-monitoring`): the watch every minute and its alarm to the alarm chat (once a change, again after 6 hours, and the recovery), the daily `pg_dump` encrypted to an `age` public key and uploaded, a failed backup's alarm, a restore that refuses the running store, `service.sh stop` silencing the watch, the timers in `prepare.sh`, 50 MB of logs a service; 15 tests. Left by `16.4.log.md`: the bucket and its 30-day rule in Terraform, section 7 of the service's guide with the server's commands, the restore tried locally, Podman's log options, the Opus review of the secrets. Stopped at 94% of the 5-hour window
- **Usage after:** 5-hour 94% (resets 2026-12-17T21:10:00Z) · weekly 13% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +6%, weekly +1%

### 2026-12-17 21:36 — decision D2: the alarm of 16.4 and a server that is off
- **Own pick:** the alarm goes to the alarm chat that the product names (`docs/product/administration.md`), with the bot's token and the chat's id the owner gives when it runs on the server; the server's backup key only creates and reads objects and the `age` private key stays off the server; a server that is off cannot ring, so an outside check of the site's address is an issue of the queue, not in this flow · **Worker's recommendations:** the same, and Terraform and the guide first; agreed · **Decided by:** orchestrator (review later)
- **Filed:** [I-68](../issues/archived/I-68.md)

### 2026-12-17 21:36 — stop: usage
- **Digest:** since the last stop: 16.4 half built in #347; decided alone: D2 the alarm's destination and I-68; 5-hour 94%, weekly 13%
- **Next step:** after 2026-12-17T21:10:00Z, a fresh worker finishes 16.4 by `16.4.log.md` (Terraform is at `/opt/homebrew/bin/terraform`; `age` is to be installed), with its Opus review and merge; then the orchestrator and the owner run its commands on the server (the bucket, the timers, the alarm's token and chat, a restore tried there); then the cut of `0.2.0-dev.5` with its deployment, which brings the Google button
- **For the owner:** "Continue flow 2" after 23:10 starts the worker

### 2026-12-17 21:58 — decision D2: the cut of `0.2.0-dev.5` before 16.4
- **Choice:** 16.4 leaves step 13c for a new step 14b after the cut (3 SP, it stops for the owner's confirmations on the server), so `0.2.0-dev.5` carries 13.2 to 13.4, 13.9, 13.15, I-65 and I-66, and the Google button with its deployment; 16.4 (#347, half built) comes in `0.2.0`; step 13c is ✅ with 11 SP; step 15 needs 14b · **Decided by:** owner ("Make version cut of step now")

### 2026-12-17 22:00 — decision D2: 16.4 back before the cut
- **Choice:** the decision of 21:58 is taken back before the cut started: 16.4 returns to step 13c (14 SP, 🟡), step 14b is gone, step 15 needs 14 again; the cut of `0.2.0-dev.5` waits for 16.4 · **Decided by:** owner ("do not start cut, let's wait for the 5-hour limit and complete 16.4 first")

### 2026-12-17 23:18 — running
- **Session:** the same orchestrator, account 2, seamless · **Steps:** 13c, then 14 · **Usage:** 5-hour 0% (the window starts again) · weekly 13% (resets 2026-12-20T21:00:00Z); orchestrator context 23%
- **The owner's word:** "Continue flow 2", after the reset

### 2026-12-17 23:18 — step 13c started
- **Executor:** session · **Worker:** local_ddf8bedc-56d6-4fa5-b0b1-50f61c34e4d7 · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 14 SP, 3.5% for the whole step; cold start; a fresh worker, the fifth of 13c, to finish 16.4 (#347)
- **Usage before:** 5-hour 0% · weekly 13% (resets 2026-12-20T21:00:00Z)

### 2026-12-17 23:54 — step 13c ended: done
- **Report:** 16.4 merged (#347, every check green): the backups' bucket with its 30-day rule and an abort of unfinished uploads in Terraform, section 7 of `docs/operations/service-deployment.md` with the server's commands, a restore tried into a scratch Postgres and MinIO (25 users and 7 bots back with the same counts; the store's own host, a wrong key and a full database refused), Podman's log options passing on both architectures. An Opus review found eight: seven fixed (the dump copied into journald, a watch that could die silently, the images pinned by digest, the dump removed on a signal, and three smaller), one accepted
- **Usage after:** 5-hour 13% (resets 2026-12-18T02:10:00Z) · weekly 15% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +13%, weekly +2%; the five workers of 13c weekly +11% against 3.5% for 14 SP, over twice the estimate: logged and gone on, as the owner asked on 2026-12-16

### 2026-12-17 23:54 — decision D1: the store's address in `pg_dump`'s arguments
- **Choice:** accepted as the review's finding 2: the address is seen in the arguments inside a rootless container, which only the server's one login user can read; parsing it into libpq's variables would break on Neon's other parameters. Reopened if the server gets a second login user · **Decided by:** orchestrator, agreeing with the worker

### 2026-12-17 23:54 — decision D2: the server's part of 16.4 after the cut
- **Own pick:** section 7 runs on the server after the deployment of `0.2.0-dev.5`, which carries the scripts it installs; its Terraform apply, the backup key and the alarm's token and chat are the owner's to confirm and give, and its restore on Oracle's real store is the first thing tried · **Worker's recommendation:** run the restore first; agreed · **Decided by:** orchestrator (review later)

### 2026-12-18 02:39 — step 14 started
- **Executor:** session, started by the owner from the orchestrator's card (a background event had begun the turn) · **Worker:** local_8b81b8c2-56fd-40c2-8f38-bd55f05fe236 · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort, the orchestrator's effort inherited · **Permissions:** auto · **Estimate:** 1 SP, 0.7%; cold start; a fresh worker
- **Usage before:** 5-hour 13% (resets 2026-12-18T02:10:00Z) · weekly 15% (resets 2026-12-20T21:00:00Z), as last read on 2026-12-17 after step 13c; the sample was written at 02:46, after the start

### 2026-12-18 02:53 — decision D3: the deployment of `0.2.0-dev.5`
- **Choice:** deployed to production from `release/0.2.0` by hand once the version is tagged with green checks and a complete migration note; for this version only. The first super-admin follows it, once the owner names the account · **Decided by:** owner ("Deploy once tagged")

### 2026-12-18 03:20 — step 14 ended: done
- **Report:** `release/0.2.0` took `develop` in at 811a419e with no conflict; the version `0.2.0-dev.5` and its migration note at 455f3085; #235 updated and left open, its 20 checks green. The worker wrote the eight changelog fragments that 13.1 to 13.4, 13.9, 13.15, 16.4 and I-65 had left out
- **Usage after:** 5-hour 31% (resets 2026-12-18T02:10:00Z) · weekly 17% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +18%, weekly +2% against 0.7%, over twice the estimate (the orchestrator's own use since step 13c is in it): logged and gone on, as the owner asked on 2026-12-16

### 2026-12-18 03:20 — decision D1: the cut of `0.2.0-dev.5`
- **Why:** the migration note was read in full against the eight fragments and the three database migrations, which only add; no TODO in it; the 20 checks of #235 green at 455f3085
- **Choice:** the tag `0.2.0-dev.5` (annotated, no `v`) at 455f3085; #235 stays open until `0.2.0` · **Decided by:** orchestrator

### 2026-12-18 03:20 — decision D0: Docker Desktop started again by hand
- **Why:** after a quit its engine process stays without an engine, and opening the app does nothing; a second quit and a new start bring it back. It held the worker's tests for some minutes and failed the first push of the tag at the pre-push gate, which was run again and not skipped · **Decided by:** orchestrator

### 2026-12-18 03:23 — decision D2: the changelog fragments that the tasks left out
- **Own pick (the recommendations were already seen in the app's note):** an issue of the queue, not in this flow: the cut caught it, and a check stops it from coming back · **Worker's recommendation:** the same; agreed · **Decided by:** orchestrator (review later)
- **Filed:** [I-69](../issues/I-69.md)

### 2026-12-18 03:22 — decision D0: the deployment of `0.2.0-dev.5` started
- **Why:** the tag is on the host at 455f3085; `gh workflow run deploy.yml --ref release/0.2.0` under the owner's approval of 02:53, run 50200530963 · **Decided by:** orchestrator

### 2026-12-18 03:32 — decision D0: the deployment of `0.2.0-dev.5` failed once and was tried again
- **Why:** the migrations were applied and the API was healthy, then the command `start-waiting-list` failed on its first query with no reason, and the server went back to `0.2.0-dev.4` by itself, the site up. The query is the same as in `0.2.0-dev.4`, whose command succeeded on the same store 50 seconds later: most likely one failed connection, not proven. The failed job was run once more under the owner's approval of 02:53; a second failure stops for a fix · **Decided by:** orchestrator
- **Filed:** [I-70](../issues/archived/I-70.md)

### 2026-12-18 03:34 — decision D0: production runs `0.2.0-dev.5`
- **Why:** the second try of run 50200530963 ended green; `/api/ready` answers, the endpoints of the admin area answer `unauthenticated` without a session, and the sign-in page shows "Continue with Google". Not checked: a whole sign-in with Google and the admin area from inside, which need the owner's account
- **Left for the owner:** the email of the account for `first-super-admin`; then section 7 of the guide of the service (the backups and the watch), and the acceptance of step 15

### 2026-12-18 12:02 — decision D0: the first super-admin of production is named
- **Why:** the owner asked for it and gave the account; the one-time command of the [guide of the service](../../operations/service-deployment.md) ran on the server and answered that the account is the super-admin. Not checked: the admin area from inside, which opens only after the owner turns the authenticator app on and signs in with the password and the code · **Decided by:** owner
- **Left for the owner:** section 7 of the guide (the backups and the watch), then the acceptance of step 15

### 2026-12-18 14:06 — decision D3: the bucket of the backups is made (section 7, step 1)
- **Why:** the owner asked whether Neon's own restore is enough; it goes back 6 hours on the Free plan and stays inside Neon, so the daily copies at Oracle stay. The plan they approved said 8 to add, 0 to change, 0 to destroy; the apply did that, a second plan finds no change, the bucket is private with its two rules on, and the site answers
- **Found:** the plan of the guide also asked for an Ampere server, because `production.tfvars` still has `capacity = "e5-and-ampere"`; it was planned with `-var capacity=e5`, and the guide says so now. A dump a day counts against Neon's 5 GB of downloads a month: the size of the database, not measured yet, is looked at before the timer is set · **Decided by:** owner
- **Left for the owner:** the pair of `age`, the bucket's key, the bot's token and the alarm chat (steps 2 and 3); then steps 4 to 7

### 2026-12-18 14:17 — decision D2: the server's `age` is fixed before the backups start (step 14b)
- **Why:** the owner made the key pair (section 7, step 2) and `age` 1.4.0 made a post-quantum one, which Ubuntu's 1.1.1 on the server cannot encrypt to; tried on the owner's machine, the pair encrypts and opens
- **Options:** `age` 1.4.0 on the server by its sum; an older kind of key, which works today, but `age` warns about it and will refuse it
- **Choice:** the first, as [I-71](../issues/archived/I-71.md) in a step 14b, which step 15 needs · **Decided by:** owner
- **Open:** the bucket's key waits for the owner's yes; steps 3 to 7 of the guide follow 14b

### 2026-12-18 14:18 — step 14b started
- **Executor:** session · **Worker:** local_34fe00ab-5bcc-4e92-b7a8-1b693b4163b8 · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 1 SP, 0.3%; cold start
- **Usage before:** 5-hour 13% (resets 2026-12-18T14:50:00Z) · weekly 20% (resets 2026-12-20T21:00:00Z)

### 2026-12-18 14:26 — decision D0: step 14b is started a second time, with a new worker
- **Why:** the app refused the first worker its worktree for want of disk space (4.2 GB free, 5.4 needed), so it never had its task. The owner agreed to delete the `node_modules` of 37 old session folders that Git lost when the project's folder was renamed; their other files stay; 34 GB are free
- **Executor:** session · **Worker:** local_41945259-7aa1-4714-b628-4f23a1201c26 · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · cold start · **Decided by:** orchestrator

### 2026-12-18 14:44 — decision D3: production moves from `quaerentor.duckdns.org` to `quaerentor.pp.ua`
- **Why:** the owner asked for it; it reverses the choice of 2026-12-17 03:19, made because `pp.ua` shows its owner's data and wants a card linked, which still holds. The name was free today, and `pp.ua` is on the public suffix list, so the limits of Let's Encrypt and the cookies are the domain's own
- **Choice:** the task [16.8](../phases/phase-16-service-hosting/16.8.md) in `0.2.0`, as a step 14c before the acceptance, so that the owner accepts the final address · **Decided by:** owner (the move), orchestrator (its place, and no redirect from the old name; review later)
- **Waits for the owner:** the domain registered and activated, and its two `A` records

### 2026-12-18 14:54 — decision D3: the domain until `eu.org` is `quaerentor.dpdns.org`, not `pp.ua`
- **Why:** the owner's one trouble with DuckDNS is the word "duck", which costs trust; `pp.ua` shows its owner's data and is known as a free suffix. Looked at: `eu.org` (asked for, approved by hand), DigitalPlat's names, `is-a.dev` (its terms refuse a service like this), Dynu, FreeDNS, and a bought `.com`, the orchestrator's pick
- **Known:** `dpdns.org` is on the public suffix list and takes nameservers of one's own; the name does not exist in the DNS today; its sister `us.kg` was suspended for abuse, and the terms of renewal and what is shown of the owner are not on the pages read
- **Choice:** `quaerentor.dpdns.org` by [16.8](../phases/phase-16-service-hosting/16.8.md), which names it now; `eu.org` when it is granted · **Decided by:** owner

### 2026-12-18 17:57 — decision D3: Oracle's firewall forgets the visitors' connections (I-72)
- **Why:** most new connections to production timed out from about 17:12, and the cabinet and the admin area answered 500: Oracle's table of remembered connections was full, while the server was healthy
- **Choice:** the rules of 22, 80 and 443 are stateless, in both directions ([I-72](../issues/archived/I-72.md)), applied by Terraform (0 to add, 1 to change, 0 to destroy) and merged in #360 · **Decided by:** owner
- **Known:** no packet is dropped since 18:00 and new connections answer; the table stays at 99% with old entries, so what filled it is not proven, and I-72 stays open until it is empty

### 2026-12-18 18:18 — decision D3: production moves to `quaerentor.dpdns.org`
- **Why:** the owner registered the domain with its DNS at Cloudflare, not proxied, and both names answered; it did not need step 14b, so it was not kept waiting for it
- **Choice:** `SITE_DOMAIN` set and `0.2.0-dev.5` deployed again (run 50335489923); Let's Encrypt gave both certificates. The pool's callback address was changed by the AWS API and not by a Terraform apply, which needs the owner's Google secret: nothing else of the client changed, and a plan sees the address as it should be. The owner signed in with the password and with Google and opened `/admin` · **Decided by:** owner
- **Left of 16.8:** the documents (step 14c); the owner deletes the name at DuckDNS

### 2026-12-18 18:44 — decision D2: the owner's six findings are fixed before the acceptance (steps 14d and 14e)
- **Why:** testing the core for its acceptance (16.6), the owner found one wrong text and five things to change in the admin area and the cabinet, and asked for them in this flow
- **Options:** fix them before the acceptance, with a development version to test them on production, or accept `0.2.0` first and fix them in `0.2.1`
- **Choice:** the first: [I-73](../issues/archived/I-73.md) to [I-78](../issues/archived/I-78.md) in step 14d (11 SP), the cut of `0.2.0-dev.6` in step 14e, and step 15 needs 14e. The issues are the owner's; the place in the order and the development version are the orchestrator's, since production is deployed from a version and the owner tests there · **Decided by:** owner (the issues and the flow), orchestrator (the order and the cut)
- **Answered:** the email and the password belong on the Security page (I-77): both change how a person signs in, and the other ways of signing in are there

### 2026-12-18 19:15 — step 14b ended: done
- **Report:** I-71 merged (#356): `prepare.sh` installs `age` 1.4.0 by its SHA-256 for amd64 and arm64, reviewed by Opus. The push hung for over three hours because Docker Desktop stopped answering; it went through once Docker was restarted with the owner's yes
- **Usage after:** 5-hour 21% (resets 2026-12-18T20:30:00Z) · weekly 25% (resets 2026-12-20T21:00:00Z) · **Used:** weekly +5% against 0.3%, most of it the orchestrator's work of the day with the owner (the outage, the domain, the findings): logged and gone on, as the owner asked on 2026-12-16
- **Next:** steps 4 to 7 of section 7 of the service's guide, with the owner's yes. The store holds 8.6 MB, so a dump a day is about 0.26 GB a month of Neon's 5 GB. `release/0.2.0` takes I-71 in at the cut of step 14e; until then `prepare.sh` is piped from `develop`

### 2026-12-18 19:43 — decision D2: the watch's fault on the server joins step 14d (I-79)
- **Why:** the backups run on production and a restore was tried ([the log of 16.4](../phases/phase-16-service-hosting/16.4.log.md)), but the watch cannot read the services with the server's Podman: it rings falsely and would miss an outage
- **Options:** fix it first in step 14d and test the alarm after the cut of `0.2.0-dev.6`, correct the script on the server by hand, or a development version for it alone
- **Choice:** the first: a hand-made change in the server's clone would stand in the way of the next deployment, and a version of its own costs a cut for one script; step 14d has 13 SP · **Decided by:** orchestrator
- **Open:** whether the watch is paused until then is the owner's

### 2026-12-18 19:44 — decision D3: the watch is paused until I-79 is deployed
- **Why:** it would repeat its false alarm every 6 hours and find no real one
- **Choice:** `quaerentor-monitor.timer` disabled on the server; the daily backup goes on. Step 14e enables it again after the deployment of `0.2.0-dev.6` and runs the alarm's test · **Decided by:** owner

### 2026-12-18 19:48 — step 14c started
- **Executor:** session · **Worker:** local_0958d4ac-67a5-46d5-aa94-97022db93ceb · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 2 SP, 0.5% (gate GO); cold start. Production was moved before it (the entry of 18:18); the worker writes the documents
- **Usage before:** 5-hour 27% (resets 2026-12-18T20:30:00Z) · weekly 26% (resets 2026-12-20T21:00:00Z)

### 2026-12-18 19:49 — step 14c ended: done
- **Report:** 16.8 merged (#363): the documents name `quaerentor.dpdns.org`, section 2 of the service's guide is the checklist of a move between any two names, with the renewal and the risk of the suffix. Checked by the orchestrator: the old name is left only in the logs, the archive and dated notes
- **Usage after:** 5-hour 30% (resets 2026-12-18T20:30:00Z) · weekly 26% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +3%, weekly under 1%, as estimated
- **Not checked:** the watch on the new address, which is paused (I-79): the alarm's test of step 14e checks it too. 16.7 (email through SES, flow 6) waits for the final name or a decision of its own, since nothing should rely on `dpdns.org`
- **Next:** step 14d

### 2026-12-18 19:53 — step 14d started
- **Executor:** session · **Worker:** local_61257ec8-9add-4179-a04c-2feaa358b22b · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 13 SP, 3.3% (gate GO: 5-hour 30% + 28.1%, weekly 26% + 4%); cold start
- **Usage before:** 5-hour 30% (resets 2026-12-18T20:30:00Z) · weekly 26% (resets 2026-12-20T21:00:00Z)

### 2026-12-18 21:15 — decision D0: step 14d goes on with a second worker
- **Why:** the first reported partial at its limit of context: I-79, I-73, I-78 and I-76 are merged (#364, #366, #367, #368, #369); I-77, I-74 and I-75 were left
- **Executor:** session · **Worker:** local_3e3cb634-0cf3-43ce-baa0-3b8e870c310b · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · cold start; started by the owner from a card, since the app starts a session only on the owner's message · **Decided by:** orchestrator

### 2026-12-18 21:45 — decision D2: the second worker builds I-75 too, past the limit of 250,000 tokens
- **Why:** the owner asked what cold starts cost. Measured on the two workers: the first 40 actions, mostly setup and reading, cost about 1 million units; an action costs 24,000 to 26,000 units below 200,000 tokens of context and 30,000 to 32,000 above, about 20% more. For one issue of 3 SP a fresh worker and the old one come out about even, and the old one knows the pages and wrote the draft
- **Choice:** the second worker goes on, up to about 400,000 tokens; the limit stays for the later steps, and one small last task past it is allowed · **Decided by:** owner (this worker), orchestrator's proposal (the later steps)

### 2026-12-18 21:47 — decision D2: a worker's limits of context are 350,000 and 400,000 tokens
- **Why:** the owner raised them after the measurement of 21:45: an action past 200,000 tokens costs about 20% more, and a cold start about 0.4% of a week, so fewer and longer workers cost no more
- **Choice:** no new task past 350,000 tokens (it was 250,000), the hand-over at 400,000 (it was 300,000), for the rest of this flow and for flow 6; it takes the place of the small last task proposed at 21:45 · **Decided by:** owner
- **Known:** nothing is measured between 300,000 and 400,000 with these workers; the one of step 8d, which went to 474,000, spent 13.5 of its 19.5 cost units past 300,000. Look at the cost of the first worker that comes there

### 2026-12-18 21:55 — decision D2: the limits of context are 400,000 and 500,000 tokens
- **Why:** the owner wants fewer hand-overs: each needs their click on a card, and loses what a worker has learned
- **Options:** 350,000 and 400,000 as at 21:47, the orchestrator's pick, or 400,000 and 500,000. Estimated from the two workers of step 14d: a hand-over at 400,000 costs 0 to 20% more for the same work than at the best point (about 210,000 to 365,000), one at 500,000 6 to 35% more
- **Choice:** no new task past 400,000 tokens, the hand-over at 500,000, for the rest of this flow and for flow 6 · **Decided by:** owner
- **Known:** the estimate is a projection, since neither worker passed 275,000; measure the first that does

### 2026-12-18 22:26 — step 14d ended: done
- **Report:** I-79, I-73, I-78, I-76 (the first worker), I-77, I-74 and I-75 (the second) merged: #364, #366 to #372. Opus reviewed I-73, I-77 and I-74; it found the list of sessions stale after a change of the password (I-77), fixed before the merge. #372 waited for GitHub's runners, which could not reach github.com
- **Usage after:** 5-hour 85% (resets 2026-12-18T20:30:00Z) · weekly 33% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +55%, weekly +7% against 3.3%, the orchestrator's own turns in it: over twice the estimate, logged and gone on, as the owner asked on 2026-12-16. The workers alone: 3.4 and 4.2 million units, about 2.9% of a week
- **Measured for the limits of 21:55:** the second worker went to 330,000 tokens; an action past 300,000 cost 34,900 units, against 33,400 between 200,000 and 300,000
- **Not verified:** the watch on production (step 14e)

### 2026-12-18 22:26 — step 14e started
- **Executor:** session · **Worker:** local_194ce268-6e22-4675-b3f9-4f6ab0f6bdff · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 1 SP, 0.7%; cold start. The 5-hour window was at 85%, 5 minutes before its reset: started on the owner's word ("Release now")
- **Usage before:** 5-hour 85% (resets 2026-12-18T20:30:00Z) · weekly 33% (resets 2026-12-20T21:00:00Z)

### 2026-12-18 22:43 — decision D1: the cut of `0.2.0-dev.6`
- **Why:** the migration note was read in full against the orchestrator's own list (I-71 to I-79, no migration of the database, the watch to turn on again): complete, with no TODO; the code of the branch is that of `develop`; the 20 checks of #235 green at 24f44f5b with no run again
- **Choice:** the tag `0.2.0-dev.6` (annotated, no `v`) at 24f44f5b; #235 stays open until `0.2.0` · **Decided by:** orchestrator
- **Seen, left:** the note's last check of the hosting plan needs `-var capacity=e5` too, as section 7 of the service's guide says, or it shows a second server

### 2026-12-18 22:47 — decision D3: production runs `0.2.0-dev.6`
- **Why:** the owner's word ("Release now"), to look at their findings on the live site
- **Choice:** deployed from `release/0.2.0` (run 50384507781, done 20:47 UTC); the five services healthy, the pages answer, no error in the logs. `quaerentor-monitor.timer` enabled again: "working again (was: runtime)" closed the false alarm · **Decided by:** owner

### 2026-12-18 22:51 — decision D3: the alarm is tested on production
- **Choice:** the web container stopped for 36 seconds: the alarm went out at 20:50:36 UTC, 32 seconds after the stop, and "working again" at 20:51:40; nothing named `website`, so the watch asks the new address (the open point of 16.8). A stopped server is still silent ([I-68](../issues/archived/I-68.md)) · **Decided by:** owner

### 2026-12-18 22:53 — step 14e ended: done
- **Report:** `0.2.0-dev.6` prepared by the worker (783a2781, 0ba1f885, 24f44f5b), cut, deployed and checked. [I-80](../issues/archived/I-80.md) files the rehearsal that fails by chance; it stays in the queue
- **Usage after:** 5-hour 6% (resets 2026-12-19T01:30:00Z) · weekly 35% (resets 2026-12-20T21:00:00Z) · **Used:** weekly +2% against 0.7%, the orchestrator's turns in it: logged and gone on, as the owner asked on 2026-12-16
- **Next:** step 15, the owner's acceptance (16.6); they look at the six findings on the live site first

### 2026-12-18 23:35 — decision D2: the owner's second findings become steps 14f to 14h, before the acceptance
- **Why:** the owner found seven more things on `0.2.0-dev.6` and asked for them in this flow. They are I-81 (the roles of an admin in a window), I-82 (the form of a role in a window), I-83 (the buttons), I-84 (the names tied to news), I-87 (the READMEs), I-88 (the colours of the alarm) and I-89 (what can be selected). The finding of the names gave two more: I-85, the texts that a user reads, and I-86, the language model told that every bot writes a Ukrainian news digest, against the product's own words
- **Options for I-86:** in this flow, or in `0.2.1` beside the move of the owner's channel. Picked this flow: the acceptance tests a bot of a new user, and one in English would get a summary in Ukrainian
- **Choice:** 14f holds what the service calls and tells (I-84, I-86, I-85: 9 SP), first, because the renaming touches many files; 14g holds the pages, the alarm and the documents (11 SP), with I-80, whose chance failures hold up every cut; 14h cuts `0.2.0-dev.7`; step 15 needs 14h · **Decided by:** owner (the seven findings), orchestrator (I-85, I-86, I-80 and the order)

### 2026-12-19 00:02 — decision D2: the owner's new alarms are I-90 in step 14g and 15.7 in `0.2.2`
- **Why:** the owner accepted seven alarms and asked to build none twice. Read against `0.2.1` to `0.2.4`: 15.1 (`0.2.2`) has the failing runs, the free tiers, the disk and a new user as events of the app; the specification names the renewal of the certificate; nothing had the deployments, the restart and the end of the domain; and no task before 18.5 (`0.3.0`) sent an event of the service to the alarm chat
- **Choice:** what the server knows itself is I-90 (3 SP, step 14g: deployments, disk, certificate, domain, restart), and 15.1 no longer measures the disk and the certificate; what the service knows is the new task 15.7 (2 SP, step 3 of flow 6); 18.5 uses its channel · **Decided by:** owner (the alarms), orchestrator (where each is built)

### 2026-12-19 00:05 — decision D2: I-68, the outside check of the site, joins step 14g
- **Why:** a server that is off sends none of the alarms of I-88 and I-90, and no release held the check
- **Choice:** 14g has 15 SP, the top of a step's size, so a second worker may finish it; 14h stops for the two secrets of the repository, which the owner sets · **Decided by:** owner, on the orchestrator's proposal

### 2026-12-19 01:49 — decision D2: Russian for the website and the bots is step 14h, in `0.2.0-dev.7`
- **Why:** the owner wants it early, since some of the invited testers may rely on it, and a soft caution that a template is written in the bot's language
- **Options:** a later release, or the next version. Picked `0.2.0-dev.7`, the next that testers get: after 14f, which makes the model's instructions by language (I-86), and after 14g, which changes the texts of many pages, so that nothing is translated twice
- **Choice:** I-92 (bots, 3 SP), I-91 (website, emails, sign-in, 3 SP) and I-93 (the caution, 1 SP) in the new step 14h; the cut is 14i (it was 14h, not started), and step 15 needs it. Ukrainian stays the version that opens first · **Decided by:** owner (the feature and that it is early), orchestrator (the place)

### 2026-12-19 01:57 — decision D3: media of Russia are not blocked by default, and a user may leave them out
- **Why:** the Russian edition of Google News for Ukraine lists outlets of Russia too
- **Options:** blocked at first for a bot in Russian, with the list open to its user, the orchestrator's pick; or not blocked, with an option in the making of a bot and its reason. The owner chose the option
- **Choice:** I-94 (2 SP) in step 14h, which has 9 SP; shown to a user from Ukraine, told by the time zone, when the bot is in Russian, and to everyone on the page of sources · **Decided by:** owner

### 2026-12-19 02:01 — decision D3: the option of I-94 judges no outlet
- **Why:** the orchestrator had planned exceptions for media of Russian exiles; the owner does not want the service to call any outlet dependent or independent
- **Choice:** the option leaves out all media of Russia, by where they belong, with no exceptions; a user may block any site or a whole ending by hand · **Decided by:** owner

### 2026-12-19 02:09 — decision D3: the tasks of the languages leave `0.2.0-dev.7` for `0.2.6`, at the end of flow 6
- **Why:** the owner asked to move them to the end of flow 6, maybe to a release of their own. The pages of the first result, the landing page and the legal texts are written before, so they are translated once
- **Options:** between `0.2.3` and `0.2.4`, with Russian for the first groups of the waiting list; or after `0.2.5`. Picked the second, as the owner asked: earlier, every page of `0.2.4` and `0.2.5` would be written in three languages
- **Choice:** I-91 (5 SP now, for the pages that come till then), I-92, I-93 and I-94 are step 9 of flow 6, cut as `0.2.6`. Step 14h is the cut of `0.2.0-dev.7` again · **Decided by:** owner (the move), orchestrator (the place)

### 2026-12-19 02:12 — decision D2: the caution on a template's language (I-93) comes back to `0.2.0-dev.7`
- **Why:** it does not need Russian: a template in the wrong one of two languages is as likely today · **Choice:** step 14f, which works on the languages and the texts already, has 10 SP; step 9 of flow 6 has 10 SP without it · **Decided by:** owner

### 2026-12-19 02:44 — step 14f started
- **Executor:** session · **Worker:** local_9aa5f454-040f-4b05-b688-0fa649e5d0df · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 10 SP, 2.5%; cold start
- **Usage before:** 5-hour 52% (resets 2026-12-19T01:30:00Z) · weekly 41% (resets 2026-12-20T21:00:00Z)

### 2026-12-19 04:24 — decision D2: what the worker of step 14f decided in I-84, I-86 and I-85
- **Note:** the report came with its recommendations in one message, so they were read before these picks; none of them argues about these four
- **The export of a user's data says `items` and is format 2:** kept. The meaning of a contract changed, the number of the format says so, and no user outside the owner's circle has an export of format 1
- **A bot in English gets a check of its language:** kept. The product promises a check for each language, and only this step translates the titles of the sources; its price is one or two requests a post, the same as a bot in Ukrainian
- **The owner bot's scale and its rule on shellings are in the description that its migration writes:** kept, as I-86 asks
- **"Знахідка" for an item on the Ukrainian pages, "Highlights of {date}" for the English header:** kept; the owner sees both at the acceptance · **Decided by:** orchestrator

### 2026-12-19 04:25 — step 14f ended: done
- **Report:** I-84 (#391), I-86 (#393) and I-85 (#394) merged; I-93 not started, as the worker's context reached its limit for a new task (about 416,000 tokens)
- **Open:** I-86 was not run against the real model. Before the cut of `0.2.0-dev.7`: `npm run test:manual -w packages/modules` with a key, and a preview of a bot in English. `develop` at 350c84f6 is red on "service deployment (arm64)", not a required check: the rehearsal that fails by chance (I-80)
- **Usage after:** 5-hour 5% (resets 2026-12-19T06:30:00Z) · weekly 45% (resets 2026-12-20T21:00:00Z) · **Used:** weekly +4% against 2.5%, the orchestrator's planning of phase 22 in it; the 5-hour window reset in between

### 2026-12-19 04:26 — decision D2: I-93 moves to step 14g, after I-80
- **Why:** one point does not pay for the cold start of a worker of its own, and it stays in `0.2.0-dev.7` · **Options:** a second worker for step 14f, or step 14g. Picked 14g: 16 SP, which take two workers in any case; I-80 goes first, since it turns `develop` red by chance · **Decided by:** orchestrator

### 2026-12-19 04:30 — step 14g started
- **Executor:** session · **Worker:** local_f324511a-4e3a-40ef-a6d0-1e54d3d9b9b1 · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 16 SP, 4%; cold start
- **Usage before:** 5-hour 5% (resets 2026-12-19T06:30:00Z) · weekly 45% (resets 2026-12-20T21:00:00Z)

### 2026-12-19 05:42 — decision D1: five passes in a row are enough for I-80
- **Why:** the issue asked for ten; five were seen at ae4793d2 on both processors, and each takes about 14 minutes · **Choice:** merged with five, as the log of I-80 says; a failure by chance after it is a new issue, and `develop`'s CI is read after each step and before the cut · **Decided by:** owner

### 2026-12-19 05:55 — decision D1: step 14h no longer stops for the two secrets of the outside check (I-68)
- **Why:** the owner set `ALARM_TELEGRAM_TOKEN` and `ALARM_TELEGRAM_CHAT` in the repository; only their names were seen. GitHub runs the check from `main` alone, so its first run, and the proof of the values, comes with `0.2.0` (step 16) · **Decided by:** orchestrator

### 2026-12-19 06:28 — decision D0: a second worker finishes step 14g
- **Why:** the first one merged I-80 (#395), I-93 (#397), I-88 (#400), I-81 (#402), I-82 (#403), I-89 (#404), I-68 (#405) and I-83 (#406), 11 SP, and is at 477,000 tokens
- **Choice:** I-90 and I-87 (5 SP) go to a fresh session, local_2bae54fa-ca5d-4baf-9f60-6f7c3e91fd99, account 2, Sonnet 5.5 at high effort, cold start. Usage then: 5-hour 49%, weekly 51%; the gate said GO · **Decided by:** orchestrator

### 2026-12-19 06:39 — decision D3: the outside check (I-68) starts with `0.2.0`, not earlier
- **Why:** GitHub runs a schedule from `main` alone. The report came with its recommendations, and the orchestrator had picked already (05:55)
- **Options:** wait for the release; or a pull request of its own into `main` now. Picked the release: it is a few steps away, the owner watches the site by hand until then, and `main` takes only releases
- **Choice:** its first run is checked in step 16. The first worker's report: `develop` green after #406, I-89 not tried in Safari or on a phone, which goes to the acceptance (step 15) · **Decided by:** orchestrator

### 2026-12-19 07:05 — decision D1: what the second worker of step 14g decided, and what it proposed
- **Note:** the report came with its recommendations in one message, so they were read before these picks
- **A disk alarm ends five points under its line, and a certificate is red with three days or an eighth of its life left:** kept. The first stops an alarm that comes and goes at the line, the second holds when certificates get shorter
- **Proposed and taken:** Deploy runs a second time after `0.2.0-dev.7`, since the first run uses the old script; the repeated alarm on a full disk is [I-96](../issues/archived/I-96.md), in `0.2.1`
- **Proposed and not taken:** the rehearsal of the deployment as a required check. It would hold every pull request about 12 minutes; `develop`'s CI is read after each step, and no cut is made on a red check · **Decided by:** orchestrator

### 2026-12-19 07:06 — step 14g ended: done
- **Report:** I-90 (#407) and I-87 (#408) merged by the second worker, after the eight of the first: 16 SP, two workers (477,000 and 312,000 tokens)
- **Open:** at the deployment of `0.2.0-dev.7` the owner's date of the domain is set on the server (`DOMAIN_EXPIRES`), and `openssl` is checked there; the new messages were seen in the rehearsal, not in the real chat
- **Usage after:** 5-hour 72% (resets 2026-12-19T06:30:00Z) · weekly 54% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +67% and weekly +9% against 4%, the orchestrator's turns and the checks with Gemini in it: over twice the estimate, logged and gone on, as the owner asked on 2026-12-16

### 2026-12-19 07:10 — step 14h started
- **Executor:** session · **Worker:** local_f2b4312f-46e7-41ea-a7d3-bf8d0e1cdaf0 · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 1 SP, 0.7%; cold start
- **Usage before:** 5-hour 72% (resets 2026-12-19T06:30:00Z) · weekly 54% (resets 2026-12-20T21:00:00Z)

### 2026-12-19 07:44 — decision D1: the cut of `0.2.0-dev.7`
- **Why:** the migration note was read in full against the orchestrator's own list, made before from the code and the fragments: complete, with no TODO, and its claims on the scripts of the server hold; the code of the branch is that of `develop`; the 20 checks of #235 green at b209855e, the rehearsals on both processors in them
- **Choice:** the tag `0.2.0-dev.7` (annotated, no `v`) at b209855e; #235 stays open until `0.2.0`. The worker's two recommendations are taken: Deploy runs a second time only when the owner keeps the version, and the log of I-68 is corrected · **Decided by:** orchestrator

### 2026-12-19 14:31 — decision D3: production runs `0.2.0-dev.7`
- **Why:** the owner's word ("Deploy now")
- **Choice:** deployed once from `release/0.2.0` (run 50487145952, done 12:30 UTC); the server's clone at b209855e, the five services healthy, the site answers, no error in the logs of the first minutes, `openssl` there; the watch recorded the restart that Ubuntu waits for, the first of the new alarms. A second run of Deploy, which tells "deployed", waits until the owner keeps the version · **Decided by:** owner
- **Open:** `DOMAIN_EXPIRES` waits for the owner's date; a run of a bot on the renamed table was not yet seen on production

### 2026-12-19 14:40 — step 14h ended: done
- **Report:** `0.2.0-dev.7` prepared by the worker (f64c52b1, 2fa65291, b209855e), cut, deployed and checked
- **Usage after:** 5-hour 8% (resets 2026-12-19T17:20:00Z) · weekly 56% (resets 2026-12-20T21:00:00Z) · **Used:** weekly +2% against 0.7%, the orchestrator's turns in it: logged and gone on, as the owner asked on 2026-12-16
- **Next:** step 15, the owner's acceptance (16.6); the owner looks at `0.2.0-dev.7` on the live site first

### 2026-12-19 14:45 — decision D2: the update of the database driver of `0.1.1` (I-38) is step 14i, in `0.2.0`
- **Why:** `0.1.1` stays supported, and a critical advisory of its driver reaches it when its connection string is of the form `mongodb+srv`
- **Options:** a hotfix `0.1.2`; or `0.2.0`, whose merge into `main` deploys the VM of `0.1.1` as well. Picked the second: an attack takes false DNS answers, so it can wait some days, and one deployment is watched instead of two
- **Choice:** 2 SP, beside the owner's acceptance (step 15), which it does not touch; the cut (step 16) needs both, and after it the runs of `0.1.1` are watched too. The date of the domain (`DOMAIN_EXPIRES`) was set on the server at 14:38 · **Decided by:** owner

### 2026-12-19 14:48 — step 14i started
- **Executor:** session · **Worker:** local_7e405872-f9b3-4e8f-9237-cfd4e7bb4fd9 · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 2 SP, 0.5%; cold start
- **Usage before:** 5-hour 11% (resets 2026-12-19T17:20:00Z) · weekly 57% (resets 2026-12-20T21:00:00Z)

### 2026-12-19 15:05 — decision D3: `0.2.0` is accepted in part, and the full acceptance moves to the end of flow 6
- **Why:** the owner expects large changes in `0.2.1` to `0.2.6`, and wants to test the whole once, after them
- **Choice:** 16.6 is closed with a log that says what was not tested; the new task 16.9 is step 11 of flow 6, before the final `0.2.6`. The cut of `0.2.0` waits for step 14i alone · **Decided by:** owner

### 2026-12-19 15:06 — step 15 ended: done
- **Report:** no worker was started; closed by the owner's word, with the [log of 16.6](../phases/phase-16-service-hosting/16.6.log.md). A fault in what was not tested may reach the invited testers; the sign-up stays closed
- **Next:** step 16, the cut of `0.2.0`, after step 14i (I-38)

### 2026-12-19 15:07 — decision D2: the links between the cabinet and the admin area (I-97) join step 14i
- **Why:** the owner asked for them in this flow · **Options:** a step of its own, or the running step 14i. Picked 14i: one point does not pay for a cold start, and the two tasks touch different packages
- **Choice:** step 14i has 3 SP; its worker builds I-97 after I-38, in a pull request of its own · **Decided by:** owner (the task), orchestrator (the place)

### 2026-12-19 15:58 — step 14i ended: done
- **Report:** I-38 (#414: the driver of `packages/bot` is 7.10.1, tried with the image on made-up data, and the image of `0.1.1` after it on the same data) and I-97 (#419: the links in the user menu) merged
- **Open:** not seen against the real cluster of `0.1.1`, which must be MongoDB 4.4 or later; what to watch and how to go back is in the [log of I-38](../issues/archived/I-38.log.md)
- **Usage after:** 5-hour 42% (resets 2026-12-19T17:20:00Z) · weekly 61% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +31% and weekly +4% against 0.8%, the orchestrator's planning of flow 6 with the owner in it: logged and gone on, as the owner asked on 2026-12-16

### 2026-12-19 15:59 — decision D1: the final `0.2.0` is cut without another development version
- **Why:** since `0.2.0-dev.7` only I-38 and I-97 came. The first runs on the VM of `0.1.1`, which takes nothing but `main`, so a development version could not try it; the second is two links
- **Options:** `0.2.0-dev.8` on production first, or the final version. Picked the final: both deployments go back by themselves when the new version does not start · **Decided by:** orchestrator

### 2026-12-19 16:02 — step 16 started
- **Executor:** session · **Worker:** local_35e917e0-6890-4d41-974f-985e22807bcf · **Account:** account 2 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 1 SP, 0.7%; cold start
- **Usage before:** 5-hour 42% (resets 2026-12-19T17:20:00Z) · weekly 61% (resets 2026-12-20T21:00:00Z)
- **Stops for:** the owner's word before the merge into `main`, which restarts `0.1.1`

### 2026-12-19 16:20 — decision D1: what the worker of step 14i decided, and what it proposed
- **Note:** the report and its recommendations came in one message, so they were read before these picks
- **Kept:** two options of the connection string that the new driver refuses are taken out by the code; the menu shows "Admin area" only where the admin area opens, so a user whose only role holds no permission has no item
- **Taken:** the owner is asked for the version of MongoDB before the merge; the advisory under Prisma is I-98 · **Decided by:** orchestrator

### 2026-12-19 16:21 — decision D3: the release `0.2.0`
- **Why:** the owner's word ("Yes, release it"). The migration note was read in full against the orchestrator's own list, and one line of it corrected; main's tree is that of a143f20c, whose 20 checks were green, both rehearsals in them
- **Before the merge:** MongoDB of `0.1.1` is 8.0.40 (the owner's screen), its clone has the old address, no run worked, the next one at 19:00; its log is kept on the owner's computer
- **Choice:** #235 merged by merge commit (40e73740) at 14:21 UTC; Deploy (run 50498287735) green for both servers at 14:25 UTC; the tag `v0.2.0` at the merge commit; `main` merged back into `develop` by #424 · **Decided by:** owner
- **Seen:** the VM of `0.1.1` runs the image `0.2.0` with `0.1.1` kept as the previous one, `started` and `admin bot polling` logged, no error of the database, the schedule 07:00 and 19:00 of the admin bot; the service at 40e73740 with five healthy services, the site answers, no error in the logs
- **Not seen yet:** a scheduled run of `0.1.1` on the new driver (19:00 today, if its schedule is not paused), the "deployed" message in the alarm chat (the owner sees it), the first run of the outside check

### 2026-12-19 16:40 — step 16 ended: done
- **Report:** `0.2.0` prepared by the worker (5fc5f55f, 0a6579d2, dbcd87ad, a143f20c), released and checked on both servers. Its proposal of a time limit for `service deployment` is not taken: the job has one, of 40 minutes
- **Usage after:** 5-hour 65% (resets 2026-12-19T17:20:00Z) · weekly 64% (resets 2026-12-20T21:00:00Z) · **Used:** 5-hour +23% and weekly +3% against 0.7%, the orchestrator's work with the owner in it

### 2026-12-19 16:41 — stop: flow 2 is finished
- **Done:** every step, `0.2.0` on production, accepted in part on purpose (16.6)
- **Decided alone, to review later:** the version cut without `0.2.0-dev.8` (D1, 15:59), the outside check with `0.2.0` (D3, 06:39), I-93 in step 14g (D2, 04:26); the contract of a user's export in format 2 (D2, 04:24)
- **Left:** the first scheduled run of `0.1.1`, the first outside check, I-72 (the table of connections of Oracle), the restart that Ubuntu waits for, and the server before Oracle's trial ends on 2027-01-01
- **Next:** [flow 6](./flow-6-service-opened-to-everyone.md), step 1, when the owner asks, in a new orchestrator session: this one is at 56% of its context, over its limit of 50%
