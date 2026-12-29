[← Design records](./README.md)

# 0013 — The test mode: a new user's first runs on the service's own keys, and the service's own Telegram bot

**Status:** accepted · **Date:** 2026-12-21 · **Deciders:** the owner (answers of 2026-12-19; reads the record at the acceptance, [16.9](../../phases/phase-16-service-hosting/16.9.md)); written by the worker of step 4b of flow 6

It replaces one part of [record 0008](./0008-secrets-and-costs-of-users-bots.md), and only for test runs and the personal digest's sending: "the service has no key of its own for the users' bots" (Q10) and "the service never spends on their behalf". A run of a user's bot at work keeps its user's own keys and never falls back to the service's.

**Changed by the owner on 2026-12-24 ([13.21](../../phases/phase-13-admin-area/13.21.md)):** the service's keys are no longer for test runs alone. An admin may
put one user's bots on them ([the rule](../../../product/accounts.md#the-services-keys-for-a-user)): their runs reserve against the same caps, a part of
every cap (30 % by default, a value beside the limits below) stays for the test runs of new users, and the countries become a hint to the admin and no bar
for that user, test runs included, until the switch is off. The limits of the test runs, and the rest of this record, are unchanged.

## Context

The first setup asks a new user for a key of Gemini, a bot of Telegram and a channel before the first post, and a person who is not technical gives up there. The owner asked on 2026-12-19 for a **test mode**: the setup makes a bot and runs it at once on the service's keys, the post is shown on the page and may come to the user's private chat from the service's own Telegram bot, and only then the user brings their own keys and channel ([phase 21](../../phases/phase-21-first-result/README.md)).

What was read on 2026-12-21:

