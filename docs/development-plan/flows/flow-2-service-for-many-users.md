[← Flows](./README.md)

# Flow 2 — The service for many users

**Releases:** `0.2.0-dev.1`, `0.2.0-dev.2`, `0.2.0-dev.3`, `0.2.0-dev.4`, `0.2.0-dev.5`, `0.2.0-dev.6`, `0.2.0-dev.7`, `0.2.0` · **Needs:** flow 5 · **Log:** [`flow-2-service-for-many-users.log.md`](./flow-2-service-for-many-users.log.md)

Delivers release `0.2.0` of the [releases file](../releases.md), the service for many users of the owner's [draft](../../product/archived/draft-release-0.2.0-0.4.0.txt) of 2026-12-09, in seven development versions and the release, each closed by its cut. It starts with the design (step 1), which stops for the owner: every design record of phase 9 is the owner's decision, from their answers to the [product questions](../../product/open-questions.md) and the [engineering questions](../cross-cutting/open-questions.md). The order builds from the bottom: the skeleton, then the bots on the service, the accounts and the cabinet, the admin area with the notifications, the website, and the hosting with the move of production last, so that the owner's channel runs on `packages/bot` until the service is accepted. Planned on 2026-12-09; the owner set its mode to seamless on 2026-12-12.

The owner split `0.2.0` on 2026-12-17, to test the core by hand sooner: this flow now ends with the core, hosted first and then given its first admin pages, and [flow 6](./flow-6-service-opened-to-everyone.md) delivers `0.2.1` to `0.2.5`: the move of production, the notifications, the website and the rest of the admin area.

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
| 8d | tasks | `I-51`, `12.8`, `12.13`, `I-49` | 8c | — | 9 | 2.3% | Sonnet 5.5 at high effort | ✅ |
| 8e | tasks | `12.9`, `12.11`, `12.19`, `I-54` | 8d | — | 13 | 3.3% | Sonnet 5.5 at high effort | ✅ |
| 8f | tasks | `I-52`, `12.14`, `12.15`, `12.10` | 8e | — | 11 | 2.8% | Sonnet 5.5 at high effort | ✅ |
| 8g | tasks | `I-59`, `I-58`, `I-55`, `I-56`, `I-57`, `I-60`, `I-61`, `I-53` | 8f | — | 10 | 2.5% | Sonnet 5.5 at high effort | ✅ |
| 9 | cut | `0.2.0-dev.3` | 8g | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 10 | tasks | `16.1` | 9 | the owner's confirmations in the clouds | 3 | 1.8% | Opus 5.5 at high effort | ✅ |
| 11 | tasks | `16.2`, `16.3` | 10 | the owner's confirmations in the clouds and the domain | 8 | 2% | Sonnet 5.5 at high effort | ✅ |
| 12 | cut | `0.2.0-dev.4` | 11 | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 13 | tasks | `13.1` | 12 | — | 5 | 3% | Opus 5.5 at high effort | ✅ |
| 13b | tasks | `13.2`, `13.15`, `13.3` | 13 | — | 7 | 1.8% | Sonnet 5.5 at high effort | ✅ |
| 13c | tasks | `I-66`, `I-65`, `13.4`, `13.9`, `16.4` | 13b | — | 14 | 3.5% | Sonnet 5.5 at high effort | ✅ |
| 14 | cut | `0.2.0-dev.5` | 13c | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 14b | tasks | `I-71` | 14 | — | 1 | 0.3% | Sonnet 5.5 at high effort | ✅ |
| 14c | tasks | `16.8` | 14b | the owner's domain and the confirmations in the clouds | 2 | 0.5% | Sonnet 5.5 at high effort | ✅ |
| 14d | tasks | `I-79`, `I-73`, `I-78`, `I-76`, `I-77`, `I-74`, `I-75` | 14c | — | 13 | 3.3% | Sonnet 5.5 at high effort | ✅ |
| 14e | cut | `0.2.0-dev.6` | 14d | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 14f | tasks | `I-84`, `I-86`, `I-85` | 14e | — | 9 | 2.3% | Sonnet 5.5 at high effort | ⬜ |
| 14g | tasks | `I-80`, `I-88`, `I-90`, `I-68`, `I-81`, `I-82`, `I-83`, `I-89`, `I-87` | 14f | — | 15 | 3.8% | Sonnet 5.5 at high effort | ⬜ |
| 14h | tasks | `I-92`, `I-91`, `I-93` | 14g | the owner's pick for the outlets of a bot in Russian (I-92), and the plan of Terraform for the emails (I-91) | 7 | 1.8% | Sonnet 5.5 at high effort | ⬜ |
| 14i | cut | `0.2.0-dev.7` | 14h | the owner's two secrets of the outside check (I-68) | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 15 | tasks | `16.6` | 14i | the acceptance | 3 | 0.8% | Sonnet 5.5 at high effort | ⬜ |
| 16 | cut | `0.2.0` | 15 | D3: the final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.

