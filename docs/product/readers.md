[← Product specification](./README.md)

# The readers of a bot

People who get a bot's posts in their own private chat with the service's Telegram bot, by an admin's invitation, with no sign-up, no bot and no
settings of their own (the owner, 2026-12-28). The first readers are a few people who find a phone hard to use, so **what a reader sees is as
little as can be**: one press on a page, Start in Telegram, one short message, and then the posts.

## Who a reader is

- A **reader** is a Telegram account that pressed Start by an invitation. They may have an account of the service or none. The word is not
  **subscriber**, who pays for a plan ([billing](./billing.md)), and not **guest**, with whom a bot is [shared](./bots.md#sharing-a-bot).
- **Telegram's own id** of the account says who the reader is and where the posts go. The nickname and the name are labels: they may be missing,
  change, or pass to another person, so nothing is found, sent or joined by them. They are read again whenever the person writes to the bot.
- **An account and a reader are one person** when the account joins the same private chat ([accounts](./accounts.md#the-test-mode)), before the
  invitation or after it, and never by an equal nickname. The reader's bots stay through the joining.
- **The language of the phone's Telegram** is kept with the reader. Nothing goes by it.

## The invitation

- An admin with the permission for readers makes an **invitation link**: for one bot, whose posts then come at once after Start, or for the service,
  where the admin chooses the bots later. A reader of either kind may be added to other bots.
- The link **never ends and takes any number of people**. An admin may **cancel** it: nobody new comes in by it, and those who came stay. The
  list of links shows the bot, the language, who made it and when, and how many came.
- It is copied and sent by the admin in any way they like; no email is asked for and the service sends none. The admin chooses which of **two addresses** to copy, both of the one link:
  **straight to Telegram**, which stands first, or **through the page** of the website, which opens Telegram by itself.
- **The page** opens the bot in Telegram as soon as it is shown. Where a browser does not allow that, or asks first, the page stays: it has the logo, one line that says what will come, one large button to Telegram, and a small link to the privacy policy; no menu, no
  sign-in and no notice of cookies that it does not need. Search engines do not list it. Opening it uses nothing up. A cancelled link says so in one line.
- **The person has to press Start** themselves: Telegram lets no bot write first. The bot answers with one message, that it is done and that posts will
  come here. Start by a second link adds its bot.
- **By the address straight to Telegram** the person sees no page, so the bot's own description, which Telegram shows in the empty chat before Start, says in a
  few words what the bot sends and links the privacy policy; it is one text for everyone, in the language of their Telegram. The first message has the link to the policy too.

## The language

- **The posts are in the bot's language; all else is in the reader's**: the page, and what the service's Telegram bot says.
- The reader's language is **chosen with the link**. The form begins with the bot's language once the bot is chosen, and shows it before the link is
  made; a link for the service begins with the admin's. An admin may change a reader's language later. A reader with an account has the account's language.
- When the two languages differ, the admin is **warned and not stopped**: where a link is made, where a reader is added to a bot, and where
  the language of a bot with readers is changed. No post is translated.

## Which bots, and on whose keys

- A bot has readers only while **its owner is an admin with the permission for readers**; only they, and no guest of the bot, add and remove them. When the
  owner loses the permission, its readers get nothing until it is back. A bot handed over leaves its readers behind.
- What readers get is made on whatever key the bot's runs spend: the owner's own, the account's or the bot's, or, while an admin has put the owner on the
  service's keys, the service's. Readers do not depend on it. A [test run](./accounts.md#the-test-mode), a preview and the test post of a channel never reach a reader; the test post of the digest does, in its test mode (below).

## The posts

- The readers stand on the bot's page of channels, beside **the owner's own chat**, which is one entry of the same list: it may be off while the readers get the posts.
- **A post is written once** for all of them, by one template, so more readers cost no more of the key. It begins with the name of the bot.
- Each reader's sending stands alone: a chat that fails is tried again by itself, and neither fails the run nor holds the others back. The pace is
  that of the [personal digest](./publishing.md#destinations-and-networks), and so are the 48 hours in which a post can be taken down; a take-down and a resend reach every reader.
- "Off" is the digest's own mode: the owner's chat gets nothing while the readers still get the post, and a bot with only that works. A digest that is a test feeds no reader with the posts of its scheduled runs and of "Run now", which send nothing for it; its **test post** is the one exception, below. An owner who is also a reader gets each post once.
- A bot whose only destination is the private chats works while at least one of them can be reached.
- **The test post of the digest** ("Post a test here" of the card "Digest to your private chat", in the digest's test mode) goes to the readers too, each chat with a delivery of its own as a published post is sent, and to the owner's own chat where it is joined: one post is written, a chat that fails is tried again by itself and neither fails the run nor holds the others, and a person who is both the owner and a reader gets it once. It takes no news and covers no time window, as every test post. The same gate holds, read at the send: the bot's owner holds the permission for readers, otherwise only the owner's own chat gets it and the run says why. An owner's own chat that is not joined does not stop it while one reader can be reached. Only this post is sent so: the test post of a channel, the free test ("Test your bot for free") and a preview never reach a reader. **The card says it before the press**, in one line beside the button ("Goes to you and 3 readers", the count of those the post reaches now, the owner's own account not counted twice), and asks nothing after it; with no reader the card is as it was. Whoever may press the button sees the number, never who the readers are. A take-down and a resend of that post reach every chat that has it.

## How it stops, and how it starts again

A reader is shown **no button and no command** to stop ([the backlog](./backlog.md#readers-invited-by-users) has one). To change anything they write to the service's contact, whose address the bot
gives to whoever writes to it.

| What happens | What follows | The way back |
| ------------ | ------------ | ------------ |
| an admin takes the reader out of a bot | that bot's posts stop; the others go on | "Add back"; the person does nothing |
| an admin removes the reader | nothing is sent; an old link does not let them in: the bot names the contact, and the admin sees that they want to return | "Add back"; the person does nothing |
| the person sends `/stop`, leaves by the cabinet, or blocks the bot | nothing is sent, the person's own digest included | any working link and Start; an admin cannot do it for them |

- **A removed person who also stops** (`/stop`, or a block of the bot) while they are removed stays removed, and the stop is kept with the record: "Add back"
  then makes them a stopped reader, not an active one, so that nothing is sent against their stop, and the page offers the link to copy. If they press Start
  again after that, the stop no longer holds and "Add back" makes them active.
- **The records stay** after a stop and a removal, with no end by default. A switch of the admins, **off until they turn it on**, deletes them after a number of
  days (30 at first). An admin may delete one at once, as when the person asks. The page says before both that an old link then lets the person in again.
- The [erasure of an account](./accounts.md#deleting-the-account-and-exporting-the-data) deletes its reader too (the record found by the id of the account's joined chat, its bots, and what was sent to the person on **other owners'** bots, whatever the switch says), and the export holds the record, the bots they get and the posts sent to them. A reader who left the chat from the cabinet before is an ordinary record by then.
- **What was sent to a reader** (the run, Telegram's id, the messages' ids, whether it arrived) stays with the run, and goes with an admin's clearing of the run, the erasure of the owner's account and the deletion of the reader's record, **by an admin's "Delete", by the clean-up or by the erasure of the account**. A reader with no account who asks to be deleted or to know what is kept writes to the contact, and an admin answers ([the guide](../operations/readers.md)).
- The [privacy policy](./website.md#the-legal-pages) says all this in six languages; a reader accepts nothing, since the page of the invitation, the bot's description before Start and its first message link it.

## What an admin sees

A page of the admin area, **Readers**, lists the Telegram accounts joined to the service's bot: the nickname and the name, the language, since when,
the bots, whether they stopped or were removed, and the account, if any, with the way to its page. It filters by with and without an account, by bot and by state. A user who
joined their own chat and pressed Start by no invitation is in the list too, and cannot be added to a bot before they do: the page offers the
link to copy. An admin adds a reader to a bot of their own only and takes them out of one of their own only (the owner adds and removes), and may remove, add back, give another
language (not to one with an account, whose language is the account's) and delete the record. Blocking, plans and limits belong to accounts and are not here. Every change is in the audit log.

The page keeps itself short. The list of the **invitation links** is folded, and its heading says how many links were made; the form that makes a link stays in view, and a link just made is shown with its buttons whether the list is open or not. The **clean-up** of the stopped and the removed is a card that says whether it is on and after how many days, with a button that opens a window: the warning (an old link lets the person in again), the switch, the days and the question before it is turned on are in the window; an admin with `readers.view` alone sees the state and no button. In the table, each **bot** of a reader is a link to that bot's page in the admin area for an admin who holds `bots.view`, and its name as plain text for another.

## Later

Users who invite readers to their own bots, within a limit of their plan, and with them **one button to stop**, under the first message
([backlog](./backlog.md#readers-invited-by-users)).
