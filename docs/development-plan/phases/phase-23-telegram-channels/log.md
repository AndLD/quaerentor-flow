[← Phase 23 — Telegram channels as sources](./README.md)

# Phase 23 — work log

Append-only log of what concerns the whole phase; each task has a log of its own.

## Entries

### 2026-12-19 — planned
- **Decisions / deviations from the plan:** asked by the owner: a special release with all three ways. The orchestrator advised way 1 alone, for Telegram's terms; the owner wants the three planned, so ways 2 and 3 wait for record 0014.
- **Next step:** 23.1, after flow 6.

### 2026-12-30 — the system that reads moves out of this phase
- **Decisions / deviations from the plan:** by the owner's word, one system for every request that reads from outside is built in `0.2.15` ([phase 28](../phase-28-reading-from-outside/README.md)), and this phase uses it. The queue, the limits, the tries, the sharing between servers and the counts leave 23.4, 23.6, 23.7 and 23.8. 23.8 is 3 SP (it was 5) and sets up a fetcher for Telegram; 23.4 is 2 SP (it was 3). The server is called a fetcher, since a reader is a person since `0.2.12`. It no longer needs the database and the queue. The separate address on production stays, as decided on 2026-12-19.
- **Next step:** 23.1, after flow 3, at the owner's word.

### 2026-12-30 — the accounts can move between servers
- **Decisions / deviations from the plan:** by the owner's word, a connected account is moved from one fetching server to another by its key (chosen at first) or by a new sign-in of its user, as an admin chooses each time, with a wait of up to 72 hours that is none by default (23.9, 3 SP). The reading bots move with the save of what the servers read (23.8). How Telegram takes a new address is not known, so the move is tried by hand on a spare account first. The phase is 26 SP.
- **Next step:** 23.1, after flow 3, at the owner's word.

### 2026-12-30 — all three ways are built, and a move of Telegram asks twice
- **Decisions / deviations from the plan:** by the owner's word all three ways are built, and nothing waits for an answer from outside (23.1, 23.4, 23.5, 23.7, 23.9). A move of Telegram between servers begins only after a window with the warnings of the case (23.9). The sizes stay.
- **Next step:** 23.1, after flow 3, at the owner's word.

### 2026-12-30 — the guards are approved, and a container on the main VM may read Telegram
- **Decisions / deviations from the plan:** the owner approved the guards of a connected account, so 23.1 no longer stops for them. They allowed a fetching server in a container on the main VM as a second choice beside a server of its own (23.8, 23.9); the main app never opens the keys. The sizes stay.
- **Next step:** 23.1, after flow 3, at the owner's word.

### 2026-12-30 — a clear warning when Telegram is read from the address that publishes
- **Decisions / deviations from the plan:** by the owner's word, an admin who gives Telegram to the main server, or to a container on its VM, is told that it can stop all publishing to Telegram, and has to confirm it, the first time too; the note stays on the page (23.8). The main server reads no Telegram until then. The sizes stay.
- **Next step:** 23.1, after flow 3, at the owner's word.

### 2026-12-30 — a new server for Telegram, not the container
- **Decisions / deviations from the plan:** by the owner's word, `0.4.0` reads Telegram from a new server of its own; the container on the main VM is built and stays off (23.8).
- **Next step:** 23.1, after flow 3, at the owner's word.
