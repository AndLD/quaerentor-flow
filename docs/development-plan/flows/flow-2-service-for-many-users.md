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
  "reuse": "auto",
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
| 8d | tasks | `12.8`, `12.13`, `12.9`, `I-49` | 8c | — | 13 | 3.3% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 8e | tasks | `12.11`, `12.14`, `12.15`, `12.19`, `12.10` | 8d | — | 14 | 3.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 9 | cut | `0.2.0-dev.3` | 8e | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 10 | tasks | `13.1`, `13.2`, `13.3`, `13.4`, `13.5`, `13.6`, `13.7`, `13.8` | 9 | — | 30 | 7.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 11 | tasks | `13.9`, `13.10`, `13.11`, `13.12`, `13.13`, `15.1`, `15.2`, `15.3`, `15.4`, `15.5` | 10 | — | 30 | 7.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 12 | cut | `0.2.0-dev.4` | 11 | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 13 | tasks | `0.2.0-dev.5` | 12 | the owner's texts of the landing, the social project's and the legal pages (14.1, 14.2, 14.5), and the domain's verification in Search Console (14.13) | 33 | 8.3% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 14 | cut | `0.2.0-dev.5` | 13 | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 15 | tasks | `0.2.0` | 14 | the owner's confirmations in the clouds, AWS's production access for SES (16.7), the move of production (16.5) and the acceptance (16.6) | 23 | 5.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 16 | cut | `0.2.0` | 15 | D3: the final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.

Releases `0.2.0-dev.2`, `0.2.0-dev.3` and `0.2.0-dev.4` take two or more tasks steps each (4 and 5; 7, 7b, 8, 8b, 8c, 8d and 8e; 10 and 11), since their 46, 69 and 60 SP would not fit one 5-hour window of the Pro subscription with the safety factor (`harness flow estimate 2 --plan pro`). The open issues of the queue (I-4, I-5, I-8, I-28) are not in this flow: they touch `packages/bot` and its deployment, which this release retires, and are triaged when production moves (16.5).
