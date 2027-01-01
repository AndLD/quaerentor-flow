[← Design records](./README.md)

# 0009 — The payment gateway: Creem as the seller of record, behind the `PaymentGateway` port, with the trial, the limits and the promo codes kept by the service

**Status:** accepted · **Date:** 2026-12-31 · **Deciders:** the owner (chose Creem and agreed to the rules below on 2026-12-31); written by the orchestrator of flow 6

## Context

The plans of `0.3.0` need a gateway that sells subscriptions for a private person with no registered business ([billing](../../../product/billing.md)). [Record 0002](./0002-architecture-of-the-service.md) named Paddle as the first adapter of the port; no code of either exists. Read in Creem's documentation on 2026-12-31, and in the answers of its support to the owner:

- **Who may sell:** a private person in Ukraine may, paid out to a personal bank account. A store is approved only by a review of the live site and product; nothing is approved before it. A rejected store cannot ask again.
- **What it does:** monthly and yearly subscriptions, prices in USD or EUR, the tax inside the price, discounts by a percent or an amount for one payment, some months or for good, a customer portal, invoices, signed webhooks, and a test mode that is a separate environment with its own keys and data.
- **What it costs:** 3.9% and $0.40 a sale, not given back with a refund; $25 for each dispute. A payout needs a balance of $50.
- **What limits us:** a plan change takes effect at once, never at the end of the period, and may be refused while a discount is active; a changed price reaches new checkouts only; a webhook is tried five times, the last about 6.5 hours after the first; no payment is taken from 32 countries and regions, among them Crimea and the Donetsk, Luhansk, Kherson and Zaporizhzhia regions.

## Options

1. **Creem,** a seller of record: takes a private person, has all of the above, and its support finds the product acceptable. It is young, its reviews are mixed, and some tell of money held.
2. **Paddle,** the seller of record that record 0002 named: not compared again; it stays a candidate for a second adapter.
3. **A gateway that is not the seller of record:** the taxes of every buyer's country, the invoices and the disputes would be the operator's.

## Decision

**Option 1, behind a port that keeps nothing of Creem's outside its adapter.**

- **The port speaks the service's words:** make a checkout for a plan and a period, change a plan, cancel, open the customer's own page at the gateway, make a price, read a subscription, refund; and turn a webhook into the service's own events. Creem's SDK, names, states and ids of products are known to the adapter alone, which the lint rule of the ports holds.
- **A subscription records which gateway it is at,** with the ids of the customer and the subscription there, so two gateways may serve at once: new subscriptions go to the new one while the old ones run out. **What a switch does not carry over is the saved cards:** the subscribers would most likely have to subscribe again.
- **The service keeps the trial, the limits of a plan, the promo codes and the state it acts on;** the gateway takes the money and tells what happened. A webhook is checked by its signature on the raw body, stored, answered, and only then handled, once for each event id and in any order.
- **The webhooks are not the only source:** once a day the service compares its subscriptions with the gateway's (17.12), since a webhook that found no one for 7 hours never comes again.
- **The billing rules** are in the [specification](../../../product/billing.md#payments): USD only; a bigger plan at once, a smaller one at the end of the paid period; the plan kept while a failed renewal is tried again.
- **Buying has a switch in the admin area, off by default.** The payments are deployed to production with it off, so that the review sees a live site with its prices, and it is switched on after the approval.
- **The store is set up by the agent** through Creem's MCP server or command line, in test mode, and copied to live from there. The owner makes the account, signs in, passes the identity check, gives the payout account and sends the request for the review.

## Consequences

- **Easier:** no card, tax or invoice in the service; the whole flow is tried without an approval; the webhooks reach the owner's machine by the gateway's own command line, with no tunnel.
- **Harder:** the service itself makes a smaller plan wait for the end of the period, and holds the failed renewals in its tests by webhooks of its own making, since the test cards only succeed or fail at the checkout.
- **To be proved in the test store before anything is built on it** ([17.1](../../phases/phase-17-payments/17.1.md)): a plan change with a discount active and between a month and a year, how long a failed renewal is tried, and whether the checkout's own field for a discount can be hidden.
- **What changes later is told to the gateway first:** its rules on what may be sold also cover AI credits and the full text of others' articles; neither is sold or read today.
- **Risks:** [R16](../risk-register.md), the review refuses the store; [R29](../risk-register.md), the gateway holds the money or closes the store.
- **Done by:** [phase 17](../../phases/phase-17-payments/README.md) and [18.8](../../phases/phase-18-support-and-incidents/18.8.md).

## Cited by

[Phase 17](../../phases/phase-17-payments/README.md), [billing](../../../product/billing.md).
