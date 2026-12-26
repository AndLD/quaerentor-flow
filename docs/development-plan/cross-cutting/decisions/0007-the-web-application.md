[← Design records](./README.md)

# 0007 — The web application: one Next.js app for the public site, the cabinet and the admin area, in two languages, with live notifications

**Status:** accepted · **Date:** 2026-12-12 · **Deciders:** the owner (accepts); written by the worker of step 1 of flow 2

## Context

The website has three areas: the public site (the landing page, the social project's page, the documentation, the pricing, the legal pages and
the maintenance page), the cabinet of a signed-in user, and the admin area of the users who hold a role; every page in Ukrainian and English and
usable on a phone; notifications that appear at once while a page is open (the product specification, 9.1). The owner's draft asks for
Next.js with shadcn/ui, i18n in Ukrainian and English, and mobile layouts. The owner answered on 2026-12-10: the admin area in the one app,
under its own route and layout (T11); Socket.IO through Nest.js's gateways for the live notifications (T15); Playwright for the end-to-end tests
of the web (T4). Record 0002 ([9.2](../../phases/phase-9-service-design/9.2.md)) puts the app in `apps/web` and the API's schemas in
`packages/contracts`; record 0005 ([9.5](../../phases/phase-9-service-design/9.5.md)) keeps Cognito's tokens in the API behind a session cookie.

## Options

**The admin area (T11)**

1. **In the one app,** under its own route and layout, guarded by the API's permissions — one build, one deployment, shared components;
   moving it to a subdomain later is a routing change.
2. **A separate app on a subdomain** (and a repository) — its own deployment and cookie scope; twice the setup for a handful of users.

**The live channel (T15)**

1. **Socket.IO** through Nest.js's gateways — rooms, reconnects, a fallback to long polling, acknowledgements; a client library in the page.
2. **Plain WebSocket** — no library; reconnects and rooms by hand.
3. **Server-sent events** — one way, the simplest through a proxy; enough for notifications, but a second channel would be needed for anything
   that answers back.

**The end-to-end runner (T4)**

1. **Cypress,** the node-ts adapter's — known to the harness; one browser engine family at a time, slower on several viewports.
2. **Playwright** — Chromium, Firefox and WebKit, phone viewports and touch, parallel workers; a second runner beside the adapter's.

## Decision

One app (T11, option 1), Socket.IO (T15, option 1), Playwright (T4, option 2). In detail:

### Routing

| Area | Route | Layout | Who |
| ---- | ----- | ------ | --- |
| The public site | `/<locale>/…` (`/uk`, `/en`, the landing at the root of each) | the site's header and footer | anyone |
| The account pages | `/<locale>/sign-in`, `/sign-up`, `/reset-password`, `/waiting-list` | a narrow card | anyone; the waiting list's page for a person who waits |
| The cabinet | `/<locale>/app/…` | the cabinet's sidebar | a signed-in user |
| The admin area | `/<locale>/admin/…` | the admin area's sidebar | a user with a role and a session that passed multi-factor sign-in (record 0005) |

- Next.js's App Router, each area a route group with its own layout; the pages render on the server, and the client components are the forms,
  the editors and the live parts.
- **Languages:** `uk`, `en` and `ru`, and `fr`, `de` and `pl` as they are written (phase 26; the list of the contracts, shared with the bots, which holds all six, while `OFFERED_LANGUAGES` holds the ones that people are offered: a language in preview is in `LOCALES` only where `NEXT_PUBLIC_PREVIEW_LANGUAGES` is `true`) in the path of every page, Ukrainian the default; a browser set to Russian is read as Ukrainian, so that Russian opens by the person's own choice only (I-91); `/` sends a visitor to their saved language, else to the one
  their browser prefers, else Ukrainian. The texts are message files per language (next-intl), checked by the typecheck so that a key missing
  in one language fails the build. A signed-in user's language is the one of their profile.
- **Guards:** the app's middleware sends a visitor without a session to the sign-in page and hides the admin area from a user without a
  role, from the session's summary the API gives; the API decides every request again by its permissions, and the app never relies on what
  it hid.
- **The maintenance mode:** the middleware reads the state from the API (cached for seconds) and shows the maintenance page to everyone but a
  session of the admin area.
