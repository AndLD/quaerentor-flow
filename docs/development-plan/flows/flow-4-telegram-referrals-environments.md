[← Flows](./README.md)

# Flow 4 — Telegram channels as sources, the referral program and the development environment

**Releases:** `0.4.0`, `0.4.1`, `0.4.2` · **Needs:** flow 3 · **Log:** [`flow-4-telegram-referrals-environments.log.md`](./flow-4-telegram-referrals-environments.log.md)

Delivers three releases of the [releases file](../releases.md), in the order that the owner gave on 2026-12-27, each closed by its cut:

1. `0.4.0`, a bot reads Telegram channels (phase 23). All three ways are built: the owner decided it on 2026-12-30 and accepts the risk of Telegram's terms. The design record (23.1) holds the warning and that decision, and stops for the owner only for how a connected account is guarded. It was `0.2.11`, in a flow 7 of its own, until 2026-12-27: that flow never started, its steps are the steps 1 to 6 here, its decisions are in this flow's log, and its number is not used again. The queue, the limits and the fetchers that it reads through come with `0.2.15` (phase 28, [flow 6](./flow-6-service-opened-to-everyone.md)) and are not built here.
2. `0.4.1`, the referral program (phase 20), on the promo codes of `0.3.0`. Its design record (20.1) stops for the owner.
3. `0.4.2`, the hosted development environment and the free domains (phase 19), which was the first part of `0.3.0` until 2026-12-27. Its design record (19.1) stops for the owner.

The owner has asked for the order, and has not approved the start yet.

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
| 1 | tasks | `23.1` | — | the owner's acceptance of record 0014: how a connected account is guarded (ways 2 and 3 are decided) | 2 | 0.5% | Sonnet 5.5 at high effort | ⬜ |
| 2 | tasks | `23.2`, `23.8`, `23.3` | 1 | the owner's confirmation of the server of the fetcher in Oracle's cloud (23.8) | 9 | 2.3% | Sonnet 5.5 at high effort | ⬜ |
| 3 | tasks | `23.4` | 2 | — | 2 | 0.5% | Sonnet 5.5 at high effort | ⬜ |
| 4 | tasks | `23.5`, `23.6`, `23.9` | 2 | — | 11 | 6.6% | Opus 5.5 at high effort | ⬜ |
| 5 | tasks | `23.7` | 3, 4 | — | 2 | 0.5% | Sonnet 5.5 at high effort | ⬜ |
| 6 | cut | `0.4.0` | 5 | D3: the final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 7 | tasks | `0.4.1` | 6 | the owner's acceptance of record 0012 (20.1) | 14 | 3.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 8 | cut | `0.4.1` | 7 | D3: the final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 9 | tasks | `0.4.2` | 8 | the owner's acceptance of record 0011 (19.1) and the confirmations in the clouds | 11 | 2.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 10 | cut | `0.4.2` | 9 | D3: the final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.

The steps 1 to 5 run as [flow 2 says](./flow-2-service-for-many-users.md#how-the-steps-run-since-step-8d), with a review by Opus of 23.8, 23.3, 23.5, 23.6 and 23.9.
