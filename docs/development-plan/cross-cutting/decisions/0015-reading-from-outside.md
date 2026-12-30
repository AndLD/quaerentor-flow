[← Design records](./README.md)

# 0015 — Reading from outside: one door for every request, a queue and a limit for each source, and fetchers that can run apart

**Status:** accepted · **Date:** 2026-12-30 · **Deciders:** the owner (answers of 2026-12-30); written by the orchestrator of flow 6

**Changed by the owner on 2026-12-30, before anything was built:** the pause between two requests of a source is a **range**, and each pause is drawn at random within it; the same number at both ends is a fixed pause, and 0 at both is none. Google News has 2 to 3 seconds by default instead of a fixed 2. It is not
expected to end the refusals, which came at the first request of a run too; it keeps bots and fetchers from asking in step, and some sites do not like an even rhythm. **And the number of tries is set for each source,** from 1 (no second try) to 5, 3 by default; the waits between them stay the same for every source. **The ten minutes** that a run may wait for a source count the waits after a refusal or a failure alone, never the wait for a turn. **A web page in place of a feed** is a failed answer, tried again; from Google News it is taken as a 429. **Bing News** (28.6) is a second source with a limit by default, the same 2 to 3 seconds. **The fetchers are a list that an admin changes without a restart** (28.10), the main server its first entry, and it is the server that says what it reads: everything, only the sources named, or everything except them; before, each source named its fetcher. The page of the admins calls one a fetching server. The rest of the record is unchanged.

## Context

Google News answers 429 (too many requests) to some bots. Measured on production by selects and logs for the runs of 2026-12-27 to 2026-12-29:

- **The refusals look random, not a threshold.** 5 of about 219 requests were refused (2.3%; with so few of them, anything from 0.7% to 5% is possible). 40 requests in 79 seconds passed three times, and 58 in 46 minutes; the first request of a run was refused nine minutes after a run of ten. Google publishes no number that we found.
- **They pass soon.** Once Google answered again about three minutes after a refusal, and once 13 requests passed 14 minutes after one.
- **The loss is made by our own rule.** The first refusal ends Google News for the run, with no second try: 110 of the 329 requests that these runs needed were never sent.
- **`0.1.1` is no cause:** it asks from an address of its own, had no refusal in those days, and has had its own (15 of 90 runs since 2026-12-05, about 1.5% of its requests).
- At least 17 runs of those days were cleared, so the real numbers are higher.

What limits the outside requests today: Google News, 2 seconds apart within one process, by a number that lies in each bot's settings and with no second try; the feeds, all at once, no limit, no second try, each bot reading the same feed for itself; Tavily, no limit, four tries; the users' data requests, guards of time and size, no limit. The runner and the API both read, and share nothing. The wait that a site names (`Retry-After`) is not kept.

[Phase 23](../../phases/phase-23-telegram-channels/README.md) planned a queue, a limit and a server of its own for the reading of Telegram alone. The owner wants one way for every source, that begins inside the backend and can move out of it.

## Options

1. **A limit in each adapter,** as Google News has now: little work, and every new source writes its own; two processes break it.
2. **A job of BullMQ for each request:** a queue that is there already; but the answers, up to 10 MB for a feed, would go through a Redis of 128 MB, a run would wait for jobs of its own, and a limit for each source and address is not in the free edition.
3. **One door in the backend, that gives each request its turn, and a transport behind it** that fetches here or asks a fetcher elsewhere.
4. **A reading service with its own queue from the start,** as phase 23 had it: always one more process, two queues that hide each other's waits, and a server that needs the queue and the database.

## Decision

**Option 3.**

- **One door.** Every request that reads from outside goes through it: Google News, the feeds, Tavily, the users' data requests, the checks and the search of feeds, and later the channels of Telegram in all three ways. **Not through it:** the requests to the language model, whose limits are tokens and belong to a key, and the sending of posts to Telegram, which has its own pace and waits.
- **A queue for each source, on the main server.** A source has a name (`google-news`, `tavily`) or is the host that is asked. Its limit is a pause between requests, a number in a minute or an hour, and how many at once; each may be off. The limit is counted **for each source and each public address** that asks, since that is what a site sees, and for a source with a key, for each key. The turns are kept in Redis, so the API, the runner and a second runner share them; the request itself waits in the process that asked.
- **By default every limit is off, except that of Google News,** which keeps its 2 seconds. An admin changes a limit without a release.
- **A transport behind a port.** Built in: the guarded request of today, in the same process. Remote: the same code as a small server, a **fetcher** (a "reader" is a person, since `0.2.12`). Which one a source uses is a setting: built in, any of the named fetchers, or one fixed fetcher.
- **A fetcher only fetches.** It has no queue of its own, only a bound on how many requests it handles at once; no database and no Redis. It answers only a caller that proves itself with a secret, and applies the guards of the data requests itself, since it is the one that resolves the name. A request that carries a user's key stays built in.
- **Several fetchers share a source** by the free turn: the one whose limit lets a request go first takes it. A source that belongs to an account or a token is fixed to one fetcher, which holds the key that opens it (phase 23).
- **Tries.** A 429, or a wait that the site names, pauses the source at that address for every bot: the time named, otherwise 30 seconds, then 2 minutes, with a little chance in each; three tries. A timeout, a lost connection and a 5xx: three tries, after 2 and 8 seconds. A 401, 403, 404 or 451: none. A user's POST is not repeated. A search that failed all its tries is left out alone; the source ends for the run after three failed searches in a row, or ten minutes of waiting in all.
- **A refused request is never asked again from another address.** Fetchers share the load before a refusal and do not get around one.

## Consequences

- **Easier:** a new source brings a name and a limit and writes no pacing, no tries and no server; the limits are seen and changed in one place; phase 23 keeps what is Telegram's own.
- **Harder:** a run may last longer, by the waits; the waits hold a place of the search stage, so the runs that do not need the paused source must not stand behind them (28.2 proves it).
- **To know:** a second fetcher **on the same VM has the same public address**, so it gives room and no higher limit. The random refusals are answered by the tries and not by the queue: a slower pace alone would not have stopped them.
- **Risk:** [R28](../risk-register.md), Google News refuses more, or for good.
- **Done by:** [28.1](../../phases/phase-28-reading-from-outside/28.1.md) to [28.5](../../phases/phase-28-reading-from-outside/28.5.md).

## Cited by

[Phase 28](../../phases/phase-28-reading-from-outside/README.md), [23.1](../../phases/phase-23-telegram-channels/23.1.md), [23.4](../../phases/phase-23-telegram-channels/23.4.md), [23.8](../../phases/phase-23-telegram-channels/23.8.md).
