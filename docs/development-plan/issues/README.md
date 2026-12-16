[← Development plan](../README.md)

# Issue queue

The defects and improvements found in use. They are not a phase: they have no goal, no exit criteria and no end, and their size is not in the totals of the
plan. Each issue is a file of its own here (`I-<n>.md`, from the framework's issue template) with its log beside it (`I-<n>.log.md`), and a branch
`bugfix/I-<n>-<slug>`. This index lists the open and in-progress issues only; an issue that is done moves to the [archive](./archived/README.md)
when `harness plan summary` runs, so an agent that works the queue reads this file and never the archive.

Before adding an issue, look for the same or a close problem in this index and the archive (title and area first, then the files); the same problem is added to
the `Reported:` line of the issue that holds it.

<!-- issue-queue:start -->
| Issue | Title | Area | Agent | SP | Status | Reported |
| ----- | ----- | ---- | ----- | -- | ------ | -------- |
| [I-4](./I-4.md) | `deploy/update.sh` checks out a new version of itself while the shell is still reading it | Unclassified | C1 | 1 | ⬜ | — |
| [I-5](./I-5.md) | Limit the network access of MongoDB Atlas to the VM's reserved IP and the owner's addresses | Unclassified | C1 | 1 | ⬜ | — |
| [I-8](./I-8.md) | `npm run test:manual` fails in a git worktree | Unclassified | C1 | 1 | ⬜ | — |
| [I-33](./I-33.md) | The run of 2026-12-09 19:00 published only the first message of its post, while `/breakdown` showed news in every topic | Unclassified | C3 | 3 | 🟡 | — |
| [I-34](./I-34.md) | The post's subheader reads "з <since> до <until>, новини, що стосуються кожного" instead of "новини з <since> до <until>" | Unclassified | C1 | 1 | 🟡 | — |
| [I-35](./I-35.md) | The runs of 2026-12-10 16:00 and 19:00 failed with Gemini's 503 while the tokens a minute exceeded the limit (367.21k of 250k) | Unclassified | C3 | 5 | 🟡 | — |
| [I-36](./I-36.md) | The prompts of the post's template get a context of variables, so that the footer's wish fits the day and the time of the post | Unclassified | C2 | 3 | 🟡 | — |
| [I-37](./I-37.md) | The deduplication's request grows with the stored news items, so it should send only those of a bounded span | Unclassified | C2 | 2 | ⬜ | — |
| [I-38](./I-38.md) | `npm audit` reports a critical advisory in the MongoDB driver 6 of `packages/bot` | Unclassified | C2 | 2 | ⬜ | — |
| [I-41](./I-41.md) | Point the VM's clone at the repository's new address, after the first deployment that carries I-40 | Unclassified | C1 | 1 | ⬜ | — |
| [I-42](./I-42.md) | A writing stage tried again after the model's outage fills the fixed items again, so a user's data request may be sent twice in one run | Unclassified | C2 | 2 | ⬜ | — |
| [I-43](./I-43.md) | The service's runs do not find outlets or discover their feeds, as 0.1.0 does (its tasks 8.5 and 8.8) | Unclassified | C3 | 5 | ⬜ | — |
| [I-44](./I-44.md) | Each page of the cabinet that shows the plan's limits logs an error when a visitor with no session is sent to the sign-in | Unclassified | C2 | 1 | ⬜ | — |
| [I-45](./I-45.md) | A sign-in with Google puts Google's email back on a linked account, even when Google is unlinked, so an old Google account could bring its email back and take the password reset's code | Unclassified | C3 | 3 | ⬜ | — |
| [I-46](./I-46.md) | A person with only Google adds a password with no fresh proof, so a stolen session could keep a way into the account | Unclassified | C3 | 2 | ⬜ | — |
| [I-47](./I-47.md) | The bot's process logs "started" before it listens for the stop signal, so a signal that comes right after kills it, and an end-to-end test fails now and then | Unclassified | C2 | 1 | ⬜ | — |
| [I-48](./I-48.md) | The dates and the weekdays in a post are in Ukrainian, also for a bot whose language is English | Unclassified | C2 | 1 | ⬜ | — |
<!-- issue-queue:end -->