- **Gemini's limits** ([rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)): counted by project, not by key; the day ends at midnight Pacific time. The page no longer publishes the free tier's requests a day of a Flash-Lite model: the number last seen was 500 ([record 0001](./0001-search-selection-and-budget.md), 2026-12-02), and each project's own number is in AI Studio.
- **Gemini's terms** ([terms](https://ai.google.dev/gemini-api/terms), effective 2026-03-23): "You may use only Paid Services when making API Clients available to users" in the European Economic Area, Switzerland and the United Kingdom; in the unpaid service "human reviewers may read, annotate, and process your API input and output". [Google's APIs terms](https://developers.google.com/terms) forbid to circumvent the limits.
- **Telegram** ([FAQ](https://core.telegram.org/bots/faq), [deep linking](https://core.telegram.org/bots/features#deep-linking), [Bot API](https://core.telegram.org/bots/api#getupdates)): about 30 messages a second for one bot, 1 a second to one chat; a `start` parameter of up to 64 characters of `A-Za-z0-9_-`; updates kept 24 hours and confirmed by the next `getUpdates`, which does not work while a webhook is set.

## Options

**Whose keys a test run spends**

1. **Several free keys of Gemini in turn,** each of a project and a Google account of its own — no money; against Google's terms, and the accounts may be closed ([R21](../risk-register.md)).
2. **One paid key with a cap** — within the terms, for users of every country; costs money. The plan's pick on 2026-12-19.

**How a user of the EEA, Switzerland or the United Kingdom is told apart**

1. **The country of the request's address** — needs a database of addresses or an outside service, and is wrong for a VPN.
2. **The time zone** of the browser and of the account — no new data, no dependency; a person may have any.
3. **The user's own word** — no dependency; nothing checks it.

**How the service's Telegram bot takes its messages**

1. **A webhook to the API** — the reply travels in the answer to Telegram, but needs a public address in every environment and a new open route.
2. **Long polling by a runner** — the token stays in the runners, no inbound route and no secret of its own; only one process may poll.

## Decision

### Whose keys

Option 1, the owner's choice of 2026-12-19, with what is known against it written above: the store holds **one or several keys for each provider** and does not know free from paid, so a paid key takes the place of the free ones by a change of values. **One free key is enough for long:** a test run makes about 4 to 8 requests of the model (an estimate, the topic judgement included), so 500 a day serves 60 to 125 test runs; a second key is added when the first is not enough, not before. No money is spent. The Gemini keys serve test runs only. **Tavily:** one account (1,000 credits a month free, then $0.008 a credit; its [terms](https://www.tavily.com/terms) give a customer one account), used only by test runs ([21.8](../../phases/phase-21-first-result/21.8.md)).

- A key is kept as a user's is: encrypted by record 0008's envelope with the public key, opened by the runners alone, shown only by its last four characters.
- Each key has its **cap** of requests in its provider's period (a day for Gemini, ending at midnight Pacific; a month for Tavily), set when it is added to what the provider shows for its project, less a margin (by default 400 a day of Gemini and 900 a month of Tavily). Each request is reserved against the cap before it is sent, so two runs at once never pass it, and counted with its tokens and its cost (the key's price; 0 for a free one).
- A run takes the key with the most of its cap left, and goes on with the next when one is spent or refused. A refused key stays out of use until an admin puts it back; a spent one comes back with its period. With no key of Gemini left a test run does not start (one without Tavily searches without it), and the user is told, with the way on with a key of their own.
- The keys are added, listed, put back and removed from the server's command line ([21.2](../../phases/phase-21-first-result/21.2.md)); the admin page comes with [21.7](../../phases/phase-21-first-result/21.7.md).

### Who may run a test

- An account whose email is confirmed and that the sign-up's switches let in; a person on the waiting list sees sample posts.
- **No test run in the EEA, Switzerland or the United Kingdom** (the owner). Told apart by options 2 and 3 together, and either one refuses: the time zone of the browser, sent with the request, and the account's time zone must both be outside those countries' zones, and the user says once, before the first test run, that they do not live there; the answer and its day are kept. Such a user sees sample posts and is asked for a key of their own. The same notice says that Google's people may read what a test run sends, so no personal data belongs in the topics. The country of the address is not used.
- **A user of those countries with their own free key** is in the same position, since the service is an application made available to them: the legal pages ([14.5](../../phases/phase-14-website/14.5.md)) say that they need a key of a paid project. The service cannot tell a free key from a paid one and blocks none.

### The limits

The owner's: **5 test runs for a user in all, 3 in a day.** Beside them, each a value of configuration:

| Limit | Default |
| ----- | ------- |
| test runs that one user starts in a rolling 24 hours, the failed ones too (added by 21.4's review) | 6 |
| test runs of the whole service in a rolling 24 hours | 40 |
| of those, kept for users who have seen no test post yet | 15 |
| test runs from one network address in a rolling 24 hours | 5 |
| judgements of a bot's topics for one user in a rolling 24 hours | 10 |
| bots set up from a sentence for one user in a rolling 24 hours (21.9) | 10 |
| of those, on the service's keys, of all users in a rolling 24 hours | 60 |
| test runs of a user, in all, that search the web with Tavily too (21.8) | 2 |
| such runs of the whole service in a rolling 24 hours | 5 |

- A test run is not one of the plan's runs. A run that the service failed (the model overloaded, the keys spent, any error of ours) and a run whose topic was refused count against none of the user's limits.
- The network address is kept only as a keyed hash, for that day. The key of the hash is derived from the API's session key for this use alone.
- A user who reaches a limit is told which one, when it opens again, and that their own key always goes on. An admin closes the test mode (and the digest) for one user with `users.limits`.

### Topics that are not served

A short list in the specification ([plans and limits](../../../product/plans-and-limits.md#the-test-mode)), judged by the model once for the settings of a bot (their hash), before a test run spends anything on a search, and again when they change; what the provider refuses by its own rules counts as refused. News about such a subject is allowed. A wrong refusal can be reported.

As 21.16 built it: what is judged is every word of the settings that steers a run and its posts, the templates among them, and not when it runs or where it publishes; the judgement is made by the runner, on the model and a key of the service, before the run searches. A run stopped by it ends as skipped, so it counts against no limit, and the 10 judgements a day bound what it spends. A block by the provider's rules while a test run writes skips the run, which spent the keys and so counts among the runs started and the service's, though not the user's tries; it keeps a refusal of the settings that lapses after a day, as what a search found may cause it. Every started run counts against its network address, a refused one too. The personal digest ([21.13](../../phases/phase-21-first-result/21.13.md)) takes the same gate when it is built.

### The wider search

As 21.8 built it: a test run may be asked to search the web too. The run keeps that it does, and adds a source of Tavily for itself alone, never to the bot's configuration, so that no scheduled run or run by hand reaches the service's key. The setup from a sentence asks for it where the news rarely answer the sentence; after a post from the news the run's page offers the same bot with it, and marks what the web search alone found. Where the user's two, the day's five or the month's credits (the cap of the service's Tavily key, set when it is added) are used up, the run searches the news alone and the page says so before it.

### A bot from one sentence

As 21.9 built it: the API keeps the sentence and queues it, and a runner asks the model once. A user with a key of Gemini of their own spends it; every other request spends the service's, under the rules of "Who may run a test". The sentence is sent as data, and the answer is read by a schema of the fields of a proposal alone: it names a bot, asks a question back, asks in which language the posts are to be, or refuses a topic as above. The proposal becomes a bot only by the user's press, through the same route and limits as any new bot, and its topics are judged again before a test run. The sentence and the proposal are deleted after a day (hourly, by a runner) and are in the account's export until then; a request's job delivered twice asks the model once.

### A test run

It is a run of its own kind, beside the scheduled, the manual and the preview: it searches, selects and writes as a preview does, takes no item for good, and its post is kept to be shown ([21.4](../../phases/phase-21-first-result/21.4.md)). With no destination it writes by the template that a new channel of the bot's language gets. It looks at the last 24 hours, and at the last 3 and then 7 days when the search finds too little, before any request of the model; the post says which period it covers. Looking further back costs a source at most 9 searches in the run, the first window never cut. An overloaded model is tried again within minutes, not hours; then the run ends and the page shows a sample post of the nearest example, with the offer of an email when a test is possible. The candidates and the post go with the retention; the count of a user's test runs does not.

### The service's Telegram bot

- One for each environment, apart from the alarm's. Its **token is in the runners only** ([R22](../risk-register.md)); the API knows its public name. With neither, the joining is not offered.
- **Option 2: long polling** by one runner of the default group. It takes messages of private chats only.
- **Joining:** the page gives `t.me/<name>?start=<code>` (with a QR code on a computer). The code is 128 random bits, kept as a digest, used once, and ends after 10 minutes. `/start <code>` joins that chat to the account; the page goes on by itself and shows the Telegram name that was joined. A chat belongs to one account: a chat joined to another is not moved without a word, the bot says so and names no one, and the user confirms the move by a new code from the account they are signed in to.
- **Leaving:** from the website, by `/stop`, or by blocking the bot (seen by Telegram's update or by a refused send). Any other message is answered by one line that leads to the website.
- The chat's id and name are personal data: in the export, and erased with the account.
- **Sending:** the runners alone, at most 20 messages a second in all and 1 a second to a chat, waiting as long as a `429` says.

### The shorter way to real work

Taken by the owner on 2026-12-19: the first result on the page (21.4, 21.5); the bot set up from one sentence (21.9); the user's Telegram bot made by Telegram itself, in the guide and for every bot (21.10); sample posts on the landing page (21.11); a reminder to who stopped half way (21.12).

### The personal digest

The private chat with the service's Telegram bot as a destination for good, with the user's own key of Gemini ([21.13](../../phases/phase-21-first-result/21.13.md)). One bot serves it far past the service's size: at 20 messages a second, 3 messages a digest, 1,000 users' digests of one hour take under 3 minutes. Near the limits (digests of one hour taking more than a quarter of it, about 6,000 users at the same hour), schedules are spread inside the hour first, then a second bot is added; Telegram's paid broadcasts are not used.

As 21.13 built it:

- **A destination of its own:** the network `telegram-digest`, whose channel is the fixed marker `private-chat`, with a template as a channel's; one for a bot, and no token (the service's Telegram bot sends it, with the chat of the user's account at the time of the send, never an address in the destination). A post starts with the name of its bot, so that several bots of a user write to one chat. A delivery keeps the chat its messages went to, so that a change of chat never splits a post.
- **Deletion:** the retention period skips it; a take-down or a clear after 48 hours leaves the messages, says why on the run's page, and a clear still completes.
- **The topic gate:** the settings are judged once on the user's own key before the first send, and a verdict made already, by a test run too, is taken; a refusal stops the digest alone, and a judgement that fails waits.
- **Waiting:** a limit of Telegram, a refused or silent service bot and a network failure make a digest wait and never fail it: the run stays publishing and sends again after 2, 5, 15, 30, 60, 120, 240 and 480 minutes (2, 3, 10 and 30 where the bot has channels too, so that its next run is not held back). A run whose only destination is the digest is not started while the user has no chat, an admin closed the digest, or the last look at the service's bot found it refused; it is skipped with the reason `digest`, and spends no key.
- **Leaving:** `/stop`, a block of the service's bot, the website and an erased chat leave the chat; each minute the runner pauses the bots whose only destination is the digest (pause reason `no_chat`) and tells their users, and resumes them when the user joins again or the bot gets a channel.
- **The service's bot down (R23):** each user of a digest is told once, in the cabinet and by email, that the digests wait and that a channel with a bot of their own, made by BotFather, works all the same; the list of a user's Telegram bots offers no service bot to make one by, and the page says so. The alarm chat is told by the look at the bot (21.7).

### The readers of a bot (amendment, phase 27)

Taken by the owner on 2026-12-28 ([the readers](../../../product/readers.md)); built by [27.1](../../phases/phase-27-readers-of-a-bot/27.1.md). The service's bot serves a second kind of person: a **reader**, a Telegram account with no account of the service, who pressed Start by an invitation of an admin and gets the posts of the admin's bots.

- **Who is who:** Telegram's numeric id, which is also the id of the person's private chat. A reader is a row of `telegram_readers` by that id; a chat joined to an account stays a row of `telegram_chats` by the same id. Neither copies the other: they meet by the id in either order, a move of the chat changes nothing of the reader, and the language of a reader whose chat is joined to an account is read from the account. The nickname and the name are labels, read again at each message, and nothing is found or sent by them.
- **One truth of the leaving:** `/stop`, a block, and the leaving in the cabinet all go through the chat repository's two leave functions, which stop an **active** reader in the same transaction. A stopped reader returns by any working link and Start; a removed one never by a link, and is only marked as wanting to return.
- **The invitation link:** a code of 256 random bits (43 letters; the one-time code of a user's own joining has 22, and each is looked up in its own table, so the two are never mistaken). The link never ends and has no limit of people until an admin cancels it. A link is for one bot or for the service, and carries the reader's language. It opens nothing but becoming a reader: no session, no account, no joining of a chat.
- **How the code is kept:** the store holds its sha256 digest (how Start finds a link) and its seal, made with the API's own symmetric key (`SESSIONS_KEY`, as the sign-in's tokens are) and bound to the link's row, so that an admin with `readers.manage` can copy the link again. The runner, which has no such key, never opens a seal: it finds a link by the digest alone.
- **Who may have readers:** one rule, `ReaderRule`, asked by the API and the runner: the bot's owner holds `readers.manage`. Which key a post was made on does not matter to its readers: an owner whom an admin put on the service's keys (13.21) keeps their readers (the owner, 2026-12-29, who first had it that readers got only what was made on the owner's own key). The permissions `readers.view` and `readers.manage` join the catalog (record 0005), and a migration gives them to the super-admin role.
- **What the bot says:** to a reader, in the reader's language, as little as can be, with no command to stop; to anything a reader without an account writes, the service's contact (`LEGAL_CONTACT_EMAIL`, which the runners now read too) or, where none is set, the one who sent the link. The description Telegram shows before Start (`setMyDescription`, in the six languages and for every other) says what the bot sends and links the privacy policy; it is set once at each start of the polling runner.

## Consequences

- **Easier:** a new user sees a real post with nothing copied from another service; the store, the envelope and the runners' stages serve the service's keys as they serve a user's.
- **Harder:** the service now has a resource that all users share: it needs the caps, the limits, the refusals and the admin's view (21.2, 21.16, 21.7); one more Telegram bot in each environment, and its token is one more secret of the runners.
- **Risks:** [R21](../risk-register.md) is accepted (free keys against Google's terms); [R22](../risk-register.md), [R23](../risk-register.md) and [R24](../risk-register.md) as written.
- **Done by:** [21.2](../../phases/phase-21-first-result/21.2.md) (the keys), [21.3](../../phases/phase-21-first-result/21.3.md) (the joining), [21.4](../../phases/phase-21-first-result/21.4.md) (the test run and its limits), [21.16](../../phases/phase-21-first-result/21.16.md) (the guards), and the rest of phase 21.

## Cited by

[Phase 21](../../phases/phase-21-first-result/README.md), [record 0008](./0008-secrets-and-costs-of-users-bots.md), the [risk register](../risk-register.md).
