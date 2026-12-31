[← Phase 28 — Reading from outside](./README.md)

# Phase 28 — work log

Append-only log of what concerns the whole phase; each task has a log of its own.

## Entries

### 2026-12-30 — planned
- **Decisions / deviations from the plan:** asked by the owner, who agreed to the design of [record 0015](../../cross-cutting/decisions/0015-reading-from-outside.md) before the phase was written. They made clear that the reading of Telegram channels, their page (way 2) and a connected account (way 3) above all, goes through the same queue; what stays out is the sending of posts to Telegram and the language model.
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-30 — the pause is a range
- **Decisions / deviations from the plan:** by the owner's word, the pause of a source is drawn at random between two numbers that an admin sets for each source; Google News has 2 to 3 seconds by default (28.1, 28.5). The sizes stay.
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-30 — the number of tries is set for each source
- **Decisions / deviations from the plan:** by the owner's word, an admin sets how many tries a request of a source has, from 1 to 5, 3 by default (28.2, 28.5); the waits stay the same for every source. The sizes stay.
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-30 — two gaps closed
- **Decisions / deviations from the plan:** by the owner's word, the ten minutes of 28.2 count only the waits after refusals and failures, not the wait for a turn, so that many bots started at once lose no search; and a web page in place of a feed is tried again, while the feeds with no items are only counted (28.2, 28.5). The sizes stay.
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-30 — Bing News, and the sources of a new bot
- **Decisions / deviations from the plan:** by the owner's word, Bing News is added as a source (28.6, 3 SP), off by default, and an admin chooses which of Google News and Bing News a new bot starts with (28.7, 2 SP). The phase is 24 SP. Its pause of 2 to 3 seconds and the rule that one of the two stays on are the orchestrator's, told to the owner. GDELT was tried and left out: slow, its words in English only, its dates in the future.
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-30 — what sources a bot starts with and takes by itself
- **Decisions / deviations from the plan:** by the owner's word, a starter set of sources for each language, empty at first (28.9, 3 SP), and two settings that stop the bots from taking new sources, one of each bot and one of the service (28.8, 3 SP). The phase is 30 SP. Beside the phase, in the same release: I-239, found on the way (the feeds of the found sites are not read), and I-240 (the admins' page of the readers).
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-30 — the defaults of new bots go to the page Defaults
- **Decisions / deviations from the plan:** by the owner's word, what a new bot starts with is set on the page Defaults of the admin area: the switches of 28.7 (not on the page of the outside sources) and the starter sets of 28.9 (not on the page Library). I-241 makes the page ready for them, so 28.7 needs it. The sizes stay.
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-30 — the fetching servers are managed by an admin
- **Decisions / deviations from the plan:** by the owner's word, an admin adds, restricts, pauses and takes away a fetching server without a restart (28.10, 5 SP), and each server says what it reads, everything by default (28.4). "Everything except" is the orchestrator's addition: without it the main server could not leave Telegram alone to another. The fetcher is our own; the owner's `proxy-server` was read and does not fit. The phase is 35 SP.
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-30 — what the fetching servers read is saved at once
- **Decisions / deviations from the plan:** by the owner's word, one form and one save change what several fetching servers read, as one change (28.4, 28.10); a new server takes nothing before that save; a pause is never refused, only asked about when it leaves a source with no server. The sizes stay.
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-30 — waiting requests follow the rules of the moment
- **Decisions / deviations from the plan:** the owner asked what becomes of the requests that wait when the rules of the servers change; the plan did not say it. The server is chosen when the turn comes, so they follow the new rules (28.4), and the rules of every server are changed by hand in the one form, so that two can change places (28.10). The bots and accounts of Telegram move apart from it (23.8). The sizes stay.
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-30 — a server finishes what it has sent
- **Decisions / deviations from the plan:** by the owner's word, a request that was sent once is finished by the same fetching server, its further tries included, when the rules change and when the server is paused (28.4, 28.10); before, a refused one was left out when its server lost the source. The sizes stay.
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-30 — the phase is delivered in two releases
- **Decisions / deviations from the plan:** by the owner's word, `0.2.15` keeps what reads from outside (28.1 to 28.5 and 28.10, 24 SP), and 28.6 to 28.9 go to `0.2.16`, with I-239 to I-242. No task and no size changes.
- **Next step:** 28.1, at the owner's word and not before.

### 2026-12-31 — the phase is done
- **Branch:** `feature/28.9-starter-sets` (#901), after 28.8 (#898), the last but one. All ten tasks are merged: 28.1 to 28.5 and 28.10 in `0.2.15`; 28.6 (#885), 28.7 (#900), 28.8 (#898), 28.9 (#901) with I-239, I-241 and I-242 in `0.2.16`.
- **The exit criteria, each by what shows it** (the logs of the tasks hold the tests): no request that reads goes around the door, and a run that Google News refuses once still gets its other searches (28.1 to 28.3: the contract tests of both adapters of the turns, the tests of the tries and of the pause); an admin sees each source's queue and refusals and changes or switches off its limit with no release (28.5, `admin-outside-sources`); the same reads work built in, with one fetcher and with two added with no restart (28.4, 28.10: the integration tests with real fetchers); a bot finds news by Bing News when its user switches it on (28.6), an admin chooses which of the two a new bot starts with (28.7) and a starter set for each language (28.9, empty as shipped); a bot's owner, or an admin for all of them, stops the bots from taking new sources by themselves (28.8).
- **What no test shows, open after the release:** that production runs with the fetching built in and a fetching server on another VM; a real Google News 429, a real Bing News feed and the first outlet's feed given from a set, on production; the French, German and Polish texts, read by no person; the terms of each outlet an admin puts in a set. They are the owner's check after the release (16.9) and the admin's reading of the terms.
- **Decisions / deviations from the plan:** none beyond the entries above. Every starter set is empty as shipped by the owner's word: no outlet is proposed by us in the data.
- **Next step:** none; `0.2.15` and `0.2.16` are cut by their steps of flow 6, and an admin fills the sets after `0.2.16`.
