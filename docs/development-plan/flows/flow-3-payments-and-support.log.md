[← Flow 3 — Payments and support](./flow-3-payments-and-support.md)

# Flow 3 — Payments and support — log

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

### 2026-12-19 03:04 — decision D2: shared bots are steps 4b to 4d, cut as `0.3.0-dev.3`
- **Why:** the owner asked for a bot shared with another user, to see it or to edit it, in `0.3.0`
- **Options:** inside the final `0.3.0` beside support and incidents (36 SP in one release), or a development version of its own. Picked its own, after the payments, whose plans hold how many people a bot is shared with, so that the owner tries it before the sign-up opens to everyone
- **Choice:** phase 22 (18 SP): 22.1 and 22.2, the access and the keys, before 22.3, the first invitation; 22.4 and 22.5, the pages and the rest of the service · **Decided by:** owner (the feature, its release, and the rules of the proposal), orchestrator (the steps and the cut)

### 2026-12-27 14:45 — decision D3: the development environment leaves this flow; it is `0.4.2`, in flow 4
- **By the owner, on 2026-12-27:** "move search telegram release and dev env to 0.4.x versions and flow 4", in the order Telegram `0.4.0`, the referral program `0.4.1`, the development environment `0.4.2`
- **Choice:** steps 1 and 2 (phase 19) are steps 9 and 10 of [flow 4](./flow-4-telegram-referrals-environments.md). The payments are `0.3.0-dev.1` and the shared bots `0.3.0-dev.2`; neither number was cut before. This flow comes right after flow 6 and has 75 SP
- **What follows from it, decided by the orchestrator:** payments cannot be tried on a hosted development environment any more. 17.3 tries them in the gateway's test mode on the owner's machine, with the webhooks through ngrok as record 0006 says, and the owner's one real payment on production stays the acceptance. The first hosted run of the payments is then production's · **Decided by:** owner (the order), orchestrator (the rest)

### 2026-12-27 14:56 — decision D3: the shared bots leave this flow; they are `0.2.11`, in flow 6
- **By the owner, on 2026-12-27:** "Move shared bots from release 0.4.2 to 0.2.11 flow 6." They stood in `0.3.0-dev.2` here, not in `0.4.2`
- **Choice:** steps 4b to 4d (phase 22) are steps 10h and 11b of [flow 6](./flow-6-service-opened-to-everyone.md), and step 5 needs step 4. This flow has 51 SP: the payments, then support
- **What stays for the payments:** the choice of who keeps the access to a bot when a plan shrinks is made in 17.9, with the other choices of a smaller plan · **Decided by:** owner (the release), orchestrator (the rest)
