[← Product specification](./README.md)

# Notifications

What the service tells its users and its admins, and where. A **notification** appears in the website at once, while the page is open, and
stays in the list of notifications; many are also sent by email. One older than 90 days is deleted, read or not. What goes on (a bot that
cannot post in its channel, a failing key, a source that stopped, the runs used up) is told once until it ends.

## For a user

Grouped as the settings group them:

- **Bots and runs:** a post waits for [review](./publishing.md#review-before-publishing); a post published; a run failed, with its reason; a post rejected by the language check; a post that reached no
  destination; a post that [reached a channel only in part](./publishing.md#a-post-that-reached-a-destination-only-in-part), with the channel,
  how many of how many messages it got, why, and a link to the run that sends the rest; a bot paused by the service after repeated failures; a bot of the user blocked in the [bots library](./bots-library.md#when-a-bot-is-public) by an admin, with the reason, and the end of the block; a bot approved for the library, or rejected with the reason ([the review](./bots-library.md#the-review-before-a-bot-is-public)); a bot of the user that an admin promoted in the library, or chose for the landing page (once for each, and not again within a day), each with a link to the page;
  the runs of the rolling 24 hours used up; a [test run](./accounts.md#the-test-mode) possible again, for a user who asked to be told; and what came of a
  resend, a take-down or a clearing of a run that the person asked for ([publishing](./publishing.md#what-a-resend-a-take-down-and-a-clearing-say)), for an admin too, who acts on
  another user's bot.
- **Keys and sources:** the bot's token, or its rights in a channel, lost; the user's own API key failing (invalid, or its free quota spent), a bot's own key told apart from the account's and naming the bot;
  a source of the bot that stopped working; a source the user added approved or rejected for the [library](./source-library.md) (an outlet an admin switches off is told as rejected).
- **Account:** the limits changed by an admin; the right to publish to the bots library taken, with the reason, or given back; the account blocked or unblocked; a deletion scheduled, cancelled by an admin, and a reminder before the erasure; a
  data export ready; a new version of the terms of use, the privacy policy or the cookie notice, or a version that was told cancelled before it took effect ([the versions](./website.md#the-legal-pages)); a reply or a new status of a problem the user reported; the [trial](./billing.md#the-trial) ending in 3 days, and on its last day; a [renewal that failed](./billing.md#payments) (with the way to change the card), a paid plan renewed (with the code of the discount it was taken under, when it was), and a paid plan that ended (with why: the tries of a failed renewal ran out, a cancellation reached its end, a refund or a dispute); a [smaller plan](./plans-and-limits.md#a-smaller-plan) that paused bots, topics or fixed items, once for each shrink, with the page where the user chooses what stays active; and, in Telegram
  only, a [reminder](./accounts.md#the-cabinet) to go on with a first setup or a guide that stopped half way.
- **Security:** a sign-in from a new device; the password or the email changed; multi-factor sign-in turned on or off; Google linked or
  unlinked; signed out everywhere.
- **Shared bots:** an invitation to a [shared bot](./bots.md#sharing-a-bot), and its answer; an access changed or ended; a bot
  [offered to be handed over](./bots.md#handing-a-bot-over), and the answer. What goes wrong with a bot is
  told to its owner; an editor or a manager may switch it on for a bot shared with them, bot by bot, in the settings of notifications (off at first, by the editor's own choices of channels, with no reason in it). An access that rests because the plan allows fewer guests, and one that is back, are told to the guest; an invitation whose days ran out is told to the owner, on the same day for every address. An invitation's email goes out whatever a person's settings say, and stops only when an admin has switched off the emails to one person; its notification reaches the website alone.
- **What a manager did:** the owner of a bot is told at once, whoever's choices of channels hold, when a manager of it [publishes it, updates it in the library or takes it out, shows or hides the author's name, or adds or removes a channel, a token or a key](./bots.md#sharing-a-bot): the bot, who did it (the name or the address masked) and what, never a value. An editor's changes and the owner's own are told to nobody.
- **Service:** a maintenance announced, started, ended or cancelled; and a [notice](./administration.md#the-pages-of-the-admin-area) that an admin sent to every user, in the language of the person (this one a person may switch off).

## For the admins

- a new user; a person on the waiting list; the user cap reached; a bot that waits for the admin's review before the bots library (for those who may manage it, once for each asking);
- scheduled runs failing in a row; a source failing; failed jobs piling up; an [incident](./support.md#an-incident); a new [report](./support.md#a-users-report) of a user, and an answer in one;
- a free tier near its limit; a resource near its limit (the database's space, the machine's memory or disk);
- a data request blocked by the guards ([data requests](./data-requests.md)): the domain and the reason in words; at most 10 such notices a day, then one that says how many more domains there were;
- many failed sign-ins on one account (10 refused sign-ins of one email within 15 to 30 minutes, a wrong password or the identity provider's own limit; told once while the refusals go on, and again when many come after a whole 15 minutes with none; at most 5 accounts are told of in 15 minutes; the notice names the account by its id, never an email or an address of the network, and an email with no account is told to no one); roles given or taken;
- email bounces or complaints rising;
- a backup or a certificate renewal failed; the domain near its end;
- a new version deployed, or a deployment that failed; a server that wants a restart;
- a runner down, or a runner group with none;
- a key or the Telegram bot of the service that fails its check (not for one request that nobody answered: see below); a key of the service near its cap, or with its cap used;
- the end of each alarm that ends: the user cap with room again, a free tier with room again, the failed jobs few again, a runner group with a runner again, a check that passes again, a key below its cap's warning or with room again. It reaches the same admins as the alarm did, and keeps the red notice company in the bell;
- the stored settings of a bot that the service cannot read ([bots](./bots.md#the-configuration)): told once for each bot, with its id and no word of its user, and the bot is left out of the schedules and of the retention;
- a service down;
- the daily comparison of the subscriptions with the payment gateway's, when it brought some to the gateway's state or found one that only one side knows ([billing](./billing.md#payments)): the numbers alone, no name of a person. It is told to the admins who manage buying.

The service's alarms also go to the **alarm chat**, the admins' private chat in Telegram ([administration](./administration.md#the-alarm-chat)). **Each kind of message of the chat has a switch** that an admin with `alarms.manage` sets (I-245): a kind that is off is not told in the chat, neither its beginning nor its reminder nor its end, and the bell and the emails of the admins are told all the same, by their own settings. What is on is told as before; an alarm that goes on when its kind is switched on again is told at the next look.
The chat is also told of a **deployment**: once when what runs changes (another commit, other images, or a server that passes from standing by to serving), and when a deployment fails or goes back; a deployment of what already runs, which only brings settings, is not told ([the deployment guide](../operations/service-deployment.md#7-backups-and-the-watch)).
Users have the cabinet and their email, and in Telegram only the post of a digest, the test post and that one reminder, in the private chat they joined. The events that cannot wait, with the severity of each:

- **red:** a runner group with no runner; a key or the Telegram bot of the service fails its check; a key of the service has used its cap;
- **yellow:** the stored settings of a bot cannot be read; the scheduled runs of a bot fail in a row; ten or more failed jobs wait in the queues; a free tier at 80% of its limit or more
  (the database's space, the queue's memory); a key of the service at 80% of its cap or more; a role given or taken; the subscriptions repaired by the daily comparison with the gateway;
- **blue:** a person on the waiting list; the user cap reached.

What goes on is told once, and once more in green when it ends: in the chat, and in the bell of the admins who were told of it, in each language.
A check of a key or of the Telegram bot that fails because nothing answers (the network, Telegram's servers) is told only when the look after it, 15
minutes later, fails too; one that is refused (a key or a token that is not known) is told at once. The service's requests to Telegram that
get no answer at all are asked again once, at once, for what changes nothing there (the bot's own check and its long poll), and never for a
message; the log names the error's kind and code, never the address, which holds the bot's token. What the server's own watch tells (a service down, the backup, the certificate,
the disk) is not sent twice. A message names no person.

## Settings

- Users and admins alike switch notifications off by group (bots and runs, keys and sources, account, security, shared bots, service; for an admin also
  the group of the admins' events) and by event, in the website, by email and in Telegram apart (Telegram has a column for the one event it carries, the setup reminder). The page is **Settings, Notifications**, and the bell's list leads to it.
  A group's box switches every event of it that can be switched; an event's own box beats its group's, either way.
- Without a choice every notification reaches the website; the email too, but for a post published, the answers to a resend, a take-down or a clearing, and the admins' events, which are many; and Telegram, the setup reminder.
- Some cannot be switched off: the security events, the account blocked, the erasure of the account (scheduled, reminded, cancelled), a payment that failed and a plan that ended, the legal texts changed (and a change cancelled) and a planned maintenance; and for the admins, a
  service down. They are shown as always on, and reach a person by every channel that carries them. An admin's notice to every user is not one of them.
- A choice holds for what comes after it; what was kept in the list before stays. The choices go with the account when it is erased, and the alarm chat
  is the admins' own, which no one's choice changes.

## Emails

- An email says the same as the website's list does, in the language of the person (Ukrainian, English or Russian), with the ways on from it: the
  service, the settings of the notifications and, for an event that can be switched off, a link that stops the emails of its group. The link opens a page
  that asks before it stops them; a mail program's one-click unsubscribe does the same. A link is made for one person and one group, and can do
  nothing else. An email of what cannot be switched off has no such link.
- A person let in from the waiting list gets an email that says so; it is not a notification, and is always sent.
- Emails go through Amazon SES. Until the service has its email sender it only logs that an email would be sent, with no address and no text,
  and the settings page says that emails are not sent yet.
- A failure of SES that passes (no answer, too many requests, an error of its side) is tried again: six tries over about an hour, the wait doubling from two
  minutes, the same for every email, the approval and the invitations included. A lasting one (a refused address or message, a key without the right, an
  unverified domain) is not tried again. After the last try, or a lasting failure, the job is among the failed ones of the emails queue, where the admins see it;
  the reason holds the name of the failure and its status, never an address or SES's own words. Each try asks again whether the person still wants the email
  and still has an account, and one who switched emails off meanwhile gets none. Once SES has taken an email a failure of the log does not send it again; when
  SES's answer is lost on the way, a second email is possible, and accepted.
- **The service sends only the kinds of email that an admin has on** (`emails.manage`, with `0.3.1`, [I-253](../development-plan/issues/archived/I-253.md)): those to every user (a maintenance, a new version of a legal text, an admin's notice) are off at first and may be chosen for one sending by the box "Also by email" of its form, those to one person are on, and the codes, the security events, a blocked account, the erasure of an account, the approval from the waiting list, and a payment that failed or a plan that ended are always sent. A kind that is off is sent to nobody, whatever a person chose, and the person's settings say that this email is not sent now; a kind that is on still follows each person's choice. The notification on the website does not depend on it. The page shows how many emails went out in the month by the provider of that time, by kind, and what they cost by an estimate from a price that an admin sets; the admins are warned in the bell and in the alarm chat once a month when it passes a number that they set. The codes are sent by the user pool and counted from SES's events once the pool sends through SES.
- The **email log** of the admin area (`emails.view`) lists the emails sent, the newest first, and what SES says of each: delivered, bounced or complained of.
  It has no address and no text. When more than 5% of a day's emails bounce, or complaints reach 0.1%, the admins are told once until it ends.
- What SES says reaches the service through Amazon SNS, and the service believes only a message that Amazon signed and that is of its own topic: the
  signature is checked against Amazon's certificate (fetched from Amazon's host alone, over https), whatever the address's password was. A message
  that fails is refused and logged by its reason alone, with none of its content, and changes no email's status. The service is told the topic by
  `EMAIL_EVENTS_TOPIC_ARN` and starts with no route of the events when it has no secret for it; a secret without the topic stops it.

