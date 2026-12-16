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
| [I-53](./I-53.md) | The feed of sud.ua answers 403 to the service's read | Unclassified | C2 | 1 | ⬜ | — |
| [I-55](./I-55.md) | The service's later tries of the writing do not stop at the bot's next scheduled run and wait longer than the specification says | Unclassified | C2 | 2 | ⬜ | — |
| [I-56](./I-56.md) | The service logs nothing of a request to Gemini: its tries, the model's version and the tokens | Unclassified | C1 | 1 | ⬜ | — |
| [I-57](./I-57.md) | The service's log and reason of a failed send drop the code of the network error | Unclassified | C1 | 1 | ⬜ | — |
| [I-58](./I-58.md) | The service gives Gemini's fallback model 30 seconds a request, where 0.1.x gives it 180 | Unclassified | C1 | 1 | ⬜ | — |
| [I-59](./I-59.md) | A runner handles one job of each stage at a time, so one slow answer holds every bot's runs | Unclassified | C2 | 2 | ⬜ | — |
| [I-60](./I-60.md) | A duplicated bot does not take the sites of the library that its original has | Unclassified | C1 | 1 | ⬜ | — |
| [I-61](./I-61.md) | A domain of an internationalized top-level domain, such as .укр, is refused | Unclassified | C1 | 1 | ⬜ | — |
| [I-62](./I-62.md) | The checks pull their images without the runner's own Docker Hub login, a stopgap to take out again | Unclassified | C1 | 1 | ⬜ | — |
<!-- issue-queue:end -->
