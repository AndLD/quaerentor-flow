[← Product specification](./README.md)

# Plans and limits

What a user may do is set by their **plan**, and an admin may raise a **limit** for one user. How a user pays for a plan is in [billing](./billing.md).

## The plans

Four plans. The admins edit each of them: its name, its limits, its prices, whether it is shown, and its order.

| Plan | Price | Bots | Topics of a bot | Runs in 24 hours | Fixed items of a bot | Guests of a bot | Retention period |
| ---- | ----- | ---- | --------------- | ---------------- | -------------------- | --------------- | ---------------- |
| **Free** | – | 1 | 2 | 2 | 0 | 1 | 14 days |
| **Plus** | $3 a month or $18 a year | 2 | 10 | 5 | 3 | 3 | 30 days |
| **Pro** | $7 a month or $42 a year | 5 | 12 | 5 | 5 | 10 | 60 days |
| **Contact sales** | agreed | – | – | – | – | – | – |

- The topics and the fixed items are counted per bot; a topic has at most 5 queries.
- The guests are the people a bot is [shared with](./bots.md#sharing-a-bot), the invitations that wait included.
- A year costs 50% of twelve months.
- **Contact sales** is a card hidden by default, shown by a switch of the admins, which opens a contact form. An admin then gives that customer
  a **custom plan**, and may give a user a plan for free.
- A user who pays nothing is on the Free plan.

## How the limits are counted

- The scheduled runs, the manual runs and the previews of all of a user's bots count together against the runs of the plan, over a **rolling
  24 hours**, not a calendar day.
- Two scheduled runs of one bot are at least **2 hours** apart, on every plan.
- A run the limit refuses does not start, and the user is told; the home page of the cabinet shows the runs left.
- The tests of the [data requests](./data-requests.md#defining-a-request) are counted against a small daily limit of their own.
- An admin may raise any limit for one user, the limits of data requests included; the user is told ([notifications](./notifications.md#for-a-user)).

## A smaller plan

When an account moves to a smaller plan (at the end of a [trial](./billing.md#the-trial) without a payment, or by a change of plan), the user
picks what stays active within that plan's limits: which bots, which topics, and every other limited setting. The rest is paused, never
deleted, and comes back when the plan allows it again.
