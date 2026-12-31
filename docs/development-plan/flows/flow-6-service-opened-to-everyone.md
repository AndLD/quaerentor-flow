[← Flows](./README.md)

# Flow 6 — The service opened to everyone

**Releases:** `0.2.1`, `0.2.2`, `0.2.3`, `0.2.4`, `0.2.5`, `0.2.6`, `0.2.7`, `0.2.8`, `0.2.9`, `0.2.10`, `0.2.11`, `0.2.12`, `0.2.13`, `0.2.14`, `0.2.15`, `0.2.16`, `0.2.17` · **Needs:** flow 2 · **Log:** [`flow-6-service-opened-to-everyone.log.md`](./flow-6-service-opened-to-everyone.log.md)

Delivers what the owner moved out of `0.2.0` on 2026-12-17, in seventeen releases of the [releases file](../releases.md): a copy of the owner's bot on a test channel with the audit log, the notifications, the public website with the legal pages, the rest of the admin area, and Russian as the third language. The owner's acceptance of everything that `0.2.0` to `0.2.17` brought (16.9, with 21.17) was its last step, 12, until 2026-12-31, when they moved it to the end of [flow 3](./flow-3-payments-and-support.md), so that the development does not wait for it. The owner added the first result without keys (phase 21) on 2026-12-19 and gave it a release of its own, `0.2.3`, all of it ready before the public pages (`0.2.5`) are written. On 2026-12-21 the owner asked for their findings and features as a release of its own, `0.2.4`, between the two, which moved the later releases up by one; the step ids and the log keep the numbers of the day they were written. The fixes of what the owner finds while testing `0.2.0` join the next release that is not cut yet.

## Settings

The orchestrator reads this block (the procedure `run-flow`); a setting left out takes its default. Change a setting in its own commit, with a log entry that says why.

```json
{
  "mode": "seamless",
  "askAt": "D2",
  "executor": "session",
  "reuse": "never",
  "commits": "per-step",
  "commands": "any",
  "permissions": {
    "mode": "auto",
    "allow": ["Bash", "Edit", "Write", "Read", "Glob", "Grep", "Agent"]
  },
  "usage": {
    "subscription": "local",
    "stopAt": { "fiveHour": 95, "weekly": 98 },
    "safetyFactor": 1.2,
    "maxWaitMinutes": 300
  }
}
```

## Steps

