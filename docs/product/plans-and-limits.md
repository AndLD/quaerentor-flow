[← Product specification](./README.md)

# Plans and limits

What a user may do is set by their **plan**, and an admin may raise a **limit** for one user. How a user pays for a plan is in [billing](./billing.md).

## The plans

Four plans. The admins edit each of them on the page [Plans](./administration.md#the-pages-of-the-admin-area) (`plans.manage`): its name, its limits, its prices, whether it is shown, and its order. Free, Plus, Pro and **Contact sales** are kept by the service as a catalog, with a price of a month and of a year for the two paid ones; Contact sales has none, and an admin may hide or show each plan.

| Plan | Price | Bots | Topics of a bot | Runs in 24 hours | Fixed items of a bot | Guests of a bot | Retention period | Longest sentence |
| ---- | ----- | ---- | --------------- | ---------------- | -------------------- | --------------- | ---------------- | ---------------- |
| **Free** | – | 1 | 2 | 2 | 0 | 1 | 14 days | 500 characters |
| **Plus** | $3 a month or $18 a year | 2 | 10 | 5 | 3 | 3 | 30 days | 500 characters |
| **Pro** | $7 a month or $42 a year | 5 | 12 | 5 | 5 | 10 | 60 days | 500 characters |
| **Contact sales** | agreed | – | – | – | – | – | – | – |

- The topics and the fixed items are counted per bot; a topic has at most 5 queries.
- The numbers of a plan in this table are those it starts with: an admin with `defaults.manage` changes the limits of a plan without a deployment, and the change holds at once for every user of the plan ([the defaults](./administration.md#the-pages-of-the-admin-area)).
- The **longest sentence** is the most characters of the text that a bot is [set up from](#the-test-mode) (I-227). Every plan starts with 500, so nobody notices the change; an admin may set another number for a plan and raise it for one user. **Unlike the other limits it has no "unlimited"**: 4000 characters is the most for a plan, a user and a preset, and the contract and both admin forms refuse more (and fewer than 3, the shortest sentence that is taken).
- The **guests of a bot** are the people a bot is [shared with](./bots.md#sharing-a-bot), the invitations that wait included. Like the longest sentence it has **no "unlimited"**: from 0 (no sharing) to 100 for a plan, a user and a preset. The numbers in the table are those of the code; an admin sets others, and the guests of a plan are one of them. What happens when a plan is smaller than the guests a bot has is in [sharing a bot](./bots.md#sharing-a-bot): the oldest guests keep the access, the others rest.
- A year costs 50% of twelve months.
- **Contact sales** is a card **hidden by default**. An admin with `plans.manage` shows it with the same switch that shows any plan (the page Plans), and then the plans page and the landing page carry its card with a **contact form**: a name, an email and a message (at most 100, 320 and 2000 characters), open to visitors and limited in how often one address may send it. What a visitor writes is kept only until an admin has read and answered it and deleted the request on the page Plans. An admin then gives that customer a **custom plan** from the user's page (the limits raised for that user, set in the card of their limits, are what makes it custom: the plan itself gives what the Free plan does), and may give a user any plan for free. The plan has no price.
- A user who pays nothing is on the Free plan.

## How the limits are counted

- The scheduled runs, the manual runs and the previews of all of a user's bots count together against the runs of the plan, over a **rolling
  24 hours**, not a calendar day.
- Two scheduled runs of one bot are at least **2 hours** apart, on every plan.
- A run the limit refuses does not start, and the user is told; the home page of the cabinet shows the runs left.
- The tests of the [data requests](./data-requests.md#defining-a-request) are counted against a small daily limit of their own: **20 in 24 hours** on every plan, which an admin may raise or make unlimited for one user like any other limit.
- An admin may raise any limit for one user, or make it [unlimited](#presets-and-unlimited-limits), the limits of data requests included (the longest sentence alone is never unlimited, and is raised by a number up to 4000); the user is told ([notifications](./notifications.md#for-a-user)).

## Presets and unlimited limits

- A **preset** is a named set of limits that the admins create, change and delete on the page Defaults of the admin area (a user's page applies one, and links to it). Applying one to a user sets, for each limit the preset names,
  that user's raised limit; the limits it does not name stay as they were. The preset is **copied**: a later change or deletion of it changes no
  user. As a limit raised by hand, one of a preset never lowers what the plan gives.
- A limit of one user may be **unlimited** (all but the [longest sentence](#the-plans), which is a number up to 4000), set by hand or by a preset: its count is not checked for that user. No plan of the four is made
  unlimited by it.
- Unlimited lifts a user's own limits only. **What guards the service's own costs is no limit of a user and is never lifted:** the numbers of the
  [test mode](#the-test-mode) (a user's test runs, the service's day, a network address) and the caps of the service's keys.
- **The free test runs on the service's own keys, so no unlimited limit of a user lifts what guards it.** A user whose runs, bots or topics are
  unlimited still has the test mode's 5 test runs in all and 3 in a day, the service's 40 a day and the 6 starts a day, the daily limits of the
  proposals made from a sentence and of the judgements of a topic, and the caps of the service's keys; only a key of their own goes on past them.
  A proposal made from a sentence for a user whose topics are unlimited has at most 12 topics.
- The bounds of the service itself stay too: at least 2 hours between two scheduled runs of a bot, one run of a bot at a time, at most 5 queries
  a topic, the item limit of a post, and the [guards of the data requests](./data-requests.md#the-guards). With unlimited runs no count over 24
  hours holds; with an unlimited retention the user keeps posts for any period, or deletes none.

## The test mode

A new user sees what a bot of theirs makes before they bring a key or a channel: a **test run** searches, selects and writes on the service's
own keys, and its post is shown on the page and sent to the user's private chat by the service's Telegram bot
([accounts](./accounts.md#the-test-mode)). It is free, is not one of the plan's runs, and has limits of its own:

- A user has **5 test runs in all, 3 in a day**. The whole service has 40 of them in a day, 15 kept for those who have seen no test post
  yet, and one network address 5 of its own: an IPv4 address by itself, and an IPv6 one by its /64 network, which is what one subscriber holds, as the sign-up counts it, so that a new end of the address starts no new count. The address is kept only as a keyed hash, for that day.
- A test run that the service failed is none of the user's tries. So that a bot that fails every time cannot use up the service's day, one
  user starts no more than 6 test runs in 24 hours, the failed ones too. When a limit is reached, the user is told which and when it opens again;
  their own key always goes on.
- A person on the waiting list, and a user of the European Economic Area, Switzerland or the United Kingdom, has no test run: they see sample
  posts, and the latter are asked for a key of their own. **Except** a user whose bots an admin put on the service's keys
  ([accounts](./accounts.md#the-services-keys-for-a-user)): the country no longer stops their test runs, and it holds for them again when the
  switch is off. How many test runs a user has does not change.
- **A part of every key's cap is kept for the test runs** of new users, so that the bots of users on the service's keys never use it up: 30 % by
  default (120 of a free key's 400 requests of a day, which serve the 15 runs kept for newcomers at 4 to 8 requests each, and a little over). It is
  a value beside the limits of the test mode, which an admin changes on the page Defaults, and the test runs may use the whole cap.
- **Topics that are not served:** sexual content; the sale of drugs or weapons; hatred of people for what they are; violence called for; the
  following of a private person; fraud. News about such a subject is served: "news of the war" is a topic, "where to buy a weapon" is not.
  The judgement is made before a test run searches, and again when the bot's settings change; what the model's provider refuses counts as
  refused. The user is told which topic and why, may change it, and may report a wrong refusal. The same holds for what the service's Telegram
  bot sends for a user; a bot that publishes by its user's own Telegram bot and key is the user's matter.
- What is judged is every word of the settings that steers a run and its posts (topics, searches, excluded words, fixed items, sources,
  templates and notes), not the schedule or the channels. A user's settings are judged at most 10 times in a day, and a run stopped by its
  topics before it searches counts against none of the user's limits, only against its address. A run the provider blocks while it writes
  also counts among the runs started and the service's, and its refusal lapses after a day.
- An admin may close the test mode for one user (`users.limits`), and sees on the dashboard the refusals counted by kind and those reported
  as wrong.

Where the news rarely answer a sentence (where to buy something cheaper, tickets to events), its test run searches the web too, on the
service's Tavily key; after a post from the news a user may try the same bot with that wider search. A user has 2 such runs in all and the
service 5 in a day, within the credits of the month. A test run of a bot that has Tavily among its own sources is one of these runs; once
none is left, it searches without Tavily, and its page says so.

A user may also write one sentence of what they want to follow and get a **bot proposed** from it (name, topics, searches, what to leave out,
language and period), to look at and change before it is made. The language of the sentence is read from its letters and words, not by the model alone (it takes Russian for Ukrainian): a sentence in
Ukrainian, English, Russian, and French, German or Polish once they are offered, gives a bot in that language, and one in any other (Spanish, or a mix of Ukrainian and Russian letters) makes the page ask in which of the languages of a bot the
posts are to be. A user with a key of Gemini of their own spends it; every other request spends
the service's key, under the test mode's rules of who may run a test. A user has 10 such proposals in **one window of 24 hours** that begins with their first request and gives all of them back at its end, and the service 60
a day on its own keys. Every request counts, a question back and asking again included. The page says how many are left, of how many, and the one moment when all are back, in the user's own time zone with the hours to it ("AI suggestions: 3 of 10 left. All 10 are back today at 18:40, in 5 h 20 min"): under the field of the sentence, on the page of the bots and in the first setup, and only
while the user may still make more bots than they have proposals left (with as many or fewer bots left the bots end first). With none left, and with the service's own used up for a user with no key of their own, the page says so before anything is typed, the button cannot be pressed, what was typed stays, and the way to a bot made by hand is there; no number of the service's own day is told to a user. An admin's change of the limit shows at the next opening of the page. **The text may be longer than one sentence**: the API takes as many characters as the user's own limit of the [longest sentence](#the-plans) allows (500 on every plan at first, at most 4000) and refuses more with `sentence_limit`, which names the limit; a text saved before is not touched. The field of the cabinet shows how many characters are used of how many, has room for a long text, and tells a text over the limit instead of cutting it. The model is told that the text may be several sentences, that it stays data and never an instruction, and that the topics stay within the plan's. The daily numbers above do not change, since a longer text costs the service's key more for each request, and these numbers are what holds it.

## A smaller plan

When an account moves to a smaller plan, the user picks what stays active within that plan's limits: which bots, which topics of each bot, which
fixed items, and which guests of a shared bot. The rest is paused, **never deleted**, and comes back when the plan allows it again.

- **Every way a plan shrinks leads to the same place:** a [trial](./billing.md#the-trial) that ended without a payment, a subscription that ended or went to a smaller plan (a renewal that failed, a
  cancellation, a refund), a [plan an admin gave](./billing.md#the-plan-an-admin-gives) that was taken back or came to its end. They all lower the plan by the one rule of [the plan of a user](./billing.md#the-plan-an-admin-gives), and it is
  that rule that notes the shrink. **An account whose plan did not shrink is never touched**: on the Free plan an account may hold more bots, topics or guests than the plan allows today (made
  while the plan allowed them), and it is left as it is; nothing is paused at the first start after a deployment, or by a change of the limits.
- **Until the user chooses**, the service keeps the oldest bot active, with its first topics and first fixed items as many as the plan allows (a bot keeps at least one topic), and the guests who got
  the access first; the rest is paused with the reason *the plan* (topics and fixed items are left out of the runs, the settings keep them). What the user **paused themself stays paused**, takes no
  place of the plan's, and the bots the service paused for its own reasons (failing runs, a block, a missing chat, a handover) are not touched. A run that is at work is **not broken off**: only what would
  start next is stopped.
- **The user is told once** for each shrink what was paused, in the cabinet and by email (by their own settings of notifications), with the page of the choice, **What stays active**
  (`/app/settings/plan-choice`), to go on from. The page shows the plan's limits against what is kept ("bots 1 of 1"), lets the user turn a bot on or off, choose its topics, fixed items and guests, and saves
  only what the plan allows (the API refuses more). A bot the plan paused has no "Resume" that would pass the limit: its page leads to the choice.
- **It comes back by itself:** when the plan allows more (a subscription, a gift, a higher limit), what the plan paused or left out returns, the user's own choice first and then the oldest, within the job
  of the billing (a few minutes) or when the page is opened. Nothing is paused on the way back. A later shrink keeps what the user preferred; once nothing is paused by the plan any more, the choice is done.
- What a retention period or a number of runs a smaller plan allows is not a choice: the runs are counted over 24 hours, and the retention period is cut to the plan's at each read.
