[← README](../../README.md)

# Quaerentor Flow — product specification

What Quaerentor Flow is and does, written as decisions that hold however it is built. This folder is the **product knowledge**: it names no tool, no
plan task and no source path (the documentation check holds that), and it shows no build status. The plan tracks what is built, the engineering
documents say how, and this folder says what and why.

Quaerentor Flow is a **service for many users**: a person signs up on its website and runs **bots** of their own. A bot gathers fresh **items**
(news, prices, tickets, whatever its **search criteria** describe) on a **schedule**; each search run makes one **post**, a digest that lists its
items grouped by **topic**, written by a **template** for each of the bot's **destinations**, the channels of the social networks it publishes
to; and the post is deleted from them once it is older than the **retention period**. A user runs their bots from the **cabinet**, with their
own keys of the search and the language model, within the limits of their **plan**. The **admins** run the service from the **admin area**,
each with the permissions of their roles.

This folder is the decided form of the owner's original requirements and of the owner's draft of the service, which are kept, unchanged and
no longer maintained, in the [archive](./archived/README.md). Where the two differ, this folder holds.

| Document | What it holds |
| -------- | ------------- |
| [Accounts and the cabinet](./accounts.md) | signing up (its switches and the waiting list), signing in, account security, the profile, the API keys, deleting the account and exporting the data, the cabinet's pages |
| [A user's bot](./bots.md) | what a bot gathers, its configuration and its destinations with their templates, its token, its language, its runs |
| [The readers of a bot](./readers.md) | people without an account who get a bot's posts in Telegram by an admin's invitation: the link, the language, the posts, and how it stops |
| [Search](./search.md) | the search run of a bot, its schedule and time window, the search criteria, and how an item is never taken twice |
| [Publishing](./publishing.md) | the post as a digest by topic, the item limit, its template and language rules, the destinations and networks, and the deletion after the retention period |
| [Users' data requests](./data-requests.md) | the fixed items a user fills with requests to outside APIs, and their guards |
| [The library of sources](./source-library.md) | the shared sources and outlets, their tags, the suggested sets and the review |
| [The bots library](./bots-library.md) | a user's public bot: its profile, its tags, its named or anonymous author, what the public sees and never, when a bot is public, the likes and the copies |
| [Plans and limits](./plans-and-limits.md) | the four plans, how the limits are counted, and a move to a smaller plan |
| [Billing](./billing.md) | the subscriptions through a seller of record, the trial and the promo codes |
| [The referral program](./referrals.md) | the partners, their codes and links, the rewards and the guards |
| [Administration](./administration.md) | the admin area: admins, roles and the catalog of permissions, its pages, the actions on runs and posts, clearing a run, the alarm chat |
| [Notifications](./notifications.md) | what users and admins are told, in the website and by email, and the settings |
| [Support](./support.md) | the reports of users, the incidents the service detects, and their severity |
| [The website](./website.md) | the public pages, the languages, the brand and the domain, the analytics and the cookie notice, the legal pages, the maintenance mode |
| [Glossary](./glossary.md) | one row per concept: the term, its name in code, its aliases, its definition |
| [Open questions](./open-questions.md) | the register of what is undecided; a question is cited as `Q<n>` (its number) where it matters |
| [Backlog](./backlog.md) | ideas and wishes that no plan holds yet |
| [Archive](./archived/README.md) | the owner's original material, kept as it was written: the initial requirement files, the draft of a post, the draft of the service and the brand |

## Versions of the product

- **First version:** the owner's one bot: the search, publishing to Telegram channels only, the deletion after the retention period, and
  the admin bot. Every external service the first version uses must be free of charge.
- **The service for many users:** the website in Ukrainian and English, with its landing page, the page of the social project, the
  documentation, "Support us", the legal pages and the maintenance mode ([the website](./website.md)); accounts and the cabinet
  ([accounts](./accounts.md)); users' bots with their destinations, their data requests and the shared library of sources ([a user's
  bot](./bots.md)); the plans and their limits, with the payment as stub pages ([plans and limits](./plans-and-limits.md)); the admin area
  with roles made of permissions ([administration](./administration.md)); notifications in the website and by email ([notifications](./notifications.md)).
  Each user's bots run with that user's own keys; the service pays for neither the search nor the language model of the users' bots.
- **Payments, support and environments:** real subscriptions through a seller of record, with the trial and promo codes ([billing](./billing.md));
  a bot shared with other users to see it or to edit it ([sharing a bot](./bots.md#sharing-a-bot));
  the reports of problems and the incidents ([support](./support.md)); a development environment apart from production ([environments](#environments)).
- **The referral program** ([referrals](./referrals.md)).
- **Later versions,** one network at a time: Instagram, Facebook, Threads, X. Video for YouTube and TikTok is in the [backlog](./backlog.md).

## Environments

- **Production** is the public service, on the domain of [the website](./website.md#languages-look-and-devices).
- **Development** is identical to production, with its own user pool, store, email sender (which sends only to verified addresses), encryption
  keys, Telegram bots and test channels, and the payment gateway's test mode; it has no analytics and no search engine's console. It is closed:
  sign-up is off, only the admins and the testers they invite have accounts, and search engines are told not to index it. It runs at an
  address of its own, on a machine of its own, apart from production's.

## Writing the specification

- **One file per bounded context**, next to this index, with a row for it in the table above. A context is a part of the product that has its own words.
- **Decisions, not status.** Write what the product does. Do not write what is built, planned or finished; a line that cannot be decided yet is a
  question in the register, and the line cites it by its number.
- **One word, one meaning.** A concept is defined once, in the glossary, and every file uses that word. A term set in bold in two files must be in the glossary.
- **Link, do not copy.** A fact has one home; the other files link to it.
