[← Product specification](./README.md)

# The bots library

The **bots library** is the public shelf of the service: a user may show a bot of theirs to everyone, so that a new user finds a bot that works and
copies it instead of starting from nothing. It is another thing than the [library of sources](./source-library.md), which holds the sources that
bots read, and than sharing a bot with one person.

## What a user publishes

- A bot has a **public profile**, kept beside its settings and not among them: whether it is published and since when, whether its author is named, a
  **description** for the public, an **image**, and a **cover** that is an image or a colour of a fixed list. A bot with no profile is not published.
- A bot's **tags** are short words in its settings (at most ten, each at most 24 characters, letters, digits, spaces, hyphens and underscores). The same
  tag in another case is one tag, and a bot holds it once. A bot stored before tags have none.
- The user switches the bot into the library and out of it at any time; out is at once (every snapshot of the bot is deleted). A bot is published for everyone, with no account needed to
  read it.
- **The author is named by default:** the name and the avatar that the user set in their profile, and nothing else of the account. The user may publish
  a bot anonymously instead, for each bot and at any time: no public answer then tells who made it, nor that two bots have one author. A user with
  no name is asked for one, or publishes anonymously; an email never takes the place of a name. An admin with the permission to see users always sees the
  owner.

## A bot in the library is a snapshot

What the library shows of a bot is **a snapshot of it** (I-199), made when the user publishes it and made again only when the user presses **"Update in the library"**. The public page, the
card, the search with its filters, the suggestions of tags, the landing page and the copy read the snapshot and never the bot itself, so a save in the cabinet is not public until the user chooses it.

