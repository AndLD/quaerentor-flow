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

### 2026-12-27 15:29 — decision D3: the emails through Amazon SES (16.7) come into this flow, as step 5b
- **By the owner, on 2026-12-27:** "Move 16.7 to the end of flow 3, release 0.3.0"
- **Choice:** step 5b, after the support (step 5) and before the cut of `0.3.0` (step 6), which needs it: the owner opens the sign-up to everyone after that deployment, and Cognito's sender carries 50 codes a day. Step 5 names the tasks of phase 18, since the scope `0.3.0` would hold 16.7 too. This flow has 54 SP
- **What follows from it, decided by the orchestrator:** until then the emails of the payments and of the support are only logged, and their notices are in the cabinet alone; the codes of the sign-up have no text in Russian, French, German or Polish. AWS's answer takes about a day or more, so the request is sent before step 5 ends. If AWS refuses or is late, whether `0.3.0` is cut without it is the owner's word · **Decided by:** owner (the flow and the release), orchestrator (the rest)

### 2026-12-31 11:05 — decision D3: the gateway is Creem, and the payments go to production closed before they are opened
- **By the owner, on 2026-12-31:** Creem is the gateway, behind a port so that it can be replaced, tried in its test mode first, with the request for its review when the service is ready; and "Write it into the plan" to the gaps and the rules laid before them. Nothing is started by it
- **Choice:** [record 0009](../cross-cutting/decisions/0009-the-payment-gateway.md), accepted; the rules in [billing](../../product/billing.md#payments): USD only, a bigger plan at once and a smaller one at the end of the paid period, the plan kept while a failed renewal is tried again, 14 days of refund for the first payment and the yearly renewals, the promo codes entered on the service's own page, the subscription cancelled with the account
- **What follows from it, decided by the orchestrator:** 17.1 becomes the test store and the proof of what the documentation leaves open; new tasks 17.11 (the site for the review), 17.12 (the daily comparison with the gateway) and 17.13 (the review and the opening); 18.8, the address of support, comes with the payments; `0.3.0-dev.1` is deployed to production with buying closed (step 4), and 17.13 is step 4b beside the support. The flow has 63 SP
- **Kept for later:** a change in what the service reads or sells is told to the gateway before its release · **Decided by:** owner (the gateway and the rules), orchestrator (the rest)

### 2026-12-31 11:13 — decision D3: the support is built before the gateway's review, and `0.3.0` goes to production with buying closed
- **By the owner, on 2026-12-31:** a task for the deployment with buying switched off; no waiting for a lawyer, whose check is optional; a task that takes the draft notice off the legal pages; links that lead past the waiting list, for the reviewer and for testers; the daily comparison and the simulated failed renewals as planned. They asked whether the support should be built before the store is sent for review
- **Choice:** yes. The review looks at how the support is reached, and Creem expects an answer to a customer within 3 working days. So `0.3.0-dev.1` is a checkpoint again, step 4b is gone, and `0.3.0` holds the support, [I-251](../issues/archived/I-251.md) (the notice), [I-252](../issues/I-252.md) (the links), 17.11 and the new 17.14 (the deployment with buying closed); 17.13, the review and the opening, is step 7, after the cut. The flow has 71 SP
- **What follows from it, decided by the orchestrator:** buying opens in two steps, first for a tag, so that the owner's real payment and the gateway's own trial purchase come before everyone's; the waiting list is switched off after the review, or before it at the owner's word · **Decided by:** owner (the scope), orchestrator (the rest)

### 2026-12-31 11:55 — decision D3: test payments for the admins, the sign-in with Google published, and the emails right after the support
- **By the owner, on 2026-12-31:** invitation links that may never end, and that are paused or closed; a task for the consent screen of Google in production; Amazon SES right after the support, for the answers of support; buying opened and closed in the admin area; a page of plans for the admins alone, to try the payments in the test mode
- **Choice:** [I-252](../issues/I-252.md) and 17.14 say more; the switch was in 17.3 already; new tasks 17.15 (test payments, with the test store and the live one side by side on production) and 16.14 (Google); 16.7 holds the sending as the address of support. The flow has 77 SP
- **The order, decided by the orchestrator:** Google is published before the store is sent for review; the review of its brand holds up nothing, since the sign-in works without it · **Decided by:** owner (the scope), orchestrator (the rest)

### 2026-12-31 12:14 — decision D3: three releases, `0.3.0`, `0.3.1` and `0.3.2`, each on production
- **By the owner, on 2026-12-31:** every large part of the work is on production for testing; "Change the plan" to the three releases laid before them. Nothing is started by it
- **Options:** development versions let onto production one by one (the protection of the environment changed each time), or full releases. Picked the full ones, as in `0.2.x`
- **Choice:** `0.3.0` the payments, with the page of test payments and buying closed (38 SP); `0.3.1` the support and the emails (23 SP); `0.3.2` the invitation links, the sign-in with Google, the texts of payment and the notice (12 SP); then the review and the opening with no release (17.13). 17.14 comes before the cut of `0.3.0`, and the look at the review's checklist moves to 17.11. The steps 6 to 9 are numbered anew; the flow has 78 SP · **Decided by:** owner (the releases), orchestrator (the rest)

### 2026-12-31 13:06 — decision D3: two stops are left of ten, both at the end
- **By the owner, on 2026-12-31:** the development of `0.3.0` to `0.3.2` as seamless as it can be; "Change the plan" to what was laid before them. Nothing is started by it
- **Choice:** the sittings in AWS (16.7), at Google (16.14), at the gateway (17.1) and at Sentry (18.7), and the design of the support (18.1), are made before the start; the acceptance of `0.2.x` (16.9, 21.17) moves from step 12 of flow 6 to step 10 here, before the sign-up opens; the owner's tests hold up no release; an answer of the gateway against a rule of billing is decided for the buyer's safety and logged; the limits of the usage are those of flow 6 (95% and 98%)
- **Left:** the gateway's review with the owner's part of it, and the real payment with the opening of buying (17.13) · **Decided by:** owner

### 2026-12-31 14:21 — decision D3: record 0010, the support and the incidents, is accepted
- **By the owner, on 2026-12-31,** answering each question: a report is a conversation with pictures; the critical and high incidents and each new report go to the alarm chat, switched in the admin area; many users are 3 or more within an hour; the clean-up of the incidents is on, after 90 days, and can be changed or switched off; a fourth kind of report for a question; each scope of work brings its own version of the texts
- **Not planned, by the owner:** a translation of the messages and a public status page; a summary by a model is put off to the backlog
- **Follows:** 18.9 is new, 18.2 is 5 SP; phase 18 has 23 SP. Nothing is started · **Decided by:** owner (the rules), orchestrator (the design under them)

### 2026-12-31 14:25 — decision D2: the trial begins only once buying is open for the user
- **By the owner, on 2026-12-31:** "once buying opens", so that nobody spends the one trial of their account while nothing can be bought
- **Choice:** the switch of buying decides it, by the user's tag too; accounts made before the opening have the trial as well; a trial that runs is not cut short. The text of the request to AWS (16.7) was brought up to date with it · **Decided by:** owner (the rule), orchestrator (its edges)

### 2026-12-31 14:47 — decision D3: the emails go through Amazon SES, chosen kind by kind, with a count of the month
- **By the owner, on 2026-12-31:** SES stays, though it has no free amount; an admin manages which emails are sent, above all those to every user, and sees how many were sent in a month
- **Choice:** I-253 (5 SP) in `0.3.1`, in step 5b before the rest of 16.7: emails to everyone are off at first and chosen for one sending, those to one person are on, the codes and the security are always sent. The service's own emails are turned on only with it. On 2027-04-24 the owner chooses between paying and a free provider · **Decided by:** owner (the provider, the wish), orchestrator (the rest)

### 2026-12-31 17:02 — decision D1: the preparation goes on, and nothing of the flow is started
- **Done with the owner on 2026-12-31:** the domain verified at SES and the request sent, AWS asked for more and has the answers (16.7); the sign-in of production at `auth.quaerentor.com` and the domain proved to Google (16.14); the gateway's test store, with its command line signed in by the owner (17.1)
- **Choice:** the review of the brand is asked for only after 18.9 and I-251, since Google reads the privacy page: 18.9 adds to its version that the basic profile is asked of Google, beside the email, and I-251 takes the notice of a draft away without a new version. No second analytics tool: Umami is enough until there is paid advertising
- **Left:** AWS's answer, the publishing of the app at Google, the error tracker's account · **Decided by:** owner (each step), orchestrator (the order)

### 2026-12-31 17:14 — decision D0: the error tracker is prepared
- **Done at the owner's word on 2026-12-31:** they made the account and connected it to the agent (reading errors, projects and teams, sorting the issues); the organization is in the EU region, and the project `quaerentor` (Node.js) is made. Nothing sends to it: the code is 18.7
- **For 18.7:** only errors are sent, as record 0010 says, not the traces and logs that Sentry offers beside them; Sentry's own AI is not used without the owner's word, since it may cost
- **Left of the preparation:** AWS's answer (16.7) and the publishing of the app at Google (16.14) · **Decided by:** owner (the account), orchestrator (the rest)

### 2026-12-31 18:07 — decision D1: the address of support is the contact of the legal pages too, from 0.3.1
- **By the owner, on 2026-12-31:** the address known outside is the one of support; their own mailbox leaves the legal pages. It goes into 18.8, as a setting changed with the cut of `0.3.1`
- **Checked by the owner:** an email from outside reaches the mailbox of support; the key of the gateway's test store is in their local file
- **Left of the preparation:** AWS's answer (16.7) alone · **Decided by:** owner

### 2027-01-01 02:23 — decision D3: `0.3.0` is approved, to start after `0.2.17`
- **By the owner, on 2027-01-01:** "you can automatically close acceptance tasks of flow 6 after 0.2.17 finished, and then start flow 3 by waves (you will need to generate waves for flow 3 then): start and cut of 0.3.0 without asking me." It extends their word for `0.2.17`, so it has the same terms: complete as planned, with the merge into `main` and the deployment of `0.3.0`, whose buying stays closed. It covers neither `0.3.1` nor `0.3.2`
- **The acceptance** (step 10: 16.9, 21.17) is closed by this word once `0.2.17` is on production, without the walk through its list · **Decided by:** owner

### 2027-01-01 02:23 — decision D2: the wave map of the flow
- **Choice:** seven rows up to the cut, by the prerequisites of the tasks: 17.1 · 17.2 · 17.3, 17.10 · 17.4, 17.5, 17.6, 17.7, 17.12 · 17.8, 17.9, 17.15 · 17.14 · the cut. The rest keeps its steps as rows, and is widened when it is approved
- **Heavy runs by turns:** the units of a row are written at once, and tested as a whole, pushed and merged one after another, since the owner's machine does not hold more ([the handoff](./flow-3-payments-and-support.handoff.md)) · **Decided by:** orchestrator

### 2027-01-01 02:25 — decision D0: the sessions of `0.3.0` are opened and held
- **Why now:** the app lets the orchestrator open sessions on a turn that the owner's message began. Each answered "Ready", or will, and waits for a message that begins with "Go:"; none begins before `0.2.17` is on production
- **Held:** 17.1 `local_1ddb77dc-530d-4a31-aa18-f3f230d959bf`, 17.2 `local_c1bd9475-4902-4f98-a20f-aa378d9f9a0a`, 17.3 `local_96293605-7335-4a1c-9275-99275907befe`, 17.10 `local_1a06a328-8df5-413d-8b3d-9ceed63e2b53`, 17.4 `local_b37218ac-cb60-46e9-9b36-0a067e282b8b`, 17.5 `local_ed899573-5302-4356-82e9-e8c52f6350e0`, 17.6 `local_4c0d962a-d9bf-41e3-b595-15dc9e9c0745`, 17.7 `local_94712191-a4f8-42c4-abef-880716df45e2`, 17.12 `local_19a16eca-ed0e-464f-808a-c8b4abd2e119`, 17.8 `local_cdf348e9-9570-4c48-b24c-2b2b054985ca`, 17.9 `local_cd39224a-1c58-47b7-b0d1-b2a0d4ef8845`, 17.15 `local_759238b8-0997-4c6d-8b14-6d26d90df72b`, 17.14 `local_ec2947ca-537c-47df-b33a-cd8cdb61b399`, the cut `local_880cb49a-aa8e-4b07-af9d-f9b8fae57ee5`
- **Models:** Opus 5.5 for 17.1, 17.3 and 17.15, Sonnet 5.5 at high effort for the others · **Decided by:** orchestrator

### 2027-01-01 09:38 — decision D0: flow 3 begins
- **Why now:** `0.2.17` is on production since 09:31, and 16.9 and 21.17 are closed by the owner's word, so step 10 is done. The switch of the waiting list stays the owner's
- **Usage at the start:** 5-hour 4% (resets 14:10), weekly 21% (resets 2027-01-05 09:00) · **Decided by:** owner (the start), orchestrator (the moment)

### 2027-01-01 09:38 — step 3 started
- **Unit:** 17.1
- **Executor:** session · **Worker:** `local_1ddb77dc-530d-4a31-aa18-f3f230d959bf` (f3-r1-17-1) · **Account:** the orchestrator's · **Model:** Opus 5.5 · **Permissions:** auto · its own worktree · **Estimate:** 3 SP
- It has its turn for heavy runs from the start, since it is alone in its row

### 2027-01-01 09:44 — decision D1: 17.1 waits for five test payments of the owner, and 17.2 starts beside it
- **Why it waits:** a checkout of the gateway's test store takes a card on the gateway's own page, and no agent types a card number there, not even a published test card. The owner is asked; each page says that it is a test and takes no payment
- **Proved without them,** by the worker's word: the store, the catalog applied twice with no change the second time, the lowest price, the languages of the checkout and of the customer's page, the field for a discount. **Left for them:** the plan changes, the renewals, a failed renewal and its tries, the cancellation
- **Choice:** 17.2 (the plans and the prices) needs only what is proved, so it starts now from `develop`, takes the branch of 17.1 in, and is merged after it. 17.3 waits for the payments · **Decided by:** orchestrator

### 2027-01-01 09:44 — step 3 started
- **Unit:** 17.2
- **Executor:** session · **Worker:** `local_c1bd9475-4902-4f98-a20f-aa378d9f9a0a` (f3-r2-17-2) · **Account:** the orchestrator's · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · its own worktree · **Estimate:** 5 SP

### 2027-01-01 11:04 — step 3 ended: partial
- **Unit:** 17.2
- **Result:** merged by #939 as 53673c0d; the 21 checks green, the tree on `develop` the same as the branch's. The plans and their prices are configuration, with a page of the admin area and the public list
- **Not verified:** a price made at the gateway (the adapter of 17.3), and the French, German and Polish texts by a native reader
- **Left by the worker, with no issue yet:** the name of a plan an admin types shows only in the admin area and the billing pages; the notice of 30 days before a change of price is the admin's to send

### 2027-01-01 11:04 — decision D1: 17.2 is merged before 17.1, and 17.3 starts on what is proved
- **Changes** the choice of 09:44. 17.2 took no file of 17.1's branch, and what is left to prove there touches no price, so it waits for nothing
- **17.3** needs 17.2 by its file. It builds the port, the tables, the webhooks, the switch of buying, the countries and the checkout now; what rests on the owner's test payments stays behind the adapter, is listed in its log, and it is not merged before 17.1's answers · **Decided by:** orchestrator

### 2027-01-01 11:05 — step 3 started
- **Unit:** 17.10
- **Executor:** session · **Worker:** `local_1a06a328-8df5-413d-8b3d-9ceed63e2b53` (f3-r3-17-10) · **Account:** the orchestrator's · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · its own worktree · **Estimate:** 2 SP

### 2027-01-01 11:06 — step 3 started
- **Unit:** 17.3
- **Executor:** session · **Worker:** `local_96293605-7335-4a1c-9275-99275907befe` (f3-r3-17-3) · **Account:** the orchestrator's · **Model:** Opus 5.5 · **Permissions:** auto · its own worktree · **Estimate:** 5 SP

### 2027-01-01 11:22 — decision D0: the first scheduled run on `0.2.17` is good
- **Seen on production:** the run of 11:12 published at 11:14; five services healthy for two hours; no error line of the runner; both legal texts of 2027-01-01 accepted once
- **Not seen yet:** a site watch on `0.2.17`, whose step reads the copy of the alarm switches. GitHub starts the watch every four to eight hours, though its schedule says every five minutes; the last was at 05:06, before the release · **Decided by:** orchestrator

### 2027-01-01 11:25 — decision D1: I-250 is done, and the contact form waits for its words in the privacy policy
- **I-250:** its last part merged by #940 as bad0e724, the 21 checks green, the trees the same
- **17.10 built:** its form takes a name, an email and a message, and the privacy policy does not name it. The card is hidden by default and its form then answers 404, so `0.3.0` may carry it. The text goes to [17.11](../phases/phase-17-payments/17.11.md), which writes a new version of the policy anyway; no admin shows the card before that version is on production · **Decided by:** orchestrator

### 2027-01-01 12:20 — decision D1: nothing of `0.3.0` waits for the test payments
- **By the owner:** "why do you wait for me to test payments? Can you test them on your own. I want to test just in production, when 0.3.0 release deployed"
- **Why not by an agent:** a card number on a page of the gateway is not typed by an agent, a published test card neither
- **Choice:** 17.1 closes with what is proved; 17.3 is merged when it is ready, by the gateway's documentation and, in doubt, by what is safest for the buyer. The open answers are proved by the owner's payments on the page of test payments ([17.15](../phases/phase-17-payments/17.15.md)) after the deployment, and are a condition of the opening of buying ([17.13](../phases/phase-17-payments/17.13.md))
- **The risk:** an answer that differs from the documentation is found after `0.3.0` and mended in a later release. No buyer meets it, since buying is closed
- **Replaces** the waiting in the choices of 09:44 and 11:04 · **Decided by:** owner (the tests on production), orchestrator (the order)

### 2027-01-01 12:57 — decision D0: the site watch on GitHub reads the alarm switches
- **Seen:** its first run on `0.2.17` (12:56, green) found the site answering and has the step "The copy of the switches is -", as [the migration note](../../migrations/0.2.17.md) asks. Nothing is left of the look at `0.2.17` · **Decided by:** orchestrator

### 2027-01-01 13:00 — step 3 ended: partial
- **Unit:** 17.1
- **Result:** merged by #938 as be29e8a5; the 21 checks green, the trees the same. The gateway's store is a file that makes itself again with no change; the lowest price, the languages and the field for a discount are proved
- **Not verified:** everything that needs a subscription, moved to 17.15 and 17.13 by the owner's word. Neither the gateway's command line nor its API makes one without a card
- **For the next units:** 17.5 binds each code made at the gateway to its product and limits its uses; 17.15 uses the daily products of `creem.test-only.catalog.json` to see a renewal within a day

### 2027-01-01 13:21 — step 3 ended: partial
- **Unit:** 17.10
- **Result:** merged by #943 as 30ef49fe; the 21 checks green, the trees the same. The card "Contact sales" is hidden, and stays so until the privacy policy names its form (17.11)
- **Not verified:** the French, German, Polish and Russian texts by a native reader
- **For the next units:** it lets an admin write any plan of the catalog on a user, while 17.3 makes the plan follow the subscriptions; 17.6 makes one rule of the two
- **Left by the worker, with no issue yet:** no notice tells an admin of a new request; the page Plans is the only place

### 2027-01-01 13:50 — step 3 ended: partial
- **Unit:** 17.3
- **Result:** merged by #942 as 5d53682c; the 21 checks green, the trees the same. The port with two adapters, the webhook, the states of a subscription, the switch of buying and the checkout
- **Not verified:** every answer of the gateway that needs a payment (its log lists the places; 17.15, 17.13). The payloads of the tests are from the gateway's documentation and say so

### 2027-01-01 13:53 — step 3 started
- **Unit:** 17.6
- **Executor:** session · **Worker:** `local_4c0d962a-d9bf-41e3-b595-15dc9e9c0745` (f3-r4-17-6) · **Account:** the orchestrator's · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · its own worktree · **Estimate:** 2 SP
- **It begins before its row,** since it makes the one rule of a user's plan (a subscription, a plan given by an admin, then the trial of 17.4), which 17.4 takes from it. The others of the row begin at 14:11, when the 5-hour limit of the usage (88%) is new

### 2027-01-01 14:12 — step 3 started
- **Unit:** 17.4
- **Executor:** session · **Worker:** `local_b37218ac-cb60-46e9-9b36-0a067e282b8b` (f3-r4-17-4) · **Account:** the orchestrator's · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · its own worktree · **Estimate:** 2 SP

### 2027-01-01 14:12 — step 3 started
- **Unit:** 17.5
- **Executor:** session · **Worker:** `local_ed899573-5302-4356-82e9-e8c52f6350e0` (f3-r4-17-5) · **Account:** the orchestrator's · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · its own worktree · **Estimate:** 3 SP

### 2027-01-01 14:12 — step 3 started
- **Unit:** 17.7
- **Executor:** session · **Worker:** `local_94712191-a4f8-42c4-abef-880716df45e2` (f3-r4-17-7) · **Account:** the orchestrator's · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · its own worktree · **Estimate:** 3 SP

### 2027-01-01 14:12 — step 3 started
- **Unit:** 17.12
- **Executor:** session · **Worker:** `local_19a16eca-ed0e-464f-808a-c8b4abd2e119` (f3-r4-17-12) · **Account:** the orchestrator's · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · its own worktree · **Estimate:** 2 SP

### 2027-01-01 14:35 — decision D0: the turns of row 4
- **Built and waiting or in their tests:** 17.6 (the first turn), 17.12 (the second, with the lost refund added, which its task names), 17.4 (third: it holds the branch of 17.6, so it goes after its merge). 17.5 and 17.7 are still written
- **Usage:** 5-hour 34% after 23 minutes of five workers, weekly 37% · **Decided by:** orchestrator

### 2027-01-01 14:48 — decision D1: a code of free months costs $1.00 a month until a payment proves $0
- **The question:** the specification says "100% off for some months". The gateway takes no product below $1.00, and whether it takes a discounted payment below that, or at $0, is not proved
- **Choice:** 17.5 cuts every payment at $1.00 and tells the buyer that price before they pay; the admin's page says so where a code is made. The test payments (17.15) settle it, and the limit is one constant
- **All five tasks of row 4 are built.** In the full tests: 17.6, 17.7, 17.12. Then 17.5, and 17.4 after the merge of 17.6 · **Decided by:** orchestrator

### 2027-01-01 15:11 — step 3 ended: partial
- **Unit:** 17.6
- **Result:** merged by #944 as 136b8fc1; the 21 checks green, the trees the same. One rule makes the plan of a user (the biggest of what they hold, else Free); an admin gives a free subscription with an end or none, and takes it back. It replaces the direct write of 17.10
- **Not verified:** the French, German, Polish and Russian texts by a native reader
- **Known:** a gift that ends by itself is on the user's card, and not in the audit log

### 2027-01-01 15:13 — decision D0: the empty claim of 17.7 was merged, its code comes by a new pull request
- **What happened:** #948 was marked ready with auto-merge at 14:44, before its code was pushed. Its claim commit changes no file, so the tests were skipped, and a skipped check counts as passed; the host merged it at 15:11 as 4ac32285. `develop` is unchanged by it
- **Choice:** the code goes through the whole hook and a new pull request from the same branch. The other workers keep theirs a draft until the code is pushed, and turn on auto-merge only when its tests have begun · **Decided by:** orchestrator

### 2027-01-01 15:16 — step 3 started
- **Unit:** 17.8
- **Executor:** session · **Worker:** `local_cdf348e9-9570-4c48-b24c-2b2b054985ca` (f3-r5-17-8) · **Account:** the orchestrator's · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · its own worktree, stacked on the branch of 17.7 · **Estimate:** 3 SP

### 2027-01-01 15:16 — step 3 started
- **Unit:** 17.9
- **Executor:** session · **Worker:** `local_cd39224a-1c58-47b7-b0d1-b2a0d4ef8845` (f3-r5-17-9) · **Account:** the orchestrator's · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · its own worktree, stacked on the branch of 17.4 · **Estimate:** 3 SP
- **Before their row,** since what they need is built and only waits for its tests and its merge. 17.15 waits for 17.5 and 17.7. Usage at the start: 5-hour 52% (resets 19:10), weekly 40%

### 2027-01-01 15:22 — decision D1: what the admins see of the payments in `0.3.0`
- **The question:** 17.8 said only "the subscriptions and payments seen by admins"
- **Choice:** the page of 17.8 has a list of the subscriptions with filters (the state, the next payment), a list of the payments (the amount, the date, the result), and three totals of the live mode: the paying users, the expected income of a month, the failed payments still open. Invoices and refunds stay at the gateway
- **The estimate** of 17.8 may grow past its 3 SP; its worker writes the scope into the task · **Decided by:** owner

### 2027-01-01 16:05 — decision D0: two whole test runs at once, and the orchestrator gives each turn
- **What happened:** the workers looked for themselves whether there was room, and four pushes ran at 15:52 (34% of the memory free, 7 GB of swap, a load of 58). 17.4's was paused before its tests and went on at 16:02. The pushes of 17.5, 17.7 and 17.12 all failed by timeouts of the database tests, among them `bot-invitations.test.ts` and "Unable to start a transaction in the given time": the error of [I-255](../issues/I-255.md), so its cause is the load of the machine, or the tests' small margin for it
- **Choice:** two at most. First 17.4 and 17.7, then 17.12, then 17.5; the others end their turns and wait for the word. 17.8 and 17.9 finish writing and then wait too, since the 5-hour usage is at 79% (new at 19:10) · **Decided by:** orchestrator

### 2027-01-01 16:30 — decision D0: the 5-hour usage is at 95%, and four workers stand until 19:10
- **Stopped by the orchestrator:** 17.5 and 17.12 (built, before their turn), 17.8 (built without the lists and totals of 15:22, which it had not read yet), 17.9 (written, 4 files not committed). Their commits and files are in their worktrees
- **Going on:** the pushes of 17.4 and 17.7, whose workers only wait for them
- **After 19:10:** 17.12 and 17.5 push by turns; 17.8 adds the lists and totals; 17.9 ends its review; 17.15 starts once 17.5 and 17.7 are merged · **Decided by:** orchestrator, by the owner's stop of 95%

### 2027-01-01 16:35 — decision D0: the stopped workers may push after 19:10
- **By the owner:** "Yes, go on and push", to the question whether 17.5, 17.8, 17.9 and 17.12 may go on and push their branches after 19:10 · **Decided by:** owner

### 2027-01-01 19:12 — decision D0: the work goes on, and where it stood
- **Without their workers,** the pushes of 17.7 (f99e03c9) and 17.4 (0116be1d) passed the whole hook; 17.5's did not arrive. 17.4 and 17.7 had been stopped too, at 16:40 with the usage at 97%
- **Now:** 17.7 opens its new pull request and 17.4 makes #946 ready; 17.12 and 17.5 have the two places for whole test runs; 17.8 adds the lists and totals of 15:22; 17.9 ends its writing and has its review. Usage: 5-hour 0%, weekly 46% · **Decided by:** orchestrator

### 2027-01-01 19:22 — decision D1: a trial says beforehand what its end brings, and 17.4 may be merged
- **By the owner:** "Yes, merge it", for #946, which auto mode had kept from its worker after the stop for the usage
- **17.9 is built and reviewed:** the release itself pauses nobody; a plan that shrinks keeps the oldest bot with its first topics until the user chooses. An account on the Free plan that is over its limits today is held to them when its trial ends, so the card of the trial says it before the start. It goes into 17.9
- **Decided by:** owner (the merge), orchestrator (the card)

### 2027-01-01 19:33 — step 3 ended: partial
- **Unit:** 17.4
- **Result:** merged by #946 as 5196b280; the 21 checks green, the trees the same. A week of Pro with no card, once for each account, only where buying is open; an admin sets its length
- **The merge** was made by the orchestrator, by the owner's "Yes, merge it" to them: auto mode takes no relayed word from a worker that had been stopped
- **Not verified:** the French, German, Polish and Russian texts by a native reader

### 2027-01-01 19:38 — step 3 started
- **Unit:** 17.15
- **Executor:** session · **Worker:** `local_759238b8-0997-4c6d-8b14-6d26d90df72b` (f3-r5-17-15) · **Account:** the orchestrator's · **Model:** Opus 5.5 · **Permissions:** auto · its own worktree · **Estimate:** 3 SP
- It begins with what `develop` has (the two modes, the settings, the permission, the page), and takes the promo codes and the billing of the cabinet in when 17.5 and 17.7 are merged
- **17.8 is built** with the lists and totals of 15:22 and waits to be the last of its row: the discount and the button of the comparison need 17.5 and 17.12. Usage: 5-hour 33%, weekly 50%

### 2027-01-01 20:05 — step 3 ended: partial
- **Unit:** 17.12
- **Result:** merged by #947 as 8ffbb7d3; the 21 checks green. Once a day the subscriptions are compared with the gateway's and repaired by the webhook's own handler, a lost refund and a lost dispute too
- **Not verified:** the gateway's real list of subscriptions and the states of its transactions; the French, German and Polish texts by a native reader
- **For the next units:** 17.15 records both shapes from a real payment; the button for one user goes to the page of 17.8

### 2027-01-01 20:12 — decision D0: after a pause for the usage the pushes and merges of `0.3.0` go on without a question
- **By the owner:** "Yes, finish them", to the question "If I pause workers at 95%, may I finish their pushes and merges for 0.3.0 after the reset without asking again?"
- **How:** a worker that auto mode still refuses ends its turn, and the orchestrator, to whom the word was given, makes that push or merge itself. The checks stay as they are: the whole hook, the 21 checks green, no administrator's bypass · **Decided by:** owner

### 2027-01-01 20:44 — decision D0: where the rows stand before the limit of the usage
- **Usage:** 5-hour 88% (new at 00:10), weekly 57%. 17.15 was paused at 20:33 (#953, files not committed in its worktree); the rest is paused at 95%
- **In their checks or pushes, with auto-merge on:** 17.7 (#952, 18 checks green and 2 running), 17.5 (#949, mended, its push runs). 17.9 (#951, a draft) pushes its code for the first time
- **17.8** (#950) is built and not pushed: last of its row, after 17.5, 17.7 and 17.9; then the discount and the button of the comparison
- **After 00:10,** by the owner's word of 20:12 with no new question: 17.15 goes on, 17.8 gets its turn, then 17.14 and the cut of `0.3.0` · **Decided by:** orchestrator

### 2027-01-01 20:51 — step 3 ended: partial
- **Unit:** 17.7, the cabinet's page of the plan and the payments
- **PRs:** #952 (33868ea4), merged at 20:47 with 21 checks green, its tree equal to its branch's; #948 was its empty claim, merged by mistake
- **Decisions of the worker (D1):** the page is at `/app/settings/billing`; the amount charged now is said as a bound ("never more than the price of the new plan"), since the exact share is the gateway's and not proved
- **For the others:** the backend of the end-to-end tests now runs a stand-in of the gateway's API, so the specs of 17.5, 17.8, 17.9 and 17.15 meet it after `harness branch update`
- **For 17.15:** record what a bigger plan really charges, what the customer's page offers, and how a cancellation made there is read back
- **Not verified:** a real payment, and the French, German and Polish words by a person
- **Next:** 17.5 and 17.9, then 17.8

### 2027-01-01 21:40 — step 3 ended: partial
- **Unit:** 17.9, the choice of what stays when a plan gets smaller
- **PRs:** #951 (df2a506d), merged at 21:38 with 21 checks green, its tree equal to its branch's
- **Paused at 95% of the 5-hour limit, at 21:40:** 17.5 (#949), whose branch meets a conflict with 17.9; its failed browser test (the promo codes met the stand-in of the gateway that 17.7 brought) is mended in 3358b934, committed and not pushed. 17.15 (#953) waits since 20:33, 17.8 (#950) waits for 17.5
- **After 00:10:** 17.5 takes `develop` in and pushes, and 17.15 goes on; 17.8 follows 17.5; then 17.14 and the cut
- **From the report of 17.9, for the cut and its migration note:** the migration `20270118120000_plan_choices` makes two empty tables and one column that is false by default and writes no row, so the first start after the deployment pauses nothing; an account already over the limits of Free stays as it is until it shrinks from a paid plan
- **Left open by 17.9, named in its log:** a shrink is judged by the rank of the plan and not by its limits (an admin who lowers a limit pauses nothing), and a plan that grows back before the job comes leaves an unapplied row
- **Not verified:** the end of a trial in a browser test (a spec cannot move the clock), and the French, German, Polish and Russian words by a person

### 2027-01-02 00:13 — decision D0: the work goes on in the new window
- **Usage:** 5-hour 0%, weekly 59%. Gone on, by the owner's word of 2027-01-01 20:12: 17.5 (takes 17.9 in and pushes), 17.15 (its last files, no push before its turn) and 17.8 (takes `develop` in and adds the comparison of one user; the discount after 17.5) · **Decided by:** orchestrator

### 2027-01-02 00:54 — step 3 ended: partial
- **Unit:** 17.5, the promo codes
- **PRs:** #949 (43f00a6a), merged at 00:51 with 21 checks green, its tree equal to its branch's
- **Decisions of the worker (D1):** a payment below $1.00 is cut at $1.00 and not refused; no plan change while a promo discount lasts; two paid checkouts of one user with one code count two uses; the limit on guessing is in the memory of the API alone
- **Not verified:** a payment with a code at the gateway's test store; the shapes of its discount calls are from its documentation. The questions are in the log of 17.3 and go to the owner's test payments
- **Next:** 17.15 (built and reviewed) pushes first, 17.8 fills the place of the discount and pushes after it; then 17.14 and the cut

### 2027-01-02 00:58 — step 3 started
- **Unit:** 17.14, before its need 17.15 is merged: stacked on the local branch of 17.15, which is built and reviewed · production gets the settings of the test mode alone at the cut, and the live ones stay unset

### 2027-01-02 01:18 — decision D0: the release does not wait for the test store's webhook
- **17.14** is built on the local branch of 17.15 and committed (#954, a draft with an empty claim); it pushes after #953, beside 17.8. The edge needed no change, and nothing is done by hand on the server
- **What only the owner can do:** make the webhook endpoint of the gateway's test store and put its secret into their own file (section 6 of `docs/operations/payments.md` on that branch), since the command prints the secret
- **If it is not done by the cut,** `0.3.0` is deployed with no store set: the prices are shown, buying is closed, and the page of test payments says that there is no store. The two names are sent later and the workflow Deploy is run once more for the same version · **Decided by:** orchestrator

### 2027-01-02 02:27 — step 3 ended: partial
- **Unit:** 17.15, the page of test payments in the gateway's test store
- **PRs:** #953 (82b619e2), merged at 02:24 with 21 checks green, its tree equal to its branch's
- **Decisions of the worker (D1):** the uses of a promo code count in the live mode only, so a test payment takes no use; opening the test store's customer page is audited
- **For the cut:** the migration `20270119120000_test_payments` is the newest that the API requires: it adds `users.plan_without_tests` and puts `billing.test` in the super-admin role. The API refuses to start when one value of a store's pair is set without the other
- **Not verified:** a payment in the gateway's test store, which is the owner's on production after the release; the prefix of a live key
- **Next:** 17.8 and 17.14 take `develop` in and push, two at once at most; then the cut

### 2027-01-02 02:50 — decision D3: `0.3.1` is approved, to start after `0.3.0`
- **By the owner, on 2027-01-02:** "after 0.3.0 finished, you started and cut off 0.3.1 without asking me as well. Check all open questions related to 0.3.1 are resolved." It extends their word for `0.3.0`, so it has the same terms: complete as planned, with the merge into `main` and the deployment. It does not cover `0.3.2`
- **The open questions, read again:** none of the product is open: record 0010 is accepted, the rules of the support and of the emails are written (18.2 to 18.9, I-253), the address of support receives emails, and it becomes the contact of the legal pages at the cut, as decided on 2026-12-31
- **What is left is two connections:** Sentry's connector is not connected in this session, and 18.7 reads the address of the project from it; AWS's connector has lost its sign-in, so the answer of AWS on the emails could not be read
- **If AWS has not granted it by then,** the cut does not wait (the rule of 16.7): I-253 goes out, and the codes stay with Cognito's sender. Its steps after a grant need the owner's sign-in to AWS · **Decided by:** owner (the approval), orchestrator (the reading)

### 2027-01-02 02:50 — decision D2: the rows of `0.3.1`
- **Choice:** 18.1, 18.7, 18.8, I-253 · 18.2, 18.3 · 18.4, 18.5, 18.9 · 18.6, 16.7 · the cut, by what the tasks need and not by the steps: step 5b needs step 4 now, since I-253 needs nothing of the support. The first row starts once `0.3.0` is on production · **Decided by:** orchestrator

### 2027-01-02 02:53 — decision D0: AWS has granted the emails, and both connections of `0.3.1` work
- **The owner** connected Sentry and AWS again on 2027-01-02. Both were only read, and nothing was changed
- **AWS:** the production access of SES in `eu-central-1` is granted (50,000 emails a day, 14 a second, nothing sent yet); the domain, its DKIM and its MAIL FROM are verified. So 16.7 is complete in `0.3.1`, and the provider that was kept for a refusal is not needed
- **Sentry:** the organization is in the EU region, its one project `quaerentor` is there, and the connector gives its address for the errors, which 18.7 needs. The address goes into the settings of the deployment and into no file of the repository
- **Left for 16.7:** steps 7 to 11 of the [list](../../operations/identity.md#12-the-emails-through-amazon-ses-the-owners-sitting-task-167). They go by Terraform on the owner's machine, which needs their sign-in to AWS there, and their word on the plans. The pool stays with Cognito's sender until then · **Decided by:** orchestrator

### 2027-01-02 02:55 — decision D3: the two plans of AWS for the emails may be applied without a question
- **By the owner, on 2027-01-02:** "Yes, apply both", to the question "May I apply these two AWS changes on production myself during 0.3.1, the delivery reports connection and the new sender of the sign-up codes, once you've signed in?"
- **What it covers:** step 9 (1 to add, the subscription) and step 11 (1 to change, the pool's sender) of the [list](../../operations/identity.md#12-the-emails-through-amazon-ses-the-owners-sitting-task-167), each only when its plan says exactly that, with 0 to destroy and nothing replaced. Any other plan is shown to the owner first
- **What it needs:** the owner's `aws login` on their machine, asked for near the end of `0.3.1`. Without it the cut does not wait · **Decided by:** owner

### 2027-01-02 03:02 — step 3 ended: partial
- **Unit:** 17.14, the payments on production with buying closed
- **PRs:** #954 (5ba16b22), merged at 03:00 with 21 checks green, its tree equal to its branch's
- **For the cut:** the steps and the look after the deployment are in the log of 17.14; its part of the payments guide is section 7 now, since 17.15 has taken 6. By a reading of the migrations and of the code of `v0.2.17`, that version runs on the new database with nothing undone; a bot paused with the reason `plan` is resumed by hand
- **The deploy test that did not pass** is skipped on macOS, which has no `flock`, and runs in the CI
- **Not verified:** anything on production; the French, German and Polish words by a person
- **Next:** 17.8 pushes, the last unit before the cut

### 2027-01-02 03:03 — decision D1: the codes of the accounts go through Amazon SES, before the rest of `0.3.1`
- **By the owner's word of the same night** ("Yes, apply both") and their sign-in to AWS: step 11 of the sitting needs no release, so it did not wait for `0.3.0`. What was done and checked is in the [log of 16.7](../phases/phase-16-service-hosting/16.7.log.md)
- **The plan was held to what was approved:** the whole one showed 3 changes in place, two of them values that AWS fills in by itself; it was made again for the pool alone, and showed 1 to change, 0 to add and 0 to destroy
- **Left of 16.7:** the values to production with `0.3.1` and not before (the service's own emails wait for I-253), then the subscription (step 9), which needs a sign-in to AWS again if this one has ended · **Decided by:** owner (the plan), orchestrator (the time)

### 2027-01-02 03:14 — decision D3: three more changes in AWS are approved, and the first is made
- **By the owner, on 2027-01-02:** "Yes, make all three", to "May I make these three changes in AWS: create the reset key now, and during 0.3.1 add the sign-up codes to the email reporting and create the key for support@quaerentor.com?" Each is applied only when it does exactly what it was described as; anything else is shown to them first
- **Made:** the key that resets a person's multi-factor sign-in ([identity, section 11](../../operations/identity.md)): the user `quaerentor-production-mfa-reset` with that one right on the pool of production, by hand as the guide says. Its two values are in `deploy/service/.env.mfa-reset` on the owner's machine and are secrets of the environment `production`; the API has them from the deployment of `0.3.0`
- **Checked:** with the key, a reset for a user that does not exist is answered "not found", so the right is there; the list of the users is refused. **Not checked:** a real reset from the admin area, which needs a test account after the deployment
- **For I-253:** the pool takes the configuration set, by a plan of 1 to change
- **For 16.7:** the user that sends as the address of support alone, as code, with its steps in the guide; the owner enters its key in the mailbox · **Decided by:** owner

### 2027-01-02 03:30 — decision D0: the test store of the gateway is ready for the cut
- **By the owner:** the webhook endpoint of the test store is made, with its twelve events at `/api/billing/webhook/test`, and `CREEM_TEST_API_KEY` and `CREEM_TEST_WEBHOOK_SECRET` are sent to the environment `production` by their own command. No agent saw a value
- **Checked:** the two names are there, and no `CREEM_LIVE_*`, so buying stays closed. `0.3.0` is deployed with the test store set; the second deployment of the decision of 01:18 is not needed
- **Until the deployment** the endpoint has no route on production, and nothing pays in the test store before it · **Decided by:** owner (the step), orchestrator (the check)

### 2027-01-02 04:05 — step 3 ended: done
- **Unit:** 17.8, what a user is told of a paid plan, and the admins' page of the subscriptions, the payments and the totals
- **PRs:** #950 (b63f9b65), merged at 04:01 with 21 checks green, its tree equal to its branch's. All 13 units of the step are merged
- **Not verified:** real payloads of the gateway; the French, German, Polish and Russian words by a person

### 2027-01-02 04:05 — step 4 started
- **Unit:** the cut of `0.3.0`, by its own session in the worktree `cut-0-3-0-716292`, from `develop` at b63f9b65
- **Gate:** 5-hour 78% (new at 05:10), weekly 69% · the merge into `main` and the deployment are the orchestrator's, by the owner's word

### 2027-01-02 04:48 — step 4 ended: done
- **`0.3.0` is on production.** Cut: #955 into `main` by a merge commit, 4fb847d1, at 04:39, with no run at work and its 21 checks green; Deploy 53237017664 green at 04:44, the job of the VM skipped. The tag `v0.3.0` is pushed, and `main` is back in `develop` by #956, a merge commit, at 05:16
- **The note** was read whole against the orchestrator's own list, written before it; nothing to correct
- **Before:** three users, all on Free, each with more bots than Free allows; 7 of 16 bots active; no published legal version; the last migration that of `0.2.17`
- **Looked at on production:** the prices on the plans page in the six languages; the checkout says that payments come later and offers no payment; no page is wider than a phone at 360 px (Russian); `buying` says `open: false`; an unsigned webhook gets 503 at the live address and 401 at the test one, with no row in `billing_events`; nine migrations; four plans, three shown, four prices, and every new table empty; the super-admin role holds the four permissions; no bot paused, 7 active as before; the two jobs of the billing are there and the first `settle` ended; no warning or error in the API's log; the way back leads to `0.2.17`
- **Settings seen as set or not, no value:** the test store's two and the two of the reset are set, the live ones and `EMAIL_FROM` are not
- **Not looked at:** the admin pages and "Plan and payments", which need the owner's sign-in; the bots' runs, the next at 11:12 · **Decided by:** owner (the release), orchestrator (the rest)

### 2027-01-02 05:14 — decision D0: wave 8 started: 18.1, 18.7, 18.8, I-253
- **Units:** 18.1, 18.7, 18.8, I-253 · **Gate:** 5-hour 0% (new at 10:10), weekly 70%; all four fit
- **The app refused the start of a session** on a turn that a timer began, so the cli executor runs the row, as the procedure says and the owner agreed on 2026-12-19; each worker has its own worktree from `develop` at b63f9b65 and ends its turn before the whole tests

### 2027-01-02 05:14 — step 5 started
- **Unit:** 18.1
- **Executor:** cli, the fallback of session: the app refused the start on this turn · **Worker:** `f3-18.1` · **Account:** account 1 · **Model:** Opus 5.5 at high effort · **Permissions:** auto

### 2027-01-02 05:14 — step 5 started
- **Unit:** 18.7
- **Executor:** cli, the fallback of session: the app refused the start on this turn · **Worker:** `f3-18.7` · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto

### 2027-01-02 05:14 — step 5 started
- **Unit:** 18.8
- **Executor:** cli, the fallback of session: the app refused the start on this turn · **Worker:** `f3-18.8` · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto

### 2027-01-02 05:14 — step 5b started
- **Unit:** I-253
- **Executor:** cli, the fallback of session: the app refused the start on this turn · **Worker:** `f3-I-253` · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto

### 2027-01-02 05:14 — decision D1: the tests' workers get a limit of memory
- **Found** by the checks of #956, which brings `main` back after `0.3.0`: one of the three workers of `packages/modules` ended at its heap's limit of 4 GB, with every test that ran green; the check is run again
- **Measured on the owner's machine, with three workers as in the CI:** 4.7 GB for the biggest and 13.9 GB together without a limit, 2.3 and 6.4 GB with one of 1.5 GB, in 312 and 290 seconds, 5170 tests passed in both. With the nine workers of that machine one run takes 17 GB either way
- **Choice:** `workerIdleMemoryLimit` in `jest.service.mjs`, a pull request of its own (`chore/test-worker-memory`), since it would stop the merges of `0.3.1` · **Decided by:** orchestrator

### 2027-01-02 05:27 — decision D0: 18.1 is built and pushes first
- **18.1** (#957): the contracts of both halves of the module `support`, one migration (`20270120120000_support`) and the list of the files that 18.2 and 18.3 own; one review by Opus with no defect. It has the turn of the whole tests, since row 9 waits for it. 18.7, 18.8 and I-253 are still written · **Decided by:** orchestrator

### 2027-01-02 05:29 — decision D0: 18.8 is built and pushes beside 18.1
- **18.8** (#958): one address of support, `SUPPORT_EMAIL` or else the contact of the legal pages, read from `GET /api/legal`. No review by Opus, since it handles a public address alone
- **For the cut of `0.3.1`:** `SUPPORT_EMAIL` stays unset, and the secret `LEGAL_CONTACT_EMAIL` is changed to the address of support before the deployment; the steps and the look are in the log of 18.8 · **Decided by:** orchestrator

### 2027-01-02 06:07 — decision D0: 18.7 is built and pushes beside 18.8
- **18.7** (#961): the port `ErrorReporter` with Sentry behind it for the API, the runner, the web server and the browser; each event is rebuilt from a list of what may leave; the review by Opus found a block of the event loop on a long message and forms of keys that were missed, mended with tests. 18.1 (#957) has its auto-merge on; #959, the memory of the tests' workers, is merged (7127ad3c)
- **For the cut of `0.3.1`:** the variable `SENTRY_DSN` in `production`, read from Sentry by the orchestrator, and in Sentry's project the switch against the storing of IP addresses, with the data scrubber left on · **Decided by:** orchestrator

### 2027-01-02 06:09 — decision D0: 18.1 is merged, and 18.2 and 18.3 begin before the rest of their row
- **18.1** (#957) is merged as 2bfb1591 with 21 checks green and the tree that was tested; its push was refused twice, by a name of a file in its log and by a test that lists every queue, both mended
- **18.2 and 18.3** need nothing but 18.1, so they do not wait for the pushes of 18.7 and 18.8 and for I-253 · **Gate:** 5-hour 44% (new at 10:10), weekly 76% · **Decided by:** orchestrator

### 2027-01-02 06:09 — step 5 started
- **Unit:** 18.2
- **Executor:** cli, the fallback of session: the app refuses a start on a turn that no message of the owner began · **Worker:** `f3-18.2` · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto

### 2027-01-02 06:09 — step 5 started
- **Unit:** 18.3
- **Executor:** cli, the fallback of session: the app refuses a start on a turn that no message of the owner began · **Worker:** `f3-18.3` · **Account:** account 1 · **Model:** Opus 5.5 at high effort · **Permissions:** auto

### 2027-01-02 06:12 — decision D1: I-253 is built and pushes beside 18.7; two more kinds of email are always sent
- **I-253** (#960): the page Emails with the kinds, the month's count and the warning; one review by Opus, its findings mended. Its migration had the time of 18.1's and is renamed after it. The page of an invitation that said "emailed" while the switch kept the email back is mended in the same pull request
- **Always sent beside what the issue names:** a failed payment and an ended plan, since a person who is not told loses what they paid for; buying is closed, so nobody gets one yet. The owner is told and may change it
- **For the cut of `0.3.1`:** after the pool has its configuration set, an admin ticks "The user pool sends the codes through SES" on the page Emails, or the codes are not counted
- **18.8** (#958) is pushed with its auto-merge on · **Decided by:** orchestrator

### 2027-01-02 06:29 — decision D0: 18.8 is merged
- **18.8** (#958) is merged as c075e4f8 with 21 checks green and the tree that was tested; what is looked at after the deployment is in its log. 18.7 and I-253 have the two turns; 18.2 and 18.3 are written · **Decided by:** orchestrator

### 2027-01-02 06:41 — decision D0: 18.2 is built and waits for a turn
- **18.2** (#962): the form, the page "My reports", the pictures, the limits, the export and the erasure; one review by Opus without a blocker, its findings mended. Its own addition: at most 30 messages a day for one user. Left for its turn: the end-to-end spec and the pass at 360 px, which never ran
- **The turns** are 18.7's (its push runs) and I-253's (its end-to-end specs) · **Gate:** 5-hour 75% (new at 10:10), weekly 80%; the stop is at 95% and 98% · **Decided by:** orchestrator

### 2027-01-02 06:51 — decision D0: 18.3 is built and waits for 18.7
- **18.3** (#963): incidents from five sources through the queue `support`, grouped, with a severity, closed, opened again and cleaned up; a user's own key, quota or channel makes none; no migration. One review by Opus without a blocker; of its points, "the service is down" had never fired and a bot of somebody else could raise a severity, both mended
- **It pushes after 18.7** (#961), whose event id of Sentry it still takes in; 18.2 goes before it · **Gate:** 5-hour 83% (new at 10:10), weekly 81% · **Decided by:** orchestrator

### 2027-01-02 07:29 — decision D0: 18.7 is pushed, and 18.2 takes its turn
- **18.7** (#961) is pushed after the hook had refused it for its coverage, its lint and a boundary of the web; one check of the host is red and its worker mends it. **I-253** (#960) was refused for a test that expects the notices by email and for its coverage, and runs the hook again
- **Gate:** 5-hour 87% (new at 10:10), weekly 82% · **Decided by:** orchestrator

### 2027-01-02 07:48 — step 5b ended: done
- **Unit:** I-253 · **Result:** #960 is merged as e3ed13ce with 21 checks green and the tree that was tested
- **For the cut of `0.3.1`, in this order:** the migration note names `email_settings`, `email_counts`, `email_choice` on `site_maintenance` and `legal_versions`, and the permission `emails.manage`; the pool's configuration set (1 to change, 0 to add, 0 to destroy); the deployment with the sender's values, which turns the service's own emails on; the tick of the codes on the page Emails; the switches of the emails to everyone stay off until the owner turns them on

### 2027-01-02 08:13 — decision D0: 18.7 is merged; the row waits for the new 5-hour limit
- **18.7** (#961) is merged as 37e5e38c with 21 checks green and the tree that was tested. Two tests failed once under load and passed after: the limit of addresses of the bots library (I-198) and `google-news-tries`
- **For 18.3:** an event's id is kept once for an incident and linked by a search; what a user's own setup causes should not reach Sentry, whose free plan has 5,000 errors a month; a dead letter is not reported twice
- **For the cut of `0.3.1`:** `SENTRY_DSN` and the project's switch against IP addresses, then the list in the log of 18.7

### 2027-01-02 08:13 — stop: usage
- **Gate:** 5-hour 94% (new at 10:10), weekly 83%. 18.2 is stopped while it adds tests for its coverage, its files as they are in its worktree and its commits not pushed; 18.3 waits with its two commits. Both go on at 10:11, by themselves

### 2027-01-02 10:11 — decision D0: 18.2 and 18.3 go on
- **Gate:** 5-hour 0%, weekly 83% (new at 2027-01-05 09:00) · 18.2 finishes its coverage and pushes; 18.3 takes in 18.7 and pushes beside it · **Decided by:** orchestrator

### 2027-01-02 10:12 — decision D1: the pool's configuration set waits for a plan of one change, and 16.7 begins before its row
- **The plan** of I-253's change in AWS had two: the pool's configuration set, which the owner approved, and `delivery_options` taken out of the configuration set, a setting of 0 seconds that SES gives by itself. The owner approved plans of exactly one change, so nothing was applied
- **16.7** tells Terraform to leave that setting alone, and brings the sender of the owner's mailbox as code. It needs nothing of the rows before it, and the owner's sign-in to AWS lasts until about 15:00, so it does not wait for row 11 · **Decided by:** orchestrator

### 2027-01-02 10:12 — step 5 started
- **Unit:** 16.7
- **Executor:** cli, the fallback of session: the app refuses a start on a turn that no message of the owner began · **Worker:** `f3-16.7` · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto

### 2027-01-02 10:22 — decision D0: 16.7 is built and pushes
- **16.7** (#964): a user of IAM for the owner's mailbox that may send as the address of support alone, its key made outside Terraform; the configuration set's `delivery_options` left alone. One review by Opus without a flaw in the rights. The worker's tests ran on OpenTofu, since `terraform test` failed in its worktree
- **Planned from the branch and not applied:** the pool's set is 1 to change, `email_configuration` alone; the mailbox's user is 2 to add, the user and its policy. Both are applied from `develop` after the merge
- **Left open by the worker:** whether SES judges the sender of the envelope when it differs from the address of the mail; the guide has the test, and the key is taken back if such a mail goes out · **Decided by:** orchestrator

### 2027-01-02 10:44 — decision D0: a red check of 16.7 is run again, and its test is mended by the next unit
- **`billing-notices.test.ts`** (17.8) failed once in the checks of #964, which changes no code of the API: two notices made in the same millisecond come in the order of their ids, which are random, and the test takes the first. The list itself is right; the test must take the notice by its kind. 18.9 mends it in its pull request
- **18.2** (#962) is pushed with its auto-merge on · **Decided by:** orchestrator

### 2027-01-02 11:05 — decision D0: 18.2 is merged, and 18.9 begins
- **18.2** (#962) is merged as 8160f221 with 21 checks green and the tree that was tested; its commit on `develop` has the title of the claim, since nobody had given the pull request its own
- **For 18.4 to 18.6:** an answer is a message of the author `admin`; a closed status needs `closed_at`; `Reports.create` is the one place a new report is made and sends no event yet; only the board changes a status, so the notifications start there
- **18.9** needs 18.2 and 18.7 alone and begins before its row · **Gate:** 5-hour 21% (new at 15:10), weekly 86% · **Decided by:** orchestrator

### 2027-01-02 11:05 — step 5 started
- **Unit:** 18.9
- **Executor:** cli, the fallback of session: the app refuses a start on a turn that no message of the owner began · **Worker:** `f3-18.9` · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto

### 2027-01-02 11:20 — decision D0: the bots' first run on `0.3.0` is looked at, and I-256 is recorded
- **The run of 11:12** was published, with 25 searches by each of its two sources, as on the day before; every service is healthy and the logs of the API and the web have no warning. The other four bots run from 18:06 on
- **I-256,** found there and older than `0.3.0`: a bot made from a described idea keeps a limit of one search, so Google News leaves it out of each run. The owner is asked whether `0.3.1` takes it in · **Decided by:** orchestrator

### 2027-01-02 11:26 — decision D2: `0.3.1` takes in I-256
- **The owner** said yes to the fix of the bots made from an idea, which search no news; it joins step 5b and the row of 18.4, 18.5 and 18.9 · **Decided by:** owner

### 2027-01-02 11:26 — step 5b started
- **Unit:** I-256
- **Executor:** session · **Worker:** `local_9086c917-c544-419e-bba3-cb095fc20ea8` (f3-i-256) · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto

### 2027-01-02 11:29 — decision D0: 16.7 is merged and both changes in AWS are made
- **16.7** (#964) is merged as 1fe5a736 with 21 checks green. The pool has its configuration set (1 to change) and the mailbox's user is there (2 to add), each planned from `develop` and as the owner approved it; the details are in the log of 16.7. Nothing of AWS is left before the cut
- **After the deployment:** the subscription of the topic needs the owner's sign-in, which lasts until about 15:00 · **Decided by:** orchestrator

### 2027-01-02 11:36 — decision D0: 18.9 is built and pushes beside 18.3
- **18.9** (#965): the privacy policy of 2027-01-02 in six languages, one review by Opus; the incidents' ids of a user are added to it in its turn. The terms and the cookie notice stay
- **For the cut of `0.3.1`:** the policy says that Sentry's project stores no IP address, so the owner turns that switch on before the cut; the connector does not show it · **Decided by:** orchestrator

### 2027-01-02 11:48 — decision D0: I-256 is built and pushes beside 18.9
- **I-256** (#966): one rule in the contracts for the searches of a source, applied where a bot is made or saved and where a run reads its sources, so the bots that have the small number are mended without a migration; a bot of an idea and a stored one search with every query, and both tests fail without the fix
- **Gate:** 5-hour 42% (new at 15:10), weekly 88%, the stop at 98% · 18.3 (#963) is in the checks of the host · **Decided by:** orchestrator

### 2027-01-02 11:54 — decision D0: Sentry's switch against IP addresses is on
- **The owner** turned on "Prevent Storing of IP Addresses" in the project `quaerentor`, and keeps the rule that no address is stored; the connector does not show the switch, so it is by their word. `SENTRY_DSN` can be set with the cut of `0.3.1`, and the sentence of the policy (18.9) is true · **Decided by:** owner

### 2027-01-02 12:12 — decision D0: 18.3 is merged; 18.4 and 18.5 begin, and 18.6 follows with 18.4's worker
- **18.3** (#963) is merged as c6f5efb4 with 21 checks green and the tree that was tested; it also sends the notice `admin.incident`, which the plan had waiting for it
- **18.6** is 1 SP and starts from the use cases of 18.4, so the same worker builds it after 18.4, which saves a cold start · **Gate:** 5-hour 42% (new at 15:10), weekly 88% at 11:50; the stop is at 98% · **Decided by:** orchestrator

### 2027-01-02 12:12 — step 5 started
- **Unit:** 18.4
- **Executor:** cli, the fallback of session: the app refuses a start on a turn that no message of the owner began · **Worker:** `f3-18.4` · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto

### 2027-01-02 12:12 — step 5 started
- **Unit:** 18.5
- **Executor:** cli, the fallback of session: the app refuses a start on a turn that no message of the owner began · **Worker:** `f3-18.5` · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto

### 2027-01-02 12:32 — decision D0: 18.5 is built and pushes; 18.9 and I-256 are in the checks of the host
- **18.5** (#967): five kinds of the alarm chat, once for an incident and once more when it rises; a new report is told with its id and kind alone. No review by Opus: no new permission, and the messages hold ids, kinds and classes of errors only
- **Gate:** 5-hour 58% (new at 15:10), weekly 90% · **Decided by:** orchestrator

### 2027-01-02 12:34 — decision D0: 18.9 is merged
- **18.9** (#965) is merged as 5cc0fc5a with its checks green and the tree that was tested; the version of the privacy policy is 2027-01-02, and the cut moves it if it slips to another day · **Decided by:** orchestrator

### 2027-01-02 12:41 — decision D1: 18.4 is built and pushes, without an assignee; 18.6 is built on it
- **18.4** (#968): the pages of the reports and of the incidents, the answers, the status, the severity by hand and the clean-up, each change a line of the audit log; one review by Opus with no hole in the rights, its three findings mended. The assignee of a report, which the task's title names and the specification does not, waits for a second admin; an answer has text alone
- **18.6** is built by the same worker on a branch of 18.4's while that is checked · **Gate:** 5-hour 62% (new at 15:10), weekly 91% · **Decided by:** orchestrator

### 2027-01-02 12:41 — step 5 started
- **Unit:** 18.6
- **Executor:** cli, the fallback of session: the app refuses a start on this turn, and the worker of 18.4 goes on · **Worker:** `f3-18.4` · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto

### 2027-01-02 12:54 — step 5b ended: done
- **Unit:** I-256 · **Result:** #966 is merged as 16560492 with 21 checks green and the tree that was tested; how the bot of 2026-12-23 came to the small number is not known, and it is mended as the others
- **AWS:** the owner signed in again at 12:48, for the subscription of the topic after the deployment

### 2027-01-02 13:34 — decision D0: 18.5 is merged
- **18.5** (#967) is merged as d7690386 with 21 checks green and the tree that was tested. 18.4 (#968) mends its conflict with it, and 18.6 follows · **Gate:** 5-hour 67% (new at 15:10), weekly 92% · **Decided by:** orchestrator

### 2027-01-02 14:47 — step 5 ended: done
- **Result:** 18.4 (#968, 4734ab93) and 18.6 (#969, ccdc4694) are merged, each with 21 checks green and the tree that was tested; with them every unit of the step. 16.7 stays in progress for what only the owner can do after the deployment: the key in their mailbox and an answer sent with it
- **Not verified:** the link of an incident against a real Sentry, an email of the support against a real mailbox; both are looked at after the deployment

### 2027-01-02 14:47 — step 6 started
- **Executor:** cli, the fallback of session: the app refuses a start on a turn that no message of the owner began · **Worker:** `f3-cut` · **Account:** account 1 · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto
- **Gate:** 5-hour 71% (new at 15:10), weekly 92% at 14:21 · **Approved by:** the owner on 2027-01-02, start and cut without asking

### 2027-01-02 15:35 — decision D2: a release `0.3.3` with five findings of the owner
- **By the owner, on 2027-01-02:** "Add these tasks/fixes to new 0.3.3 release in flow 3", five points about the admin area and the search of the header
- **Choice:** each is an issue, I-257 to I-261 (8 SP), in the steps 11 and 12 after `0.3.2`. The number of bots from a sentence is raised for a user by a number and is never unlimited, since it guards the service's own keys; the group of the menu is named "Payments"
- **Nothing is started:** the owner's word covers `0.3.1` alone, so `0.3.2` and `0.3.3` wait for theirs

### 2027-01-02 15:41 — decision D3: `0.3.1` is on production
- **Approved by:** the owner on 2027-01-02, start and cut without asking; the release's #970 had 21 checks green and its migration note was read whole against the orchestrator's list
- **Before the merge:** no run at work, the 50 names of the super-admin role, the sender's values and the address of support set for the environment `production`; **merged** into `main` by merge commit 0bbd42d1, the deployment ended green at 15:41
- **Looked at:** five services healthy at 0.3.1, two migrations applied, the role at 51 names, the new tables empty, 7 active and 11 paused bots as before, no line of level 40 or more in the whole logs since the start, the policy of 2027-01-02 and the address of support in six languages, Sentry set in the three services and reached from the server; the release before is `v0.3.0`
- **Not verified:** a real error in Sentry, a real email, the bot's answer in Telegram, a run of a bot on 0.3.1 (the first is at 18:06)
- **Left:** the subscription of the delivery reports at SNS. The automatic check of the orchestrator's session refused the command that plans it; nothing was planned or changed, and the owner is asked

### 2027-01-02 15:54 — decision D3: the delivery reports of the emails reach the service
- **Approved by:** the owner on 2027-01-02, "Yes, run it", after they asked what it is for and what it costs; they signed in to AWS again, since the sign-in of 12:48 had ended within about three hours
- **Done:** a plan of the subscription alone showed 1 to add, 0 to change, 0 to destroy, and was applied as saved; SNS shows the subscription confirmed, and the API answered the confirmation with 200
- **Not verified:** a report of a real email, since none was sent yet

### 2027-01-02 16:10 — step 6 ended: done
- **Result:** `0.3.1` is on production (#970, 0bbd42d1), the tag `v0.3.1` is pushed, and `main` is back in `develop` by merge commit (#971, ae55e51d, 21 checks green, the tree of `develop` equals that of `main`). Phase 18 is closed
- **Found:** a test of the notices of billing failed once in the checks of the release and passed again on the same code; recorded as I-262
- **Left for the owner:** the tick for the codes on the page Emails, the key of the support's mailbox, a test report with its answer
- **The flow stops here:** the owner's word of 2027-01-02 covers `0.3.1`; `0.3.2` and `0.3.3` wait for theirs

### 2027-01-02 16:11 — decision D1: I-262 goes into `0.3.2`
- **By the owner, on 2027-01-02:** "I think you should add it to 0.3.2". It stands in step 7 (14 SP now), since it is to be settled before buying is opened. Nothing is started

### 2027-01-02 17:45 — running
- **Session:** the orchestrator of `0.3.0` and `0.3.1` · **Mode:** seamless · **Steps:** 7 and 8, by steps
- **By the owner, on 2027-01-02:** "Start 0.3.2 and cut of now, do not wait for reset now, but max weekly limit is 98% for this. Use steps mode for this, not waves". As with `0.3.0` and `0.3.1`, the word for the cut covers the merge into `main` and the deployment
- **Usage:** 5-hour 14% (new at 20:10), weekly 94% (new on 2027-01-05 at 09:00)

### 2027-01-02 17:45 — decision D0: the map of the flow is switched off
- The flow goes on by steps, by the owner's word; one worker builds the five ids of step 7 one after the other · **Decided by:** orchestrator

### 2027-01-02 17:45 — decision D1: the order of step 7, and what of 16.14 is in it
- **Order:** I-251, I-262, I-252, 17.11, so that the short ones are merged if the weekly limit stops the work, and 17.11 finds the link it needs
- **16.14** has no code left: its sitting in Google's console follows the deployment, since Google reads the site with I-251 and 18.9 on it. The cut does not wait for it, as the releases file says of the review of the brand
- **Decided by:** orchestrator
