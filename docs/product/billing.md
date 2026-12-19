[← Product specification](./README.md)

# Billing

How a user pays for a [plan](./plans-and-limits.md#the-plans): the subscriptions, the trial and the promo codes. In the service's first version
the plans and the payment are stub pages that show the plans and take no payment.

## Payments

- A user subscribes to a plan monthly or yearly through a **payment gateway** that is the **seller of record**: it takes the payment, the VAT and
  the sales tax, the refunds and the disputes, so the operator needs no registered business. The service holds no card.
- Prices are set in USD with the tax included; the gateway shows each buyer a local price.
- A changed price is announced **30 days** ahead and applies only to new subscriptions.
- A payment may be refunded within **14 days** ([the refund policy](./website.md#the-legal-pages)).
- The website has what the gateway's review asks for: the pricing page, the terms of use, the privacy policy and the refund policy.

## The trial

- A new account may try Pro for **7 days**, without a card. The service runs the trial itself; it is not a subscription at the gateway.
- One trial per account.
- The user gets an email 3 days before the trial ends and on its last day.
- At its end without a payment the account drops to the Free plan, and the user chooses what stays active ([a smaller plan](./plans-and-limits.md#a-smaller-plan)).

## Promo codes

- A **promo code** gives a percent off, a fixed amount off, or free months (100% off for some months).
- It applies to the first payment, to a number of payments, or to every payment; it has a usage limit and an expiry date.
- A user uses a code once; a subscription takes one code. A code may follow the trial, and then applies to the first paid period.
- The codes are kept by the service, not by the gateway; the admins create and manage them.
- The [referral program](./referrals.md) gives its new users a promo code's discount.
