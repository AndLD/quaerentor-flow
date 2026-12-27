[← Flows](./README.md)

# Flow 3 — Payments, shared bots and support

**Releases:** `0.3.0-dev.1`, `0.3.0-dev.2`, `0.3.0` · **Needs:** flow 6 · **Log:** [`flow-3-payments-and-support.log.md`](./flow-3-payments-and-support.log.md)

Delivers release `0.3.0` of the [releases file](../releases.md): first payments and subscriptions, then shared bots, then support and incidents, each closed by its cut. The hosted development environment, which was its first part, comes last in [flow 4](./flow-4-telegram-referrals-environments.md) since 2026-12-27 (the owner), so payments are tried in the gateway's test mode on the owner's machine and then by one real payment on production. Each phase but that of the shared bots starts with its design record, which stops for the owner. Planned on 2026-12-09; the owner has not approved it yet.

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
| 3 | tasks | `0.3.0-dev.1` | — | the owner's acceptance of record 0009 (17.1) and a real payment on production | 31 | 7.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 4 | cut | `0.3.0-dev.1` | 3 | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 4b | tasks | `22.1`, `22.2`, `22.3` | 4 | — | 10 | 2.5% | Sonnet 5.5 at high effort, reviews by Opus 5.5 | ⬜ |
| 4c | tasks | `22.4`, `22.5`, `22.6` | 4b | — | 13 | 3.3% | Sonnet 5.5 at high effort, reviews by Opus 5.5 | ⬜ |
| 4d | cut | `0.3.0-dev.2` | 4c | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 5 | tasks | `0.3.0` | 4d | the owner's acceptance of record 0010 (18.1) | 18 | 4.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 6 | cut | `0.3.0` | 5 | D3: the final cut; after its deployment the owner switches the waiting list off | 1 | 0.7% | Sonnet 5.5 | ⬜ |

The steps begin at 3: the steps 1 and 2 were the development environment, now in flow 4. The ids are kept, since the log names them.

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.
