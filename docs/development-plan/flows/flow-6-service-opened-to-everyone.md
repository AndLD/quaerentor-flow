[← Flows](./README.md)

# Flow 6 — The service opened to everyone

**Releases:** `0.2.1`, `0.2.2`, `0.2.3-dev.1`, `0.2.3-dev.2`, `0.2.3`, `0.2.4`, `0.2.5`, `0.2.6-dev.1`, `0.2.6` · **Needs:** flow 2 · **Log:** [`flow-6-service-opened-to-everyone.log.md`](./flow-6-service-opened-to-everyone.log.md)

Delivers what the owner moved out of `0.2.0` on 2026-12-17, in six releases of the [releases file](../releases.md): the move of the owner's channel to the service with the audit log, the notifications with the service's own email sender, the public website with the legal pages, after which the owner lets people in from the waiting list by small groups (the list is switched off with `0.3.0`, [flow 3](./flow-3-payments-support-environments.md)), the rest of the admin area, and Russian as the third language. It ends with the owner's acceptance of everything that `0.2.0` to `0.2.6` brought (16.9), which they moved here on 2026-12-19. The owner added the first result without keys (phase 21) on 2026-12-19 and gave it a release of its own, `0.2.3`, all of it ready before the public pages (`0.2.4`) are written. The fixes of what the owner finds while testing `0.2.0` join the next release that is not cut yet.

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
| 1 | tasks | `I-95`, `I-96`, `13.8`, `13.5`, `13.7` | — | — | 12 | 3% | Sonnet 5.5 at high effort | ⬜ |
| 1b | tasks | `16.5` | 1 | the owner's word that `0.1.1` is out of support, and the move of production | 3 | 1.8% | Opus 5.5 at high effort | ⬜ |
| 2 | cut | `0.2.1` | 1b | D3: a final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 3 | tasks | `15.1`, `15.7`, `15.2`, `15.3` | 2 | — | 11 | 2.8% | Sonnet 5.5 at high effort | ⬜ |
| 3b | tasks | `15.4`, `15.5`, `15.6`, `16.7` | 3 | the owner's confirmations in the clouds, AWS's production access for SES (16.7) | 11 | 2.8% | Sonnet 5.5 at high effort | ⬜ |
| 4 | cut | `0.2.2` | 3b | D3: a final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 4b | tasks | `21.1` | 4 | the owner's acceptance of record 0013 | 2 | 0.5% | Sonnet 5.5 at high effort | ⬜ |
| 4c | tasks | `21.2`, `21.3`, `21.4`, `21.16` | 4b | the owner's keys of Gemini, and the service's Telegram bot | 12 | 3% | Sonnet 5.5 at high effort | ⬜ |
| 4d | tasks | `21.9`, `21.8`, `21.5`, `21.7` | 4c | the owner's Tavily key of the service | 13 | 3.3% | Sonnet 5.5 at high effort | ⬜ |
| 4e | cut | `0.2.3-dev.1` | 4d | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 4f | tasks | `21.10`, `21.13`, `21.14`, `21.6`, `21.12` | 4e | what the owner saw with two or three people on `0.2.3-dev.1` | 15 | 3.8% | Sonnet 5.5 at high effort | ⬜ |
| 4g | cut | `0.2.3-dev.2` | 4f | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 4h | tasks | `21.17` | 4g | the acceptance | 1 | 0.3% | Sonnet 5.5 at high effort | ⬜ |
| 4i | cut | `0.2.3` | 4h | D3: a final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 5 | tasks | `14.1`, `21.11`, `14.2`, `14.3`, `14.5`, `14.8` | 4i | the owner's texts of the landing, the social project's and the legal pages (14.1, 14.2, 14.5) | 11 | 2.8% | Sonnet 5.5 at high effort | ⬜ |
| 5b | tasks | `14.4`, `14.7`, `14.12`, `14.13`, `13.16`, `14.9` | 5 | the domain's verification in Search Console (14.13) | 12 | 3% | Sonnet 5.5 at high effort | ⬜ |
| 6 | cut | `0.2.4` | 5b | D3: a final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 7 | tasks | `13.6`, `13.13`, `13.14` | 6 | — | 10 | 2.5% | Sonnet 5.5 at high effort | ⬜ |
| 7b | tasks | `13.10`, `13.11`, `13.12`, `21.15` | 7 | — | 14 | 3.5% | Sonnet 5.5 at high effort | ⬜ |
| 7c | tasks | `14.6`, `14.10`, `14.11` | 7b | — | 13 | 3.3% | Sonnet 5.5 at high effort | ⬜ |
| 8 | cut | `0.2.5` | 7c | D3: a final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 9 | tasks | `I-92`, `I-94`, `I-91` | 8 | the owner's reading of the list of outlets (I-94) and of the translation, and the plan of Terraform for the emails (I-91) | 10 | 2.5% | Sonnet 5.5 at high effort | ⬜ |
| 10 | cut | `0.2.6-dev.1` | 9 | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 11 | tasks | `16.9` | 10 | the acceptance | 3 | 0.8% | Sonnet 5.5 at high effort | ⬜ |
| 12 | cut | `0.2.6` | 11 | D3: a final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.

**The texts are in Ukrainian and English** until step 9, which adds Russian to all of them at once (I-91).

The steps run as [flow 2 says](./flow-2-service-for-many-users.md#how-the-steps-run-since-step-8d): sessions of about ten points, a hand-over at about 500,000 tokens, Opus for 16.5 alone, and a review by Opus of the changes that touch secrets, sign-in, sessions or permissions (13.11, 14.10, 15.2, 21.2, 21.3, 21.10, 21.16).
