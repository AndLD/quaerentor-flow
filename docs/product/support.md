[← Product specification](./README.md)

# Support

How a user reports a problem, and how the service finds problems no one reports.

## A user's report

- The cabinet has a "Report a problem" form; the bot, the run and the page it was sent from are attached.
- The admins read and answer the reports on a page of the admin area. A report has a status: new, in progress, resolved or won't fix.
- The user sees the status and the replies, and is told of each change in the app and by email. There is no outside help desk.

## An incident

Without a report, the service detects:

- the errors of the server and the failed requests;
- the failed runs and the failed stages of a run;
- the failed jobs of the queues;
- a bot whose runs find nothing **3 times** in a row;
- a bot whose items fall below **30%** of their 7-day average.

Each becomes an **incident** on the admin page, with a notification ([notifications](./notifications.md#for-the-admins)).

## Severity

The severity of an incident is given by rules:

- **critical:** the service is down, or many users are hit;
- **high:** all of one user's bots are failing;
- **medium:** one bot is failing;
- **low:** the rest.

The language model may summarise an incident but never sets its severity. A public status page is in the [backlog](./backlog.md).

## The address of support

People write to **one address**, never to one admin: from "Report this bot" of a [public bot](./bots-library.md), from the service's Telegram bot, which gives it to a [reader](./readers.md), and wherever a page names a contact. The deployment sets
it; until it does, it is the contact of the legal pages.