| # | Kind | Scope | Needs | Stops for | SP | Est. usage | Model | State |
| - | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |
| 1 | tasks | `I-95`, `I-96`, `I-98`, `13.8`, `13.5`, `13.7` | — | — | 13 | 3.3% | Sonnet 5.5 at high effort | ✅ |
| 2 | cut | `0.2.1` | 1 | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 2b | tasks | I-119, `16.10` | 2 | `0.2.3` on production, for the item limit of 300 (I-119) | 2 | 0.5% | Sonnet 5.5 at high effort | ✅ |
| 3 | tasks | `I-99`, `15.1`, `15.7`, `15.2`, `15.3`, `I-102`, `I-103` | 2 | — | 16 | 4% | Sonnet 5.5 at high effort | ✅ |
| 3b | tasks | `16.11`, `I-100`, `I-101`, `I-106`, `I-107`, `I-108`, `I-109` | 3 | — | 11 | 2.8% | Sonnet 5.5 at high effort | ✅ |
| 3c | tasks | `I-104`, `15.4`, `15.5`, `15.6` | 3b | — | 9 | 2.3% | Sonnet 5.5 at high effort | ✅ |
| 4 | cut | `0.2.2` | 3c | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 4a | tasks | `I-110`, `I-111`, `I-112`, `I-113`, `I-117`, `I-72`, `I-70` | 4 | — | 12 | 3.0% | Sonnet 5.5 at high effort | ✅ |
| 4b | tasks | `21.1`, `21.2`, `21.3`, `21.4`, `21.16`, `I-125`, `I-126`, `I-127` | 4a | — | 19 | 4.8% | Sonnet 5.5 at high effort | ✅ |
| 4c | tasks | `I-129`, `I-130`, `I-131`, `I-120`, `21.9`, `21.8`, `I-141`, `21.5`, `21.7` | 4b | — | 19 | 4.5% | Sonnet 5.5 at high effort | ✅ |
| 4d | tasks | `21.10`, `21.13`, `21.14`, `21.6`, `21.12`, `I-142` | 4c | — | 16 | 3.8% | Sonnet 5.5 at high effort | ✅ |
| 4e | cut | `0.2.3` | 4d | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 4f | tasks | `I-140`, `I-138`, `I-139`, `I-137`, `I-136`, `I-133`, `I-134`, `I-135`, `I-143` | 4e | — | 14 | 3.3% | Sonnet 5.5 at high effort | ✅ |
| 4g | tasks | `I-144`, `13.17`, `13.18`, `13.19` | 4f | — | 12 | 2.8% | Sonnet 5.5 at high effort | ✅ |
| 4h | tasks | `24.1`, `24.2`, `24.3` | 4g | — | 12 | 3% | Sonnet 5.5 at high effort | ✅ |
| 4i | cut | `0.2.4` | 4h | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 4j | tasks | `I-145`, `I-146` | 4f | — | 7 | 1.7% | Opus 5.5 at high effort | ✅ |
| 5 | tasks | `14.1`, `21.11`, `14.3`, `14.5`, `14.8`, `I-122`, `I-123`, `I-128`, `I-132`, `I-147`, `I-148`, `I-149`, `I-150`, `I-151`, `I-152`, `I-153`, `I-155`, `I-156`, `I-157`, `I-158`, `24.4`, `I-159`, `I-160`, `I-161`, `I-162`, `I-163`, `I-164`, `I-165`, `14.14`, `I-167`, `I-168` | 4i | — | 46 | 4.5% | Sonnet 5.5 at high effort | ✅ |
| 5b | tasks | `14.4`, `14.7`, `14.12`, `14.13`, `13.16`, `14.9`, `I-169`, `I-170` | 4i | — | 14 | 3% | Sonnet 5.5 at high effort | ✅ |
| 5c | tasks | `14.2` | 5 | — | 2 | 0.5% | Sonnet 5.5 at high effort | ✅ |
| 6 | cut | `0.2.5` | 5b, 5c | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 7 | tasks | `13.6`, `13.13`, `13.14`, `I-154` | 6 | — | 12 | 2.5% | Sonnet 5.5 at high effort | ✅ |
| 7b | tasks | `13.10`, `13.11`, `13.12`, `21.15` | 6 | — | 14 | 3.5% | Sonnet 5.5 at high effort | ✅ |
| 7c | tasks | `14.6`, `14.10`, `14.11` | 6 | — | 13 | 3.3% | Sonnet 5.5 at high effort | ✅ |
| 7d | tasks | `I-114`, `I-115`, `I-116`, `I-105`, `I-124`, `I-171` | 6 | — | 12 | 3% | Sonnet 5.5 at high effort | ✅ |
| 8 | cut | `0.2.6` | 7, 7b, 7c, 7d | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 9 | tasks | `I-92`, `I-94`, `I-91`, `I-172`, `I-173`, `I-175`, `I-176`, `I-177` | 8 | — | 17 | 4.25% | Sonnet 5.5 at high effort | ✅ |
| 10 | cut | `0.2.7` | 9 | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 10b | tasks | `I-179`, `I-180`, `I-181`, `I-182`, `I-183`, `I-184`, `I-185`, `I-186`, `I-187`, `I-188`, `I-189`, `13.20`, `13.21`, `25.1`, `25.2`, `25.3`, `25.4`, `25.5`, `25.6`, `25.7`, `25.8`, `25.9`, `25.10`, `I-190`, `I-191`, `I-192`, `I-193`, `I-194`, `I-195`, `I-196`, `I-197`, `I-198`, `I-199`, `I-200`, `I-201`, `I-202`, `I-203`, `I-206`, `I-207`, `I-208`, `I-209`, `I-210`, `I-211`, `I-212`, `I-213` | 10 | — | 155 | 38.8% | Sonnet 5.5 at high effort | ✅ |
| 10c | cut | `0.2.8` | 10b | the owner's word that `0.2.8` is complete | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 10d | tasks | `I-204`, `I-205`, `I-214`, `I-166`, `I-215`, `I-216`, `I-217`, `I-218`, `26.1`, `26.2`, `26.3`, `26.4`, `26.5`, `26.6`, `26.7` | 10c | — | 55 | 13.8% | Sonnet 5.5 at high effort | ✅ |
| 10e | cut | `0.2.9` | 10d | the owner's word that `0.2.9` is complete | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 10f | tasks | `I-219`, `I-220`, `I-221`, `I-222`, `I-223`, `I-224`, `I-225`, `I-226` | 10e | — | 11 | 2.8% | Sonnet 5.5 at high effort | ✅ |
| 10g | cut | `0.2.10` | 10f | the owner's word that `0.2.10` is complete | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 10h | tasks | `I-227`, `I-228`, `I-229`, `I-230`, `I-231`, `I-232`, `I-233`, `22.1`, `22.2`, `22.3`, `22.4`, `22.5`, `22.6` | 10g | — | 39 | 8% | Sonnet 5.5 at high effort, reviews by Opus 5.5 | ✅ |
| 10i | cut | `0.2.11` | 10h | the owner's word that `0.2.11` is complete | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 10j | tasks | `27.1`, `27.2`, `27.3`, `27.4`, `27.5`, `27.6` | 10i | — | 22 | 5.5% | Sonnet 5.5 at high effort, reviews by Opus 5.5 | ✅ |
| 10k | cut | `0.2.12` | 10j | the owner's word that `0.2.12` is complete | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 10l | tasks | `I-234`, `I-235`, `I-237` | 10k | — | 8 | 2% | Sonnet 5.5 at high effort | ✅ |
| 10m | cut | `0.2.13` | 10l | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 10n | tasks | `I-238` | 10m | — | 2 | 0.5% | Sonnet 5.5 at high effort, a review by Opus 5.5 | ✅ |
| 10o | cut | `0.2.14` | 10n | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 10p | tasks | `28.1`, `28.2`, `28.3`, `28.4`, `28.5`, `28.10`, `I-240` | 10o | — | 26 | 6.6% | Sonnet 5.5 at high effort, reviews by Opus 5.5 of 28.1, 28.4 and 28.10 | ✅ |
| 10q | cut | `0.2.15` | 10p | the owner's word that `0.2.15` is complete | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 10r | tasks | `28.6`, `28.7`, `28.8`, `28.9`, `I-239`, `I-241`, `I-242` | 10q | — | 17 | 4.3% | Sonnet 5.5 at high effort | ✅ |
| 10s | cut | `0.2.16` | 10r | the owner's word that `0.2.16` is complete | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 10t | tasks | `16.12` | 10q | the owner's sign-in to AWS, their word on the plan, and the DNS records | 3 | 0.8% | Sonnet 5.5 at high effort | 🟡 |
| 10u | tasks | `16.13` | 10s, 10t | the owner's purchase of the domain, and the DNS records | 2 | 0.5% | Sonnet 5.5 at high effort | 🟡 |
| 10v | tasks | `I-243`, `I-244`, `I-245`, `I-246`, `I-247`, `I-248`, `I-249`, `I-250` | 10s | — | 25 | 6.3% | Sonnet 5.5 at high effort, a review by Opus 5.5 of I-245, I-247, I-249 and of the permissions of I-246 | ⬜ |
| 10w | cut | `0.2.17` | 10v | — (the owner's word was given on 2026-12-31) | 1 | 0.7% | Sonnet 5.5 | ⬜ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.

**Step 10v starts only at the owner's word** (their last one, of 2026-12-31 after the release of `0.2.16`: they ask for `0.2.17` themselves, later). It stays ⏸ until then: no session starts it, and none asks about it.

**Step 10t comes before the cut 10s**, though its number is later: the machine that production runs on is taken away with its trial on 2027-01-01, so `0.2.16` is merged only when the new server runs (16.12). The map of the waves holds this order. Step 10u, the domain, was planned after the cut and was made before it, at the owner's word of 2026-12-30; the acceptance is made at the new address.

**The texts are in Ukrainian and English** until step 9, which adds Russian to all of them at once (I-91). From 26.1 on (step 10d) a new text is written in six languages.

**Four stops are left of seventeen** (the owner's answers of 2026-12-19 and, for step 5c, of 2026-12-23, in the log). What the owner can prepare is prepared once, before the flow starts, by [this list](../../operations/owner-preparation.md), and waits on their computer. The orchestrator makes the final releases itself, each between two scheduled runs of `0.1.1`, whose first run after it is watched, and tells the owner afterwards. A step that waits for the owner holds up only the steps that need it. Step 2b goes on right after the cut of step 4: its test chat is a topic of a group (I-100), and the orchestrator runs the copy itself.

**Nobody new is let in during this flow:** only the owner and one or two colleagues use the service. The waiting list opens by groups (13.16) after the acceptance, now a step of flow 3, and is switched off after it ([flow 3](./flow-3-payments-and-support.md)). The move of the owner's real channel (16.5) is in no flow: it comes at the owner's word that `0.1.1` is out of support.

**Texts are read by the owner at the acceptance** and not on the way: record 0013, the landing page, the guides, the list of outlets (I-94), the Russian translation.

The steps run as [flow 2 says](./flow-2-service-for-many-users.md#how-the-steps-run-since-step-8d): sessions of about ten points, a hand-over at about 500,000 tokens, a review by Opus of the changes that touch secrets, sign-in, sessions or permissions (13.11, 14.10, 15.2, 16.10, 21.2, 21.3, 21.10, 21.16, 24.1, 24.2, 22.1, 22.2, 22.6).

**The owner has given every value of production in `deploy/service/.env.flow-6`** (the owner's word of 2026-12-21): the service's own keys of Gemini and Tavily, its Telegram bot (`SERVICE_TELEGRAM_BOT_NAME`, `SERVICE_TELEGRAM_BOT_TOKEN`) and the values of the copy of their bot. Never ask the owner for them again. At a cut, the orchestrator puts them in itself by the scripts that read the file (`deploy/sync-github-env.mjs` for the GitHub environment, `service.sh account service-key add` for the service's keys), first with a dry run that prints names only; no agent opens the file or prints a value. The owner is asked only for a name that the dry run shows missing.

**A worker reports once, at its end** (the owner's decision of 2026-12-19): each end of a worker's turn wakes the orchestrator, which reads its whole conversation again. So every worker's brief says: never end the turn to wait. Wait for a push, a test run or the checks of a pull request in the foreground, in one command of up to 10 minutes that ends when the thing does, repeated when needed; end the turn only with the step report, or when blocked or when the owner is needed. It replaces "one background wait per pull request" of flow 2. The orchestrator answers a note that is not a report in one line and reads nothing for it.
