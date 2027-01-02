[← Flows](./README.md)

# Flow 3 — Payments and support

**Releases:** `0.3.0`, `0.3.1`, `0.3.2`, `0.3.3` · **Needs:** flow 6 · **Log:** [`flow-3-payments-and-support.log.md`](./flow-3-payments-and-support.log.md)

Delivers the releases `0.3.0` (payments), `0.3.1` (support), `0.3.2` (the opening made ready) and `0.3.3` (the owner's findings in the admin area) of the [releases file](../releases.md), each on production by its cut, so that the owner tries each part there (the owner, 2026-12-31). The service's own emails through Amazon SES (16.7) come with the support; it came from flow 6 on 2026-12-27 (the owner). The shared bots, which came between the two, are `0.2.11` in [flow 6](./flow-6-service-opened-to-everyone.md) since 2026-12-27 (the owner). The hosted development environment, which was its first part, comes last in [flow 4](./flow-4-telegram-referrals-environments.md) since 2026-12-27 (the owner), so payments are tried in the gateway's test mode on the owner's machine and then by one real payment on production. The design records are settled with the owner before the start (0009 and 0010 are accepted), so that no phase stops for one. Planned on 2026-12-09. **Approved by the owner on 2027-01-01 up to the cut of `0.3.0`** (steps 3 and 4), by waves, after `0.2.17` is on production, and **on 2027-01-02 up to the cut of `0.3.1`** (steps 5, 5b and 6), on the same terms; **on 2027-01-02, in the evening, `0.3.2` with its cut** (steps 7 and 8), by steps and not by waves, with the weekly usage up to 98%; `0.3.3` starts only at their next word.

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
    "stopAt": { "fiveHour": 95, "weekly": 98 },
    "safetyFactor": 1.2,
    "maxWaitMinutes": 300
  }
}
```

## Steps

| # | Kind | Scope | Needs | Stops for | SP | Est. usage | Model | State |
| - | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |
| 3 | tasks | `17.1`, `17.2`, `17.3`, `17.4`, `17.5`, `17.6`, `17.7`, `17.8`, `17.9`, `17.10`, `17.12`, `17.15`, `17.14` | — | — | 38 | 9.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 4 | cut | `0.3.0` | 3 | D3: the payments go to production with buying closed; the owner tries them on the page of test payments | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 5 | tasks | `18.1`, `18.2`, `18.3`, `18.4`, `18.5`, `18.6`, `18.7`, `18.8`, `18.9` | 4 | — | 23 | 5.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 5b | tasks | `I-253`, `16.7`, `I-256` | 4 | — | 8 | 2% | Sonnet 5.5 at high effort, a review by Opus 5.5 of I-253 | ✅ |
| 6 | cut | `0.3.1` | 5, 5b | D3: the support goes to production | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 7 | tasks | `I-251`, `I-252`, `16.14`, `17.11`, `I-262` | 6 | — (the sitting is made before the start; the review of the brand holds up nothing) | 14 | 3.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | 🟡 |
| 8 | cut | `0.3.2` | 7 | D3: the site is ready for the gateway's review, with buying closed | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 9 | tasks | `17.13` | 8 | the owner's sitting at the gateway (identity, payout account, the request), the gateway's answer, and a real payment on production; then the owner opens buying | 2 | 0.5% | Sonnet 5.5 | ⬜ |
| 10 | tasks | `21.17`, `16.9` | 8 | — (closed by the owner on 2027-01-01; they still switch the waiting list off themselves) | 4 | 1% | Sonnet 5.5 at high effort | ✅ |
| 11 | tasks | `I-257`, `I-258`, `I-259`, `I-260`, `I-261` | 8 | — | 8 | 2% | Sonnet 5.5 at high effort | ⬜ |
| 12 | cut | `0.3.3` | 11 | D3: the findings of the owner go to production | 1 | 0.7% | Sonnet 5.5 | ⬜ |

### Two stops, both at the end

The owner wants the development as seamless as it can be (2026-12-31). Of ten points where the work would have waited for them, two are left: the sitting at the gateway with its review, and the real payment with the opening of buying (step 9). The acceptance (step 10) goes on beside them.

**Prepared before the start,** at the owner's convenience and in any order; the first two wait for somebody's answer, so they come first:

| What | Whose part | Task |
| ---- | ---------- | ---- |
| The emails through Amazon SES: the sign-in to AWS, the word on the plan, the DNS records, the request for production access; after AWS's answer the switch of the codes. **Begun** on 2026-12-31: what AWS needs is made | the owner; an agent prepares the plan and the text | 16.7 |
| The sign-in with Google: published, the domain proved, `auth.quaerentor.com` with its DNS records and its address in Google's client, then the review of the brand. **Begun** on 2026-12-31: the domain is proved to Google, and production signs in through `auth.quaerentor.com`; left are the publishing of the app and the review of the brand, made in one sitting after 18.9 and I-251 are on production | the owner; an agent does the Terraform | 16.14 |
| The gateway's account and test store, its test key in the owner's local file, sent on by the script that prints names only. **Done** on 2026-12-31: the test store is made and is empty, the gateway's command line on the owner's machine is signed in to it, and the key is in the owner's local file `deploy/service/.env.creem` (`CREEM_TEST_API_KEY`), which no agent opens | the owner | 17.1, 17.14 |
| Sentry's free account, in its EU region, with its address for the errors in the same file. **Done** on 2026-12-31: the project `quaerentor` is made in an organization of the EU region and is empty; its address is read from Sentry when 18.7 needs it | the owner; an agent made the project | 18.7 |
| The design of the support and the incidents (record 0010): **done** on 2026-12-31 | the owner; an agent wrote it | 18.1 |

**On the way:**

- **The owner's tests on production hold up no release.** What they find is an issue of the next release; only a fault that harms the users who are there comes at once, as a hotfix.
- **An answer of the gateway that does not fit a rule of [billing](../../product/billing.md)** (17.1) is decided by the orchestrator, for what is safest for the buyer: never charged more or sooner than they were told. It is logged for the owner to read.
- **An outside service that is late or refuses** holds up its own part alone, which comes with a later release.
- **A limit of the usage pauses the work** until its window resets, and then it goes on.
- **What still stops it:** a fault on production that needs the owner, a sign-in that has ended, and what the entry file keeps for the owner. The word that starts the flow says whether it covers the merges into `main` and the deployments of all three releases.

Each release is a full one, since a development version is not deployed: only `main` goes to production. The gateway approves a store only by its live site with its prices and its support, so buying stays closed until step 9 ([record 0009](../cross-cutting/decisions/0009-the-payment-gateway.md)). If AWS is late with 5b, `0.3.1` is cut without it, as 16.7 says. A cut restarts the service, so it is made away from the runs of the bots; the bot of `0.1.1` is not touched by it. The steps begin at 3: the steps 1 and 2 were the development environment, now in flow 4; the steps 4b to 4d were the shared bots, now in flow 6. The ids are kept, since the log names them. The steps 6 to 9 were numbered anew on 2026-12-31, before anything was started. The steps 11 and 12 were added on 2027-01-02 (the owner); they wait for `0.3.2` alone, not for the gateway's review (step 9). Step 5b (16.7) was step 11 of flow 6: its code is merged, and the owner's sitting is left, by [the guide](../../operations/identity.md#12-the-emails-through-amazon-ses-the-owners-sitting-task-167). It may be done earlier, at the owner's word.

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.
