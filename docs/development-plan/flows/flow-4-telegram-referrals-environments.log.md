[← Flow 4 — Telegram channels as sources, the referral program and the development environment](./flow-4-telegram-referrals-environments.md)

# Flow 4 — Telegram channels as sources, the referral program and the development environment — log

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

### 2026-12-12 11:00 — decision D2: the mode is seamless
- **Options:** brainstorm (the orchestrator asks the owner from `askAt` up); seamless (it decides every level and keeps a "review later" digest of its D2 to D4 decisions)
- **Own analysis:** the owner's choice; the stops of the Steps table hold whatever the mode, and so do the hard limits of the procedure `run-flow`
- **Choice:** seamless · **Decided by:** owner (2026-12-12)

### 2026-12-27 14:45 — decision D3: this flow delivers `0.4.0` (Telegram channels), `0.4.1` (the referral program) and `0.4.2` (the development environment)
- **By the owner, on 2026-12-27:** "move search telegram release and dev env to 0.4.x versions and flow 4, and make it this order: 4.0. Search Telegram. 4.1. Referral program. 4.2. Dev env."
- **Choice:** the steps of flow 7 are steps 1 to 6 here, the referral program is steps 7 and 8, and the development environment, from flow 3, is steps 9 and 10; 54 SP in all. Flow 7 is taken out, since it never started and holds nothing more; its number is not used again
- **The fixes after the acceptance (16.9),** which were to join the Telegram release, have no release now: the owner says for each whether it is fixed before `0.3.0`, and a release `0.2.11` is made when there are such fixes
- **Decided by:** owner (the releases and their order), orchestrator (the place of flow 7, the steps, the fixes)

## Decisions taken in flow 7 before 2026-12-27

Kept as they were written in the log of flow 7, "Telegram channels as sources". "This flow" is flow 7 in them, and the steps 1a and 1b are the step 10f of flow 6.

### 2026-12-19 17:00 — decision D3: Telegram channels as sources are a release of their own, `0.2.7`
- **Why:** the owner asked for a special release with three ways to read a channel
- **Options:** inside `0.2.x` before the acceptance; after it as `0.2.7`; or after `0.3.0`. Picked `0.2.7`: it comes after the pages and the legal texts that it changes, the acceptance does not grow, and no one has to wait for the payments
- **Terms:** the orchestrator advised way 1 alone, since Telegram forbids the harvesting of its data for AI. The owner wants all three planned; ways 2 and 3 are built only when record 0014 says yes
- **Asked by the owner:** way 2 cannot be done by a bot, which reads only a channel that it was added to
- **Choice:** phase 23, 21 SP; flow 3 comes after this flow · **Decided by:** owner (the release and the three ways), orchestrator (the place and the condition)

### 2026-12-19 17:10 — decision D3: only a user's own bot and account read channels, never the service's
- **Why:** the owner's correction: the first plan of way 1 had the service's own Telegram bot join the channels. They want each user to make a separate bot for it, and a new account for way 3
- **Choice:** 23.3 is rewritten, the service's bot takes part in no way, and what a user's bot or account reads serves that user alone. Ways 2 and 3 still wait for record 0014, since the terms bind the service too, and all the readers run from its servers · **Decided by:** owner (whose bot and account), orchestrator (the rest)

### 2026-12-19 17:20 — decision D3: all three ways read from a server of their own (23.8)
- **Why:** the owner asked how to keep a block of the service's address away from the main server
- **Options:** a small reader server; a worker at Cloudflare, for way 2 alone and from shared addresses; a paid proxy; changing addresses, which would get around a block and not only keep it apart. Picked the first: free, for all the ways, with keys of its own
- **Choice:** 3 SP in step 2, which stops for the confirmation of the server; the phase has 24 SP. Production's fallback of two micro VMs is given up for it · **Decided by:** owner

### 2026-12-19 17:30 — decision D2: the reader (23.8) is built so that several servers can read later
- **Why:** the owner expects to spread the reading over several servers · **Choice:** one reader is built, each source belongs to a named reader, and a test runs two; the task grows from 3 to 5 SP, step 2 to 11 SP and the phase to 26 SP · **Decided by:** owner (the need), orchestrator (the form)

### 2026-12-27 01:36 — decision D2: I-219 joins `0.2.10` (step 1a)
- **By the owner, on 2026-12-27:** "Add the issue", after they were told that the history of a bot's versions, on production since `0.2.9`, still tells an admin of a private source in the cases that the review of I-218 left
- **Choice:** one issue of 2 SP for the points 1 to 3 of that review; point 4, a public feed on the host of a private outlet, stays out until the owner decides it. A step of its own before the channels, since it needs nothing of them and step 1 waits for the owner; the cut needs it. The flow has 29 SP · **Decided by:** owner (the issue and its version), orchestrator (its scope, size and place)

