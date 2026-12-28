[← Development plan](../../README.md)

# Phase 20 — Referral program: partners, their links carrying a promo code, the tracking of clicks, sign-ups and payments, and the partners' rewards (14 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Release `0.4.1` lets partners bring users: a partner's link carries a promo code (phase 17), and the service tracks what each link brings and
what the partner earns. Who a partner is, what they earn and how long a link counts is Q35 (record 0012). Release: `0.4.1` ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [20.1](./20.1.md) | Design record 0012 — the referral program: who is a partner, the rewards of both sides, the window and model of attribution, the payouts, and the guards against abuse | C3 | 2 | ⬜ |
| [20.2](./20.2.md) | Create partners and their links: a link that carries a promo code, made by an admin, or by the partner when the admin's switch makes the program public (Q35) | C2 | 3 | ⬜ |
| [20.3](./20.3.md) | Track what a link brings: the click, the sign-up, the trial and the payments, within the window of record 0012 | C3 | 3 | ⬜ |
| [20.4](./20.4.md) | Show a partner their links and results in the cabinet: clicks, sign-ups, payments and rewards | C2 | 3 | ⬜ |
| [20.5](./20.5.md) | Give and report the rewards: each partner's rewards by record 0012, and the program's figures for admins | C2 | 3 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A partner's link opened in a new browser, followed by a sign-up and a payment within the window, is counted to that partner with its promo
code applied; the partner sees their clicks, sign-ups, payments and rewards in the cabinet; an admin sees every partner's figures; a self-referral
is refused.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
