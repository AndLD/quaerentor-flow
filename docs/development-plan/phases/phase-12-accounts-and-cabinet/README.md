[← Development plan](../../README.md)

# Phase 12 — Accounts and the user cabinet: sign-up and sign-in with Amazon Cognito, settings, security, the sign-up's gate, limits, a user's keys, bots and their editors, runs and posts, data export, onboarding and the tutorial (68 SP)

**Status:** 🟡 In progress · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

A person signs up, confirms the email, and manages their bots in the cabinet: what the owner does today with files and the admin bot, a
user does with forms, in Ukrainian or English, on a phone or a desktop. Cognito keeps the passwords and their flows (record 0005); the
cabinet's features are the product specification's answer to Q15. Release: `0.2.0-dev.3` ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [12.1](./12.1.md) | Connect Amazon Cognito by record 0005: the user pool created as code, the API's guard that verifies a token, and the user's record made at the first sign-in | C3 | 5 | ✅ |
| [12.2](./12.2.md) | Build the account pages: sign-up, email confirmation, sign-in, sign-out, forgotten and reset password, in both languages and at phone width | C2 | 5 | ✅ |
| [12.3](./12.3.md) | Build the settings page: name, avatar, email change with its confirmation, password change, language and the bot's default time zone | C2 | 3 | ✅ |
| [12.4](./12.4.md) | Enforce a user's limits: the limits of the user's plan by Q29 (the free plan in 0.2.0), checked by the API, shown in the cabinet, and raised for one user by an admin | C2 | 3 | ✅ |
| [12.5](./12.5.md) | Manage the bots in the cabinet: list, create within the limit, rename, duplicate, delete, pause and resume, run now | C2 | 3 | ✅ |
| [12.6](./12.6.md) | Edit a bot's search criteria: its topics with their queries, the words that include and exclude, and the sources it uses | C3 | 5 | ✅ |
| [12.7](./12.7.md) | Edit a bot's post template with a live preview, and its schedule and retention period | C3 | 5 | ✅ |
| [12.8](./12.8.md) | Connect a bot's channels: its Telegram bot token checked with Telegram, the channels added, and the rights to post and to delete checked | C2 | 3 | ✅ |
| [12.9](./12.9.md) | Show a bot's runs and posts: the runs with their breakdown, the posts with their state, the take-down and the resend | C2 | 5 | ✅ |
| [12.10](./12.10.md) | Guide a new user: an onboarding that makes the first bot in a few steps, and a tutorial tour of the cabinet that can be started again | C2 | 3 | ⬜ |
| [12.11](./12.11.md) | Preview a bot's post without publishing it (a dry run), counted against the limit by Q15 | C2 | 3 | ✅ |
| [12.12](./12.12.md) | Sign in with Google beside email and password: Google as an identity provider of the user pool, its button on the account pages, and an account that signs in both ways linked into one user | C3 | 3 | ✅ |
| [12.13](./12.13.md) | Manage a user's own API keys in the cabinet: add, check, show only a masked hint, replace and delete the keys of the search providers and the language models | C2 | 3 | ✅ |
| [12.14](./12.14.md) | Edit a bot's fixed items in the cabinet: the form of a request to an outside API, its test with the answer shown, and the value picked by a JSON path or a selector, within the plan's number per bot | C2 | 3 | ✅ |
| [12.15](./12.15.md) | Choose a bot's sources from the shared library in the cabinet: browse and search by tag, add and remove, and add a source of one's own, private or shared | C2 | 3 | ⬜ |
| [12.16](./12.16.md) | Gate the sign-up by the admin's switches of Q9: sign-up on or off, the waiting list on or off, the cap on or off; a person past the cap joins the waiting list, signs in to a waiting page, and is emailed when approved | C3 | 3 | ✅ |
| [12.17](./12.17.md) | Secure an account: multi-factor sign-in by an authenticator app, the list of active sessions, signing out one session or every session, and the sign-in methods linked and unlinked | C3 | 5 | ✅ |
| [12.18](./12.18.md) | Export a user's data and delete an account by Q25: the export as a file offered before the deletion; the bots stopped, the posts left in their channels, the data erased after 30 days, and the deletion cancellable until then | C2 | 3 | ✅ |
| [12.19](./12.19.md) | Edit the rest of a bot's settings in the cabinet: the look-back limit of its time window, the most items of a post, and the notes on its language | C2 | 2 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A new person signs up, confirms the email, signs in, resets a forgotten password and changes their profile, in both languages and at phone
width (end-to-end specs against a stub of Cognito, and once by the owner against the real pool); the onboarding creates a first bot with a
topic, a template and a Telegram channel whose token is checked; the cabinet lists the bot's runs with their breakdown and posts, and takes a
post down; a second bot or a sixth run in 24 hours is refused with the limit named.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
