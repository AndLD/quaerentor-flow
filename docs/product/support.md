[← Product specification](./README.md)

# Support

How a user reports a problem, and how the service finds problems no one reports.

## A user's report

- The cabinet has a "Report a problem" form with four kinds: **a problem**, **an idea**, **a payment** and **a question** (anything else, or a request for information). It says that an answer usually comes within **3 working days**.
- **What goes with it:** the page it was sent from, the bot and the run if there is one, and the browser. The user sees the list before they send it. A key or a token is never in it.
- **It is a conversation:** the user and the admins write in turn, with up to **3 pictures** in a message. The admins do it on a page of the admin area. There is no outside help desk.
- A report has a status: new, in progress, resolved or won't fix. An admin closes it; the user may open it again within **14 days**, by one more message.
- The user is told of each answer and each change of the status, in the app and by email. The email leads to the page: an answer to the email itself does not reach the conversation, and it says so.
- **The reports are deleted with the account,** with their pictures, and are in its export. No time deletes a report before that, a closed one too; the [privacy policy](./website.md#the-legal-pages) says so, with what goes with a report and who reads it.

## An incident

Without a report, the service detects:

- the errors of the server and the failed requests;
- the failed runs and the failed stages of a run;
- the failed jobs of the queues;
- a bot whose runs find nothing **3 times** in a row;
- a bot whose items fall below **30%** of their 7-day average.

Each becomes an **incident** on the admin page, with a notification ([notifications](./notifications.md#for-the-admins)).

- **The same failure is one incident,** with a counter, its first and last time, and the users and bots it hit. It closes by itself after 24 hours with no repeat, and opens again when it comes back within a week; later it is a new one.
- **What a user's own setup causes is no incident:** a wrong key, a used-up limit of their own key, a key they have not saved, a channel that refuses the bot. The user is told, as they are now.
- **The clean-up:** a closed incident is deleted 90 days after its end. An admin changes the number of days, or switches the clean-up off, and then every incident is kept. An open one is never deleted.

## Severity

The severity of an incident is given by rules:

- **critical:** the service is down (its database or its sign-in cannot be reached), or many users are hit;
- **high:** all of one user's bots are failing, when they have two or more that are not paused;
- **medium:** one bot is failing;
- **low:** the rest.

**Many users** are 3 or more within an hour. An incident that reaches more users is raised to the severity of the rule. An admin may change it by hand. The language model never sets it; a summary by a model is in the [backlog](./backlog.md).

## The admins' board

The admins read the support on one page, "Support" (`/admin/support`), in the group "Users" of the admin area. `support.view` reads it and `support.manage` changes what is on it; an admin with neither finds no page and no route there.

- **Reports:** the list, the last changed first, filtered by status and kind, each row with the account that sent it. A report opens at `/admin/support/reports/{id}` with the account (and its link to the user's page), the page, the browser, the bot (linked) and the run it came from, the whole conversation with its pictures, the **status** (new, in progress, resolved, won't fix) and the **answer**. An answer is the service's support's: **no admin is named to the user**, and a text that looks like a key or a token is refused as the user's is. A closed status takes the time of its closing, from which the user's 14 days run. An answer carries text only.
- **Incidents:** the list, the last seen first, filtered by status and severity, with the counter and how many users and bots each hit. An incident opens at `/admin/support/incidents/{id}` with its times, the users and bots it hit (linked, the last 50), a link that finds its event in the project of Sentry's EU region (the project read from `SENTRY_DSN`, the organization that of the admin signed in to Sentry, so none is in the code; none while Sentry is off), and its **severity**, which an admin may set by hand: the rules leave it alone from then on.
- **The clean-up** card sets the switch and the days of [the clean-up](#an-incident); with it off every incident is kept.
- Each answer, status, severity and clean-up change is a line of the audit log, naming the report or the incident and never a word of an answer. The admin who handles a report is not kept: one admin works the board, and a second one would use the columns that are there.

## What reaches the alarm chat

By default the **critical** and the **high** incidents at once, and a short line for each **new report**, with no name and no word of it. The medium and the low ones stay on the admin page. Each of the five is a kind of the page "Alarm chat" ([administration](./administration.md#the-alarm-chat)), where an admin switches it on or off. A repeated incident is told once, and once more when it ends; an event that the chat is told of by another kind is not told twice.


## The address of support

People write to **one address**, never to one admin: from "Report this bot" of a [public bot](./bots-library.md), from the service's Telegram bot, which gives it to a [reader](./readers.md), and wherever a page names a contact. The deployment sets
it (`SUPPORT_EMAIL`); until it does, it is the contact of the legal pages. It is read from one place, so that a page never names the other.

What comes by email stays in the mailbox, and is not on the admins' page.
