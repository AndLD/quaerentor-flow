[← Product specification](./README.md)

# Accounts and the cabinet

How a person becomes a **user** of the service, signs in, keeps the account safe, and what the **cabinet** holds.

## Signing up

- A person signs up with an email and a password, or with Google. The form asks them to accept the current versions of the terms of use and
  the privacy policy ([the legal pages](./website.md#the-legal-pages)), and which version each user accepted is kept.
- Who may sign up is set by three switches of the [admin area](./administration.md#the-pages-of-the-admin-area), which hold whether or not
  payments exist:
  - **sign-up** on or off: off closes the form and the waiting list alike;
  - the **waiting list** on or off: on sends every new person to it, whatever the cap;
  - the **user cap** on or off, a number of 0 or more: with the waiting list off, accounts open by themselves up to the cap, and the next people
    join the waiting list; with the cap off, there is no limit.
- An admin approves a person of the waiting list, past the cap too. A person on the waiting list signs in (with Google as well) to a page that
  says so, and is told by email when approved.
- **An email that signs up again before its code** is refused as taken, whatever the new password: the identity provider keeps the account of the first sign-up, and its password is the one that counts after the confirmation. A second sign-up never changes it, since whoever signs up second may be a stranger; the refusal's page says so, in the same words for every email, and leads to the code. The fields of a new password (the sign-up, the reset) can show what was typed.
- The service limits the sign-up by itself, beside the identity provider's limits: one network address may ask 20 sign-ups an hour and one
  email 5, counted in windows of an hour (the hours of the clock). Past either the sign-up answers 429 `too_many_attempts`, with the page
  text "Too many attempts. Try again a little later." in both languages, before the identity provider is asked, and the next hour lets the
  address or the email in again (an IPv6 address counts by its /64 network, and one mapped from IPv4 as that IPv4 address; anyone can use up an
  email's 5 for the hour, which is the price of the limit). A sign-up that the closed switch refuses first is not counted. The counts keep a keyed hash of the address or
  the email, never the value, and are deleted a day after their window. The deployment may set other numbers (`SIGN_UP_LIMIT_PER_ADDRESS_AN_HOUR`
  and `SIGN_UP_LIMIT_PER_EMAIL_AN_HOUR` of the API). The network address of a request (here and in the test mode's limit per address) is read
  from the header `X-Forwarded-For` only when the connection comes from a trusted proxy, and from the connection itself otherwise, so a
  request that reaches the API without the proxy cannot choose its address. The trusted proxies are those of the private networks and the
  machine itself unless the deployment says others (`API_TRUSTED_PROXIES`: `none`, `loopback`, `private`, addresses and networks), and the client
  is the entry that many proxies from the end of the header as `API_PROXY_HOPS` says: 1 for the edge proxy alone, 2 with a CDN before it (never more than the proxies there are).
  The API's port is reachable only through the edge proxy.
- What a sign-up leaves is pruned by the service's hourly maintenance too: the acceptances of an email that no user took in 30 days, and the
  counts of the limit.
- In the development environment sign-up is off, and only admins and the testers they invite have accounts ([environments](./README.md#environments)).

## Signing in

- A user signs in with the email and the password, or with Google. An account that signs in both ways is **one user**: Google is linked to it,
  and the security page links or unlinks it. A password is reset by email.
- **The ways to sign in** are on the security page. The last one is never turned off:
  - a user who signed up with Google **adds a password** there, and the account, its bots and its settings stay the same. The page first asks them to
    sign in with the same Google account again, at most five minutes before, so that a session left open or stolen is not enough;
  - **unlinking Google** needs a password on the account. The service refuses a sign-in with Google from then on and says to use the password;
    the identity provider keeps the link itself until the account is deleted, so **linking Google again** is one sign-in with Google from the
    security page. Only the Google account with the same email can be linked;
  - an email changed on the security page stays the account's email whatever the linked Google account has: a sign-in with Google never changes it.
- **Multi-factor sign-in** is an option of every user, and is required of anyone who holds a [role](./administration.md#admins-roles-and-permissions):
  the sign-in with the password then asks for a code of an authenticator app. A sign-in with Google does not ask for it. Turning it on and off
  asks for the password.
- **The email and the password are changed on the security page.** An account of Google alone has no password, so the page shows its email and
  asks for a password to be added first.
- The security page lists the user's **active sessions** (the device and when it was last used), end any one of them, and **sign out everywhere**.
- A changed password, a password added and Google unlinked end the user's other sessions, and a reset password ends every one. A new email asks
  for the password.
- The security events are told to the user and cannot be switched off ([notifications](./notifications.md#for-a-user)): a sign-in from a new
  device, the password or the email changed, multi-factor sign-in turned on or off, Google linked or unlinked, signed out everywhere.
- An admin may sign a user out everywhere and reset their multi-factor sign-in, and may **block** an account and unblock it. A blocked user
  cannot sign in, and their bots do not run while the block lasts: the block signs the user out everywhere and pauses their active bots, and
  the unblock lets them in again but leaves the bots paused, for them to resume. An admin who holds a role is never blocked (their roles are taken
  first), and neither is a user on the waiting list.

## The profile and the settings

- The profile holds the user's name, avatar and email; a new email is confirmed before it is used.
- The **language** of the website and of the emails, Ukrainian, English or Russian (and French, German or Polish once they are [offered](./website.md#languages-look-and-devices)), is the user's choice (the sign-up, the settings, and Google's `locale` where the service speaks it), and is the default language of the bots they
  create ([a bot's language](./bots.md#language)).
- The security page holds the email and password changes, the sign-in methods, multi-factor sign-in and the sessions above. The settings hold
  the profile, which shows the email and leads to the security page, the language and time zone, the [notification settings](./notifications.md#settings),
  the [API keys](#the-api-keys), the export of the user's data and the deletion of the account.

- **One rule for every time shown.** The cabinet, the admin area and the notifications write every date and time in the **account's time zone**,
  the one chosen in the settings: in the admin area the admin's own, never the zone of the bot, of its owner or of the browser, and never a
  fixed UTC. This holds for the runs, the posts, the deliveries and the jobs behind them, the sessions, the notifications, the audit log, the
  email log and the dates of creation and of waiting. A **time of day carries its zone** after it (`Dec 20, 2026, 12:30 AM GMT+2`, and `GMT+0` for
  UTC); a date shown alone is the date in that zone, and a log's time goes to the second. A message of the service's Telegram bot gives a time in the same way, in the zone of
  the account it is for.

## The API keys

- A bot searches and writes with its **user's own keys** of the search service and of the language model, entered in the cabinet as the bot's
  token is; the service pays for neither, and each user has the free tier of their own keys. Only a [test run](#the-test-mode) uses keys of
  the service, and the bots of a user whom an admin put on [the service's keys](#the-services-keys-for-a-user).
- A key is checked when it is saved, kept encrypted, and shown afterwards only by a masked hint; it is never shown whole again.
- When a key fails (it is invalid, or its free quota is spent), the user is told ([notifications](./notifications.md#for-a-user)), and the runs that
  need it fail with that reason.

### The keys of a bot

Beside the keys of the account, which all of its bots share, a bot may have **keys of its own**, one for each provider. The user chooses: keys for
the whole account, keys of a bot, or both.

- **The rule.** For each provider, what a bot does with a key uses the bot's own key when it has one, else the account's key. A bot with its own key
  of Gemini and none of Tavily uses the account's Tavily. The choice is made before the request, in **one place of the service**, for every provider
  the service knows (now and later) and for everything a bot does with a key: its runs, its previews and its channel tests, and every other call to a
  provider. A [test run](#the-test-mode) spends the service's keys and none of these.
- **A bot's own key that fails or is spent never falls back** to the account's: the run fails with that key's reason, and the user is told which
  provider's key it was, and of which bot, in the run's reason and in the notification ([notifications](./notifications.md#for-a-user)). The
  account's key that fails is told apart, and does not stop a bot that has a key of its own.
- **In the cabinet,** a bot's page of keys shows, for each provider, which key the bot uses (its own, the account's, or none), and lets the user add,
  check, replace and remove the bot's own, as the account's page does. The account's page names the bots that have a key of their own, which do not
  use its key. The first setup keeps asking for one key and does not grow by a step.
- **The advice,** short, on both pages: a key of its own for each bot is the usual choice with several bots, since each bot then has its own quota,
  one bot's use does not stop the others, and it is seen which bot spends what; one key for the account is simpler with one bot, or with a few that
  run rarely. Gemini counts its limits by project and not by key, so two keys of one project share one quota.
- **Where a key may come from,** said on both pages as a fact and not as a way around a limit: "The keys need not come from one account: each bot can
  have a key from any account or project of yours. Every provider has its own limits and terms." (the last sentence with links to the providers'
  terms). Nothing in the service checks or forbids it. The pages say nothing of what is free, of more quota or of several accounts beside it, since
  a provider's terms forbid getting around the limits of its API ([record 0013](../development-plan/cross-cutting/decisions/0013-the-test-mode.md)).
- **Kept as the account's keys are** ([record 0008](../development-plan/cross-cutting/decisions/0008-secrets-and-costs-of-users-bots.md)):
  checked when saved, encrypted, opened by the runners alone, shown by a masked hint, moved by the rotation of the key pair, and erased with the bot
  (when it is deleted) and with the account. Only the bot's user sets or reads them: **a guest cannot set them, and no one reads a key that was saved**; the exception is a **manager** of the bot, whom its owner gave the level above an editor's ([sharing a bot](./bots.md#sharing-a-bot)), who gives, replaces and removes the bot's own keys as the owner does, sees the same masked hint, and is told only that the bot uses a key of the owner's account when it has none of its own, with no hint of that key. What a manager gave stays with the bot when their access ends, and the owner is told at once and sees who gave it. A key is no part of the bot's
  configuration, of its export, of a copy of the bot or of a bot [handed over](./bots.md#handing-a-bot-over), or of its public view in the bots
  library, and no answer of the API or line of a log holds one.

### The service's keys for a user

An admin may choose, for one user, that their bots work on **the service's keys** and not on their own (the owner, 2026-12-24;
[administration](./administration.md#the-keys-of-a-users-bots)). It is the one case besides a [test run](#the-test-mode) where the service's keys
serve a bot.

- **The rule.** The choice is made before the request, in the same one place as the others (`chooseKey`): for a user on the service's keys it is
  the service's, whatever the user saved, a bot's own key and the account's included. Those stay saved, are not opened and are not used, and are not
  deleted by the switch; with the switch off they are the user's again, as the rule of [the keys of a bot](#the-keys-of-a-bot) says.
- **Every request of every run of their bots** (scheduled, by hand, preview, a channel test, a rewrite of a post)
  takes a key of the service as a test run does: reserved against the key's cap before the request, so that many runs at once never pass it,
  counted with its tokens and cost, the next key when one is spent or refused. With none left the run fails with that reason ("the service has no
  key with room left"). **It never falls back to the user's keys**, those of a bot included, and a key of the service that fails never falls back
  to another source.
- **A bot set up from a sentence** on the service's key is a request of the test mode's, under its limits (10 in a window of 24 hours for the user, 60 a day for the service), and so
  may use the part kept for the tests.
- **The part kept for the tests.** A request of such a bot leaves the share of each cap that the [test mode](./plans-and-limits.md#the-test-mode)
  keeps for the test runs of new users (30 % by default), so that these bots never use it up; the test runs may take the whole cap. The dashboard
  shows how much of each key the test runs took and how much these bots.
- **The countries are a hint, no bar.** For this user the country no longer stops their test runs and asks nothing of them; switched off, the rule
  of [the test mode](#the-test-mode) holds for them again. How many test runs a user has does not change, and an admin's closing of the test mode
  still stops them.
- **In the cabinet** the user is told, on the page of the keys and on a bot's, that their bots work on the service's keys, that none is asked of
  them and that the keys they saved stay saved and unused; no step, banner or reminder names a key that is missing. A change holds from the next
  request: a run under way may send its remaining requests by the new choice. The switch is in the user's export, with the day it was put on; and it is a choice of keys, no limit: a [preset of limits](./plans-and-limits.md#presets-and-unlimited-limits)
  does not carry it.
- **Never shown.** No key of the service is shown to the user, in a page, an answer of the API, a log, a run's reason or a notification; the
  provider's answers pass through with the key replaced.

## The test mode

The first runs of a new user need no key and no channel ([limits](./plans-and-limits.md#the-test-mode)): the post is made on the service's keys
and shown on the page. Before the first of them the user says that they do not live in the European Economic Area, Switzerland or the United
Kingdom, and is told that the provider of the language model may have people read what a test run sends. The answer is kept with its date; a
browser or an account whose time zone is of those countries gets no test run either.

- **Where it is.** On the page of a bot that cannot run at work yet: one with no channel, or whose user has no key of the model. It shows how
  many test runs are left, and, where none can be made, why, a **sample post** (a made-up example, said to be one) and the way on with a key of
  the user's own.
- **A test run** writes one post: for the bot's first channel, or by the template a new channel gets. It looks at the last 24 hours, and at the
  last 3 and then 7 days when it finds too little; the post says which period it covers. An overloaded model is tried again within minutes.
- **Told when possible.** A user who cannot run a test now may ask to be told by email, once ([notifications](./notifications.md#for-a-user)).

- **The private chat.** A user may join their Telegram chat with the service's Telegram bot, by one press of **Start** from the website (a link
  on a phone, a QR code on a computer). The test post comes there too, and a post already made is sent with one press. A chat belongs to one
  account; moving it to another is confirmed by a new code from that account. The page names the Telegram account that was joined. The user
  leaves from the website, by the word to stop, or by blocking the bot. The chat is personal data: in the export, and erased with the account.

## Deleting the account and exporting the data

- A user may **export their data** at any time, from the settings: the export is **made at once, as a file** to save, and is kept nowhere. It holds the
  profile, the bots with every version of their configuration (deleted ones too), their runs and the items they took, the posts written and their
  deliveries, the library entries the user added, their notifications, the versions of the legal pages they accepted, with the time, the [tags](./administration.md#the-tags-of-users) the admins put on them, with their colours and when they were put, and what the [bots library](./bots-library.md#in-the-rest-of-the-service) holds of them: the public profile of each bot (published or not, anonymous or not, the description, whether it has pictures, a block and a review with the reasons the user was told, whether it is promoted or on the landing page), the bots they liked and the bots they copied (each with its day), and the right to publish when an admin took it away, with its reason. Keys and tokens are never in it (a bot's own keys too), only whose they are and when they were set; the ways to sign in
  are not in it either.
- Before the account is deleted, the export is offered. To delete it the user confirms, and gives the password if the account has one. Deleting it stops
  the user's bots at once and signs the user out everywhere; the posts already published stay in the channels. A paid subscription is cancelled at once ([billing](./billing.md#payments)). The data is erased **30 days** later, and
  the user is reminded before the erasure. The user's public bots leave the [bots library](./bots-library.md#in-the-rest-of-the-service) at once, when the deletion is asked for, and come back if the account is kept.
- During the 30 days the user can still sign in, and then has one page: the day the data is erased, the export, and the way to **keep the account**. Keeping
  it makes the account work again; its bots stay paused, and the user resumes them. During the 30 days an admin may erase the data at once or cancel the
  deletion.
- The guests of a deleted account's bots, or of a blocked account's, lose their access at once, see the bot as not available with no reason given, and have it again if the account is kept or unblocked. A guest who deletes their account leaves the
  bots [shared with them](./bots.md#sharing-a-bot), which stay with their owners; what they saved there stays, with no author (the history says "a former guest"). The invitations that wait for the address of an erased account lose the address at once, and live on to their end with no one able to accept them.
- **The export names the sharing, and holds nothing of another's bot:** the guests of the user's own bots (a name, or an address masked, the access, since when, whether it rests), the bots other users share with them (the bot's id and name, the access), and how many versions and runs they made on bots of others. The settings, runs and posts of a bot that is not theirs are not in it, and neither are the invitations, which hold the address of someone who may have no account.
- **The export holds the user as a reader** ([readers](./readers.md#how-it-stops-and-how-it-starts-again)), when their joined chat is a reader's: the record (Telegram's id, the nickname, the name, the languages, the state and its date, when they came), the bots they get, with their names (none for a deleted one), and the posts sent to them (the run, the bot, the state, when it arrived), never a message's id or a post's text. The erasure deletes the record and those posts, with the account.
- The user's Telegram bots and channels stay theirs: the service deletes its records and tokens of them, and says before the deletion that a bot
  can be deleted in BotFather.
- What is erased: the account, its bots with their versions, tokens and keys (a bot's own keys too), the records of the user's Telegram bots, their runs, items, posts and deliveries, the data requests' tests, and the
  library entries the user kept private. A source the user shared with everyone stays in the library, with no name beside it. The sign-in itself is deleted
  too, so the same email can sign up again as a new person.

## The cabinet

The signed-in part of the website, where a user runs their bots. Every page works on a phone as well as on a computer. For a user the
[admin area](./administration.md#admins-roles-and-permissions) opens for, the menu under their avatar leads there.

- **Home:** the state of each bot and the runs left in the rolling 24 hours ([limits](./plans-and-limits.md#how-the-limits-are-counted)).
- **The bots:** the list; a new bot, a bot duplicated from another, and each bot's [configuration](./bots.md#the-configuration): its description and
  criteria, its sources from the [library](./source-library.md), its fixed items with the editor of their [data requests](./data-requests.md), its
  destinations and their templates (with a preview), its schedule and time zone, its retention period and its language.
- **Shared with me:** the bots other users [share](./bots.md#sharing-a-bot) with this one, each with its owner and the access, and the invitations to answer.
- **A bot's runs and posts:** each run with its breakdown, each post with its take-down and its resend, and a **preview** of a post that is not
  published (counted as a run). A preview writes what a run started now would write and sends nothing; its news is not taken, so the next run
  may still publish it.
- **The usage and limits** of the user's plan, and the **plans** ([plans and limits](./plans-and-limits.md), [billing](./billing.md)).
- **The notifications** ([notifications](./notifications.md)).
- **The settings** and **the API keys** (above).
- **A search in the header** of pages and settings ([below](#the-search-in-the-header)).
- **The waiting list's page**, for a person who waits for approval.
- "Report a problem" ([support](./support.md)).
- **The documentation** and **"Support us"** ([the website](./website.md)).
- A first visit is guided to a **first result**: the first setup asks for a bot alone (one sentence, or an example of a topic) and runs it in the
  test mode, so that the post is on the page before any key, channel, template or Telegram is asked. "Send it to my Telegram" joins the private
  chat and brings the same post there. Under the post the user changes what decides most (the topics, the words that include and exclude, the
  language, the number of items) and tries again, or goes on to real work: the keys, a channel, the look of the post. A run with no post leads to
  that change. A **tour** of the cabinet's parts follows. Each can be skipped, and started again from the settings. Where a user stopped is read
  from what they made, so they go on there on another device; a user whose bot has run already is not asked again. Each step of the first setup
  reached is kept with its time, once, and nothing the user wrote, for the admins' figures.
- **The second guide** starts when the user chooses real work, and not before. It asks first where the posts go: **to the user in Telegram**
  (the personal digest: the key, the private chat joined and the digest on, and the schedule) or **to their channel** (the key, their Telegram
  bot, the channel with the bot's rights in it, the look of the post sent once to the channel, and the schedule). The steps are one list in
  the code, each with its check, so a step may be added; a step is **done when the service has checked it** (the key saved, a Telegram bot or a
  channel with a token, the digest on, a post gone out, the bot on with a scheduled run next), not when the user says so. Each step has a
  picture, a link to the very page of the other service, and the reasons why its check usually fails; the key step also names the cases of a
  user who cannot get a key of Gemini (the account to verify with a phone, a country outside the available regions, the age, a project with no
  quota) and says plainly that the bot is kept where there is no way. The guide can be left and continued on any device, and the bot's page
  says which steps are left. It ends with the bot switched on and the time of its first scheduled run. Each step done is kept for the admins'
  figures like those of the first setup.
- **Reminders in Telegram.** A user who joined the service's Telegram bot and then stopped half way is written to once for each of the two
  stops: in the first setup before the user saw a post, and after it, with the bot not switched on for real work. The message comes
  a day after the user's last step (and no later than three days, so that an old stop is not woken), never between 22:00 and 08:00 where
  the user is, and says what is left, gives the link to that very step, and the two ways to stop: `/stop` in the chat, or the event "A reminder
  in Telegram to finish your setup" switched off among the notifications (its switch of the website's column rules it; it is never sent by
  email or shown in the cabinet). Nothing is sent to a user who left the chat, whose account is blocked, for whom the test mode is closed, or
  whose bot has posted for real. Which reminder was sent, and when, is kept and goes in the data export, and nothing of its text. The admins'
  figures show where people stop, and so which reminder is worth its message.


### The search in the header

The header of the cabinet and the header of the [admin area](./administration.md#the-search-in-the-header) each have a search of pages and settings, **two
searches that share one part of the code**: the cabinet's finds the cabinet's alone, and the admin area's the admin area's alone, and neither names a page of the other, an admin included.
It is not in the header of a page outside the two areas.

- **What it finds:** pages, and the settings inside them (a card, a section, a field worth its own link), by the name, by the words of its description and by a few other words that people use for it. It finds **no data**: no post, source or user by its text. The one exception is the user's **own bots, by their names**, since the settings of a bot are reached through it (the bots shared with them too).
- **What the user may open, and no more:** the list is cut on the server, so that the list that the browser is sent never names a page that its user may not open (the texts of the website's own menus are another matter). A place of a bot asks what the user is to the bot (a viewer, an editor, a manager, the owner), their plan (a limit that is zero hides what it gives, such as the sharing of a bot) and the switches of the service (the [bots library](./bots-library.md) while it is off). The pages go on checking for themselves: the search gives no access.
- **In a bot:** on the page of a bot its own settings come first; elsewhere a setting of a bot leads straight to the bot when the user has one to go to, and asks which bot when there are several.
- **The suggestions:** from the first letters, at once, about eight, each with the name, the path to it ("Bot, Search, Topics") and the matched part marked. The list is asked of the server once, when the search is first used, and every letter is matched in the browser: **what is typed is neither sent nor kept.** Small slips and the endings of words are forgiven, in the six languages. With nothing found it says so.
- **The link** leads to an anchor: the page opens, scrolls to the card, opens it when it is folded, and marks it for a moment. Every card that the search names has a lasting anchor in English, the same in every language (`/app/bots/<id>/search#topics`), so that a link to it can be sent to someone.
- **By keyboard and on a phone:** `/` or Ctrl or ⌘ + K opens it, the arrows and Enter choose, Esc closes; it is a combobox, and a screen reader is told of the number of suggestions and of the choice. Below 768 pixels it is an icon in the header that opens it over the whole width.
- **A page that is added** is found when it is built: a test fails for a page of the menu or of the cabinet that has no entry, for an entry that leads to an anchor that its page lacks, and for a text that is missing in a language.
