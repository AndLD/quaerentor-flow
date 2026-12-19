[← Flows](./README.md)

# Flow 5 — Fixes of the first version

**Releases:** `0.1.1` · **Needs:** flow 1 · **Log:** [`flow-5-fixes-of-the-first-version.log.md`](./flow-5-fixes-of-the-first-version.log.md)

Delivers release `0.1.1` of the [releases file](../releases.md): the fixes of what the owner found in the runs of `0.1.0` on the VM, built, cut and deployed to the owner's channel before the development of `0.2.0` starts, so flow 2 needs this flow. The blocker comes first (the runs failed on Gemini's tokens a minute), then the post that published only its first message, then the owner's requests. Planned on 2026-12-12 at the owner's request; its numbering follows the flows that existed, its order follows flow 1.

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
| 1 | tasks | `0.1.1` | — | the owner's reading of the analyses of I-35 and I-33 before their fixes | 13 | 3.3% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 2 | cut | `0.1.1` | 1 | D3: the final cut, whose merge into `main` deploys the release to the VM | 1 | 0.7% | Sonnet 5.5 | ✅ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.

After the deployment, the next scheduled runs on the VM are what the issues' checks on the VM read (I-33, I-34, I-35, I-36); their results go into the issues' logs.
