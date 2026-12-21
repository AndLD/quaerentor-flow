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
| [I-41](./I-41.md) | Point the VM's clone at the repository's new address, after the first deployment that carries I-40 | Unclassified | C1 | 1 | ⬜ | — |
| [I-62](./I-62.md) | The checks pull their images without the runner's own Docker Hub login, a stopgap to take out again | Unclassified | C1 | 1 | ⬜ | — |
| [I-63](./I-63.md) | `prepare.sh` sets the limits of SSH for who has not signed in, which the production server got by hand | Unclassified | C1 | 1 | ⬜ | — |
| [I-64](./I-64.md) | The last super-admin who deletes their account takes the role with them | Unclassified | C2 | 2 | ⬜ | — |
| [I-67](./I-67.md) | A blocked person who signs in with Google lands on the generic failure page instead of being told the account is blocked | Unclassified | C1 | 1 | ⬜ | — |
| [I-69](./I-69.md) | A task that changes what a user or an owner sees merges without its changelog fragment, and only the cut finds it | Unclassified | C1 | 1 | ⬜ | — |
| [I-91](./I-91.md) | The website, its emails and its sign-in are in Ukrainian and English only, while some of the invited testers rely on Russian | Unclassified | C2 | 5 | ⬜ | — |
| [I-92](./I-92.md) | A bot cannot write its posts in Russian | Unclassified | C2 | 3 | ⬜ | — |
| [I-94](./I-94.md) | A bot in Russian finds media of Russia among the others, and its user has no simple way to leave them out | Unclassified | C2 | 2 | ⬜ | — |
| [I-105](./I-105.md) | Many failed sign-ins on one account are told to no one | Unclassified | C2 | 2 | ⬜ | — |
| [I-114](./I-114.md) | A bot's user has no statistics | Unclassified | C2 | 3 | ⬜ | — |
| [I-115](./I-115.md) | A clearing, a resend and a take-down answer that they are queued and never say what happened | Unclassified | C2 | 2 | ⬜ | — |
| [I-116](./I-116.md) | The record of a run's candidates cannot be switched off and is never cleaned up by age | Unclassified | C1 | 1 | ⬜ | — |
| [I-118](./I-118.md) | The plan index names `0.1.0-dev.1` as the current release | Unclassified | C1 | 1 | 🟡 | — |
| [I-120](./I-120.md) | A long post is sent to Telegram without pacing, so Telegram may refuse its last messages | Unclassified | C2 | 2 | ⬜ | — |
| [I-121](./I-121.md) | The generated pages of the plan conflict whenever two pull requests change the plan at once | Unclassified | C1 | 1 | ⬜ | — |
| [I-122](./I-122.md) | Drop the column `deliveries.retention_days`, which nothing reads or writes since I-113 | Unclassified | C1 | 1 | ⬜ | — |
| [I-123](./I-123.md) | The push gate does not run `check:boundaries`, so a pull request that passed it locally fails on it in CI | Unclassified | C1 | 1 | ⬜ | — |
| [I-124](./I-124.md) | No job re-encrypts the stored secrets to a new key pair, which record 0008 promises | Unclassified | C2 | 3 | ⬜ | — |
| [I-128](./I-128.md) | The retention never deletes the posts of previews and of test runs | Unclassified | C2 | 2 | ⬜ | — |
| [I-129](./I-129.md) | Two worktrees that run the end-to-end tests at once test each other's code | Unclassified | C1 | 1 | ⬜ | — |
| [I-130](./I-130.md) | The test "passes a WebSocket" of `deploy/service/edge.test.mjs` fails now and then | Unclassified | C1 | 1 | ⬜ | — |
| [I-131](./I-131.md) | The lists of runs say "Skipped" without saying which press or schedule it was | Unclassified | C1 | 1 | ⬜ | — |
| [I-132](./I-132.md) | One rule for the time zone of every time shown, and the refused admin run named in its audit entry | Unclassified | C1 | 1 | ⬜ | — |
| [I-133](./I-133.md) | The dashboard's list of failed jobs grows without end and pushes the rest of the page away | Unclassified | C1 | 1 | ⬜ | — |
| [I-134](./I-134.md) | The dashboard says the state of each service in a word, which the eye does not catch in a list | Unclassified | C1 | 1 | ⬜ | — |
| [I-135](./I-135.md) | A run's breakdown has no totals, and its two long sections cannot be folded | Unclassified | C2 | 2 | ⬜ | — |
| [I-136](./I-136.md) | Nothing on the pages says what "Its fixed items" are or how they work | Unclassified | C1 | 1 | ⬜ | — |
| [I-137](./I-137.md) | Links in the lists (a bot's name, a run's date) are not underlined, so it is not seen that they can be pressed | Unclassified | C1 | 2 | ⬜ | — |
| [I-138](./I-138.md) | The forms that add a channel and a source of one's own stand open on their pages | Unclassified | C2 | 2 | ⬜ | — |
| [I-139](./I-139.md) | The editor of the fixed items opens every nested form at once, and names them only "Value 1" and "Request 1" | Unclassified | C2 | 3 | ⬜ | — |
| [I-140](./I-140.md) | The names of a bot's setup pages are conversational ("Its channels", "When it runs") where plain names are wanted | Unclassified | C1 | 1 | ⬜ | — |
<!-- issue-queue:end -->
