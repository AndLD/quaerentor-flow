[← Phase 27 — Readers of a bot](./README.md)

# Phase 27 — Readers of a bot — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-28 — the phase is planned
- **Branch:** `docs/phase-27-readers-of-a-bot`
- **Decisions / deviations from the plan:** asked by the owner for `0.2.12` of flow 6, and settled with them in three rounds the same day. By them: a page of its own and not a filter of the users; links with no end and no limit of people, which can be cancelled, and are copied by hand; admins only for now, users later; the owner's own keys always for posts that go to others; no button to stop now, and the contact of the service to write to; as little text as can be, since the first readers find a phone hard; the language chosen with the link and shown before it is made, a warning when it differs from the bot's, no translation; the phone's language kept for later; the records kept with no end by default, with a switch of the admins to delete them after a time. By the proposal, accepted: Telegram's id and not the nickname; the way back by "Add back"; a removed person not let in by an old link; the owner's own chat as one entry of the list; the place beside the digest and not in the test mode.
- **The name:** "guest" is a person a bot is shared with (22.1). "Subscriber" was proposed by the owner and wished by them for the payments too, with the question whether one word can serve both. Kept apart: a subscriber pays, a **reader** gets posts. The owner reads it in the pull request.
- **Read in the code the same day:** the service's bot asks Telegram for messages, blocks and managed bots alone, and its Start knows only the one-time codes of accounts; a chat belongs to an account (`telegram_chats`, whose key is the user); the digest is one destination with the fixed marker `private-chat`; its posts spend the owner's own key, but for a user whom an admin put on the service's keys (13.21). On production, by counts alone: nobody is on the service's keys.
- **Next step:** 27.1, step 10j of flow 6, at the owner's word.

### 2026-12-28 — a link has two addresses, and the page opens Telegram by itself
- **Branch:** `docs/27-two-invitation-links`
- **Decisions / deviations from the plan:** by the owner: the admin chooses to copy the address straight to Telegram or the one through the website, whose page opens the bot by itself (27.5). Leaving the page out was proposed, and not taken. The button stays on the page, since browsers differ in what they let a page open. The bot's description tells of the posts and the policy to those who see no page (27.1). The sizes stay.
- **Next step:** 27.1, step 10j of flow 6, at the owner's word.

### 2026-12-29 — the service's keys no longer stop the readers
- **By the owner:** when an admin has put a bot's owner on the service's keys, the bot's readers go on getting its posts; before, they went to the owner's own chat alone. A post is written once for everyone, so readers add nothing to what the service pays. The permission `readers.manage` of the bot's owner stays the condition, and a test run still reaches no reader.
- **Where:** 27.2 changes the rule, its texts and the specification in its own pull request; 27.4 loses the line about the service's keys on the card.
