[← README](../../README.md)

# The payments: the gateway's store

How the store at Creem is kept, by [record 0009](../development-plan/cross-cutting/decisions/0009-the-payment-gateway.md) and the rules of [billing](../product/billing.md). Made in [17.1](../development-plan/phases/phase-17-payments/17.1.md); what was proved in the test store is in [its log](../development-plan/phases/phase-17-payments/17.1.log.md).

## 1. Test and live

Creem has two separate environments with their own keys and data: **test** (`https://test-api.creem.io`, pages under `creem.io/test/…`, no real money) and **live**. Everything is made and tried in test first; live is the owner's, after the review ([17.13](../development-plan/phases/phase-17-payments/17.13.md)).

The command line is `@creem_io/cli` (`npm install -g @creem_io/cli`, Node 22 or newer). The owner signs it in (`creem login`, with **Test mode** chosen: live is preselected); an agent never signs in or out. Before any write, check the environment:

```bash
creem whoami --json
```

It must say `"environment": "test"` and `"api_url": "https://test-api.creem.io"`. Pass `--environment=test` to every command as well: it must match the key, so a live key is refused.

## 2. The keys

- **Test:** `CREEM_TEST_API_KEY` in `deploy/service/.env.creem` of the owner's checkout (ignored by Git, like every `.env.*`). Written by the owner's hand; no agent opens, prints or copies it. A test that needs it reads it from the environment and is skipped without it.
- **Live:** `CREEM_LIVE_API_KEY`, the owner's alone, set only for the commands of section 3 and for production's deployment ([17.14](../development-plan/phases/phase-17-payments/17.14.md)).
- **The webhook's secret** of each endpoint: `creem webhooks secret <id>`; the service checks `creem-signature`, an HMAC-SHA256 of the raw body with it.

### The settings of the API: two stores side by side

The API takes each store on its own ([17.15](../development-plan/phases/phase-17-payments/17.15.md)), and nothing passes from one to the other:

| Setting | What it is |
| ------- | ---------- |
| `CREEM_LIVE_API_KEY`, `CREEM_LIVE_WEBHOOK_SECRET` | the live store's key and the secret of its endpoint, both or none; with none buying stays closed whatever the switch says |
| `CREEM_TEST_API_KEY`, `CREEM_TEST_WEBHOOK_SECRET` | the test store's key and the secret of its endpoint, both or none; with none the page of test payments buys nothing |
| `CREEM_LIVE_API_URL`, `CREEM_TEST_API_URL` | left empty in a deployment: Creem's own addresses; only the tests' stand-in sets them |

- **The endpoint of each store** points at its own address: the live store's at `<site>/api/billing/webhook`, the test store's at `<site>/api/billing/webhook/test`. Each route checks its own store's secret alone, so an event signed for one store is refused (401) at the other's, and an event whose object says the other mode is refused too.
- **Refused at the start:** a key of the test store (`creem_test_…`) in the live place, a live key in the test place, one value of a pair without the other, and one secret for both endpoints. The check of the prefix is not proved for a live key, which no one has seen yet: a key it takes wrongly stops the API with the name of the value.
- **Production may have the test store alone** before the gateway's review: the page of test payments works, and nothing is sold.
- Each store is a gateway of its own to the service (`creem` and `creem-test`): its subscriptions, checkouts and events are kept with its name, and the jobs and the daily comparison read each store's own.

## 3. The store as a file

The products are [`deploy/creem/creem.catalog.json`](../../deploy/creem/creem.catalog.json): Plus and Pro, monthly and yearly, in USD with the tax inside, each with its `external_id` (`plus-monthly`, `plus-yearly`, `pro-monthly`, `pro-yearly`), which the service uses to name them. The prices there are the ones of [the plans](../product/plans-and-limits.md); a changed price is a new version at the gateway and reaches new checkouts only.

```bash
cd deploy/creem
creem catalog validate --file creem.catalog.json --environment=test
creem catalog apply --file creem.catalog.json --environment=test
```

`validate` writes nothing and shows what `apply` would create or change. `apply` writes only what is new or changed and never archives or deletes; a second run says that the store already matches. **Live** is the same two commands with `--environment=live` and the live key, run by the owner. Never apply `creem.test-only.catalog.json` to live: it holds the daily products and the code of the experiments.

## 4. The webhooks on the owner's machine

No tunnel is needed: the command line takes the store's events and sends them, signed, to a local address.

```bash
creem listen --environment=test --forward-to http://localhost:3000/api/billing/webhook/test
```

The path is the test store's route (17.15); the secret `listen` signs with goes into `CREEM_TEST_WEBHOOK_SECRET`. `listen` makes a temporary endpoint and deletes it at the end; `--webhook <id>` reuses an endpoint of the CLI's kind instead. Such an endpoint also keeps its events while nothing listens: `creem webhooks pending <id> --environment=test` reads them, `creem webhooks ack <id>` marks one read.

Production has an ordinary endpoint (`--delivery-mode http`) at its own address, made in [17.14](../development-plan/phases/phase-17-payments/17.14.md).

## 5. Test payments

The checkout of the test store takes only Creem's [published test cards](https://docs.creem.io/getting-started/test-mode): `4111 1111 1111 1111` succeeds; `4507 9900 0000 0028` is declined, `…0010` lacks funds, `…0044` has a wrong CVC. Any future date and any CVC. A card number is typed by a person on Creem's page; an agent makes the checkout (`creem checkouts create --product-external-id <key> --customer-email <email>`) and reads the result.

## 6. Promo codes at the gateway

The promo codes are the service's ([billing](../product/billing.md#promo-codes)); the store at Creem holds **no code of the service**. The checkout's field for a discount shows on every checkout and cannot be hidden (17.1), so for each checkout that has a code the service makes, through the adapter, a discount of its own at the gateway:

- a **random code** (`QF` and twenty hex digits: 80 bits, no word of the service's code), so that no one can guess it or carry it to another checkout;
- **bound to the product** of the checkout (`applies_to_products`), **one use** (`max_redemptions: 1`), ending with the checkout's hold (`expiry_date`, an hour at most);
- a **fixed amount** in cents off, exactly what the buyer was told (the service worked it out, never below the gateway's lowest price of $1.00), for `once`, `repeating` (the months of the payments: a yearly payment counts twelve) or `forever`.

The checkout is then made with that code (`discount_code`). A discount that a failed checkout leaves ends by itself. Nothing is made at the gateway for a checkout with no code. In the test store such discounts can be read with `creem discounts list --environment=test`; the ones of the tests of the service are named "Quaerentor promo code". **NOT RECORDED:** the shapes of the calls (`POST /v1/discounts`, `discount_code` of `POST /v1/checkouts`) are from the documentation and the CLI's own help (its `--dry-run` took a 100% discount, a fixed amount equal to the whole price and one above it, so a price below $1.00 is **not** a thing the gateway's write check stops); what a checkout does with a discounted price below $1.00 or at $0 is one of the answers of [17.15](../development-plan/phases/phase-17-payments/17.15.md), and until then the service never asks for one.