A release takes as many tasks steps as it needs for the sessions to stay short (the rules below, since step 8d; the steps before it were sized by one 5-hour window). The open issues of the queue (I-4, I-5, I-8, I-28) are not in this flow: they touch `packages/bot` and its deployment, which this release retires, and are triaged when production moves (16.5).

### How the steps run since step 8d

The owner's decision of 2026-12-16, from the measured use of steps 1 to 8c: about 74% of it was the conversation read again at every action, 14% was what the models wrote.

- **Sessions of 8 to 15 points.** A step has about ten points and a worker of its own; no worker is continued for the next step. Below that, the cold start and the orchestrator's part (1 to 2 million units a step, where 2.65 million are about 1% of a week) cost more than the shorter conversation saves; above it, the reading again does. A worker starts no new task past 400,000 tokens of context, and at about 500,000 it finishes or pushes the task at hand, writes its log and reports "partial"; a fresh one goes on (the owner's limits since 2026-12-18; they were 250,000 and 300,000). It reads its context with the app's `get_usage` (`context.tokensUsed`) each time it has opened a pull request and before it starts the next task: the worker of step 8d did not, went to 474,000 tokens, and 13.5 of its 19.5 cost units came after 300,000. With the check, the three workers of step 8e built 5, 5 and 3 points and stopped at about 255,000 tokens each, so a step of ten points takes two workers, one after the other.
- **The worker builds its tasks itself.** Sonnet 5.5 at high effort leads and builds the C1 and C2 tasks, with no Opus session above it. Opus 5.5 at high effort builds 13.1 and 16.1 here and 16.5 in flow 6, each in a step of its own. 15.2 and 14.10 (flow 6) are C3 and go to Sonnet.
- **A review by Opus** of the changes that touch secrets, sign-in, sessions or permissions, before their merge: one Opus subagent reads only that diff and its tests, and the worker fixes what it finds. Known so far: 12.8, 12.13, 12.14, 13.2, 13.3, 13.11, 15.2, 14.10, 16.2, 16.3; a worker adds one that turns out to touch them.
- **Waiting for checks** is one background wait per pull request, not repeated looks.
- **One record per step:** the start is committed locally and pushed with the end. The orchestrator's session is compacted by the owner after a step's record and before a long wait.
- **Effort stays high**, and no test or check is left out to save usage.
- **The notes every worker's brief adds** to the prompt of `harness flow prompt 2 <step>`, since 2026-12-17: branch from `origin/develop` (fetched), never from `main`; Node 24 in every shell (`nvm use 24`), and `npm ci`, the modules' `generate` and `npm run build` first; Docker Desktop is off unless needed: a worker starts it (`open -ga Docker`, then `timeout 20 docker info`) and quits what it started; it never touches the local service's containers and volumes; the hand-over at 500,000 tokens of context (`get_usage`), and no new task past 400,000; at 99% of the weekly window push, log and report "partial"; push after every part that works, the task's log current with the exact next step; no cloud, server, secret or repository setting, which the orchestrator runs with the owner's confirmation; nothing of the owner (email, address, id, key) in a file of the public repository; one background wait per pull request, and a merge seen through even if the wait does not wake the worker; the flow file and its log are the orchestrator's.
