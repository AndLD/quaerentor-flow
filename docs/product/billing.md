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
- **A renewal that fails** keeps the plan while the gateway tries again, and the user is told to change the card. When the tries end, the account drops to the Free plan ([a smaller plan](./plans-and-limits.md#a-smaller-plan)).
- **Deleting the account** cancels the subscription at once, when the deletion is asked for; an account that is kept after all is on the Free plan until the user subscribes again.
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
- At its end without a payment the account drops to the Free plan within minutes, and the user chooses what stays active ([a smaller plan](./plans-and-limits.md#a-smaller-plan)). Until the user chooses, nothing is paused or deleted by the trial's end itself.
- An admin tries the trial on the [page of test payments](#payments) at any time, whatever the switch says; it holds the plan while it runs, uses up none of their own, and is told to nobody.

## Promo codes

- A **promo code** gives a percent off, a fixed amount off, or free months (100% off for some months).
- It applies to the first payment, to a number of payments, or to every payment; it has a usage limit and an expiry date.
- A user uses a code once; a subscription takes one code. A code may follow the trial, and then applies to the first paid period.
- The codes are kept by the service, not by the gateway; the admins create and manage them. A user enters a code on the service's own page, before the checkout.
- **What a code is:** a name (letters, digits, a hyphen and an underscore, in any case), a percent off (1 to 100), cents off, or free months (1 to 24), and the payments it applies to: the first, a number of them (2 to 36) or every one. **Free months** are the first payments of a monthly plan, as many as the months; a yearly plan's first year loses that share of twelve months. A code's discount never changes once it is made: an admin may switch it off and on, move its end date, its number of uses and its note.
- **The rules are the service's:** a code that is unknown, switched off, expired or used up is told alike ("this code does not work"), so that a guess learns nothing; a user who used a code is told so. A user uses a code once. A code's number of uses counts **a payment that is confirmed**: the checkout that takes a code holds one of its uses for an hour (or until the code ends), a checkout that is left gives it back by that time, so it is never used up by one nobody paid; two checkouts made at the same moment never take the last use both. Each use keeps the mode of its payment, test or live, so that the test ones can be left out of the counts later.
- **The guessing of codes is limited:** a user who tries five wrong codes in ten minutes is not looked at for the rest of the window, whatever code they type, and all users together are held to a number of wrong codes in the window.
- **At the gateway:** the checkout's field for a discount cannot be hidden, so a code the service gave must be no word the buyer could carry there. The service makes, for each checkout that has a code, a discount of its own at the gateway: a random code, for that product, for one use, in cents off exactly as the buyer was told, ending with the hold. Nobody can get a discount at the gateway that the service did not give; a discount left by a checkout that failed ends by itself within the hour.
- **The lowest price:** the gateway takes no payment below $1.00. A code that would take a payment lower is **cut** at $1.00, the buyer is told that price on the checkout before paying, and the admin page says so. (Whether the gateway takes a free payment is one of the places that wait for the test payments of [17.15](../development-plan/phases/phase-17-payments/17.15.md); until then "free" months cost $1.00 a payment.)
- **A plan change while a discount lasts** is refused, and the buyer is told to cancel at the end of the period and buy again or to wait: the gateway may refuse such a change, and a discount bound to the old plan may not follow the new one, so the new price could come sooner or higher than told. Cancelling works. It is one rule of the gateway's adapter, turned on once a test payment shows the gateway's answer.
- The [referral program](./referrals.md) gives its new users a promo code's discount.
