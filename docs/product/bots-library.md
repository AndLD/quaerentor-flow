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
  sources (a feed only while the bot's live settings read it), the pictures, the day it was published, the number of likes, and whether an admin promoted it.
- **Never:** keys and tokens, and their hints (a bot's own [API keys](./accounts.md#the-keys-of-a-bot) among them); the channels and the chats a bot posts to, and any link to them; the headers and the address of a data
  request, and the fixed items made of them; the sources that are private to their user, and the sources that no one has reviewed; the drafts; the
  address of a template's media; the settings that tune a run (the look-back, the item limit of the post and of each topic, the retention, the review before publishing); the owner's
  email and id.
- **Addresses in what a user typed.** A name, a word, a query, a note or a template line may itself hold a key in an address, or link the author's own
  channel. The public sees such an address **cut to its host** (a link of Telegram is shown as `t.me`), and anything that has the form of a key, an email or the
  name of a channel is cleaned. The address of a source of the
  library is shown as the library shows it to every user, without its user information, its query and its fragment.
- The time of a publishing is shown as a day only.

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
