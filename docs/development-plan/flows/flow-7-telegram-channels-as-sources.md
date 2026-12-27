[← Flows](./README.md)

# Flow 7 — Telegram channels as sources

**Releases:** `0.2.10` · **Needs:** flow 6 · **Log:** [`flow-7-telegram-channels-as-sources.log.md`](./flow-7-telegram-channels-as-sources.log.md)

Delivers release `0.2.10` (it was `0.2.8` until 2026-12-24 and `0.2.9` until 2026-12-25) of the [releases file](../releases.md), after the owner's acceptance and before `0.3.0`: a bot reads Telegram channels. Its design record (23.1) stops for the owner, who decides by it whether the ways 2 and 3 are built at all; steps 3 and 4 are left out when it says no, and the release is made with way 1. Planned on 2026-12-19 at the owner's word.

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
| 1 | tasks | `23.1` | — | the owner's acceptance of record 0014, with the answer of Telegram or of a lawyer about ways 2 and 3 | 2 | 0.5% | Sonnet 5.5 at high effort | ⬜ |
| 1a | tasks | `I-219` | — | — | 2 | 0.5% | Sonnet 5.5 at high effort | ⬜ |
| 1b | tasks | `I-220`, `I-221`, `I-222`, `I-223`, `I-224`, `I-225`, `I-226` | — | — | 9 | 2.3% | Sonnet 5.5 at high effort | ⬜ |
| 2 | tasks | `23.2`, `23.8`, `23.3` | 1 | the owner's confirmation of the reader server in Oracle's cloud (23.8) | 11 | 2.8% | Sonnet 5.5 at high effort | ⬜ |
| 3 | tasks | `23.4` | 2 | — | 3 | 0.8% | Sonnet 5.5 at high effort | ⬜ |
| 4 | tasks | `23.5`, `23.6` | 2 | — | 8 | 4.8% | Opus 5.5 at high effort | ⬜ |
| 5 | tasks | `23.7` | 3, 4 | — | 2 | 0.5% | Sonnet 5.5 at high effort | ⬜ |
| 6 | cut | `0.2.10` | 1a, 1b, 5 | D3: the final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.

The steps run as [flow 2 says](./flow-2-service-for-many-users.md#how-the-steps-run-since-step-8d), with a review by Opus of 23.8, 23.3, 23.5, 23.6 and I-219. Steps 1a and 1b need nothing of the channels, so they may run while step 1 waits for the owner; 1b holds what the owner found in `0.2.9` on 2026-12-27, each issue a pull request of its own.
