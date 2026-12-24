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
- The user switches the bot into the library and out of it at any time; out is at once. A bot is published for everyone, with no account needed to
  read it.
- **The author is named by default:** the name and the avatar that the user set in their profile, and nothing else of the account. The user may publish
  a bot anonymously instead, for each bot and at any time: no public answer then tells who made it, nor that two bots have one author. A user with
  no name is asked for one, or publishes anonymously; an email never takes the place of a name. An admin with the permission to see users always sees the
  owner.

## What the public sees of a bot, and what never

What the public sees is **a list of what may be shown, and nothing else**; it is never a list of what is hidden, so that a field that is added to a
bot's settings later stays hidden until someone puts it on the list.

- **Shown:** the name, the tags, the description of the profile, the language, what the bot gathers with its topics (their names, icons, notes and
  parts), the words and the queries of each, its schedule with its time zone, the lines of its templates, the sources that an admin approved in the library of
  sources (a feed only while the bot's live settings read it), the pictures, the day it was published, the day of its last run, its last runs with their posts ([below](#the-public-page-of-a-bot)), the number of likes, and whether an admin promoted it.
- **Never:** keys and tokens, and their hints; the channels and the chats a bot posts to, and any link to them; the headers and the address of a data
  request, and the fixed items made of them (their lines are only in the posts, [below](#the-public-page-of-a-bot)); the sources that are private to their user, and the sources that no one has reviewed; the drafts; the
  address of a template's media; the settings that tune a run (the look-back, the item limit, the retention, the review before publishing); the owner's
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
  preview in the cabinet shows with the same data. The places of the buttons that like and copy the bot stay empty until those tasks fill them.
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
  answers for a public bot, as before; the open routes have no limit of requests of their own, as the others have none.

## When a bot is public

One rule, read by every page and every endpoint of the library. A bot is public when its user published it, it is not deleted and not blocked by an
admin, it does not wait for a review and was not rejected in one, its user may publish and is not blocked, the user has not asked to delete the account,
and the bot either is anonymous or its user has a name. A bot that is not public is **not found** by anyone, its owner included: its owner reads it in
the cabinet, with the reason it is not seen.

- **Blocking** (an admin): the bot leaves the library at once, its runs go on, its owner is told why.
- **The right to publish** (an admin takes it from a user, with a reason): all the user's public bots are hidden at once and the switch in their
  cabinet is refused; given back, they return.
- **The review before a bot is public** is off by default. Where an admin turned it on for a user, a bot waits for approval and is not public until it
  is approved; one that was rejected is not public, and its user may change it and ask again. The states are none, waiting, approved and rejected.

## Likes and copies

- Signed-in users like a public bot once each; nobody is shown who. A user's like of their own bot does not count. Any user may copy a public bot to their
  own account; the copy is made of what the public sees and nothing else, starts paused, and is not in the library until its user publishes it.
- Two counts of copies are kept for each public bot: how many copies were made, and by how many users (one for a user, however many copies). A user's copy
  of their own bot counts in neither. Only the admins see the counts of copies; everyone sees the likes.
- A like or a copy of a user who is erased goes with the account; a copy that someone made stays when its source goes, and names no source.
