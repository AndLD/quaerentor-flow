[← Development plan](../../README.md)

# Phase 17 — Payments and subscriptions: a gateway for a private person, monthly and yearly plans, the trial, promo codes, free subscriptions, the "Contact sales" plan, and billing in the cabinet (43 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Release `0.3.0` takes payments. The owner wants a gateway that a private person can use without registering a business (Q28); plans and
prices are configuration (Q29), the trial lasts a week by default (Q30), promo codes prepare the referral program of `0.4.1` (Q31), and an admin
gives a free subscription to a special user. Tried first in the gateway's test mode on the owner's machine, since the development environment (phase 19) comes later, with `0.4.2`. The gateway is Creem ([record 0009](../../cross-cutting/decisions/0009-the-payment-gateway.md)).
Release: 17.1 to 17.10, 17.12 and 17.15 in `0.3.0-dev.1`, 17.11 and 17.14 in `0.3.0`, which goes to production with buying closed; 17.13 opens it after the gateway's review ([releases](../../releases.md)).

**Execution order:** 17.1, 17.2, 17.3, then 17.4 to 17.10, 17.12 and 17.15 by their needs, then the cut of `0.3.0-dev.1`; the support of [phase 18](../phase-18-support-and-incidents/README.md); then 17.11 and 17.14, the cut of `0.3.0`, and last 17.13.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [17.1](./17.1.md) | Set up the gateway's store in test mode and prove there what record 0009 rests on, before anything is built on it | C3 | 3 | ⬜ |
| [17.2](./17.2.md) | Make plans and prices configuration: monthly and yearly, the currency, the limits of each plan, edited in the admin area | C2 | 5 | ⬜ |
| [17.3](./17.3.md) | Take subscriptions through the gateway: the checkout, the webhooks verified and idempotent, the states of a subscription, and the limits that follow it | C3 | 5 | ⬜ |
| [17.4](./17.4.md) | Give every new user a trial: a week by default, configurable, once per person | C2 | 2 | ⬜ |
| [17.5](./17.5.md) | Add promo codes: a discount or free months, their validity and number of uses, created in the admin area and entered at the checkout | C2 | 3 | ⬜ |
| [17.6](./17.6.md) | Let an admin give a user a free subscription, with or without an end, and take it back | C2 | 2 | ⬜ |
| [17.7](./17.7.md) | Show billing in the cabinet: the plan, the next payment, the receipts, the change of plan and the cancellation, replacing the stub pages | C2 | 3 | ⬜ |
| [17.8](./17.8.md) | Notify and report billing: the trial's end, a failed payment and a renewal told to the user; the subscriptions and payments seen by admins | C2 | 3 | ⬜ |
| [17.9](./17.9.md) | Let a user choose what stays active when their plan shrinks (the trial's end, a smaller plan, a payment failed): the bots, the topics and every other limited setting within the new plan, the rest paused and never deleted | C2 | 3 | ⬜ |
| [17.10](./17.10.md) | Add the "Contact sales" plan: its card hidden by default and shown by an admin switch, a contact form, and a custom plan an admin gives the customer | C2 | 2 | ⬜ |
| [17.11](./17.11.md) | Make the website ready for the gateway's review: the real prices, the refund policy, the terms of payment, the address of support, and a way in for the reviewer | C2 | 3 | ⬜ |
| [17.12](./17.12.md) | Compare the subscriptions with the gateway once a day, and repair what a lost webhook left behind | C2 | 2 | ⬜ |
| [17.13](./17.13.md) | Pass the gateway's review and open buying on production: the live store, one real payment, its refund, and the switch | C2 | 2 | ⬜ |
| [17.14](./17.14.md) | Put the payments on production with buying closed: the deployment knows the gateway's settings, works with none of them, and the live site shows the prices and sells nothing | C2 | 2 | ⬜ |
| [17.15](./17.15.md) | Give the admins a page of test payments: the plans bought, changed and cancelled in the gateway's test mode on production, beside the live one | C3 | 3 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** On the owner's machine a user subscribes monthly and yearly in the gateway's test mode, the limits follow the plan, a renewal and a
cancellation are taken from the gateway's webhooks; a new user's trial ends after its configured days; a promo code lowers the price; an admin
gives a user a free subscription; the stub pages of 14.7 are gone; a webhook that never came is made up for within a day; the gateway has approved the store; an admin buys, changes and ends a plan on production in the test mode, and buying is opened and closed in the admin area; the owner accepts it with a real payment on production.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
