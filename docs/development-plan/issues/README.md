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
| [I-118](./I-118.md) | The plan index names `0.1.0-dev.1` as the current release | Unclassified | C1 | 1 | 🟡 | — |
| [I-121](./I-121.md) | The generated pages of the plan conflict whenever two pull requests change the plan at once | Unclassified | C1 | 1 | 🟡 | — |
| [I-166](./I-166.md) | Show the landing page's intro video in the page's language | Unclassified | C1 | 1 | ⬜ | — |
| [I-174](./I-174.md) | The settings of a tested draft stay in `bot_versions` for good | Unclassified | C2 | 1 | ⬜ | — |
| [I-178](./I-178.md) | The test of a notice to every user failed once with an empty list | Unclassified | C1 | 1 | ⬜ | — |
| [I-181](./I-181.md) | Allowing analytics in the cookie notice crashes the page: `window.umami?.track is not a function` | Unclassified | C1 | 1 | ⬜ | — |
| [I-182](./I-182.md) | The page of the social project: a subtitle without the word "war", a shorter line about where the posts appear, and the two videos aligned | Unclassified | C1 | 1 | ⬜ | — |
| [I-184](./I-184.md) | The Overview page says "Your bots will appear here" although the user has bots | Unclassified | C1 | 2 | ⬜ | — |
| [I-183](./I-183.md) | A password chosen at the sign-up does not work, and only the one set by the reset does | Unclassified | C2 | 3 | ⬜ | — |
| [I-185](./I-185.md) | Website texts: fold each question and answer of the editor, folded by default | Unclassified | C1 | 1 | ⬜ | — |
| [I-186](./I-186.md) | The admin menu: "Sources library", one group for the website's pages, and groups that fold and stay as the admin left them | Unclassified | C2 | 2 | ⬜ | — |
| [I-187](./I-187.md) | The admin dashboard: the table of the queues and the weeks of the first setup are folded by default | Unclassified | C1 | 1 | ⬜ | — |
| [I-188](./I-188.md) | Let a bot have API keys of its own, beside the keys of the account that all bots share | Unclassified | C3 | 5 | ⬜ | — |
| [I-189](./I-189.md) | Let a topic of a bot have a limit of its items in a post, with none by default | Unclassified | C2 | 3 | ⬜ | — |
| [I-190](./I-190.md) | Pick the icons of a bot's template from a list of emoji, instead of typing them | Unclassified | C2 | 3 | ⬜ | — |
| [I-191](./I-191.md) | Rename a bot in its title, by a pencil beside it, instead of the form "Rename" | Unclassified | C1 | 2 | ⬜ | — |
<!-- issue-queue:end -->
