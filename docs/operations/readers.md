[← README](../../README.md)

# The readers of a bot: a guide for the admins

How an admin invites a person to get a bot's posts in Telegram, what to do when they do not come, and what to do when a person asks to be deleted. What a reader is, and what the
service does for one, is in [the specification](../product/readers.md); the page is **Readers** of the admin area, under "Users and access". Reading the page needs `readers.view`,
and every change needs `readers.manage`. A bot has readers only while **its owner** is an admin who holds `readers.manage`, and only the owner adds readers to the bot and takes them out.

## Invite a person

1. Open **Readers**, make an invitation link: choose one of **your own** bots, whose posts then come at once after Start, or the service, where you choose the bots later. The language
   of the link is the language of the person's messages; it begins with the bot's, and the page warns, and does not stop you, when the two differ. A post is always in the bot's language.
2. Copy one of the two addresses of the link and send it to the person in any way you like (the service sends nothing). **The address straight to Telegram** stands first; **the
   address through the website** opens Telegram by itself, and shows the logo, one button and a small link to the privacy policy where a browser does not allow that. On a computer
   the page also shows a QR code, so that the person can scan it with the phone.
3. The person presses **Start** in Telegram, by themselves: Telegram lets no bot write first. The bot answers with one message, that it is done and that the posts will come here, and
   links the privacy policy. They are in the list at once. The link never ends and takes any number of people; **Cancel** stops new people, and those who came stay.

## A person does not get posts

Search the list for them (their nickname, their name or Telegram's own number; the email of an account only for an admin who also holds `users.view`), and read their state:

| What the list shows | What it means | What to do |
| ------------------- | ------------- | ---------- |
| the person is not in the list | they have not pressed Start, or pressed it in a chat that is not the service's bot | check that the link is still open (a cancelled link, or one of a deleted bot, lets no one in: make a new one), send it again and ask for the press of Start; the page opens Telegram by itself once in a tab, and its button opens it again |
| **stopped** | they sent `/stop`, blocked the bot or left the chat: nothing is sent, the person's own digest included | only they can come back, by a working link and Start; an admin cannot add them back |
| **removed** | an admin removed them; the bots they had are kept | **Add back**, and the person does nothing. If they also stopped while removed, it makes them *stopped* and says so: send the link |
| **active**, and the bot is not among theirs | they get nothing from this bot | add them to the bot, which is one of **your own** |
| **active**, and the bot is among theirs | the bot has no post yet, or something holds the sending | the next paragraph |

When an active reader of the bot still gets nothing: the owner of the bot has lost `readers.manage` (the readers get nothing until it is back, and the run's page says why), the bot is
paused or has no run to come, the post was a test run, a preview or the test post of a channel (they never reach a reader; the test post of the digest in its test mode does, with the number of readers said beside its button), or Telegram does not let the bot write to the chat. The page of the run says
how many of its readers its post **reached** (or why none was sent), and names no one. A chat that failed is tried again by itself, and never holds the other readers back. **A bot on the
service's keys** gives its readers the posts as before: the key no longer matters to them.

## A person asks to be deleted, or asks what is kept

A reader has no account, no cabinet and no page of settings: they write to the contact of the service (the address of support, `SUPPORT_EMAIL` or, where that is not set, `LEGAL_CONTACT_EMAIL`, which the service's bot names to whoever writes to
it; where none is set, to whoever sent them the link), and an admin with `readers.manage` answers.

- **Deletion.** Find the record and press **Delete** after the question. It deletes the **record** (the nickname, the name, the language and the bots) **and what was sent to the person**
  (the lines of `reader_deliveries` with their Telegram number: which run, the numbers of the messages in their chat, whether it arrived). After it nothing is sent to them. **An old
  invitation lets them in again** as a new reader, so cancel the link too when they must not return; and tell them that the posts already in their chat stay there until they delete them.
  Blocking the bot also ends the posts, and keeps the record until an admin deletes it or the clean-up does.
- **A copy of what is kept.** The page shows the record; the posts sent to them are in the store and not on the page, and the answer to the person is written by the admin (a line for each run: the bot, the day, whether it arrived), as the privacy policy says.
- **A reader who has an account** (their chat is joined to it) asks for it in the settings: the export holds their record as a reader and the posts sent to them, and **the
  erasure of the account deletes both**, whatever the switch below says. An admin may also delete the record on the page, which leaves the account and its chat. A reader who left
  the chat from the cabinet first is an ordinary record by then and is deleted as above.
- **The clean-up** is a switch of the page, **off until an admin turns it on**: it deletes the records of the people who stopped or were removed more than the days set (30 at first), with what was sent
  to them, and never an active one. The page says before the switch, and again at the press that turns it on, that an old link then lets the person in again. A record stays otherwise **until it is deleted**.

Every change of the page is a line of the audit log, by the person's Telegram number and never their nickname or name; **the log is never changed, so that number stays in it after a deletion**, as the privacy policy says. The encrypted backups keep a deleted record for up to 30 days more. The code of a link is sealed with `SESSIONS_KEY`; changing that
key ends the showing again of the links, which still let people in ([the guide of the sign-in](./identity.md)).
