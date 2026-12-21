[← Flows](./README.md)

# Flow 3 — Payments, support and the development environment

**Releases:** `0.3.0-dev.1`, `0.3.0-dev.2`, `0.3.0-dev.3`, `0.3.0` · **Needs:** flow 7 · **Log:** [`flow-3-payments-support-environments.log.md`](./flow-3-payments-support-environments.log.md)

Delivers release `0.3.0` of the [releases file](../releases.md): first the hosted development environment and the free domains (so that payments are tried there before production), then payments and subscriptions, then shared bots, then support and incidents, each closed by its cut. Each phase but that of the shared bots starts with its design record, which stops for the owner. Planned on 2026-12-09; the owner has not approved it yet.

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
| 1 | tasks | `0.3.0-dev.1` | — | the owner's acceptance of record 0011 (19.1) and the confirmations in the clouds | 11 | 2.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 2 | cut | `0.3.0-dev.1` | 1 | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 3 | tasks | `0.3.0-dev.2` | 2 | the owner's acceptance of record 0009 (17.1) and a real payment on production | 31 | 7.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 4 | cut | `0.3.0-dev.2` | 3 | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 4b | tasks | `22.1`, `22.2`, `22.3` | 4 | — | 10 | 2.5% | Sonnet 5.5 at high effort, reviews by Opus 5.5 | ⬜ |
| 4c | tasks | `22.4`, `22.5`, `22.6` | 4b | — | 13 | 3.3% | Sonnet 5.5 at high effort, reviews by Opus 5.5 | ⬜ |
| 4d | cut | `0.3.0-dev.3` | 4c | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 5 | tasks | `0.3.0` | 4d | the owner's acceptance of record 0010 (18.1) | 18 | 4.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 6 | cut | `0.3.0` | 5 | D3: the final cut; after its deployment the owner switches the waiting list off | 1 | 0.7% | Sonnet 5.5 | ⬜ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.
