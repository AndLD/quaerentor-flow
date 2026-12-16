[← Flows](./README.md)

# Flow 2 — The service for many users

**Releases:** `0.2.0-dev.1`, `0.2.0-dev.2`, `0.2.0-dev.3`, `0.2.0-dev.4`, `0.2.0-dev.5`, `0.2.0` · **Needs:** flow 5 · **Log:** [`flow-2-service-for-many-users.log.md`](./flow-2-service-for-many-users.log.md)

Delivers release `0.2.0` of the [releases file](../releases.md), the service for many users of the owner's [draft](../../product/archived/draft-release-0.2.0-0.4.0.txt) of 2026-12-09, in five development versions and the release, each closed by its cut. It starts with the design (step 1), which stops for the owner: every design record of phase 9 is the owner's decision, from their answers to the [product questions](../../product/open-questions.md) and the [engineering questions](../cross-cutting/open-questions.md). The order builds from the bottom: the skeleton, then the bots on the service, the accounts and the cabinet, the admin area with the notifications, the website, and the hosting with the move of production last, so that the owner's channel runs on `packages/bot` until the service is accepted. Planned on 2026-12-09; the owner set its mode to seamless on 2026-12-12.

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
    "stopAt": { "fiveHour": 85, "weekly": 90 },
    "safetyFactor": 1.2,
    "maxWaitMinutes": 300
  }
}
```

## Steps

| # | Kind | Scope | Needs | Stops for | SP | Est. usage | Model | State |
| - | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |
| 1 | tasks | `9.1`, `9.2`, `9.3`, `9.4`, `9.5`, `9.6`, `9.7`, `9.8` | — | the owner's answers to the open questions and the acceptance of each design record (9.1–9.8) | 16 | 4% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 2 | tasks | `10.1`, `10.2`, `10.3`, `10.4`, `10.5`, `10.6`, `10.7`, `10.8`, `10.9`, `10.10` | 1 | — | 29 | 7.3% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 3 | cut | `0.2.0-dev.1` | 2 | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 4 | tasks | `11.1`, `11.2`, `11.3`, `11.4`, `11.5`, `11.6` | 3 | — | 30 | 7.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 5 | tasks | `I-39`, `11.7`, `11.8`, `11.9`, `11.12`, `11.10`, `11.11` | 4 | — | 19 | 4.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 6 | cut | `0.2.0-dev.2` | 5 | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 7 | tasks | `12.1`, `12.2`, `12.3` | 6 | the owner's sign-up against the real user pool (12.2) | 13 | 3.3% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 7b | tasks | `12.4`, `12.5`, `12.12`, `12.16`, `12.17`, `12.18` | 7 | — | 20 | 5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 8 | tasks | `12.6`, `12.7` | 7b | — | 10 | 2.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 8b | tasks | `I-45`, `I-46`, `I-43`, `I-42`, `I-44`, `I-47`, `I-48` | 8 | — | 15 | 3.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 8c | tasks | `I-50` | 8b | — | 1 | 0.3% | Sonnet 5.5 | ✅ |
| 8d | tasks | `I-51`, `12.8` | 8c | — | 4 | 1% | Sonnet 5.5 at high effort | ⬜ |
| 8e | tasks | `12.13`, `I-49` | 8d | — | 5 | 1.3% | Sonnet 5.5 at high effort | ⬜ |
| 8f | tasks | `12.9` | 8e | — | 5 | 1.3% | Sonnet 5.5 at high effort | ⬜ |
| 8g | tasks | `12.11`, `12.19` | 8f | — | 5 | 1.3% | Sonnet 5.5 at high effort | ⬜ |
| 8h | tasks | `12.14`, `12.15` | 8g | — | 6 | 1.5% | Sonnet 5.5 at high effort | ⬜ |
| 8i | tasks | `12.10` | 8h | — | 3 | 0.8% | Sonnet 5.5 at high effort | ⬜ |
| 9 | cut | `0.2.0-dev.3` | 8i | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 10 | tasks | `13.1` | 9 | — | 5 | 3% | Opus 5.5 at high effort | ⬜ |
| 10b | tasks | `13.2`, `13.3` | 10 | — | 6 | 1.5% | Sonnet 5.5 at high effort | ⬜ |
| 10c | tasks | `13.4` | 10b | — | 5 | 1.3% | Sonnet 5.5 at high effort | ⬜ |
| 10d | tasks | `13.5`, `13.7` | 10c | — | 6 | 1.5% | Sonnet 5.5 at high effort | ⬜ |
| 10e | tasks | `13.6` | 10d | — | 5 | 1.3% | Sonnet 5.5 at high effort | ⬜ |
| 10f | tasks | `13.8` | 10e | — | 3 | 0.8% | Sonnet 5.5 at high effort | ⬜ |
| 11 | tasks | `13.9`, `13.10` | 10f | — | 6 | 1.5% | Sonnet 5.5 at high effort | ⬜ |
| 11b | tasks | `13.11`, `13.12` | 11 | — | 6 | 1.5% | Sonnet 5.5 at high effort | ⬜ |
| 11c | tasks | `13.13`, `15.1` | 11b | — | 6 | 1.5% | Sonnet 5.5 at high effort | ⬜ |
| 11d | tasks | `15.2`, `15.3` | 11c | — | 6 | 1.5% | Sonnet 5.5 at high effort | ⬜ |
| 11e | tasks | `15.4`, `15.5` | 11d | — | 6 | 1.5% | Sonnet 5.5 at high effort | ⬜ |
| 12 | cut | `0.2.0-dev.4` | 11e | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 13 | tasks | `14.1`, `14.3`, `14.8` | 12 | the owner's texts of the landing (14.1) | 5 | 1.3% | Sonnet 5.5 at high effort | ⬜ |
| 13b | tasks | `14.2`, `14.5` | 13 | the owner's texts of the social project's and the legal pages (14.2, 14.5) | 4 | 1% | Sonnet 5.5 at high effort | ⬜ |
| 13c | tasks | `14.4`, `14.7` | 13b | — | 5 | 1.3% | Sonnet 5.5 at high effort | ⬜ |
| 13d | tasks | `14.6` | 13c | — | 5 | 1.3% | Sonnet 5.5 at high effort | ⬜ |
| 13e | tasks | `14.10` | 13d | — | 5 | 1.3% | Sonnet 5.5 at high effort | ⬜ |
| 13f | tasks | `14.11`, `14.12` | 13e | — | 6 | 1.5% | Sonnet 5.5 at high effort | ⬜ |
| 13g | tasks | `14.9`, `14.13` | 13f | the domain's verification in Search Console (14.13) | 3 | 0.8% | Sonnet 5.5 at high effort | ⬜ |
| 14 | cut | `0.2.0-dev.5` | 13g | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 15 | tasks | `16.1` | 14 | the owner's confirmations in the clouds | 3 | 1.8% | Opus 5.5 at high effort | ⬜ |
| 15b | tasks | `16.2`, `16.7` | 15 | the owner's confirmations in the clouds, AWS's production access for SES (16.7) | 6 | 1.5% | Sonnet 5.5 at high effort | ⬜ |
| 15c | tasks | `16.3` | 15b | — | 5 | 1.3% | Sonnet 5.5 at high effort | ⬜ |
| 15d | tasks | `16.4` | 15c | — | 3 | 0.8% | Sonnet 5.5 at high effort | ⬜ |
| 15e | tasks | `16.5` | 15d | the move of production | 3 | 1.8% | Opus 5.5 at high effort | ⬜ |
| 15f | tasks | `16.6` | 15e | the acceptance | 3 | 0.8% | Sonnet 5.5 at high effort | ⬜ |
| 16 | cut | `0.2.0` | 15f | D3: the final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.

A release takes as many tasks steps as it needs for the sessions to stay short (the rules below, since step 8d; the steps before it were sized by one 5-hour window). The open issues of the queue (I-4, I-5, I-8, I-28) are not in this flow: they touch `packages/bot` and its deployment, which this release retires, and are triaged when production moves (16.5).

### How the steps run since step 8d

The owner's decision of 2026-12-16, from the measured use of steps 1 to 8c: about 74% of it was the conversation read again at every action, 14% was what the models wrote.

- **Short sessions.** A step has one or two tasks (three when they are small) and a worker of its own; no worker is continued for the next step. A worker that passes about 200,000 tokens of context finishes or pushes the task at hand, writes its log and reports "partial"; a fresh one goes on.
- **The worker builds its tasks itself.** Sonnet 5.5 at high effort leads and builds the C1 and C2 tasks, with no Opus session above it. Opus 5.5 at high effort builds 13.1, 16.1 and 16.5, each in a step of its own. 15.2 and 14.10 are C3 and go to Sonnet.
- **A review by Opus** of the changes that touch secrets, sign-in, sessions or permissions, before their merge: one Opus subagent reads only that diff and its tests, and the worker fixes what it finds. Known so far: 12.8, 12.13, 12.14, 13.2, 13.3, 13.11, 15.2, 14.10, 16.2, 16.3; a worker adds one that turns out to touch them.
- **Waiting for checks** is one background wait per pull request, not repeated looks.
- **One record per step:** the start is committed locally and pushed with the end. The orchestrator's session is compacted by the owner after a step's record and before a long wait.
- **Effort stays high**, and no test or check is left out to save usage.
