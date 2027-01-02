[← Issue queue](../README.md)

# Archived issues

The issues that are done, moved here by `harness plan summary`. Do not read this index to find work: the open issues are in the [issue queue](../README.md).
It is read to find out whether a new report is a problem that was fixed already.

<!-- issue-queue:start -->
| Issue | Title | Area | SP | Reported |
| ----- | ----- | ---- | -- | -------- |
| [I-1](./I-1.md) | Give the manual tests and the workers' worktrees the API keys, without letting an agent read them | Unclassified | 2 | — |
| [I-2](./I-2.md) | Store the channels that missed a post, and the media left behind when its text failed | Unclassified | 3 | — |
| [I-3](./I-3.md) | Publish into a topic of a forum group | Unclassified | 2 | — |
| [I-6](./I-6.md) | Retry the transient server errors of Gemini and Tavily (500, 502, 503, 504, 408) with backoff | Unclassified | 1 | — |
| [I-7](./I-7.md) | `deploy/update.sh <branch>` builds the VM's stale local branch: it fetches but never fast-forwards a named branch | Unclassified | 1 | — |
| [I-9](./I-9.md) | The news search returns mostly news that is not about Ukraine, so the selection keeps a few items of a run | Unclassified | 5 | — |
| [I-10](./I-10.md) | A deployment never updates the owner-edited files on the VM, so a version that changes them runs with the old ones | Unclassified | 3 | — |
| [I-11](./I-11.md) | Record every candidate of a search run and what became of it, and show a run's breakdown by topic in the admin bot | Unclassified | 3 | — |
| [I-12](./I-12.md) | A long post fails whole with `ENTITIES_TOO_LONG`: the split of a post counts characters, never formatting entities | Unclassified | 2 | — |
| [I-13](./I-13.md) | A post with long links still fails whole with `ENTITIES_TOO_LONG`: the split does not count the size of a message's formatting data | Unclassified | 2 | — |
| [I-14](./I-14.md) | Every run fails with Gemini's status 400 once about 200 news items are stored: the grouping by event lists every stored id in its answer schema | Unclassified | 3 | — |
| [I-15](./I-15.md) | A run is lost when Gemini is overloaded for more than a minute (status 503) | Unclassified | 3 | — |
| [I-16](./I-16.md) | The language check rejects a whole post for a few titles instead of correcting them | Unclassified | 3 | — |
| [I-17](./I-17.md) | Many news items of a long post show "▪️" instead of their own emoji | Unclassified | 2 | — |
| [I-18](./I-18.md) | Remove the empty lines between the topics and between the news items of a post | Unclassified | 1 | — |
| [I-19](./I-19.md) | Move IT from the culture and sport topic to the economy topic | Unclassified | 1 | — |
| [I-20](./I-20.md) | The search of an outlet's RSS feed misses feeds that exist, and takes the Russian one | Unclassified | 3 | — |
| [I-21](./I-21.md) | Subdomains and mirrors of one outlet take several of the 30 places of the found outlets | Unclassified | 3 | — |
| [I-22](./I-22.md) | The log lines of the schedule lose their time: the field "time" of the run replaces the time of the line | Unclassified | 1 | — |
| [I-23](./I-23.md) | The selection keeps match listings, rankings, promotional and undated advice articles | Unclassified | 2 | — |
| [I-25](./I-25.md) | A network error of Telegram writes the bot's token into the log | Unclassified | 2 | — |
| [I-26](./I-26.md) | A message to the admin chat is lost when one request to Telegram fails on the network | Unclassified | 1 | — |
| [I-27](./I-27.md) | In an overload every request of a run spends all the tries of the first model again | Unclassified | 2 | — |
| [I-28](./I-28.md) | The search of the feeds also asks sites whose feed is already in the sources file | Unclassified | 1 | — |
| [I-29](./I-29.md) | A few wrong references in the model's answer fail the whole run | Unclassified | 3 | — |
| [I-30](./I-30.md) | A feed with a comment after its end is refused as cut off | Unclassified | 1 | — |
| [I-31](./I-31.md) | A pull request that the workflow updates can stay open with green checks | Unclassified | 1 | — |
| [I-32](./I-32.md) | The post's header shows where the news starts and not where it ends, so its two dates look wrong | Unclassified | 2 | — |
| [I-38](./I-38.md) | `npm audit` reports a critical advisory in the MongoDB driver 6 of `packages/bot` | Unclassified | 2 | — |
| [I-39](./I-39.md) | `.nvmrc` and the root `engines` still name Node.js 22, while the service's workspaces need 24.7 or later | Unclassified | 1 | — |
| [I-40](./I-40.md) | After the repository's rename, the workflow Deploy pushes the image to `ghcr.io/andld/quaerentor-flow` while the VM pulls it from `ghcr.io/andld/news-bot` | Unclassified | 1 | — |
| [I-42](./I-42.md) | A writing stage tried again after the model's outage fills the fixed items again, so a user's data request may be sent twice in one run | Unclassified | 2 | — |
| [I-43](./I-43.md) | The service's runs do not find outlets or discover their feeds, as 0.1.0 does (its tasks 8.5 and 8.8) | Unclassified | 5 | — |
| [I-44](./I-44.md) | Each page of the cabinet that shows the plan's limits logs an error when a visitor with no session is sent to the sign-in | Unclassified | 1 | — |
| [I-45](./I-45.md) | A sign-in with Google puts Google's email back on a linked account, even when Google is unlinked, so an old Google account could bring its email back and take the password reset's code | Unclassified | 3 | — |
| [I-46](./I-46.md) | A person with only Google adds a password with no fresh proof, so a stolen session could keep a way into the account | Unclassified | 2 | — |
| [I-47](./I-47.md) | The bot's process logs "started" before it listens for the stop signal, so a signal that comes right after kills it, and an end-to-end test fails now and then | Unclassified | 1 | — |
| [I-48](./I-48.md) | The dates and the weekdays in a post are in Ukrainian, also for a bot whose language is English | Unclassified | 1 | — |
| [I-49](./I-49.md) | A feed longer than 1 MB fails in every run, as those of rbc.ua and tsn.ua do, and a bot's feed over HTTP is accepted at the save though a run refuses it | Unclassified | 2 | — |
| [I-50](./I-50.md) | The check `service stack (podman)` fails now and then, since a native binary of Next.js is missing after `npm ci` | Unclassified | 1 | — |
| [I-51](./I-51.md) | The check `service stack (podman)` still fails when the download of a required package hangs, since the install repeats only for a missing optional one | Unclassified | 1 | — |
| [I-52](./I-52.md) | A bot's Google News source takes any address, which a run reads with no guard of addresses | Unclassified | 2 | — |
| [I-53](./I-53.md) | The feed of sud.ua answers 403 to the service's read | Unclassified | 1 | — |
| [I-54](./I-54.md) | The service leaves a post that reached a channel only in part as it is: it neither sends the rest by itself nor offers a resend of it | Unclassified | 3 | — |
| [I-55](./I-55.md) | The service's later tries of the writing do not stop at the bot's next scheduled run and wait longer than the specification says | Unclassified | 2 | — |
| [I-56](./I-56.md) | The service logs nothing of a request to Gemini: its tries, the model's version and the tokens | Unclassified | 1 | — |
| [I-57](./I-57.md) | The service's log and reason of a failed send drop the code of the network error | Unclassified | 1 | — |
| [I-58](./I-58.md) | The service gives Gemini's fallback model 30 seconds a request, where 0.1.x gives it 180 | Unclassified | 1 | — |
| [I-59](./I-59.md) | A runner handles one job of each stage at a time, so one slow answer holds every bot's runs | Unclassified | 2 | — |
| [I-60](./I-60.md) | A duplicated bot does not take the sites of the library that its original has | Unclassified | 1 | — |
| [I-61](./I-61.md) | A domain of an internationalized top-level domain, such as .укр, is refused | Unclassified | 1 | — |
| [I-65](./I-65.md) | The deployment of the service passes `COGNITO_DOMAIN` and `SITE_URL`, so that production shows the sign-in with Google | Unclassified | 1 | — |
| [I-66](./I-66.md) | Blocking a user pauses their bots in the store but leaves their schedules, so a run already queued may still publish once | Unclassified | 2 | — |
| [I-68](./I-68.md) | A server that is off cannot raise its own alarm: an outside check of the site's address | Unclassified | 1 | — |
| [I-70](./I-70.md) | One failed connection to the store during a deployment takes the whole release back, and the log does not say why | Unclassified | 1 | — |
| [I-71](./I-71.md) | The server installs Ubuntu's `age`, which cannot encrypt the backups to the post-quantum key that `age-keygen` makes by default | Unclassified | 1 | — |
| [I-72](./I-72.md) | Oracle's table of remembered connections fills up, and the website and SSH stop taking new ones | Unclassified | 1 | — |
| [I-73](./I-73.md) | The closed admin area tells a person who signed in with a password that they signed in with Google | Unclassified | 1 | — |
| [I-74](./I-74.md) | The permissions in the form of a role are one plain list, with no sections to read or to tick as a whole | Unclassified | 2 | — |
| [I-75](./I-75.md) | The admins, the users, the waiting list and the bots of the admin area are cards, where a table is easier to read | Unclassified | 3 | — |
| [I-76](./I-76.md) | The header has no user menu: the email, Settings, Security and Sign out are spread over the header and the sidebar, and the language is a row of buttons | Unclassified | 3 | — |
| [I-77](./I-77.md) | The forms that change the email and the password are on the Settings page, not on Security | Unclassified | 1 | — |
| [I-78](./I-78.md) | The items of the sidebar are centred and have no icons | Unclassified | 1 | — |
| [I-79](./I-79.md) | The watch of production cannot list its services with Podman 4.9.3, so it rings falsely and would miss an outage | Unclassified | 2 | — |
| [I-80](./I-80.md) | The rehearsal of the deployment fails now and then at the watch, which says too late that the service works again | Unclassified | 1 | — |
| [I-81](./I-81.md) | The list of the admins holds the forms that give and take roles, and nothing says why a user has none to be given | Unclassified | 2 | — |
| [I-82](./I-82.md) | The form "Make a role" stands under the list of the roles instead of opening from a button above it | Unclassified | 1 | — |
| [I-83](./I-83.md) | The buttons of the forms are as wide as their card, and a search has a wide button of words | Unclassified | 2 | — |
| [I-84](./I-84.md) | The code and the store call what a run gathers "news", while the product gathers any kind of item | Unclassified | 3 | — |
| [I-85](./I-85.md) | The pages of the service speak of news where a bot may gather anything | Unclassified | 1 | — |
| [I-86](./I-86.md) | The language model is told that every bot writes a Ukrainian news digest, whatever the bot's subject and language | Unclassified | 5 | — |
| [I-87](./I-87.md) | The READMEs describe the retired process, and the root one tells a newcomer neither what the product is for nor what it does | Unclassified | 2 | — |
| [I-88](./I-88.md) | The messages of the alarm chat look alike, whether the service is down or works again | Unclassified | 1 | — |
| [I-89](./I-89.md) | Every text of the website can be selected, the names of buttons and menus too | Unclassified | 2 | — |
| [I-90](./I-90.md) | The alarm chat is not told of a deployment, a disk that fills up, a certificate or domain that runs out, or a server that wants a restart | Unclassified | 3 | — |
| [I-91](./I-91.md) | The website, its emails and its sign-in are in Ukrainian and English only, while some of the invited testers rely on Russian | Unclassified | 5 | — |
| [I-92](./I-92.md) | A bot cannot write its posts in Russian | Unclassified | 3 | — |
| [I-93](./I-93.md) | Nothing tells a user that the texts of the post's template must be in the language of the bot | Unclassified | 1 | — |
| [I-94](./I-94.md) | A bot in Russian finds media of Russia among the others, and its user has no simple way to leave them out | Unclassified | 2 | — |
| [I-95](./I-95.md) | A title that the language check translates loses the highlights of its dates and amounts | Unclassified | 2 | — |
| [I-96](./I-96.md) | On a full disk the watch cannot write what it told, so the alarm of a service that is down comes every minute | Unclassified | 1 | — |
| [I-97](./I-97.md) | The user menu has no way from the cabinet to the admin area, nor back | Unclassified | 1 | — |
| [I-98](./I-98.md) | `npm audit` reports a high advisory under Prisma: a slow pattern in `effect`, which its command line uses | Unclassified | 1 | — |
| [I-99](./I-99.md) | The dashboard shows the server's memory as nearly full when it is not, and leaves out two queues that hold failed jobs | Unclassified | 1 | — |
| [I-100](./I-100.md) | A bot of the service cannot publish to a topic of a forum group, which `0.1.1` can and the specification promises | Unclassified | 2 | — |
| [I-101](./I-101.md) | A paused bot refuses "Run now", which the specification allows and `0.1.1` does | Unclassified | 1 | — |
| [I-102](./I-102.md) | The service's own alarms never reach the alarm chat in production, because a deployment does not give the API the chat's two values | Unclassified | 1 | — |
| [I-103](./I-103.md) | Some notifications that the specification promises are never sent, old ones are never deleted, and a user's export leaves them out | Unclassified | 3 | — |
| [I-104](./I-104.md) | The check "service deployment" fails now and then because port 443 of the runner is in use | Unclassified | 1 | — |
| [I-105](./I-105.md) | Many failed sign-ins on one account are told to no one | Unclassified | 2 | — |
| [I-106](./I-106.md) | One post that Telegram refuses to delete stops the retention for every later post of every bot | Unclassified | 1 | — |
| [I-107](./I-107.md) | A run that never ends keeps its bot from running again | Unclassified | 2 | — |
| [I-108](./I-108.md) | An overload of the model during the writing of a post fails the run instead of publishing the post without emoji and summary | Unclassified | 1 | — |
| [I-109](./I-109.md) | A user is not told that a post reached a channel only in part, and the notice of a failed run does not say why | Unclassified | 2 | — |
| [I-110](./I-110.md) | A post that reached no destination is sent again as it was composed, not built anew | Unclassified | 3 | — |
| [I-111](./I-111.md) | The article that a search fixed item was filled from can be listed again as news in the same post | Unclassified | 1 | — |
| [I-112](./I-112.md) | A run does not name the sources that failed, the fixed items left out, or why the footer's line fell back | Unclassified | 3 | — |
| [I-113](./I-113.md) | The retention never deletes a post sent while it was off, and a changed period does not reach the posts already sent | Unclassified | 2 | — |
| [I-114](./I-114.md) | A bot's user has no statistics | Unclassified | 3 | — |
| [I-115](./I-115.md) | A clearing, a resend and a take-down answer that they are queued and never say what happened | Unclassified | 2 | — |
| [I-116](./I-116.md) | The record of a run's candidates cannot be switched off and is never cleaned up by age | Unclassified | 1 | — |
| [I-117](./I-117.md) | The test `sign-in-devices.test.ts` fails now and then in the pre-push gate | Unclassified | 1 | — |
| [I-119](./I-119.md) | The cap of a post's items is 100, below the 333 of the owner's bot, whose copy is refused | Unclassified | 2 | — |
| [I-120](./I-120.md) | A long post is sent to Telegram without pacing, so Telegram may refuse its last messages | Unclassified | 2 | — |
| [I-122](./I-122.md) | Drop the column `deliveries.retention_days`, which nothing reads or writes since I-113 | Unclassified | 1 | — |
| [I-123](./I-123.md) | The push gate does not run `check:boundaries`, so a pull request that passed it locally fails on it in CI | Unclassified | 1 | — |
| [I-124](./I-124.md) | No job re-encrypts the stored secrets to a new key pair, which record 0008 promises | Unclassified | 3 | — |
| [I-125](./I-125.md) | "Run now" pressed while a preview is still writing is skipped, while the cabinet says the run started | Unclassified | 2 | — |
| [I-126](./I-126.md) | The list of a bot's runs shows the times in UTC, not in the account's time zone | Unclassified | 1 | — |
| [I-127](./I-127.md) | The audit log of production is empty, and nothing tells who started two previews of a bot | Unclassified | 2 | — |
| [I-128](./I-128.md) | The retention never deletes the posts of previews and of test runs | Unclassified | 2 | — |
| [I-129](./I-129.md) | Two worktrees that run the end-to-end tests at once test each other's code | Unclassified | 1 | — |
| [I-130](./I-130.md) | The test "passes a WebSocket" of `deploy/service/edge.test.mjs` fails now and then | Unclassified | 1 | — |
| [I-131](./I-131.md) | The lists of runs say "Skipped" without saying which press or schedule it was | Unclassified | 1 | — |
| [I-132](./I-132.md) | One rule for the time zone of every time shown, and the refused admin run named in its audit entry | Unclassified | 1 | — |
| [I-133](./I-133.md) | The dashboard's list of failed jobs grows without end and pushes the rest of the page away | Unclassified | 1 | — |
| [I-134](./I-134.md) | The dashboard says the state of each service in a word, which the eye does not catch in a list | Unclassified | 1 | — |
| [I-135](./I-135.md) | A run's breakdown has no totals, and its two long sections cannot be folded | Unclassified | 2 | — |
| [I-136](./I-136.md) | Nothing on the pages says what "Its fixed items" are or how they work | Unclassified | 1 | — |
| [I-137](./I-137.md) | Links in the lists (a bot's name, a run's date) are not underlined, so it is not seen that they can be pressed | Unclassified | 2 | — |
| [I-138](./I-138.md) | The forms that add a channel and a source of one's own stand open on their pages | Unclassified | 2 | — |
| [I-139](./I-139.md) | The editor of the fixed items opens every nested form at once, and names them only "Value 1" and "Request 1" | Unclassified | 3 | — |
| [I-140](./I-140.md) | The names of a bot's setup pages are conversational ("Its channels", "When it runs") where plain names are wanted | Unclassified | 1 | — |
| [I-141](./I-141.md) | A test run whose bot has Tavily among its own sources spends the service's key outside the limits of the wider runs | Unclassified | 1 | — |
| [I-142](./I-142.md) | The integration test "connects a channel … by the link" of `telegram-bots.test.ts` fails when the whole suite runs | Unclassified | 1 | — |
| [I-143](./I-143.md) | The notification settings have no Telegram column, so the website's switch rules the setup reminder sent by Telegram | Unclassified | 1 | — |
| [I-144](./I-144.md) | A bot set up from a sentence in Russian comes back ready, in Ukrainian, without asking the language of its posts | Unclassified | 1 | — |
| [I-145](./I-145.md) | Run a flow by waves: its independent steps and tasks at once, row by row, until the framework has it | Unclassified | 5 | — |
| [I-146](./I-146.md) | Clear a wave's worktrees when the wave ends, so the disk does not fill after several waves | Unclassified | 2 | — |
| [I-147](./I-147.md) | The waves command's `--gate` never reads the usage that it is given, so it always answers ASK | Unclassified | 1 | — |
| [I-148](./I-148.md) | White text on the primary colour fails contrast, so every primary button is hard to read | Unclassified | 1 | — |
| [I-149](./I-149.md) | The e2e test "discard a post" of `post-review` fails now and then in the full run | Unclassified | 1 | — |
| [I-150](./I-150.md) | One lost answer from Telegram raises a red alarm about the service's bot, and the bell never says that it passed again | Unclassified | 3 | — |
| [I-151](./I-151.md) | The post written for a channel's test outlives the bot's retention: only its delivery is deleted | Unclassified | 1 | — |
| [I-152](./I-152.md) | Users' acceptances of the legal texts are neither in their data export nor seen by the admins | Unclassified | 2 | — |
| [I-153](./I-153.md) | `POST /sign-up` has no limit of its own beyond Cognito's | Unclassified | 1 | — |
| [I-154](./I-154.md) | A new version of the legal texts redirects users to accept it, but nobody is told that it changed | Unclassified | 2 | — |
| [I-155](./I-155.md) | The legal pages read new settings (`LEGAL_OWNER_*`, with a postal address) instead of the two the owner prepared | Unclassified | 1 | — |
| [I-156](./I-156.md) | The CI's "static checks" run out of memory in `eslint` now and then, so a green change needs reruns | Unclassified | 1 | — |
| [I-157](./I-157.md) | `flow-waves --plan` proposes narrow rows by whole apps, against the procedure's wide rows | Unclassified | 2 | — |
| [I-158](./I-158.md) | No project-wide switch says whether flows run by waves, and nothing keeps a flow's wave map in step with its scope | Unclassified | 2 | — |
| [I-159](./I-159.md) | The guide counts a copied bot's imported runs of 0.1.1 as its post, so "Post" reads done though the service never posted | Unclassified | 1 | — |
| [I-160](./I-160.md) | The integration test `redis-resource-samples` takes about two minutes and times out when several workers push at once | Unclassified | 1 | — |
| [I-161](./I-161.md) | `addressOf` trusts the last `X-Forwarded-For` entry from any sender, so a second proxy puts every user under one address | Unclassified | 1 | — |
| [I-162](./I-162.md) | The deployment refuses the one Umami value that the owner prepares | Unclassified | 1 | — |
| [I-163](./I-163.md) | The sitemap leaves out the documentation pages | Unclassified | 1 | — |
| [I-164](./I-164.md) | The test "tries again when the service does not answer in time" of the Gemini model fails when the machine is loaded | Unclassified | 1 | — |
| [I-165](./I-165.md) | Green text on a light background fails contrast, at 2.54:1 against the 4.5:1 needed | Unclassified | 1 | — |
| [I-166](./I-166.md) | The intro video of the landing page is uploaded in the admin area, for one or several languages of the website | Unclassified | 5 | — |
| [I-167](./I-167.md) | The limit of test runs of an address can be passed by changing an IPv6 address | Unclassified | 1 | — |
| [I-168](./I-168.md) | Two retry tests of Tavily depend on the speed of the machine | Unclassified | 1 | — |
| [I-169](./I-169.md) | Three tests fail now and then on a busy machine: the items form, the migrations and the edge's `www` redirect | Unclassified | 1 | — |
| [I-170](./I-170.md) | `worktrees-clear` never frees a finished worktree while the app is open: it takes the app's wrapper process for a use | Unclassified | 1 | — |
| [I-171](./I-171.md) | Production does not send the key that resets a person's multi-factor sign-in | Unclassified | 1 | — |
| [I-172](./I-172.md) | The notice of a blocked data request shows its reason as an English code, and nothing caps the notices of a day | Unclassified | 2 | — |
| [I-173](./I-173.md) | The admin menu is one list of more than twenty entries | Unclassified | 2 | — |
| [I-175](./I-175.md) | The workflow that updates pull requests leaves the generated API client behind | Unclassified | 2 | — |
| [I-176](./I-176.md) | The clean-up of a run's candidates cannot be turned on on the service's server | Unclassified | 1 | — |
| [I-177](./I-177.md) | The website cannot keep its cache on disk and logs an error for each try | Unclassified | 1 | — |
| [I-179](./I-179.md) | One bot whose stored settings cannot be read stops the schedules and the retention of every bot | Unclassified | 2 | — |
| [I-180](./I-180.md) | The route that takes SES's events trusts the password in its address alone | Unclassified | 1 | — |
| [I-181](./I-181.md) | Allowing analytics in the cookie notice crashes the page: `window.umami?.track is not a function` | Unclassified | 1 | — |
| [I-182](./I-182.md) | The page of the social project: a subtitle without the word "war", a shorter line about where the posts appear, and the two videos aligned | Unclassified | 1 | — |
| [I-183](./I-183.md) | A password chosen at the sign-up does not work, and only the one set by the reset does | Unclassified | 3 | — |
| [I-184](./I-184.md) | The Overview page says "Your bots will appear here" although the user has bots | Unclassified | 2 | — |
| [I-185](./I-185.md) | Website texts: fold each question and answer of the editor, folded by default | Unclassified | 1 | — |
| [I-186](./I-186.md) | The admin menu: "Sources library", one group for the website's pages, and groups that fold and stay as the admin left them | Unclassified | 2 | — |
| [I-187](./I-187.md) | The admin dashboard: the table of the queues and the weeks of the first setup are folded by default | Unclassified | 1 | — |
| [I-188](./I-188.md) | Let a bot have API keys of its own, beside the keys of the account that all bots share | Unclassified | 5 | — |
| [I-189](./I-189.md) | Let a topic of a bot have a limit of its items in a post, with none by default | Unclassified | 3 | — |
| [I-190](./I-190.md) | Pick the icons of a bot's template from a list of emoji, instead of typing them | Unclassified | 3 | — |
| [I-191](./I-191.md) | Rename a bot in its title, by a pencil beside it, instead of the form "Rename" | Unclassified | 2 | — |
| [I-192](./I-192.md) | The checks of a pull request take about 20 minutes: run them in about 10, with no test dropped | Unclassified | 5 | — |
| [I-193](./I-193.md) | Show the whole configuration of a public bot on its page, and copy the same: all but its secrets' values, channels, private sources and history | Unclassified | 8 | — |
| [I-194](./I-194.md) | Close the pictures of a bot to the public the moment it is not in the bots library | Unclassified | 2 | — |
| [I-195](./I-195.md) | Drive the page that publishes a bot by end-to-end tests, as a user does it | Unclassified | 2 | — |
| [I-196](./I-196.md) | Keep the secrets of a bot's data requests by name, and use them as variables anywhere in a request | Unclassified | 8 | — |
| [I-197](./I-197.md) | A checkbox that makes a source of a bot private, and back | Unclassified | 3 | — |
| [I-198](./I-198.md) | Limit how often one address may open the pages of the bots library | Unclassified | 2 | — |
| [I-199](./I-199.md) | Publish a bot to the library as a snapshot, which changes only when its user presses "Update in the library" | Unclassified | 8 | — |
| [I-200](./I-200.md) | Tell the author when an admin promotes their bot or chooses it for the landing page | Unclassified | 2 | — |
| [I-201](./I-201.md) | Show and copy every source of a bot that is not marked private on that bot, approved by an admin or not, and those its runs found | Unclassified | 3 | — |
| [I-202](./I-202.md) | Make a new version of a bot for each change of what it does or of what its public page shows, and mark the automatic ones, such as a source that its runs found | Unclassified | 8 | — |
| [I-203](./I-203.md) | Update a bot in the library by itself when its runs find new sources, by a checkbox that is on by default | Unclassified | 5 | — |
| [I-204](./I-204.md) | A page in the cabinet with the history of a bot's versions: what changed in each, and whether the change was automatic | Unclassified | 5 | — |
| [I-205](./I-205.md) | The history of a bot's versions in the admin area | Unclassified | 2 | — |
| [I-206](./I-206.md) | Suggest a source by the users that chose it and not by their copies or their number of bots, and show others the address of a source that no admin approved, not the name its user typed | Unclassified | 2 | — |
| [I-207](./I-207.md) | Save a change of a bot's sources and its version together, so that each change is one version with its own author | Unclassified | 5 | — |
| [I-208](./I-208.md) | Tell the admins when a bot that they promoted or put on the landing page changes what everyone sees | Unclassified | 3 | — |
| [I-209](./I-209.md) | The run history of a public bot goes empty after 40 runs with settings that are not published | Unclassified | 2 | — |
| [I-210](./I-210.md) | A source marked private leaves the update that waits for a review, so that its approval does not publish it | Unclassified | 3 | — |
| [I-211](./I-211.md) | One update waits for a review at a time: the button is locked until the admin decides or the user takes the update back, and automatic updates need no review | Unclassified | 5 | — |
| [I-212](./I-212.md) | Suggest a source once three different users chose it, not three bots | Unclassified | 1 | — |
| [I-213](./I-213.md) | An admin's decision on a source of the library does not undo the mark "private" that its user sets at the same moment | Unclassified | 2 | — |
| [I-214](./I-214.md) | On production every visitor has the address `127.0.0.1`, so the limits per network address are one limit for everyone | Unclassified | 3 | — |
| [I-215](./I-215.md) | The bots library: its name in the header of the cabinet and the admin area, the filters in a sidebar, and a bot's sources folded after the third | Unclassified | 3 | — |
| [I-216](./I-216.md) | The admin's page of a bot is sent the bot's whole settings, the addresses of private feeds with them | Unclassified | 1 | — |
| [I-217](./I-217.md) | The public page of a bot: the list "Sources" stands inside the fold "Where it searches" | Unclassified | 1 | — |
| [I-218](./I-218.md) | The history of a bot's versions shows an admin the address of a feed that was made private and then removed | Unclassified | 1 | — |
| [I-219](./I-219.md) | The history of a bot's versions still tells an admin of a private source in three cases | Unclassified | 2 | — |
| [I-220](./I-220.md) | A signed-in person who opens the sign-in or the sign-up is taken to the cabinet in the language of their account, not of the page they were on | Unclassified | 1 | — |
| [I-221](./I-221.md) | The page of a public bot shows the days of the week as codes in every language, and names the footer of a post twice | Unclassified | 1 | — |
| [I-222](./I-222.md) | The page of a bot in the cabinet: the versions of the settings are for the admins only for now, and the link "Runs and posts" is always underlined | Unclassified | 1 | — |
| [I-223](./I-223.md) | «Зв’язатися з продажами» is not good Ukrainian: it is «Зв’язатися з відділом продажів» | Unclassified | 1 | — |
| [I-224](./I-224.md) | Chrome fills a person's email and password into the name and the value of a bot's secret | Unclassified | 1 | — |
| [I-225](./I-225.md) | The poster of a vertical intro video is cut at the top and the bottom | Unclassified | 1 | — |
| [I-226](./I-226.md) | The header of the website: a navigation in its middle (Services, Pricing, Bots library, Documentation), and "Sign in" and "Sign up" in place of "Cabinet" | Unclassified | 3 | — |
| [I-227](./I-227.md) | The longest sentence that a bot is set up from is a limit of the plan, which an admin may raise for one user, and no longer 500 characters for everyone | Unclassified | 3 | — |
| [I-228](./I-228.md) | An email that Amazon SES could not take for a passing reason is tried again, and no longer lost | Unclassified | 2 | — |
| [I-229](./I-229.md) | On a phone the intro video plays in a player of its own shape, vertical or square, and no longer small in the middle of a wide one | Unclassified | 2 | — |
| [I-230](./I-230.md) | An admin chooses the shape of the intro video's player for each video, for a computer and for a phone apart, with the right one chosen beforehand | Unclassified | 2 | — |
| [I-231](./I-231.md) | An account is found by the exact email, never by a pattern that another address also fits | Unclassified | 1 | — |
| [I-232](./I-232.md) | The privacy policy names the invitations to a bot, its guests and its handover, as a new version that every user accepts | Unclassified | 1 | — |
| [I-233](./I-233.md) | A guest of a bot may be its manager, who does all that its owner does but share it, hand it over and delete it | Unclassified | 5 | — |
| [I-234](./I-234.md) | An admin chooses the bots of the landing page for each language of the website, in an order of its own, by two views of the same lists | Unclassified | 3 | — |
| [I-235](./I-235.md) | An admin chooses another intro video for a computer and for a phone, in each language of the website, each with a player of its own shape | Unclassified | 3 | — |
| [I-237](./I-237.md) | A user sees how many bots from a sentence are left before they run out, when they may still make more bots than that | Unclassified | 2 | — |
| [I-238](./I-238.md) | "Post a test here" of a digest in test mode reaches the bot's readers too, and says before the press how many people get it | Unclassified | 2 | — |
| [I-239](./I-239.md) | The feeds of the sites that a bot's runs found are never read, unless its user added a feed by hand | Unclassified | 2 | — |
| [I-240](./I-240.md) | The admins' page of the readers: the list of the invitation links folded, the clean-up behind a button, and the names of the bots as links | Unclassified | 2 | — |
| [I-241](./I-241.md) | The admins' page Defaults holds all that a new bot starts with and the limits of the users, in three sections, and each place that a setting leaves links to its new one | Unclassified | 3 | — |
| [I-242](./I-242.md) | The privacy policy says that the search words of a bot go to Google News and to Bing News, as a new version that every user accepts | Unclassified | 1 | — |
| [I-243](./I-243.md) | The public page of a bot shows the Telegram channels that its owner chose, with a button to join each, and the presses are counted | Unclassified | 5 | — |
| [I-244](./I-244.md) | The alarm chat is told "DEPLOYED" once for a version, and not again when the same version is deployed again | Unclassified | 1 | — |
| [I-245](./I-245.md) | An admin with a permission of its own switches each kind of message of the alarm chat on and off | Unclassified | 5 | — |
| [I-246](./I-246.md) | A search in the header of the cabinet and of the admin area finds pages and settings by a word and leads to the very place | Unclassified | 5 | — |
| [I-247](./I-247.md) | The address of a fetching server is checked at every connection, and not only when an admin adds it | Unclassified | 2 | — |
| [I-248](./I-248.md) | The page of a run opens when a part of what it went without is missing from the answer | Unclassified | 1 | — |
| [I-249](./I-249.md) | A stop of the service closes the workers of its queues, so that a run at work is taken up at once and is not lost by a second stop | Unclassified | 3 | — |
| [I-250](./I-250.md) | The tests that fail now and then by chance hold every time | Unclassified | 3 | — |
| [I-251](./I-251.md) | The legal pages no longer say that they are a draft | Unclassified | 1 | — |
| [I-253](./I-253.md) | An admin chooses which emails the service sends, those to every user above all, and sees how many went out this month | Unclassified | 5 | — |
| [I-256](./I-256.md) | A bot made from a described idea searches no news until its criteria are saved by hand | Unclassified | 3 | — |
| [I-262](./I-262.md) | The notice that a plan ended was missing once in a test, and nobody knows whether it was late or lost | Unclassified | 2 | — |
<!-- issue-queue:end -->
