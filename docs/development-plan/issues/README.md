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
| [I-70](./I-70.md) | One failed connection to the store during a deployment takes the whole release back, and the log does not say why | Unclassified | C2 | 1 | ⬜ | — |
| [I-72](./I-72.md) | Oracle's table of remembered connections fills up, and the website and SSH stop taking new ones | Unclassified | C2 | 1 | 🟡 | — |
| [I-91](./I-91.md) | The website, its emails and its sign-in are in Ukrainian and English only, while some of the invited testers rely on Russian | Unclassified | C2 | 5 | ⬜ | — |
| [I-92](./I-92.md) | A bot cannot write its posts in Russian | Unclassified | C2 | 3 | ⬜ | — |
| [I-94](./I-94.md) | A bot in Russian finds media of Russia among the others, and its user has no simple way to leave them out | Unclassified | C2 | 2 | ⬜ | — |
| [I-100](./I-100.md) | A bot of the service cannot publish to a topic of a forum group, which `0.1.1` can and the specification promises | Unclassified | C2 | 2 | 🟡 | — |
| [I-101](./I-101.md) | A paused bot refuses "Run now", which the specification allows and `0.1.1` does | Unclassified | C2 | 1 | ⬜ | — |
| [I-103](./I-103.md) | Some notifications that the specification promises are never sent, old ones are never deleted, and a user's export leaves them out | Unclassified | C2 | 3 | ⬜ | — |
| [I-104](./I-104.md) | The check "service deployment" fails now and then because port 443 of the runner is in use | Unclassified | C1 | 1 | 🟡 | — |
| [I-106](./I-106.md) | One post that Telegram refuses to delete stops the retention for every later post of every bot | Unclassified | C2 | 1 | ⬜ | — |
| [I-107](./I-107.md) | A run that never ends keeps its bot from running again | Unclassified | C3 | 2 | ⬜ | — |
| [I-108](./I-108.md) | An overload of the model during the writing of a post fails the run instead of publishing the post without emoji and summary | Unclassified | C2 | 1 | ⬜ | — |
| [I-109](./I-109.md) | A user is not told that a post reached a channel only in part, and the notice of a failed run does not say why | Unclassified | C2 | 2 | ⬜ | — |
| [I-110](./I-110.md) | A post that reached no destination is sent again as it was composed, not built anew | Unclassified | C2 | 3 | ⬜ | — |
| [I-111](./I-111.md) | The article that a search fixed item was filled from can be listed again as news in the same post | Unclassified | C2 | 1 | ⬜ | — |
| [I-112](./I-112.md) | A run does not name the sources that failed, the fixed items left out, or why the footer's line fell back | Unclassified | C2 | 3 | ⬜ | — |
| [I-113](./I-113.md) | The retention never deletes a post sent while it was off, and a changed period does not reach the posts already sent | Unclassified | C2 | 2 | ⬜ | — |
| [I-114](./I-114.md) | A bot's user has no statistics | Unclassified | C2 | 3 | ⬜ | — |
| [I-115](./I-115.md) | A clearing, a resend and a take-down answer that they are queued and never say what happened | Unclassified | C2 | 2 | ⬜ | — |
| [I-116](./I-116.md) | The record of a run's candidates cannot be switched off and is never cleaned up by age | Unclassified | C1 | 1 | ⬜ | — |
<!-- issue-queue:end -->
