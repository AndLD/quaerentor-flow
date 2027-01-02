[← Product specification](./README.md)

# Glossary

One row per concept of the service. A name (a term or an alias) belongs to one concept only. Use – where a column has nothing to say.

| Term | Code name | Aliases | Definition |
| ---- | --------- | ------- | ---------- |
| **active sessions** | `Session` | – | the devices a user is signed in on, listed on the security page, which the user or an admin may sign out everywhere |
| **admin** | `Admin` | administrator | a user who holds at least one role, and so may use the admin area |
| **admin area** | – | admin pages | the part of the website for the admins, whose pages and actions each need a permission |
| **admin bot** | `AdminBot` | – | the first version's Telegram bot through which the owner read statistics and took posts down; the admin area replaces it |
| **alarm chat** | `adminChatId` | admin chat | the admins' private chat in Telegram, to which the service posts its alarms |
| **anonymous bot** | `anonymous` | – | a public bot whose author is not named: no public answer tells who made it, nor that two bots have one author |
| **API key** | `ApiKey` | user's key | a user's own key of the search service or of the language model, with which their bots run; kept encrypted, shown by a masked hint; a bot may have its own beside the account's ([the keys of a bot](./accounts.md#the-keys-of-a-bot)) |
| **audit log** | `AuditEntry` | – | the record of every action of an admin: who did what to which object, and when |
| **block** | `blocked` | – | an admin's stop of an account: its user cannot sign in, and its bots do not run, until an admin unblocks it |
| **bot** | `Bot` | user's bot | what a user creates to gather items by its criteria on its schedule and publish them as posts to its destinations |
| **bot copy** | `BotCopy` | copy | a bot that a user made from a public bot, with what the public sees of it and nothing else, which starts paused |
| **bots library** | `BotsLibrary` | library of bots | the public shelf of the service: the bots that their users published, which everyone may find, read, like and copy |
| **breakdown** | `TopicBreakdown` | – | the counts of what became of a run's candidates, by the topic whose search found them: repeated links, out of scope, excluded, kept by the selection (of them repeated events and taken) |
| **cabinet** | – | – | the signed-in part of the website where a user runs their bots, settings and plan |
| **candidate** | `ItemCandidate` | – | one item a search run found, before the run judged it: it becomes a taken item or is dropped |
| **channel** | `Channel` | group | a group or a channel on a social network |
| **Contact sales** | `PLAN.Custom` | – | the fourth plan of the catalog, with no price: its card and its contact form are hidden on the website until an admin shows them |
| **cookie notice** | – | – | the notice of the website's cookies, with categories (essential, analytics) a visitor consents to |
| **custom plan** | – | – | a plan an admin gives one customer, after a request through Contact sales: the plan `custom`, with the limits an admin raised for that user |
| **data export** | `DataExport` | export | a copy of a user's data, made at once as a file on request and offered before the account is deleted |
| **data request** | `DataRequest` | – | a user's request to an outside API that fills a fixed item, held by the guards of the service |
| **deletion** | `AccountDeletion` | – | a user's deletion of their account: the bots stop at once, the data is erased 30 days later |
| **description** | `description` | – | a bot's own words of what it gathers, from which the prompts of the language model are made |
| **destination** | `Destination` | – | one channel a bot publishes to, with its own template |
| **draft** | `BotDraft` | draft of the settings | a copy of what a bot gathers and how it writes, kept beside the live settings, which a user changes and tries with a test run, a preview or a test post, then publishes as the next version or discards; the channels, the name, the pause and the keys are no part of it |
| **editor of the requests** | – | – | the form of the cabinet that defines a fixed item's data request, with its test |
| **excluding group** | `ExcludedGroup` | – | a named group of words of the search criteria; the selection drops a candidate about them even when it matches a topic, and so does the subject of a filled fixed item |
| **fixed item** | `FixedItemSettings`, `FilledFixedItem` | – | a line of a topic filled only by its own kind of data (a data request, or a search of its own), never by a taken item; it belongs to its bot |
| **handover** | – | handing a bot over | the change of a bot's owner, offered by the owner and accepted by the other user; no token or key goes with it |
| **guest** | `BotGuest` | – | a user to whom the owner of a bot gave access to it, as a viewer, who sees it, as an editor, who changes what it posts, or as a manager, who does all that the owner does but share the bot, hand it over and delete it |
| **manager** | `BOT_ACCESS.Manager` | – | a guest of a bot whose level is above an editor's: they connect its channels, give its tokens and keys and publish it under the owner's name, and what they give stays with the bot; the owner is told of each |
| **gift** | `BotGift` | – | what a guest gave to a bot that stays with it when the guest's access ends (a channel's token, a key of the bot's own, a secret of a data request), kept with who gave it, which the owner sees |
| **reader** | `Reader` | – | a Telegram account that gets the posts of one or several bots in its private chat with the service's Telegram bot, by an admin's invitation, with an account of the service or none; not a guest, and not a subscriber, who pays |
| **invitation link** | `ReaderLink` | – | the link by which a person becomes a [reader](./readers.md), for one bot or for the service, with a language; not an invitation to share a bot |
| **resting access** | `restsSince` | – | a guest's access that does not hold while the owner has more guests than their plan allows: the oldest keep theirs, and it comes back with room |
| **incident** | `Incident` | – | a problem the service detects by itself (a server error, a failed run, stage or job, a bot that finds nothing), with a severity by rules; one row for one failure while it repeats, with a counter and the users and bots it hit ([support](./support.md#an-incident)) |
| **fingerprint** | `fingerprint` | – | what makes two failures one [incident](./support.md#an-incident): their source, their kind and their place, never an id of a request or a text of a user |
| **severity** | `IncidentSeverity` | – | how bad an incident is: critical, high, medium or low, given by the rules of [support](./support.md#severity), raised when more users are hit, and changed by an admin by hand; never by a language model |
| **incident clean-up** | `IncidentCleanup` | – | the deletion of a closed incident a number of days after its end, 90 at first; an admin changes the days or switches it off, and then every incident is kept |
| **support report** | `SupportReport` | report, user's report | what a user sends from the form "Report a problem": a problem, an idea, a payment or a question, with its context, which becomes a conversation with the admins and has a status ([support](./support.md#a-users-report)) |
| **report message** | `SupportMessage` | – | one message of a support report, by its user or an admin, with up to three pictures |
| **invitation** | `BotInvitation` | – | an owner's offer of access to a bot, sent to an email, which the person accepts or declines |
| **item** | `Item` | – | one thing a search run found and took: a piece of news, a price, a ticket, whatever the bot gathers; the pages call it "item" in English and «знахідка» (what the bot found) in Ukrainian |
| **language** | `PostLanguage` | – | the language a bot writes its posts in, Ukrainian, English or Russian (French, German and Polish follow), with its own prompt, check and formats; the words of every language are in the [translation glossary](./translation-glossary.md) |
| **like** | `BotLike` | – | a signed-in user's thumb up for a public bot, once for each user and bot; nobody is shown who liked |
| **limit preset** | – | preset of limits | a named set of limits that the admins keep, copied to a user's limits when applied |
| **legal page** | `LegalDocument` | – | the terms of use, the privacy policy, the cookie notice or the refund policy, each with versions a user accepts |
| **library of sources** | `SourceLibrary` | library | the shared catalog of sources and outlets of the whole service, each with its tags, from which bots take their sources |
| **limit** | `Limit` | – | a count a plan allows a user (bots, topics, runs, fixed items, retention), which an admin may raise for one user |
| **longest sentence** | `sentenceLength` | – | the most characters of the text that a bot is set up from, a limit of the plan that an admin may raise for one user; 500 on every plan to begin with, at most 4000, and the one limit that is never unlimited |
| **look-back limit** | `lookBackLimit` | – | the longest time window a search run may have; 24 hours by default |
| **maintenance** | `Maintenance` | maintenance mode | a time when the website shows the maintenance page, scheduled and announced or started at once; admins pass through |
| **multi-factor sign-in** | `mfa` | – | a second step of signing in; an option of every user and required of every admin |
| **news** | – | – | the subject of the owner's bot: news about Ukraine, international news that concerns Ukraine included |
| **item limit** | `itemLimit` | – | the most items one post lists; 30 by default, at most 300; a topic may have one of its own (`itemLimit` of the topic), empty by default |
| **notification** | `Notification` | – | a message of the service to a user or an admin, in the website at once and in some cases by email, switched off by group or event |
| **outlet** | `Outlet` | – | a site whose items the runs keep, known by its registrable domain, in the library of sources |
| **owner** | `BotOwner` | – | the user a bot belongs to, whose plan and keys its runs use; "the owner" of the service is another person, who runs it |
| **partner** | `Partner` | – | a user with a referral code and link, who earns free months for the users they bring |
| **places in reserve** | `reserve` | – | the number of bots, beyond those shown, that a landing page list of one language holds so that the next shows by itself when a bot before it leaves or stops being public; set by an admin with the number of bots shown, the same for every language |
| **permission** | `Permission` | – | one entry of the fixed catalog of what an admin may do, such as `users.manage` |
| **plan** | `Plan` | – | Free, Plus, Pro or Contact sales: the limits of a user and their price |
| **post** | `Post` | digest, publication | the one message a search run publishes to every destination of its bot: its items grouped by topic, written by the template |
| **post id** | `postId` | – | the id of a post in the service's own store |
| **preview** | `preview` | – | a post written and shown in the cabinet without being published; counted as a run |
| **promo code** | `PromoCode` | code | a discount of the service's own (a percent, an amount or free months) for some payments of a subscription |
| **promoted bot** | `promotedOrder` | promoted | a bot to which an admin gave a place among the promoted: it stands first in the bots library, the lowest place first |
| **public bot** | `PublicBot` | published bot | a bot that the one rule of the bots library calls public: published by its user, not blocked, not waiting for a review, by a user who may publish |
| **public profile** | `BotProfile` | bot's profile | what a bot shows beside its settings in the bots library: its description, image and cover, and whether its author is named |
| **queries** | `queries` | query | a few words about one subject that the search sends as they are, one or more per topic |
| **review before the library** | `BotReviewState` | review | an admin's reading of a bot before it is public, off by default; where it holds for the user (by a value for the unpaid, a value for the paid, or a rule by their tags, the first rule that fits holding) the bot waits, and is approved or rejected with a reason |
| **right to publish** | `mayPublish` | – | whether a user may show their bots in the bots library; an admin takes it with a reason, which hides all their public bots at once, and gives it back |
| **retention period** | `retentionPeriod` | – | the age after which a published post is deleted from every network; set per bot within its plan |
| **review before publishing** | – | waiting for review | a bot's switch, off by default, with which a run's post waits until its user publishes it, edited or not, or discards it; the bot also chooses how long it waits (1 hour to 7 days, or no expiry), whether it is dropped or published at the end, and whether the items of a dropped post are freed |
| **role** | `Role` | – | a named set of permissions, which the admins create and change at run time |
| **runner group** | `RunnerGroup` | – | the runners that take a set of bots, with their own address or proxy |
| **schedule** | `schedule` | – | when a bot's search runs start, in its time zone, at least 2 hours apart |
| **search criteria** | `SearchCriteria` | criteria | a bot's topics to include, the words that exclude an item, and its scope |
| **search run** | `SearchRun` | run | one search of a bot inside one time window, scheduled, manual or a preview |
| **seller of record** | – | – | the payment gateway as the seller of a subscription: it takes the payment, the taxes, the refunds and the disputes |
| **service's key** | `ServiceKey` | – | a key of the search or the model that the service owns, used by test runs alone, within its cap |
| **service's Telegram bot** | – | – | the service's own Telegram bot, which writes to users' private chats; not the alarm's, and not a user's |
| **source** | `Source` | – | a service or feed that finds items for a query: the search, a feed, or a user's data request |
| **super-admin** | `SUPER_ADMIN` | – | the role that holds every permission and cannot be deleted or emptied; the owner holds it first |
| **tag** | `tags` | bot tag | a short word in a bot's settings by which the bots library finds the bot; the same tag in another case is one tag. Not a user tag |
| **template** | `PostTemplate` | – | the description of a post's header, topics, item lines, formatting and media, one per destination |
| **generated line** | `GeneratedLine`, `generatedText` | – | the one line of the template's footer whose text the language model writes anew for every post by the user's prompt, with a fixed fallback |
| **topic** | `Topic` | – | one group of a bot's topic list; each item belongs to one, and the post lists the items by topic |
| **test run** | `test` (a run's trigger) | test mode | a run on the service's keys for a user with no key yet: its post is shown and sent to the user's private chat, and takes no item |
| **personal digest** | `telegram-digest` (a destination's network), `private-chat` (its channel) | – | the destination that is the user's private chat with the service's Telegram bot, with a template as a channel's, no token, and the name of the bot above each post; kept past the retention period, since Telegram deletes in a private chat for 48 hours only |
| **destination mode** | `DESTINATION_MODE`, `mode` (a destination's field) | – | what a destination gets: `live` (the posts of the scheduled runs and of "Run now"), `test` (a post only by the user's press) or `off` (nothing, with its token, template and posts kept) |
| **channel test** | `channel_test` (a run's trigger) | test post | a run on the user's own key that writes and sends a post to one test channel, takes no item, and counts among the plan's runs as a preview does; sent to a digest in its test mode it reaches the bot's readers too |
| **time window** | `timeWindow` | window | the span of publication times that a search run looks at |
| **trial** | `Trial` | – | seven days of Pro for a new account, without a card, run by the service; one per account |
| **user** | `User` | account | a person with an account of the service, signed in with an email and a password, Google, or both linked |
| **user cap** | `userCap` | cap | the number of accounts that open by themselves; the next people join the waiting list |
| **user tag** | `UserTag` | tag of a user | a labelled colour the admins put on a user, with a title (once, in any case) and one of a fixed list of colours, to find and filter users by; the user does not see it. Not the tag of a bot |
| **waiting list** | `Waitlist` | – | the people who signed up and wait for an admin's approval |