- **For search engines:** the public pages have their metadata in both languages with `hreflang`, a `sitemap.xml` and a `robots.txt`; in
  development every page is `noindex` and `robots.txt` disallows all (Q33).

### Look and devices

- **shadcn/ui** on Tailwind CSS, its components copied into `apps/web` and themed with the brand's tokens for the light and the dark theme
  ([10.10](../../phases/phase-10-service-foundation/10.10.md)).
- Every page is laid out mobile first and checked at four widths: **360** (a phone), **768** (a tablet), **1024** (a small laptop) and
  **1440** (a desktop); the sidebars of the cabinet and the admin area collapse into a menu below 1024; a table of the admin area becomes a
  list of cards below 768.

### The API's contract

- The request and answer schemas are zod schemas of `packages/contracts`; the API validates every request with them and publishes its
  OpenAPI document made from them; the web calls the API through a client generated from that document, so a changed endpoint fails the
  web's typecheck ([10.3](../../phases/phase-10-service-foundation/10.3.md)). The errors have one shape, with a code the pages translate.
- The browser calls the API on the same origin (`/api/…`, routed by the edge, record 0006, [9.6](../../phases/phase-9-service-design/9.6.md)),
  so the session cookie needs no cross-site rules; the server components call it inside the private network with the visitor's cookie.

### Live notifications

- The API's notifications gateway (Socket.IO on Nest.js, at `/api/socket.io`) admits a connection by the session cookie, and joins it to the
  room of its user (`user:<id>`) and, for an admin, to the rooms of the admin events their permissions allow.
- A notification is stored first and then pushed; a page that reconnects asks for what it missed since the last one it has, so a push lost
  on a reconnect is not lost. A notification raised in the runner reaches the gateway as a job of the `notify` queue (record 0004,
  [9.4](../../phases/phase-9-service-design/9.4.md)).
- With more than one API process, Socket.IO's adapter on the queue's Redis carries the rooms across them; with one, none is needed.
- The edge proxies the WebSocket upgrade; long polling is the fallback where a network refuses it.

### Measuring

The cookieless analytics service's script is on the public pages only, in production only, with the events of the sign-up's steps; the
cookie notice offers the categories (essential, analytics) (the owner's answer to Q26, in the product specification).

### Tests

- Unit tests of the components and the hooks with the stack's test runner and Testing Library.
- **End-to-end: Playwright**, against the whole service run by the compose files (record 0006) with stub servers of the outside services
  (Cognito, Telegram, the search, the model), as 0.1.0's specs run against stubs; projects for Chromium on a desktop and for a phone's viewport
  (360 wide, touch), each spec in both languages where its texts matter. The node-ts adapter's Cypress stays for nothing new: the project's
  `e2e` command runs the specs of `packages/bot` (Jest) and of the web (Playwright) until `packages/bot` leaves CI. The harness's adapter
  learns the second runner by the procedure `new-adapter` if it needs a change ([10.7](../../phases/phase-10-service-foundation/10.7.md)).
- Each user-visible flow of the cabinet and the admin area has its spec in the [end-to-end matrix](../../../engineering/e2e-matrix.md).

### Running it

The app is built in CI as a container image (Next.js's standalone output) on Node.js 24 (record 0008, [9.8](../../phases/phase-9-service-design/9.8.md)),
and runs as one process beside the API (record 0006). Vercel is not used: its free plan is for non-commercial use only (T9).

## Consequences

- **Easier:** one build, one set of components and one theme for three areas; a moved endpoint is a type error; the live notifications
  survive reconnects and a second API process.
- **Harder:** the admin area's code ships in the same app as the public site (its routes are guarded, and the API decides; nothing secret is
  in the client code); two end-to-end runners until `packages/bot` leaves CI; message files in two languages for every text.
- **Done by:** the web workspace ([10.2](../../phases/phase-10-service-foundation/10.2.md)), the typed contract ([10.3](../../phases/phase-10-service-foundation/10.3.md)),
  the brand ([10.10](../../phases/phase-10-service-foundation/10.10.md)), CI for the workspaces ([10.7](../../phases/phase-10-service-foundation/10.7.md)),
  the pages of phases 12–14, the notifications of phase 15.
- The [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling) names the tools of the web.

## Cited by

The tasks above, the [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling).