- **The snapshot holds all that the public sees of a bot:** its name, its tags, the description, the image and the cover, the settings that the public may see (one list, `snapshotSettingsOf` of the contracts, field by field: what the bot gathers, its topics, words, queries and fixed items, its exclusions and notes, its schedule and time zone, its limits, its retention and the template of each destination, and no channel, no token, no mode and no review before publishing), and the sources of the library that the bot uses at that moment (the sites too, which are not in the settings; a feed only while the bot's live settings read it).
  A field that is added to the settings later is not in a snapshot, so not public, until someone puts it on that list.
- **"Publish" makes the first one;** "Update in the library" replaces it with the bot as it is saved then; a draft of the settings is not in it. The button stands on the cabinet's page "Bots library", and is offered
  **while the bot and its snapshot differ**, with what differs in plain words: the name, the tags, the description, the image, the cover, the language, what the bot gathers, the topics, the words and queries, the exclusions, the notes, the schedule, the limits, the templates, the data requests, the sources. A save that changes nothing the public sees (a channel,
  the review before publishing, the value of a secret) leaves the bot up to date, and nothing is asked of the user.
- **What still holds at once**, since it is not in the snapshot: taking the bot out, being anonymous or named, hiding or showing the history of runs, deleting the bot, an admin's act (a block, a place among the promoted, the right to publish), the author's own name and avatar, and the likes. Publishing after the bot was taken out makes a new snapshot.
- **A picture that was replaced** in the cabinet is kept until no snapshot shows it, and then deleted; the pictures of a bot that is taken out stay, since the user may publish it again.
- **The runs on the public page:** a run is shown when it was made with settings that were published, those of the snapshot or of an earlier one since the bot was last published; a run keeps the version of the settings it took (by the version its post was last written for, if that is another), and versions that differ only in what the public does not see count as one (the one fingerprint of what the public sees, computed by the store in SQL). A run with settings that are not published is not shown, and not counted in the day of the last run; the cabinet tells the user how many of the new posts are not shown until they update. A run of an earlier snapshot is marked **"Earlier version"**. At the first publishing the runs made with the same settings are shown at once, those with older settings are not; publishing again after the bot was taken out starts the history anew.
- **"Hide the run history"** is a setting of the publishing, off by default, which takes the whole history off the public page (the open route of the runs answers with none for everyone, the owner's preview too, and says that its author does not show it). The words beside it recommend leaving the history open, since it shows people what the bot does, and say what it is for: a bot whose posts should not be read here, for example because of its private sources. The day of the last run stays on the page, the card and in the order of the list. It holds at once, in both directions, and needs no update and no review. The copy does not change.

## Editing it in the cabinet

The editor of a bot has a page **"Bots library"**, beside the pages of its search, its sources and its schedule (the address `/app/bots/<id>/library`).

- **The tags** are part of the bot's settings, so they are saved as the other settings are, to the live settings or to a draft. The page suggests the tags that the
  *public* bots of other users use, the most used first, in lower case; a bot that is hidden, blocked, waiting for a review or of an erased account is never a source of
  suggestions, nor are the user's own bots. The tags of a bot are also seen on the admin's page of it.
- **The switch "Publish to the bots library"** takes effect at once, in and out; in it makes the first snapshot, and the card "What the library shows" below it tells the day of the snapshot, what differs from the bot as it is saved, and has the button "Update in the library". Before the **first** publishing the page lists what everyone will see, the author's name and
  avatar included, and what no one will, and asks the user to publish; after that the switch is one click. **The author** is named by default, or the bot is published
  anonymously; for a user with no name the page offers a link to the profile and the anonymous choice, and an email never takes the place of a name.
- **Why a bot is not seen** is told to its owner by the reason an admin gave: the bot was blocked, the right to publish was taken, the account cannot publish, the bot waits for a
  review or was rejected in one (with the reason). While an admin blocks the bot, or the right is taken, the switch cannot be turned on; a bot that is already on can always be
  turned off.
- **The profile** holds the description (up to 1000 characters), a cover colour of the fixed list, and two pictures: an **image** (a square, beside the name) and a **cover image**
  (a wide strip). A cover is an image or a colour, never both: a cover image takes the colour's place, and choosing a colour deletes the image. The profile can be set before or
  after the publishing.
- **The pictures** are checked and made smaller as an avatar is, by the same code: the page draws the chosen file again on a canvas (so no data of the camera, no place, leaves
  the device), the API accepts a JPEG of at most 64 kB and nothing else, keeps it under a new name each time, serves it **to everyone only while a public snapshot of its bot shows it** (I-194: the one rule of `publicBotWhere`, so a bot that is taken out, blocked, waiting for a review, rejected, whose author's right is taken or whose account is being deleted shows no picture, and a picture that was uploaded and not published is not open either), and
  **deletes the file it replaces**, the file of a picture that is taken away, those of a bot that is deleted, and those of every bot of an account that is erased. A picture that
  cannot be read when shown (a file the storage lost) is shown as no picture.
  **Who else reads a picture:** its owner, signed in (the cabinet's page and the preview), and an admin who sees the library's page (`bots_library.view` or `.manage`, with the second factor), for the pictures that a public snapshot or the one that waits for a review shows. Anyone else is told 404, as for a file that does not exist. A picture that everyone may read is kept by a browser or a proxy for **a minute** (`Cache-Control: public, max-age=60`), then asked for again, and the address of a picture is new at each upload; the answers for the owner and an admin are `private, no-store`, and the answers carry `Vary: Cookie`. So a bot that leaves the library takes its pictures with it at once for everyone who asks, and a browser that kept one has it for a minute more; a person who saved the file keeps their copy. The files stay in the storage while the bot is private, since its user may publish it again.
- **With no file storage** (`FILES_*` not set) the profile says so, offers the colours alone and no upload; sending a picture anyway is refused (`files_unavailable`).
- **The preview** of what the public would see after an update is built by the same code as the public view (`publicBotOf`) from the bot **as it is saved now**, also before the publishing and while the bot is hidden, and shown to
  its owner alone (`GET /bots/<id>/profile/preview`, and `/runs` for the last posts); it adds nothing that the public view would not. The page "Bots library" shows it under the profile,
  made by the library's own components: the card as the list shows it, and the page of the bot, folded until the user opens it. It is read again after each save. Nothing in it can be pressed
  (it is `inert`): the card's link would lead to a page that is not found while the bot is not public, and the thumb and the copy button are for others. While the bot is public the preview
  has a link "See it in the library", and while it is not it says so.
- **What the user reads before the first publishing** is true to the public view: everyone sees the bot's **last posts as its channel got them**, those of a private channel and those sent
  before the publishing too, with the **fixed lines** and the **news of the user's own sources** that stand in them. What no one sees is the keys and tokens, the channels and chats and any link to
  them, the headers and addresses of the data requests, the *list* of the user's own sources with their addresses and the drafts (the news they gave can stand in a post), what tunes the runs,
  the email and anything else of the account. The two lists are in the three languages, and a test holds that the words name the posts.

## What the public sees of a bot, and what never

What the public sees is **a list of what may be shown, and nothing else**; it is never a list of what is hidden, so that a field that is added to a
bot's settings later stays hidden until someone puts it on the list.

- **Shown:** the name, the tags, the description of the profile, the language, what the bot gathers with its topics (their names, icons, notes and
  parts), the words and the queries of each, its schedule with its time zone, the lines of its templates, the sources that an admin approved in the library of
  sources, less those that the user marked private (a feed only while the bot's live settings read it), the pictures, the day it was published, the day of its last run, its last runs with their posts ([below](#the-public-page-of-a-bot)), the number of likes, and whether an admin promoted it.
- **Never:** keys and tokens, and their hints (a bot's own [API keys](./accounts.md#the-keys-of-a-bot) among them); the channels and the chats a bot posts to, and any link to them; the headers and the address of a data
  request, and the fixed items made of them (their lines are only in the posts, [below](#the-public-page-of-a-bot)); the sources that are private to their user, whether the entry is or the user marked the source of this bot private ([the mark](./source-library.md#a-private-source-of-a-bot)), and the sources that no one has reviewed; the drafts; the
  address of a template's media; the settings that tune a run (the look-back, the item limit of the post and of each topic, the retention, the review before publishing); the owner's
  email and id.
- **Addresses in what a user typed.** A name, a word, a query, a note or a template line may itself hold a key in an address, or link the author's own
  channel. The public sees such an address **cut to its host** (a link of Telegram is shown as `t.me`), and anything that has the form of a key, an email or the
  name of a channel is cleaned. The address of a source of the
  library is shown as the library shows it to every user, without its user information, its query and its fragment.
- The time of a publishing, of a last run and of each run shown is told as a day only: the time of day could tie the bots of one author together.

## The public page of a bot

- A public bot has a page of its own at `/bots-library/<bot id>`, which stays the same when the bot is renamed and is open to everyone with no account. It shows the
  cover and the image, the name, the tags, the language, the day of the last run, the likes, the mark "Promoted", the author's name and avatar unless the bot is
  anonymous, the description, the settings that may be shown, laid out to be read and not as a form, and the last runs. Its body is one component, which the
  preview in the cabinet shows with the same data. The place of the button that likes the bot holds the thumb ([below](#likes-and-copies)); the button that copies it is [below](#copying-a-public-bot).
- A bot that is not public is **not found** at its address, its owner too; they read it in the cabinet, where the profile has its preview.
- **The page is hidden with the library**: it is one of the content that an admin can hide ([website](./website.md#what-is-visible)), under the entry of the library. While
  that is hidden, no address of a bot is found, and an admin who may preview sees it under the notice, not indexed. It has no switch of its own for search engines: it
  follows the website's one (`SEARCH_INDEXING`).
- **The day of the last run** is the day the newest finished run of the bot started, a run of its schedule or one started by hand (by its user or by an admin), whatever became
  of its post: one that failed, found nothing or waited for review counts. A preview, a test run, a test of a channel, a run refused at its start and one still on its way do not.
  A bot that never ran has none. The library's page (25.3) reads the same day.
- **The last runs** are a short list (the newest five) that opens and folds: for each its day, how many items its search found, how many of them the post tells of, and the post
  itself as the channel got it. A run is there only when its post went to a channel and is still there: a run of the schedule or of the hand, whose post at least one
  message of a channel got and was not taken down (by its user, by an admin or by the retention, which then ends its stay on the page). Never a preview, a test, a post that waits for review, was
  discarded or expired, a run that failed or found nothing, a post that went to its user's private chat only, nor the media of a post (only its text).
- **What the post tells.** The text a channel got, in Telegram's HTML, is rebuilt from the formatting a page shows (bold, italic, underline, strike, code, a spoiler, a quote) and links to
  web pages, and nothing else. A text is cleaned as the rest of the page is: a key, an email, a handle and the name or the id of any channel the run's post went to or the bot posts to now
  are replaced, and an address in the words is cut to its host. A link to Telegram, or to anything that is not a web page, loses its link and keeps its words; the address of an
  article, which is what the post is about, stays a link, without its user information, and a link that holds a key or a channel's name is dropped. A link that carries a secret or a signature in its query, or another Telegram address in it, is dropped too. A channel's name, its id
  and any link to it are never in an answer.
- **What a post is, here.** A post is shown as its channel got it, so the lines of its [fixed items](./bots.md) and the news it took (from the sources the bot reads, private ones too) are
  in it, as the readers of the channel read them; what stays out is the data behind them (the headers and the address of a data request, the key). It is shown whether the channel is
  public or private, and whenever it was sent: the user who publishes a bot shows its last posts, and the page says so to them (25.2). Hiding the library hides its pages and not the API's
  answers for a public bot, as before. How often one address may ask for the open routes is limited (see "How often one address may open the pages", below).

## When a bot is public

One rule, read by every page and every endpoint of the library. A bot is public when its user published it, it is not deleted and not blocked by an
admin, it does not wait for a review and was not rejected in one, **it has a snapshot that everyone reads**, its user may publish and is not blocked, the user has not asked to delete the account,
and the bot either is anonymous or its user has a name. A bot that is not public is **not found** by anyone, its owner included: its owner reads it in
the cabinet, with the reason it is not seen.

- **Blocking** (an admin): the bot leaves the library at once, its runs go on, its owner is told why, and again when the block ends.
- **The right to publish** (an admin takes it from a user, with a reason): all the user's public bots are hidden at once and the switch in their
  cabinet is refused; given back, they return. The user is told of both. The admin's page for both, and for the places among the promoted and on the landing page, is described in [administration](./administration.md#the-bots-library-in-the-admin-area).
- **The review before a bot is public** is off by default, and is [described below](#the-review-before-a-bot-is-public). Where it holds for a user, a bot
  waits for an admin's approval and is not public until it is approved; one that was rejected is not public, and its user may change it and ask again. The
  states are none, waiting, approved and rejected.

## The review before a bot is public

An admin may ask that a bot is read before it is in the library. The setting stands on the admin's page of the bots library ([administration](./administration.md#the-bots-library-in-the-admin-area)), beside
the list that it fills, and not among the defaults of the service, which are what a new bot and a plan start with (that page links to it). **It is off for everyone until an admin turns it on:** with nothing
set, a bot is public as soon as its user publishes it, as it was before the review existed.

- **Two checkboxes for each value** (I-199). Each value of the review is a pair: **"Review the first publishing"** and **"Review the updates"**, both off by default, and any of the four combinations can be set. So it is for the users without a paid plan, for those with one, and in each rule by tags. A rule that fits a user gives both values at once, in the order that holds today, and the user's page in the admin area shows both. **The first publishing is each bot's own:** a new bot of the same user is a first publishing again, and it stays one until the bot has been public once, so a bot that waits, or was rejected and is asked for again, is still in it. **An update** is every later press of "Update in the library", and a publishing again of a bot that was public before.
- **For whom it is on.** The admin sets **a pair of values for the users without a paid plan** (the free plan) and **a pair for those with a paid plan** (any other), each checkbox on or off, and any number of **rules by tags**
  ([user tags](./administration.md#the-tags-of-users)), each with a set of one or more tags and a pair of values. A rule is for the users who hold **all** the tags of its set; a rule with no tag does not exist. **A rule by tags stands above the two values by plan:** when several rules fit a user,
  the first in the admin's order holds, and the admin moves them up and down. So a tag can free trusted users from the review, or ask it of a few while it is off for the rest. The review holds for no one the rules do not name.
- **The value is taken when the user asks.** When a user switches a bot on, or presses "Update in the library", or asks again after a rejection, the service reads their plan and their tags and decides then, by the value of the first publishing or of the updates as above: where the review holds, the snapshot **waits**, and elsewhere it is public at once.
  Nothing else decides it. **A change of the values, of the rules, of a user's plan or of their tags changes no bot that is public, and none that waits**; a bot that waits stays so until an admin decides or its user publishes again.
- **Where the updates are reviewed,** an update waits and **the snapshot that is public stays public** until the new one is approved; a rejection leaves it public too, and the author reads the reason (it stays on the page until they update again). A newer update takes the place of the one that waits. The admin sees the snapshot that waits, as everyone would read it, with what differs from the public one, and approves exactly what they read: an approval names the moment the admin read the bot by, and a snapshot made after it is refused (`review_stale`). **Where they are not,** an update is public at once, and the admins see the bot marked "updated since the approval", as before, to look at it when they wish. A bot taken out and published again waits (or not) as an update, and is not public until it is approved.
- **What the user sees.** Before the first publishing the page says that an admin reads the bot first, that it is in the library only after they approve it, and that the user is told (the button asks for a review instead of publishing). Before the press of "Update in the library" it says whether an admin reads the update first, and only that: never which rule asks for it. A bot that waits says so, with a button that takes the request back, which switches the bot off. The user is told, by the bell and the email
  they chose, when the bot is approved and when it is rejected. A rejection carries the reason that the admin wrote; the user reads it on the same page, may change the bot, and asks again with a button, which reads the value anew. The page never tells the user which rule asked for the review.
- **What the admins see.** A bot that waits is a bot of the list that the admins read ([administration](./administration.md#the-bots-library-in-the-admin-area)), with the day it was asked for, the rule that asked for it (the value by plan, or the rule by tags with its tags as they stand now, or that the rule was taken out meanwhile),
  and the bot as everyone would read it (the same page of the bot, built by the same code, which nothing in it can press). The admins who may manage the page are told when a bot starts to wait, once for each asking.
- **Approving and rejecting** (`bots_library.manage`): an approval makes the bot public at once, and its user is told; a rejection takes a reason of up to 300 characters, which the user reads. A bot that was rejected may be approved later, by an admin who changed their mind. A bot that was never asked to wait, or is approved already, cannot be rejected (it is blocked instead).
- **An update that is not reviewed shows at once** and is **marked for the admins as updated since the approval**: the snapshot was made after the approval, and none waits; a save of the bot that the user did not publish, a block, a place among the promoted and any other act of an admin is not an update. An admin who looks again marks it as looked at, which tells the user nothing, and may block the bot.
- **Never found while it waits.** A bot that waits, or was rejected, is not found by the public page, the search, the filters, the counts, the suggestions of tags, the landing page or a copy: the one rule of the library reads the state, and a test holds it.

## Likes and copies

- **Likes.** Signed-in users like a public bot once each, and nobody is shown who: the answers hold the user's own state and the count, never a name, an id or a list of people.
  A user's like of their own bot counts for nothing, so none is made: the route refuses it (`409 own_bot_like`) and the owner sees the count alone.
  - **One like for a user and a bot**, kept by the key of the table, so that a second press takes it back and two presses at once (two tabs, a double tap) leave one. The routes are
    `PUT` and `DELETE /bots-library/bots/<id>/like`, both idempotent: the first makes the like (or finds it), the second takes it back (or finds none). Each answers whether the user likes the bot
    now and its likes as the page shows them.
  - **A bot that is not public answers as one that does not exist** (`404`), to make a like or to take it back, whoever asks. A bot taken out of the library keeps its likes for its
    return; they count again when it is public. The likes of an erased account go with it.
  - **The thumb** is on the page of a bot (a button "Like", pressed when the user likes the bot) and on its card (a thumb with the count, in the footer, above the card's link). A visitor with no
    account sees the count and a link to the sign-in that brings them back to the same page, address and choice of filters kept. The button is off while a press is on its way, and the pages
    are read again after it, so that every count follows. Which bots a user liked is asked once for the whole page of cards (`POST /bots-library/likes/mine`, at most 24 bots, a bot that is not
    public in neither list); the pages that read it are not cached.
  - **The limit of requests.** The routes of the likes are the first of the API with a limit for a user: at most 60 presses (likes and takings back) and 240 questions of what the user
    liked in a minute, counted by the user's id in the memory of the API's process (a sliding window); the next ones answer `429 too_many_attempts` and are not counted. It needs no table and no
    setting; a restart forgets the counts, and with several processes each keeps its own, so the real limit is at most their number times these. The open routes have a limit by address (below).
- Two counts of copies are kept for each public bot: how many copies were made, and by how many users (one for a user, however many copies). A user's copy
  of their own bot counts in neither. Only the admins see the counts of copies; everyone sees the likes.
- A like or a copy of a user who is erased goes with the account; a copy that someone made stays when its source goes, and names no source.

## How often one address may open the pages

The routes of the library that need no sign-in (the search, a bot's page and its runs, the pictures of the bots; the landing page's own route is no part of it, nor is the rest of the website) are limited by the address of the visitor, in a sliding window of a minute (I-198): at most **120 openings of pages** (the search and a bot's page) and **600 requests of any kind** (the pages, the runs of a bot and its pictures, and the tags the cabinet offers). The numbers are far above what a person does; people of one mobile network may share an address. They are settings of the API with these defaults (`LIBRARY_PAGES_PER_MINUTE`, `LIBRARY_REQUESTS_PER_MINUTE`), so nothing is set on production.

- **The address** is taken as the sign-up and the test mode take it ([I-161](../operations/service-deployment.md)): `X-Forwarded-For` on a connection from a trusted proxy alone, the entry that the proxies wrote, never one that the visitor put before it. An IPv6 address counts by its network of 64 bits, a mapped IPv4 one as the IPv4 address. The pages are made by the web application, which asks the API itself: it passes on the `X-Forwarded-For` that the edge wrote for the visitor's own request, as it is, and adds nothing of its own; its connection is from the private network, so the API trusts it as it trusts the edge, and the visitor cannot choose the address they are counted by.
- **Past the limit** the API answers `429 too_many_attempts` with `Retry-After` (the seconds until the oldest request leaves the window), and no search is made for the request; a request that is refused is not counted. The website then shows, in the visitor's language, a page that asks them to wait a moment, and keeps the search engines from it. That page has the status 200 of the web server's own answer, since a page cannot choose its status after it has begun.
- **The count** lives in the memory of the API's process, at most 10 000 addresses at once (the one that asked longest ago is forgotten first); a restart forgets it, and with several processes each keeps its own.

## Copying a public bot

- **The button** is under the bot's name on its public page. The page asks the API first (`GET /api/bots-library/bots/<id>/copy`, signed in) what the user's plan says of the copy, so what does not fit is told **before** anything is made: the bots the plan allows (the copy is one more), and the topics the plan allows in a bot (the copy has the source's topics). A copy that does not fit is not offered, with the limit named; the press is refused with the same limit (`bot_limit`, `topic_limit`) if it is sent anyway. A visitor is shown "Sign in to copy this bot", which leads to the sign-in and brings them back to the page and the button. A user sees no button on their own bot, but a link to it: the cabinet copies it, as before, and that copy is another thing.
- **What is copied** is built from the public view of the bot (`publicBotOf`) and from nothing else, so that what the page does not show cannot be copied: the name, the tags, the language, what the bot gathers, its topics with their parts, words and queries, and its schedule with its time zone. The copy also has the keyless search of Google News in its language, and the feeds that the library shows for the bot, found again in the library by the kind and the address as they are shown (a site or an outlet goes into the copy's set of the library, a feed into its settings). Everything else is the settings of a new bot: no fixed item, no limit of items of a topic, a post's limit of 30, no exclusion and no note to the model, no retention, no review before publishing.
- **What is never copied:** a channel or a chat, a token or a key (the bot's own keys too), a header or an address of a data request, the media of a template, the template itself (the page shows its lines; the copy has no channel, and a channel takes the template of a new one), a source that is private (the entry, or the mark of the bot) or that no one reviewed, the public profile (description, pictures, tags' switch, publishing), the likes, the runs and the posts.
- **What the cut addresses become.** A name, a word, a query or a note that had an address in it is shown with the address cut to its host (a link of Telegram to `t.me`), and the copy keeps **that text as it is shown**: no source and no link is made of a host, and nothing that does not work is made of it. A feed whose shown address differs from the library's (its query is cut) finds no entry and is left out; so is a feed that is not HTTPS and a second feed of one site. A bot whose shown texts make no valid bot (a text that the cleaning emptied) answers `bot_not_copyable`.
- **The copy** is the user's own new bot, paused, with no channel and no key, and it counts against the limits of the plan like any bot. It keeps where it came from: a record (`bot_copies`) with the source, the user and the moment. A later change of the source does not reach the copy, and the copy is not in the library until its user publishes it, with a profile of its own. It stays when its source goes, and names no source.
- **After the press** the user is taken to the copy's page in the cabinet, which says what is missing and leads to giving it: a key of Gemini where the user has none, where the posts go (the private chat or a channel), and the switching on, with a button to the guide's first question (where the posts go).
- **A bot that stops being public while the page is open** answers as one that does not exist: the check and the press give the same 404 as an unknown bot, and the page says the bot is no longer in the library and leads back to it.
- **Two presses at once make one copy.** The page makes an id once for its button and sends it with every press; it is the id of the new bot, so a second press finds the bot that the first made (also when the first is still being made, or when the plan has no room for a second bot) and makes no other, and the copy is recorded once. A press with another id (another window, another visit) is another copy.
- **The counts:** a copy counts once in the copies and once in the people who copied, however many copies a user makes (two copies of one user are two copies and one person); a user's copy of their own bot counts in neither ([above](#likes-and-copies)).

## The page of the library

A public page of the website at `/bots-library`, in the three languages; a bot's own page is `/bots-library/<bot id>`. Anyone reads it, with no account.

- **What it lists:** the bots that are public by the one rule above, and no other; the search, each filter and each count read the same rule. A bot that is not public is found by none of them.
- **The search** is a field with a button that has a search icon, over the bot's name, its description and its tags: a part of a word in any case finds a name or a description, and a tag is found when it is the whole text or one of its words.
- **The filters:** by tags (a bot must have every tag chosen, at most five) and by language, each offering only what the bots that pass the other filter have, with how many. **The order:** the promoted bots always first, by the place the admins gave them; then by likes (the author's own like counts for nothing), by the last run, or by the newest; bots that tie come newest first. Most liked is the order the library opens in.
- **By pages** of 24 cards, never the whole library; a page past the last shows the last. The choice (search, tags, language, order, page) is in the page's address, so it can be shared and the way back keeps it; the plain address is the library itself, and a search, a filter or a page past the first is kept from the search engines.
- **A card** shows the bot's image over its cover (the cover is an image or a colour; a bot with neither has a neutral cover, and a picture that cannot be read gives way to the first letter of the name), the name as a link to the bot's page, its tags, the beginning of its description (cut at a word, about 160 characters, cleaned as the public view is), the language, the count of likes with a thumb up, the day of its last run, and the mark "Promoted". It never shows the author.
- **The last run** of a bot, here and on its page, is the newest run of the bot that finished and that the bot made for real, by its schedule or started by hand. A preview, a test run, a test of a channel and a run that was refused at its start are never one. It is shown as a day (in UTC); a bot with none says it has not run yet.
- **An empty library** and **a search with no result** say so, and lead on: to making a bot, or back to the whole library.
- **Hiding.** The page is one of the website's content that an admin makes visible or hides (page visibility), hidden until an admin switches it on. While it is hidden it does not exist for visitors (the same answer as an unknown address, no mention in the sitemap, and none of its words in what a browser is sent), and its links go from every header, the menu and the landing page. While it is visible every header (the website's, the account pages', the cabinet's and the admin area's) has a link to it: an icon with its name for a screen reader and as a tip, to the left of the language picker and the avatar; the website's header and the landing page name it. The search engines follow the one switch.

## On the landing page

- **Real bots stand before the samples.** The bots that an admin marked for the landing page ([administration](./administration.md#the-bots-library-in-the-admin-area)) are the cards of the library, the same card as the library's list, in the section "One service, any subject", before the samples written by hand and in the order of the places the admin gave them (the lowest place first, the newest published first among equals; a place may be given twice). At most six stand there; the rest wait for a place to free. The card leads to the bot's page, and a line under the cards leads to the whole library.
- **Only what is public.** The list is read by the one rule of [when a bot is public](#when-a-bot-is-public) (`publicBotWhere`), so a bot that its user takes out, that an admin blocks or whose user may not publish leaves the page by itself, and comes back with its place when it is public again. A bot whose settings cannot be read is left out. An admin's act on a bot in the admin area (a mark, a block, a place) ends the web server's kept list at once; a bot that its user turns off leaves within a minute.
- **A visitor has no session**, so the card shows the count of likes and no thumb to press (the thumb is for the library's page and the bot's own page).
- **The samples written by hand stay as they are**, each with its note ("A post made by a run of a bot…", with its date), which is the sample's alone; the real bots carry none. The two groups have their own small headings only while both are on the page. An admin can hide each sample and show it again, all of them too, in the admin area ([the website's words](./website.md#the-pages)), and none is hidden by default. With nothing marked the page is as it was; with every sample hidden and nothing marked the section is not on the page.
- **Fast and safe.** The page asks the API for the cards with no cookie, keeps the answer for a minute and waits at most two seconds; a list that cannot be read is no bots, and the page shows the samples as before. Nothing of this makes the page fail.
- **Hidden with the library.** While the bots library is hidden from a visitor ([the website](./website.md#what-is-visible)), the page does not ask for the cards and shows none, nor any link to the library. An admin who previews the hidden library sees the cards under the notice that the library is hidden.

## In the rest of the service

The library reaches the places of the service that are not its own pages.

- **The legal pages.** The [terms of use](./website.md#the-legal-pages) say what a user allows by publishing a bot (everyone sees it as this page tells, any user may copy it, a copy that was made stays when the bot is taken out or the account erased and names no one), that the author is named unless they choose otherwise, what may not be published, that an admin may read, block and take the right to publish away, and how to report a bot. The privacy policy says what is public (with the last posts as the channel got them, those of a private channel and those sent before the publishing included), what is never shown, what is kept of likes and copies and who sees their counts, that search engines may read the public pages, and what the deletion of an account does; it also says that a bot may have [keys of its own](./accounts.md#the-keys-of-a-bot) and that an admin may let a user's bots run on the service's keys. The cookie notice already names the admin menu's cookie. They are drafts for the owner, in the three languages. Their version moved to `2026-12-25`, so every user is asked to accept them again at the next visit, which is the rule for a new version; a migration never accepts for a person.
- **The export of an account** holds, beside the bots, the public profile of each bot (published or not, anonymous or not, the description, whether it has an image and a cover, a block and a review with the reasons the user was told, whether it is promoted or on the landing page), the bots the user liked and the bots they copied (the copy and its source, none once the source is gone), each with its day, and the right to publish while an admin has taken it away, with its reason. It holds no picture, no name of another user's bot, no rule of a review, and no count of copies, which only the admins see.
- **The deletion of an account.** Once it is asked for, all the user's bots are out of the library, at once, and return if the account is kept ([when a bot is public](#when-a-bot-is-public)); the landing page's kept list ends within a minute. When the data is erased, the profiles, the likes (of the user and for the user's bots) and the records of the user's copies go, and so do the files of the images, of the deleted bots too. Taking a bot out, or asking for the deletion, hides it and does not delete its pictures: they stay in the file storage, closed to everyone but the owner and the admins of the library, until the user removes them, deletes the bot or the data is erased. **A copy that another user made stays** with them and names no one, since its record then has no source.
- **The notices** of a block and its end, of an approval and a rejection, and of the right to publish taken and given are the bell's and the email's, by the choices of each person ([notifications](./notifications.md#for-a-user)): the first four in the group "Bots and runs", the last two in "Account". The admins who manage the page are told of a bot that waits.
- **To report a public bot,** its page ends with a link, "Report this bot", for anyone with no account too. It opens a message to the service's contact (the email that the legal pages name), with the bot's id in its subject; where the deployment names no contact, it leads to the terms of use. There is no form and nothing is kept by the service.
- **The guide for users** has a page for the library, [copying a bot and publishing one](./website.md#the-pages), in the three languages.
- **The look over the whole phase.** A test (`bots-library-open-routes`) makes a bot whose typed values (the name, the description, the topics with their notes and parts, the words and queries, the lines of the template and the instruction and spare line of its footer) are marked by their place and whose private values (what its fixed items say, its exclusions and language notes, the address of its media, its channel) are marked as private, publishes, likes, copies, promotes and puts it on the landing page, and reads each open route (the list with its searches, the landing page's bots, the tags, a bot's page and its runs, and what a user asks of likes and of the copy) as a visitor, as another user and as the owner. Every mark that comes out must be in the list of what may be shown, and no private one, no channel and no email may. The copy that a user makes is held to the same list.
