[← Product specification](./README.md)

# Billing

How a user pays for a [plan](./plans-and-limits.md#the-plans): the subscriptions, the trial and the promo codes. In the service's first version
the plans and the payment are stub pages that show the plans and take no payment.

## Payments

- A user subscribes to a plan monthly or yearly through a **payment gateway** that is the **seller of record**: it takes the payment, the VAT and
  the sales tax, the refunds and the disputes, so the operator needs no registered business. The service holds no card.
- Prices are set and paid in **USD**, with the tax included; no local price is shown.
- **The checkout** is the website's page of a plan: a signed-in user chooses a month or a year at the price shown and is sent to the gateway's own page, which takes the card and is in the browser's language where the gateway has it (it has no Ukrainian, and the page says so). The gateway sends the buyer back to the plans page, which says that the plan begins once the payment is confirmed. An account holds **one subscription** at a time: a user who has one changes its plan instead of buying a second.
- **Which plan is bigger:** the one whose month costs more; for the same plan, a year is bigger than a month.
- **A bigger plan,** or a year instead of a month, begins at once: the user pays the difference for what is left of the paid period.
- **A smaller plan,** or a month instead of a year, begins at the end of the paid period; nothing is given back, and until then the user may take the change back. A cancellation works the same way: the plan stays to the end of the paid period, then the account is on the Free plan.
- **A renewal that fails** keeps the plan while the gateway tries again, and the user is told to change the card. When the tries end, the account drops to the Free plan, and the user chooses what stays active ([a smaller plan](./plans-and-limits.md#a-smaller-plan)).
- **Deleting the account** cancels the subscription at once, when the deletion is asked for; an account that is kept after all is on the Free plan until the user subscribes again.
- **A daily comparison** with the gateway makes up for a webhook that was lost (the gateway tries one for about 7 hours and then never again). Once a day, at a quiet hour of the night (2:47 UTC, away from the library's 4:00), the service reads each subscription that holds a plan in the gateway's store **of its own mode** (test or live, each apart), and one whose state, plan or end of the paid period differs is brought to the gateway's by the same handlers as a webhook, so that a repair and a late webhook together change nothing twice: a renewal, a cancellation, a failed renewal, an end, a refund or a dispute that no webhook told (a refund or a dispute ends the plan at once, as its webhook does). What it repaired is logged and told to the admins with the permission to manage buying, by a kind of message of the alarm chat of its own (it has a switch like the others). **A subscription known to one side only** (the gateway has none of it, or the service has none of the gateway's) is told and never changed by itself. **A gateway that does not answer, or answers in part,** changes no plan: what could not be read is left as it was and read again the next day. With no gateway set the job does nothing and tells nobody. One pass runs at a time. An admin with that permission may start the comparison at once for one user.
- **Buying has a switch** in the admin area: closed, open for the people with a chosen tag, or open to everyone. While it is closed the prices are shown and nobody can pay. The change holds at once, with no deployment.
- **Test payments:** an admin with the permission has a page where the plans are bought, changed and cancelled in the gateway's test mode, with no real money, whatever the switch says. A test plan holds for that admin's own account and is counted nowhere.
- The gateway takes no payment from some countries and regions, among them Crimea and the Donetsk, Luhansk, Kherson and Zaporizhzhia regions; the pricing page and the checkout say so before the payment.
- A changed price is announced **30 days** ahead and applies only to new subscriptions. **A price is never edited:** the service keeps each price of a plan for a month and for a year as a record of its own; a change retires the current one and makes a new one (at the gateway too, through the port), and a subscription holds the price it began at, so a later change never reaches it. What an admin sets on the page Plans is in [the administration](./administration.md#the-pages-of-the-admin-area).
- The first payment of a subscription, and each renewal of a yearly one, may be refunded within **14 days** ([the refund policy](./website.md#the-legal-pages)); a refund ends the paid plan at once. A monthly renewal is not refunded: the user may cancel at any time.
- The website has what the gateway's review asks for: the pricing page, the terms of use, the privacy policy, the refund policy and the [address of support](./support.md#the-address-of-support).

## The plan an admin gives

- An admin with `plans.manage` gives a user any plan of the catalog **for nothing**, from the card on the user's page: a **free subscription**. It has an **end** (a time ahead, read in the admin's own time zone) or none, and stays until the admin takes it back. The Free plan is never given, since everyone has it. It is no subscription at the gateway and **counts as no payment**: the gateway is asked nothing, no receipt is made, and the user pays nothing for it. It can be the custom plan of a customer of "Contact sales" ([the plans](./plans-and-limits.md#the-plans)).
- **One rule gives every user their plan:** the biggest of what they hold, else Free. What a user holds comes from three places: a subscription at the gateway, a plan an admin gave that has not ended, and the [trial](#the-trial). From the smallest to the biggest the plans are Free, Plus, Pro and the custom plan; the custom plan is the biggest, so that **what an admin gave stays until it is taken back** and no subscription or trial takes it over. Every change (an event of the gateway, a gift, a taking back, an end that came, the end of a trial) goes through this rule, so that one never undoes another. Raising a limit for a user is apart: it changes no plan.
- A user has **one** such plan in force: giving another takes the place of the first. **An end comes by itself**: the job of the billing, which runs every few minutes, ends each plan whose time came and the user's plan follows, with nobody looking. The card keeps what was given before, and how each ended (by itself, taken back, replaced).
- **A user who pays already is a case of its own, and is never charged for what is free.** A plan is not given for nothing to a user who pays for one as big (nothing would be gained), nor the custom plan to a user who pays, since it gives less than what they pay for: the admin ends their subscription first. A bigger plan than the one they pay may be given; it outweighs it while it lasts, their own subscription goes on, and when the gift ends they are on what they pay for. While a plan is given, **a checkout or a change to a plan as big** is refused with the reason, so that nobody pays for what they have; a smaller plan, a cancellation and a bigger plan than the one given stay open.
- Each gift and each taking back is a line of the [audit log](./administration.md).

## The trial

- A new account may try Pro for **7 days**, without a card. The service runs the trial itself; it is not a subscription at the gateway.
- **It can be started only once buying is open for that user** ([the switch](#payments)), so that nobody spends it before they can pay. Until then the pricing page and the cabinet say that it comes with the opening. The user starts it by a press, and an account made before the opening has it too.
- One trial per account. A trial that has begun runs to its end even if buying is closed again. A person who holds Pro or a bigger plan already has no trial to start.
- **The length is a week** until an admin with `buying.manage` sets it (from 1 to 90 days) on the page Buying; a change holds for the trials that begin after it, and one that runs keeps its end.
- The trial is one more source of the [plan of an account](./plans-and-limits.md#the-plans): an account is on the biggest plan it holds, so a trial never lowers a subscription or a plan an admin gave. It is kept by the service in its own record, never at the gateway.
- The user gets an email 3 days before the trial ends and on its last day (a trial of fewer days is told only on its last day), in their language, by the service's own sender and by their [settings of notifications](./notifications.md); the website's list has the same two notices. A notice is told once and only within its own day.
- **Before the start the trial's card says** that at its end the account is held to the limits of the Free plan, also one that is over them today, and that the user then chooses what stays active.
- At its end without a payment the account drops to the Free plan within minutes, and the user chooses what stays active ([a smaller plan](./plans-and-limits.md#a-smaller-plan)). Until the user chooses, the oldest bot and its first topics stay active and the rest is paused, never deleted, and the user is told once where to choose.
- An admin tries the trial on the [page of test payments](#payments) at any time, whatever the switch says; it holds the plan while it runs, uses up none of their own, and is told to nobody.

## Promo codes

- A **promo code** gives a percent off, a fixed amount off, or free months (100% off for some months).
- It applies to the first payment, to a number of payments, or to every payment; it has a usage limit and an expiry date.
- A user uses a code once; a subscription takes one code. A code may follow the trial, and then applies to the first paid period.
- The codes are kept by the service, not by the gateway; the admins create and manage them. A user enters a code on the service's own page, before the checkout.
- The [referral program](./referrals.md) gives its new users a promo code's discount.