### 2026-12-27 03:11 — decision D2: seven issues of the owner's look at `0.2.9` join `0.2.10` (step 1b)
- **By the owner, on 2026-12-27:** "Add fixes to 0.2.10", with ten points about the website, the cabinet and the admin area
- **Choice:** seven issues by the place that they change, 9 SP: I-220 (point 1), I-221 (2 and 3), I-222 (4 and 5), I-223 (6), I-224 (7), I-225 (9), I-226 (8 and 10, one header). A step of its own that needs nothing; the cut needs it. The flow has 38 SP
- **Chosen for the owner to correct:** a signed-in person still sees "Cabinet" in the header (I-226); the social project is the last entry of "Services" and "general info" is the section "How it works" (I-226); the user's routes of the history are closed with its pages (I-222)
- **Decided by:** owner (the ten points and their version), orchestrator (the grouping, the sizes and the three choices)

### 2026-12-27 03:24 — decision D3: the Telegram channels are `0.2.11`; the issues of steps 1a and 1b go to flow 6
- **By the owner, on 2026-12-27:** "make 0.2.10 as separate release for the issues I described and move Telegram release as 0.2.11. And 0.2.10 should be in flow 6, not flow 7"
- **Choice:** the steps 1a (I-219) and 1b (I-220 to I-226) leave this flow, before any of them started, and are step 10f of [flow 6](./flow-6-service-opened-to-everyone.md); this flow delivers `0.2.11`, with phase 23 alone, 27 SP · **Decided by:** owner

### 2026-12-30 02:18 — decision D3: the reading system leaves `0.4.0` for `0.2.15`
- **By the owner, on 2026-12-30:** one architecture for every request that reads from outside, built in `0.2.15`; "rewrite part of Search Telegram release tasks to make Search Telegram release tasks to consume already implemented system, and not building the system in the Search Telegram release"
- **Choice:** 23.8 is 3 SP and 23.4 is 2 SP (they were 5 and 3); steps 2 and 3 follow, and the flow has 51 SP. The steps need nothing new: flow 6 comes before this flow · **Decided by:** owner (the move), orchestrator (the sizes)

### 2026-12-30 06:01 — decision D2: the connected accounts can move between the fetching servers (23.9)
- **By the owner, on 2026-12-30:** "make it possible to choose each time by admin: to use option B or require users to Sign in again on the new VM", with the moving of the keys as the default, and "some optional configurable delay before starting using moved Telegram accounts on new VM"
- **Choice:** a task of its own, 23.9 (3 SP, an Opus review), in step 4, which is left out with the rest of way 3 when record 0014 says no; the flow has 54 SP. The delay is none by default and 72 hours at most · **Decided by:** owner (the choice, its default, the delay), orchestrator (the bounds, the split, the test by hand first)

### 2026-12-30 06:11 — decision D3: all three ways are built; a move of Telegram asks twice (23.1, 23.9)
- **By the owner, on 2026-12-30:** all three ways of reading channels are delivered; and "moving Telegram processing from one server to another should reask admin and show corresponding warnings"
- **Choice:** the steps 3 and 4 are no longer conditional; step 1 stops only for the guards of a connected account. The guards themselves stay (the separate address and keys, the switches, the stop at the first refusal, what a user is told). The start of the flow still waits for the owner · **Decided by:** owner (the delivery, the second question), orchestrator (the list of the warnings)

### 2026-12-30 06:22 — decision D3: the guards of a connected account are approved; a container on the main VM is allowed (23.1, 23.8, 23.9)
- **By the owner, on 2026-12-30:** "I approve the rest", to the list of the guards, and "Allow the container", to the question who may open the keys when there is no other server
- **Choice:** step 1 stops for nothing, unless a guard has to change; step 2 still stops for the server, or for the container in its place. A server with an address of its own stays the first choice for production · **Decided by:** owner (the guards, the container), orchestrator (never the main app, the warning about the shared address)

### 2026-12-30 06:23 — decision D2: the warning of reading Telegram from the address that publishes (23.8, 23.9)
- **By the owner, on 2026-12-30:** "make it to go with clear warning/note for admin that running Telegram fetching on main server can break all publishing to Telegram"
- **Choice:** one text in three places (the form, a window to confirm, a standing note), and Telegram off for the main server until it is confirmed; no change of a size or a step · **Decided by:** owner (the warning), orchestrator (the places, the text, off at first)

### 2026-12-30 06:27 — decision D2: Telegram is read from a new server (23.8)
- **By the owner, on 2026-12-30:** "record my decision for 0.4.0: a new VM by default, not the container"
- **Choice:** step 2 stops only for the plan that makes the server, no longer for the choice of the place · **Decided by:** owner
