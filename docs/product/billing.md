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
- **In the cabinet** the page **Plan and payments** (`/app/settings/billing`, a card of the settings page leads to it) shows the plan and where it comes from: a subscription, the Free plan, or a plan that something else gave, which has nothing to pay at the gateway and nothing to cancel. For a subscription it shows the plan, its price and the next payment with its day; a renewal that failed and is tried again; a cancelled plan with the day it ends; a smaller plan that waits, which may be taken back.
- **A change says before the press** what is charged now and what from the next period: a bigger plan begins at once and the gateway charges the difference for the days left of the paid period, never more than the price of the new plan; a smaller plan charges nothing now and begins when the paid period ends. The page offers a bigger plan only while buying is open for the user, and a smaller one always.
- **The cancellation takes two presses:** the first names the plan and the day it ends and does nothing; the second cancels, at the end of the paid period. A user with a subscription may always see it and cancel it, whatever the buying switch says; nothing is offered to buy while buying is closed for the user.
- **The card and the invoices** are on the customer's own page at the gateway, which the cabinet opens by a press (the address holds for a short time, so it is asked for at each press). The service relies on nothing else that page offers.
- **Test payments:** an admin with the permission has a page where the plans are bought, changed and cancelled in the gateway's test mode, with no real money, whatever the switch says. A test plan holds for that admin's own account and is counted nowhere.
- The gateway takes no payment from some countries and regions, among them Crimea and the Donetsk, Luhansk, Kherson and Zaporizhzhia regions; the pricing page and the checkout say so before the payment.
- A changed price is announced **30 days** ahead and applies only to new subscriptions. **A price is never edited:** the service keeps each price of a plan for a month and for a year as a record of its own; a change retires the current one and makes a new one (at the gateway too, through the port), and a subscription holds the price it began at, so a later change never reaches it. What an admin sets on the page Plans is in [the administration](./administration.md#the-pages-of-the-admin-area).
- The first payment of a subscription, and each renewal of a yearly one, may be refunded within **14 days** ([the refund policy](./website.md#the-legal-pages)); a refund ends the paid plan at once. A monthly renewal is not refunded: the user may cancel at any time.
- The website has what the gateway's review asks for: the pricing page, the terms of use, the privacy policy, the refund policy and the [address of support](./support.md#the-address-of-support).

## The trial

- A new account may try Pro for **7 days**, without a card. The service runs the trial itself; it is not a subscription at the gateway.
- **It can be started only once buying is open for that user** ([the switch](#payments)), so that nobody spends it before they can pay. Until then the pricing page and the cabinet say that it comes with the opening. The user starts it by a press, and an account made before the opening has it too.
- One trial per account. A trial that has begun runs to its end even if buying is closed again.
- The user gets an email 3 days before the trial ends and on its last day.
- At its end without a payment the account drops to the Free plan, and the user chooses what stays active ([a smaller plan](./plans-and-limits.md#a-smaller-plan)).

## Promo codes

- A **promo code** gives a percent off, a fixed amount off, or free months (100% off for some months).
- It applies to the first payment, to a number of payments, or to every payment; it has a usage limit and an expiry date.
- A user uses a code once; a subscription takes one code. A code may follow the trial, and then applies to the first paid period.
- The codes are kept by the service, not by the gateway; the admins create and manage them. A user enters a code on the service's own page, before the checkout.
- The [referral program](./referrals.md) gives its new users a promo code's discount.
