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
| [I-62](./I-62.md) | The checks pull their images without the runner's own Docker Hub login, a stopgap to take out again | Unclassified | C1 | 1 | ⬜ | — |
| [I-63](./I-63.md) | `prepare.sh` sets the limits of SSH for who has not signed in, which the production server got by hand | Unclassified | C1 | 1 | ⬜ | — |
| [I-64](./I-64.md) | The last super-admin who deletes their account takes the role with them | Unclassified | C2 | 2 | ⬜ | — |
| [I-67](./I-67.md) | A blocked person who signs in with Google lands on the generic failure page instead of being told the account is blocked | Unclassified | C1 | 1 | ⬜ | — |
| [I-68](./I-68.md) | A server that is off cannot raise its own alarm: an outside check of the site's address | Unclassified | C1 | 1 | ⬜ | — |
| [I-69](./I-69.md) | A task that changes what a user or an owner sees merges without its changelog fragment, and only the cut finds it | Unclassified | C1 | 1 | ⬜ | — |
| [I-70](./I-70.md) | One failed connection to the store during a deployment takes the whole release back, and the log does not say why | Unclassified | C2 | 1 | ⬜ | — |
| [I-72](./I-72.md) | Oracle's table of remembered connections fills up, and the website and SSH stop taking new ones | Unclassified | C2 | 1 | 🟡 | — |
| [I-80](./I-80.md) | The rehearsal of the deployment fails now and then at the watch, which says too late that the service works again | Unclassified | C2 | 1 | ⬜ | — |
| [I-81](./I-81.md) | The list of the admins holds the forms that give and take roles, and nothing says why a user has none to be given | Unclassified | C2 | 2 | ⬜ | — |
| [I-82](./I-82.md) | The form "Make a role" stands under the list of the roles instead of opening from a button above it | Unclassified | C1 | 1 | ⬜ | — |
| [I-83](./I-83.md) | The buttons of the forms are as wide as their card, and a search has a wide button of words | Unclassified | C1 | 2 | ⬜ | — |
| [I-84](./I-84.md) | The code and the store call what a run gathers "news", while the product gathers any kind of item | Unclassified | C2 | 3 | ⬜ | — |
| [I-85](./I-85.md) | The pages of the service speak of news where a bot may gather anything | Unclassified | C1 | 1 | ⬜ | — |
| [I-86](./I-86.md) | The language model is told that every bot writes a Ukrainian news digest, whatever the bot's subject and language | Unclassified | C3 | 5 | ⬜ | — |
| [I-87](./I-87.md) | The READMEs describe the retired process, and the root one tells a newcomer neither what the product is for nor what it does | Unclassified | C2 | 2 | ⬜ | — |
| [I-88](./I-88.md) | The messages of the alarm chat look alike, whether the service is down or works again | Unclassified | C1 | 1 | ⬜ | — |
| [I-89](./I-89.md) | Every text of the website can be selected, the names of buttons and menus too | Unclassified | C2 | 2 | ⬜ | — |
| [I-90](./I-90.md) | The alarm chat is not told of a deployment, a disk that fills up, a certificate or domain that runs out, or a server that wants a restart | Unclassified | C2 | 3 | ⬜ | — |
| [I-91](./I-91.md) | The website, its emails and its sign-in are in Ukrainian and English only, while some of the invited testers rely on Russian | Unclassified | C2 | 3 | ⬜ | — |
| [I-92](./I-92.md) | A bot cannot write its posts in Russian | Unclassified | C2 | 3 | ⬜ | — |
| [I-93](./I-93.md) | Nothing tells a user that the texts of the post's template must be in the language of the bot | Unclassified | C1 | 1 | ⬜ | — |
| [I-94](./I-94.md) | A bot in Russian finds media of Russia among the others, and its user has no simple way to leave them out | Unclassified | C2 | 2 | ⬜ | — |
<!-- issue-queue:end -->
