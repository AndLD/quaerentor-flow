[← Flows](./README.md)

# Flow 3 — Payments and support

**Releases:** `0.3.0-dev.1`, `0.3.0` · **Needs:** flow 6 · **Log:** [`flow-3-payments-and-support.log.md`](./flow-3-payments-and-support.log.md)

Delivers release `0.3.0` of the [releases file](../releases.md): first payments and subscriptions, then support and incidents, each closed by its cut, with the service's own emails through Amazon SES (16.7) as the last work before the cut of `0.3.0`, since the sign-up opens to everyone after it; it came from flow 6 on 2026-12-27 (the owner). The shared bots, which came between the two, are `0.2.11` in [flow 6](./flow-6-service-opened-to-everyone.md) since 2026-12-27 (the owner). The hosted development environment, which was its first part, comes last in [flow 4](./flow-4-telegram-referrals-environments.md) since 2026-12-27 (the owner), so payments are tried in the gateway's test mode on the owner's machine and then by one real payment on production. Each phase starts with its design record, which stops for the owner. Planned on 2026-12-09; the owner has not approved it yet.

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
| 3 | tasks | `17.1`, `17.2`, `17.3`, `17.4`, `17.5`, `17.6`, `17.7`, `17.8`, `17.9`, `17.10`, `17.12`, `17.15` | — | the owner's sign-in at the gateway in test mode (17.1) | 36 | 9% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 4 | cut | `0.3.0-dev.1` | 3 | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 5 | tasks | `18.1`, `18.2`, `18.3`, `18.4`, `18.5`, `18.6`, `18.7`, `18.8` | 4 | the owner's acceptance of record 0010 (18.1), and the mailbox of support (18.8) | 20 | 5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 5b | tasks | `16.7` | 5 | the owner's sitting in AWS, and AWS's answer | 3 | 0.8% | Sonnet 5.5 at high effort | ⬜ |
| 5c | tasks | `I-251`, `I-252`, `16.14`, `17.11`, `17.14` | 5 | the owner's sitting in Google's console (16.14); the review of the brand holds up nothing | 14 | 3.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 6 | cut | `0.3.0` | 5, 5b, 5c | D3: the final cut, to production with buying closed | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 7 | tasks | `17.13` | 6 | the owner's sitting at the gateway (identity, payout account, the request), the gateway's answer, and a real payment on production; then the owner opens buying and switches the waiting list off | 2 | 0.5% | Sonnet 5.5 | ⬜ |

The support is built before the gateway's review (the owner, 2026-12-31), so the payments and the support go to production together in `0.3.0`, with buying closed; the review of the live site and the opening of buying come after it (step 7, [record 0009](../cross-cutting/decisions/0009-the-payment-gateway.md)). The emails (5b) come right after the support, so that it answers from its own address; AWS's answer may take days, so step 5c does not wait for it, except 16.14, whose plan touches the same user pool. The steps begin at 3: the steps 1 and 2 were the development environment, now in flow 4; the steps 4b to 4d were the shared bots, now in flow 6. The ids are kept, since the log names them. Step 5b (16.7) was step 11 of flow 6: its code is merged, and the owner's sitting is left, by [the guide](../../operations/identity.md#12-the-emails-through-amazon-ses-the-owners-sitting-task-167). It may be done earlier, at the owner's word.

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.
