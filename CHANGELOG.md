# Changelog

The notable changes of news-bot. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the versions follow
[Semantic Versioning](https://semver.org/). A change that a user of the product can see adds a fragment to [the fragments folder](./changelog.d/README.md);
a release moves the fragments under its version.

## [Unreleased]

## [0.2.7] - 2026-12-24

Migration note: [docs/migrations/0.2.7.md](docs/migrations/0.2.7.md)

### Added

- the website, its emails and its sign-in are in Russian, the third language beside Ukrainian and English: every page of the website, the cabinet and the admin area, the documentation, the legal pages (a translation that says the Ukrainian version counts, and is no new version), the emails of the notifications and, once the sign-in's function is applied to the user pool with the email sender (task 16.7), the codes of the sign-in; until then an account in Russian gets the codes in Ukrainian. An account may choose Russian at the sign-up, in the settings and with Google. A browser set to Russian still opens the website in Ukrainian; Russian opens by the person's own choice. The admins may write the texts, the questions, the testimonials and the notices in Russian too: where there is none, a person in Russian reads the Ukrainian one. The replies of the service's Telegram bots are in Russian too for a person whose Telegram is in Russian, where they were in English.
- A bot can write its posts in Russian, the third language of a bot beside Ukrainian and English. Its instructions, its check of the language (the letters і, ї, є, ґ are the sign, as ё, ы, э, ъ are for a Ukrainian bot), the summary, the dates and weekdays, the template of a new channel ("Главное за {date}", "Коротко:") and the sample post of the editor are in Russian. A new bot in Russian reads the edition of Google News for Ukraine in Russian, a sentence in Russian offers a bot in Russian, and a bot that exists changes its language in its settings. Nothing from Russia is left out unless the bot's user turns on the option "Leave out media from Russia".
- a bot has the option "Leave out media from Russia", off until its user turns it on. It keeps every address in `.ru`, `.su` and `.рф`, and the outlets of Russia under another ending that a list of the service names (each with the plain fact it stands on: where the outlet is registered), out of Google News, the web search and the feeds of the bot, and out of the outlets its runs find. A site or a feed that the user added by hand is read all the same, and the page of sources says so beside it. The making of a bot in Russian offers the option to a user from Ukraine (by the time zone), with its reason in plain words; the bot's page of sources holds it for everybody; a bot that turns to Russian gets a hint that leads there. The field of blocked sites is shown closed in the making of a bot and takes a whole ending such as `.ru` besides a domain. The page of a run counts the links the option left out.

### Changed

- the menu of the admin area is in named groups (users and access, bots and their runs, search and sources, the service), on the desktop and on a phone, and a group with no page the admin may open is left out.

### Fixed

- the notice to the admins of a blocked data request says why in words, in Ukrainian and English, in the bell and in the email, and not as a code. It names the registrable domain, so the subdomains of one domain are one notice a day. At most 10 notices a day are sent; the first call of the next day adds one notice of how many more domains were held back.
- the deployment of the service sends the runner the clean-up of the candidate records of the runs, so it can be turned on on the server: set the variables `SERVICE_CANDIDATES_CLEANUP_ENABLED` (`true`) and `SERVICE_CANDIDATES_CLEANUP_DAYS` (the age in days, 30 when empty) of the environment `production`, which the VM's process does not read. It stays off while they are empty.
- the website no longer logs a "permission denied" error for each try to keep the words of the landing page in its cache on disk.

## [0.2.6] - 2026-12-24

Migration note: [docs/migrations/0.2.6.md](docs/migrations/0.2.6.md)

### Added

- a page of the admin area shows the outside domains that users' data requests call, over the last 30 days, with the calls, the failures and the refusals of each and its last problem (`requests.view`), and keeps the global block list of domains, which every data request of every user is refused at once with the names under a blocked domain (`requests.block`, each change in the audit log). A call that a guard stops tells the admins in the bell, once a day for each domain and reason. Only the domain of a call is kept, never its address, query or answer.
- an admin with the permission for a user's security signs the user out of every session, or resets their multi-factor sign-in when they lost their phone, from the user's page in the admin area; both tell the user and are in the audit log. The reset needs the key of the pool's administrator, which the guide of the identity provider describes; without it the page says that signing in is not available. A new page of the admin area, Deletions, lists the accounts that wait to be erased: an admin with the permission erases one now or cancels its deletion, which tells the user; an account that holds a role is not erased before its roles are taken.
- two pages of the admin area. The queues page, for those with `queues.manage`, lists every queue with what it holds and how many runners take it, and all of its failed jobs, not only the newest few of the dashboard: each is retried or dropped alone, or every failed job of a queue is retried or dropped at once, after a confirmation, at most 500 at a press. The runner groups page, for those with `runners.manage`, shows each group with whether a runner takes its runs, its bots by state and its queues, lists the bots a group takes, and moves a bot to another group, which takes its runs from then on (a run already started keeps its group). Each action is in the audit log.
- the admin area's page "Library", where an admin approves a source that a user added so that it is suggested to every bot, or rejects it, corrects the name, the address and the tags of a source, a feed or an outlet, and sees the feeds that stopped answering. The user who added a source is told when it is approved or rejected, and when an admin switches their outlet off.
- an admin with `defaults.manage` has a page of the defaults of the service in the admin area. It sets the schedule a new bot starts with (the times of day, one run a day at 09:00 until another is set) and the limits of each plan, which hold at once for every user of the plan, with no deployment. A change reaches no bot that exists, and each change is in the audit log. A new bot is made with no schedule of its own, and the service gives it the default one. The release needs the migration `20261231140000_service_defaults`.
- the admin area's search page, where an admin switches an outlet of the library off or on, gives an outlet the feed its runs read, takes it away, or asks for a search of it, and a bot's page where the sources of its search are switched on and off.
- an admin with `content.manage` has a page in the admin area to edit the words of the website in both languages, with no deployment: every text of the landing page, its questions and answers (added, removed and moved), its testimonials with their photos, and the texts of the social project's page. What an admin has not set shows the texts the service ships with, and "back to the shipped" drops a list. A change shows at once; a text is plain words, never markup; the social project's texts are as hidden as its page while it is hidden; each change is in the audit log by its keys. The release needs the migration `20261231190000_site_documents`.
- the terms of use, the privacy policy and the new cookie notice (at `/cookies`, linked from the footer) have versions, and an admin with `legal.manage` publishes a new one in the admin area: its text in both languages, a summary of what changed and the time it takes effect. Every version is kept for good, a version that waits can be cancelled, and each is in the audit log. A user is asked to accept a new version of the terms or the privacy policy at their next visit once it takes effect, and the admin area counts who accepted each. The release needs the migration `20261231200000_legal_versions`.
- an admin with `maintenance.manage` has a page of the maintenance mode in the admin area. They start a maintenance at once or announce it for a time up to 60 days ahead, with an optional expected end, and end it or cancel the announcement, each after a confirmation and each in the audit log. The users are told when it is announced, starts, ends or is cancelled. While it is on, every page of the website shows the maintenance page (status 503, with the expected end when one is given) and the service refuses the changes of users; the admin area and the sign-in stay open.
- A bot can keep a draft of its settings beside the live ones. "Save as a draft" stands beside "Save" on the pages of the bot's settings; the draft is tried by a test run, a preview and "Post a test here" (the live settings may be chosen instead), shows in plain words what it changes, and is published as the next version or discarded. A scheduled run and "Run now" never take it, and a run's page says that it took the draft.
- the admins are told when one account has 10 refused sign-ins within 15 to 30 minutes (a wrong password, or the sign-in service's own limit), once until the refusals stop for 15 minutes. The notice names the account and holds no email, password or address of the network, and the answer to a refused sign-in is the same for every email.
- a bot's page of runs shows the bot's statistics: the news found and taken and the posts published, rejected and deleted for today, 7 and 30 days, and per channel the posts published to it and deleted from it, as the first version's `/stats` and `/channels` told them. A preview, a test run and a channel test are not counted, and only a user's own bot is read.
- the runner can delete the records of the candidates of finished runs older than a set age (30 days by default), with the settings `CANDIDATES_CLEANUP_ENABLED` and `CANDIDATES_CLEANUP_DAYS`. It is off by default, and the deployment of the service does not send the two settings yet, so it stays off on a server until the deployment is given them; nothing is deleted now. The breakdown of a cleaned run says that nothing was recorded for it.
- the operator can replace the key pair that seals the stored tokens and keys: `service.sh rotate-secrets run` moves every stored secret (the users' keys of the search service and of the model, the tokens of destinations and of the users' Telegram bots, the secret headers of data requests, and the service's own keys) to the new key pair in batches, and can be stopped and started again; `service.sh rotate-secrets check` tells when no record names the old pair, so that its private key can be retired.
- when an admin publishes a new version of the terms of use, the privacy policy or the cookie notice, every user is told at once, in the bell and by email, which page changed, when the new version takes effect and what changed, in their language. A version cancelled before it takes effect is told as cancelled. The notification cannot be switched off.

### Fixed

- a clearing of a run, a resend of a post and a take-down now say what came of them, in the bell of the person who asked, once the runner has done it. A clearing says how many messages came down and that nothing is left (or what is), or why nothing was deleted (a run of the bot works, a message could not be deleted, the run is gone). A resend says how many messages it sent and which channels still miss how many, or why it did nothing (the post is whole, the run is in no state that sends again, the language check left nothing, the post could not be written). A take-down says how many messages came down and which channel kept how many, with the reason (such as a destination with no token); a message of a channel that cannot be deleted no longer fails the whole take-down. A job that failed on every try says so, and the answer of a job that an admin retried from the queues page comes when it ends. The email of these answers is off until a person switches it on.
- the deployment of the service sends the optional key that resets a person's multi-factor sign-in (COGNITO_ADMIN_ACCESS_KEY_ID and COGNITO_ADMIN_SECRET_ACCESS_KEY) to the API, so the reset in the admin area can work on production once the key is set; with neither value set nothing changes, and with only one of the two the deployment refuses and names the missing one.

## [0.2.5] - 2026-12-23

Migration note: [docs/migrations/0.2.5.md](docs/migrations/0.2.5.md)

### Added

- an admin with the permission to approve people types a number on the sign-up page of the admin area and lets in that many people of the waiting list at once, those who have waited longest first. The page says first how many people that is and shows their emails; a number above those who wait lets in all of them; people whose email is not confirmed stay on the list. Each person is let in as by the button for one, with an email to them and an entry of their own in the audit log, and the groups let in so far are listed with their size and how many of them saw a first post and went on to real work. The server's command `admit` now sends the same email of the approval.
- the landing page of the website, in Ukrainian and English: the promise with the place of the intro video, how it works, examples of subjects, the features, the plans, questions and answers, and links to the documentation and the page of the social project. Its main button follows the switches of the sign-up: "Join the waiting list" (with what happens then) while the list is on or the cap is reached, "Sign up" when accounts open by themselves, and no button when the sign-up is off. `GET /sign-up/status` now also says `waitingList`.
- a cookie notice with its categories (essential, analytics) and the measuring of the public pages and of the sign-up steps by Umami, loaded only after a visitor allows analytics, and an analytics page in the admin area (`analytics.view`) with the link to the statistics. Both are off until the owner sets `UMAMI_WEBSITE_ID`; the script's address (`UMAMI_SCRIPT_URL`) is only for a self-hosted Umami.
- the website publishes a sitemap and a robots.txt for search engines once the owner turns it on (`SEARCH_INDEXING`), so that Google can find its public pages in Ukrainian and English; the cabinet, the admin area and the pages of the accounts stay out of search.
- admins choose which public content of the website is visible. The page of the social project is the first entry: it is hidden until an admin with `content.visibility` makes it visible (after a confirmation, and it can be hidden again at once), and while it is hidden a visitor gets the not-found page and nothing names it, not the landing page's card, the sitemap or its pictures and videos. An admin with `content.preview` sees hidden content under a notice, kept from the search engines. Every change is in the audit log.
- the page of the social project "Люди Дії" ("People of Action"), in both languages, for admins to look at and then to make visible on the page of the website's content: what the project is and who runs it, its cover and ten-second video, the two-minute video (nothing of YouTube loads until the visitor presses play, and then it comes from the host without cookies), how the service helps it with its services and not with money, that the service is independent, and the organisation's website and social media. The card on the landing page now says so. The privacy policy has a new version of 2026-12-23: it says that pressing play on a video loads it from YouTube, and every user is asked to accept it again. The not-found page of a hidden page no longer differs from an unknown address's, and the list of the website's pages in what the server answers to an unknown address no longer names it.
- the landing page shows testimonials in a horizontal slider (a card each: name, photo if there is one, and the words, in the page's language), stepped by touch or by two buttons. The section is not on the page while the content file is empty; an entry is added by a pull request to `apps/web/src/content/testimonials.json`.
- the documentation at `/docs`, in Ukrainian and English: how to set up a first bot, its search criteria, the template of its posts and its channels, four pages in the order to read them with a navigation between them. A page is a content file in `apps/web/src/content/docs`, edited by a pull request. No migration, no setting.
- the terms of use and the privacy policy, in Ukrainian and English at `/terms` and `/privacy`, with the operator's name and contact email that the deployment sets (`LEGAL_OPERATOR_NAME`, `LEGAL_CONTACT_EMAIL`) and, when it sets one, a postal address (`LEGAL_OPERATOR_ADDRESS`), and a link to both in the footer of every page. They are drafts for the owner's reading, not checked by a lawyer. The sign-up keeps which version of each a person accepted; a person who signs up with Google, and everyone when a new version takes effect, is asked to accept before the cabinet. While the owner is not named the pages say that the service is not open yet, and no new person can sign up. A migration adds `legal_acceptances`.
- a plans page on the website that lists the plans with the limits the service gives each, and a checkout page that says payments come later and takes no payment. The landing page links to the plans.
- a "Support us" link to the donation service in the header, the footer and the landing page of the website. It shows only once the owner sets its address (`SUPPORT_URL`); until then it is nowhere.
- the examples of the landing page show a sample post each (news, prices, tickets) in Ukrainian and English, as Telegram shows it, with its date and its sources linked; the six samples are written by hand, not made by a run of the service. "Make one like this" leads to the sign-up (or the waiting list) and keeps the example: the first setup starts with its sentence written, also when the person is let in days later in the same browser. The operator command `landing-sample <run id>` makes a sample from a run's post.
- a bot's user chooses what happens to a post that waits for review, beside the switch of the review: how long it waits (from 1 hour to 7 days, 24 hours as before), no expiry at all (the post waits until it is published or discarded, and its user is reminded once after the bot's waiting time, by the website, email and the private chat of Telegram), whether the post is dropped (as before) or published by itself at the end of its wait to the channels that are live then, and whether the items of a dropped post are freed so that a later run may take them again. Choices that do not fit together are refused with the reason. A post keeps the rules it was written under, and its page and the admin's view of a bot say them.
- a user's data export carries the versions of the terms of use and the privacy policy they accepted, with the time, and an admin with `users.view` sees the same list on the user's page of the admin area.

### Changed

- the post of a preview and of a test run is kept 7 days: the hourly pass of the retention then empties its text and picture and the news the run took, and the run's page shows the post as deleted. The run and its counts stay. A migration adds `written_posts.deleted_at`.
- every time on the website is now written in the time zone of your account and names it after the time of day (`Dec 20, 2026, 12:30 AM GMT+2`): the notifications and the sessions, and, for an admin, the audit log, the email log and the dates of the users, the bots and the waiting list, which were in UTC or in the browser's zone. The message of the Telegram bot about a post that waits for review names the zone too. An admin's refused "Run now" that leaves a skipped run now has that run's id in its line of the audit log.
- the post that a channel's test leaves in the store is emptied after 7 days, as a preview's is: the hourly pass of the retention empties its text and picture, and the run's page shows it as taken down. The message in the test channel is still taken down by the bot's retention period. No migration.
- the legal pages name the operator by two settings of the deployment, `LEGAL_OPERATOR_NAME` and `LEGAL_CONTACT_EMAIL`, both needed to open the sign-up; a postal address (`LEGAL_OPERATOR_ADDRESS`) is optional and shown only when it is set.

### Removed

- the column `deliveries.retention_days`, which nothing has read or written since `0.2.3`; a migration of the release drops it, and the data of a user does not change.

### Fixed

- the pages of the site, the cabinet and the admin area now fit a phone 375 pixels wide, in both languages. A bot with a long name without spaces no longer widens the bots page, the bot's page and the admin's page of the bot beyond the screen, the page of a run with a post opens by its address instead of failing with an error, and the checkboxes, the links that stand on a line of their own and the close button of the menu are large enough to press with a thumb.
- white text on the blue buttons, and red messages, are easier to read: the primary colour is a little darker (#0369a1 in place of #0284c7, with #075985 on hover), the red of the messages is darker in the light theme and lighter in the dark one, and links, marks and charts in the primary colour use a shade that reads on each theme.
- the admins are no longer paged by one Telegram request that nobody answered: a check of the service's bot or keys that fails as unavailable is told when the next look fails too (a refused one is told at once), and the bot's own check and long poll are asked again once, at once, when a connection that Telegram closed fails them. The bell of the admins now says, in both languages, when an alarm has ended (a check passes again, a runner group has a runner again, the failed jobs are few again, a free tier or the user cap has room again), where it kept only the red notice.
- a person or a script can no longer ask the sign-up again and again. One network address may ask 20 sign-ups an hour and one email 5, and past that the sign-up says "Too many attempts. Try again a little later." until the next hour; the acceptances of the terms that no one took are now deleted every hour as well. A migration adds `request_counts`; the API's optional `SIGN_UP_LIMIT_PER_ADDRESS_AN_HOUR` and `SIGN_UP_LIMIT_PER_EMAIL_AN_HOUR` change the numbers.
- the guide "Prepare it for real work" no longer shows the step "Post" as done for a bot copied from 0.1.1 only because it brought the old published runs. The step is done once the service itself has sent a post of the bot to a channel, or a test post to a test channel.
- the address that limits the sign-up and the test runs is now read from the proxy's header only when the request comes through a proxy of the service, and a second proxy in front (such as a CDN) no longer puts every user under one address.
- the measuring by Umami turns on with the site's id alone (`UMAMI_WEBSITE_ID`), with the script of Umami's cloud; `UMAMI_SCRIPT_URL` is only an override for a self-hosted Umami, and the deployment no longer stops when the owner prepares the id alone.
- the website's sitemap now lists the documentation and each of its pages in Ukrainian and English, so that search engines find them.
- green messages (a saved setting, "done" in the guide, "This device" in the sessions) are easier to read: the text is a darker green in the light theme (#15803d in place of #10b981) and a lighter one in the dark theme (#34d399), while green fills and marks keep their colour.
- the limit of test runs of a network address counts an IPv6 address by its /64 network, as the sign-up does, so that changing the end of an address no longer starts the count again.

## [0.2.4] - 2026-12-22

Migration note: [docs/migrations/0.2.4.md](docs/migrations/0.2.4.md)

### Added

- the admin dashboard shows the use of the database's storage, the queue's memory and the server's memory and disk as charts over an hour, a day, 7 days or 30 days, which take new samples every 10 seconds while the page is open.
- an admin can set any limit of a user to unlimited, the limits of data requests included; the user's cabinet then says "no limit" instead of a number.
- the admins can keep presets of limits and apply one to a user, after the page says what it will change; the user is told, and a later change of a preset changes no user.
- a bot can ask for a review before publishing (a switch among the settings of its schedule, off by default): each post then waits for 24 hours, shown as each channel will show it, and its user changes its text, publishes it once or discards it; a post that nobody touches is never published; the run says who reviewed it, and whether the text was changed.
- a user whose bot asks for a review before publishing is told that a post waits, in the website, by email and in their private chat with the service's Telegram bot, with until when it waits and the way to it; no message holds the post's text, and the Telegram message can be switched off with the other notifications.
- an "i" button beside the fixed items of a bot, in its setup, in the editor of the fixed items and in the admin area's view of a bot, explains what a fixed item is, the two ways it is filled, its days, that it is left out when it fails while the post still goes out, and what it costs.

### Changed

- the admin dashboard's list of failed jobs shows the newest five with how many there are, and a button opens the rest and folds them again.
- the admin dashboard shows the state of each service as a coloured circle (green, it works; red, it does not answer), with the word as its name and hint.
- a run's page shows the total of all topics in the breakdown, with the counts of each topic behind a button, and folds the items that passed under a heading that counts them; in the cabinet and in the admin area.
- a link inside a list or a table of the cabinet and the admin area (a bot's name, a run's date) is underlined, so that it is seen it can be pressed.
- a bot's channels and sources pages show a button that opens the form of a new channel or of a source of one's own in a window, with the steps of the channel guide in it. The window closes when the item is added, keeps what was typed when a save fails, asks before it throws away what was typed, and gives the focus back to the button.
- in the editor of a bot's fixed items, each value and each request is a line that says what it holds ("Value 1: rate (number)", "Request 1: GET https://bank.gov.ua/NBUStatService/v1/st…", never a header or a key) and opens its own form in place, one at a time. Edit and remove are buttons with their names, a removal asks first, and a save that finds an error opens the line that has it and marks the others.
- the pages of a bot's setup have plain names, in both languages: Search criteria, Post design, Search schedule, Publishing channels, Fixed items and Sources.
- the notification settings have a Telegram column, for the one event that Telegram carries (the reminder to finish the setup), so the website's switch no longer rules it; what a person switched off on the website about the reminder is kept off in Telegram.

### Fixed

- a bot set up from a sentence in Russian no longer comes back ready in Ukrainian; the page asks in which language the posts are to be, as it does for any language that no bot writes in.

## [0.2.3] - 2026-12-22

Migration note: [docs/migrations/0.2.3.md](docs/migrations/0.2.3.md)

### Added

- On a bot's page of channels, Telegram can make your own Telegram bot and add it to your channel (an existing one, or one made on the way), with no token copied and no address typed. You can still use a token from @BotFather.
- if you joined the service's Telegram bot and stopped half way, the bot writes to you once for each stop, a day after your last step: once if you stopped in the first setup before you saw a post, and once if you stopped after it with the bot not yet prepared for real work. The message says what is left and links to that very step, and never comes between 22:00 and 08:00 where you are. To stop it, send /stop in the chat (which leaves the chat) or switch off "A reminder in Telegram to finish your setup" in the settings of notifications.
- a bot can publish for good to your private chat with the service's Telegram bot, a digest on its schedule with your own key and with no channel and no Telegram bot of your own. Switch it on in the bot's channels once the chat is joined, or after a test post; each post starts with the name of its bot, so several bots can write to one chat. Telegram lets a bot delete a message of a private chat for 48 hours only, so the retention period does not apply to a digest and a post can be taken down for 48 hours. If you stop the bot in Telegram, a bot with no other destination is paused until you join again; while Telegram does not take the service's bot the digests wait and you are told.
- each channel of a bot, the digest to your private chat too, is live, a test or off. A live channel gets the posts of the scheduled runs and of "Run now" as before. A test channel gets a post only when you press "Post a test here": that post takes no news, so the next run still publishes it in the live channels, and it counts among your runs of the day as a preview does. An off channel gets nothing, and keeps its token, its template and its posts. A bot with no live channel starts no scheduled run and shows no next run, so no key is spent for nobody; its page says so, and a run's page names the channels it went without.
- The test mode is guarded: beside the limits of a user and of the service, one network address has a limit of its own, part of the day's runs is kept for those who have seen no test post, and topics that are not served (sexual content, sale of drugs or weapons, hatred, violence, following a person, fraud) are refused before a test run searches, with the reason and a way to report a mistake. An admin can close the test mode for one user and sees the refusals counted by kind.
- The service can hold keys of its own of the model and the search, which the test runs alone will spend, each with a cap of its period; the server's operator adds them with the command `service-key`.
- In the settings a user can join their private Telegram chat with the service's own Telegram bot by one press of Start, and leave it there or with /stop.
- A new user can test a bot with no key, channel or Telegram bot of their own: a test run searches, selects and writes on the service's keys, shows the post on the page and sends it to their private chat with the service's Telegram bot. It has limits of its own and is not one of the plan's runs.
- a guide from the test mode to real work. It asks first where the posts go, to you in Telegram or to your channel, then lists the steps of that way: your key of Gemini, your Telegram bot, the channel, the look of the post, the schedule. Each step is done when the service has checked it, and has a picture, a link to the page of the other service and the reasons why it usually fails; the key step helps a person who cannot get a key. You can leave and come back on any device, the bot's page says which steps are left, and the guide ends with the bot switched on and the time of its first run.
- The admin area's dashboard shows the service's own keys and Telegram bot: whether each answers, what of its cap is used and left with a 30-day chart, the test runs and the way of new users, and lets an admin with the permission take a key out of use and change the test mode's limits; the alarm chat is told of a failed check and of a key near or at its cap.
- Where the news rarely answer what a user wants to follow, the free test also searches the web, on the service's key; after a test post from the news the same bot can be tried with that wider search, and the items it alone found are marked.
- A bot can be set up from one sentence of what the user wants to follow: its name, topics, searches, what to leave out, language and period are proposed, shown to be changed, and made by one press, in the first setup also run as a free test. A user with a Gemini key of their own spends it; anyone else spends the service's, within a daily limit.
- A run's page names the sources of the search that failed, the fixed items left out and why a footer line shows its spare text.

### Changed

- The first setup now asks only for a bot (one sentence or an example) and shows its test post right away, with no key or channel; under the post you can send it to your Telegram in one press, change the few settings that matter most and try again, or go on to prepare it for real work.
- a bot's post may list up to 300 items instead of 100. The move and the copy of a bot of `0.1.x` no longer refuse an item limit above
  that: the bot gets 300, and the dry run and the run say so.
- the audit log of the admin area also keeps an admin's "Run now" that was refused but stayed among the bot's runs as skipped, with the
  reason. The server's log has a line for every request: the method, the route, the status and the user's id.

### Fixed

- A post that reached no channel is written again when it is sent again: its fixed items are filled for that moment, the text and the
  language check are done anew, and the bot's current settings apply, instead of sending the messages of the run.
- The article that a fixed item was filled from by a search is no longer listed again as news in the same post.
- The deletion of posts after a period now follows the bot's period in force: turned on or shortened, it reaches the posts already
  sent too, and a period longer than the plan now allows is cut to what it allows.
- A long post is sent to Telegram no faster than Telegram allows (about a message a second, and twenty a minute to a group or a
  channel), and a message that Telegram asks to send later is sent again after the wait it names, so that the last messages of a long post are
  no longer refused.
- "Run now" or a preview pressed while a preview of the bot is still being written is now refused by name ("A preview of this bot
  is still being written"), in the cabinet and in the admin area (API code `preview_in_progress`), and the buttons of a bot answer the last
  press alone.
- The admin area shows the times of runs, posts and failed jobs in the admin's own time zone, where it showed UTC.
- The lists of a bot's runs, in the cabinet and in the admin area, say beside how each run ended what asked for it (the schedule, "Run
  now", a preview, a test run, or an admin's "Run now"), a skipped run too, so that one press is told from another.
- A free test run of a bot that lists Tavily among its sources now counts as one of the few test runs that search the web; once they are used up, it searches without Tavily and says so.
- one failed connection to the store during a deployment no longer takes the whole release back. A failed job, a failed run and the
  operator's commands now name the cause of an error whose message was empty, such as `ECONNREFUSED`, and never the store's address. A run's reason
  no longer starts with `Error:`.

## [0.2.2] - 2026-12-21

Migration note: [docs/migrations/0.2.2.md](docs/migrations/0.2.2.md)

### Added

- notifications in the service. A user is told of their bots' posts published, not delivered or left out by the language check, of failed
  runs and a paused bot, of changes of their password, email, multi-factor sign-in and Google link, of a sign-out everywhere, a scheduled
  deletion, a block and changed limits; admins are told of new and waiting accounts, roles given or taken and runs failing in a row. The API
  lists a person's own, with how many are unread, and marks them read.
- notifications are delivered live: the API keeps a Socket.IO connection at `/api/socket.io`, admitted by the session's cookie from the
  site's own pages, sends each new notification to its user's open pages, and tells a page that reconnects what it missed.
- a bell in the cabinet and the admin area shows how many notifications are unread, lists them in Ukrainian or English, marks them all
  read, and shows a toast for a new one without a reload.
- Settings has a page where a person chooses which notifications to be told, by group and by event, in the website and by email apart; the security events, an account blocked, the terms changed and a planned maintenance stay on.
- the notifications come by email too, in Ukrainian or English, to the people who have not switched them off; an email has a link that stops the emails of its group, and the admins have a log of the emails sent, with their bounces and complaints. A person let in from the waiting list is told by email. Until the service has its email sender, the emails are only logged and the settings page says so.
- an admin who may send notices writes a notice in Ukrainian and in English, sees how it reads and how many people it reaches, and sends it to every active user: it shows in each person's bell in their language and goes by email, as each person chose in their settings (a person may switch it off, by its event or by the service group). Each notice is in the audit log.
- the service tells the admins' alarm chat in Telegram of what cannot wait: a runner group with no runner, a bot's scheduled runs failing
  in a row, failed jobs piling up, a free tier near its limit, a role given or taken and a person on the waiting list. The API needs
  `ALARM_TELEGRAM_TOKEN` and `ALARM_TELEGRAM_CHAT`; without them nothing is sent.
- a bot can publish to one topic of a forum group of Telegram: write the channel’s address with the topic after a slash, such as
  `-1001234567890/42`. In a group the Telegram bot needs only the right to delete messages, and the copy of a bot of 0.1.x takes such an address too.
- you are told when a post reached a channel only in part, with how many messages it got, why, and a link to send the rest; the
  notification of a failed run says why it failed.

### Fixed

- **Run now** and the preview work on a paused bot, which stays paused: a pause stops its schedule alone. No run starts for the bot of a
  blocked user or of an account being deleted, each with a reason of its own.
- the deployment gives the API the alarm chat's token and chat id, so that the service's own alarms reach the admins' chat in production.
- the service now sends the notifications it promised: a bot's way into its channel lost, a failing API key, a source that stopped
  working, the runs of the last 24 hours used up, a sign-in from a new device, a password reset from the sign-in page, Google linked, a
  data export made, and for the admins the cap of users reached. Notifications older than 90 days are deleted, and the data export holds
  them (its format is now version 3).
- a post that Telegram refuses to delete no longer stops the deletion of the other posts past their retention period; the next pass
  tries it again.
- a run that broke off (the database or Redis was down at the wrong moment, or a runner stopped) no longer keeps its bot from running:
  within about two hours it goes on, or ends and tells its user.
- a model that is overloaded while it writes a post's emoji, summary and highlights no longer fails the run: the post is published
  without them.
- the admins' dashboard showed the server's memory as nearly full when it was not, because it compared the server's total with the room
  left under the API container's own limit; and it left out the queues of the library and of the erasure of accounts, with their failed jobs.

## [0.2.1] - 2026-12-19

Migration note: [docs/migrations/0.2.1.md](docs/migrations/0.2.1.md)

### Added

- the posts of all bots on their own page of the admin area for those with `posts.view`: the statistics per period and channel, the recent posts with a search, and the take-down and resend of a post for those with `posts.takedown` and `posts.resend`.
- a dashboard of the admin area for those with `dashboard.view`: the health of the services, today's runs and failures, the queues with their failed jobs, which `queues.manage` may retry or drop, and the use of the database, the queue's memory and the server.
- an audit log of the admins' actions, on its own page of the admin area for those with `audit.view`: who did what, to which object, and when, filtered by action, admin and object.

### Fixed

- a title that the language check translates or corrects keeps its highlighted numbers and underlined dates, in the new text.
- on a server with a full disk, the alarm of a service that is down comes once and again every six hours, not every minute.
- the images carry a patched `effect` under Prisma, so `npm audit` reports no high advisory of the service's packages.

## [0.2.0] - 2026-12-19

Migration note: [docs/migrations/0.2.0.md](docs/migrations/0.2.0.md)

The first final version of the service for many users. It runs on its own server, beside the first version, whose process stays supported.

### Added

- the service for many users: a website in Ukrainian and English under the Quaerentor Flow brand, an API, runners, a PostgreSQL store and a queue. One command starts it on your own machine in containers, under Docker or Podman.
- accounts: sign-up and sign-in with an email and a password, kept by Amazon Cognito, with confirmation of the email and reset of the password; a sign-in with Google beside it, when the user pool has a Google client.
- the security of an account: the list of its sessions, ended one by one or all at once; an authenticator app as a second factor; a password added to an account made with Google, and Google unlinked or linked again.
- a user's data and the end of an account: an export of the data as a JSON file, without any key or token, and a deletion that erases everything 30 days later unless the user takes it back.
- the cabinet's settings: name, picture, email, password, language and time zone.
- a user's own keys of Google Gemini and Tavily, checked with their provider, shown masked and with their state.
- bots: a user makes, renames, copies, pauses, resumes, runs and deletes them. A bot runs on its own schedule in its own time zone, or at once; one run at a time, and a bot whose scheduled runs failed three times in a row is paused.
- the editors of a bot: its topics, queries and words to leave out; the look of its post in each channel, with a live preview, and a caution when a text looks to be in another language than the bot's; its schedule, how long its posts are kept, and the other limits of a run.
- a bot's channels: each with the token of its Telegram bot, whose rights in the channel are checked, with a step-by-step guide.
- a bot's sources: from a library shared by all users, or added by the user, private or shared; a feed that stops answering is marked dead.
- a bot's fixed items: filled by a request to an outside API, under guards against reaching private addresses, or by a search, and tested before saving.
- the runs: they search, select and write as the first version does, in the bot's language and by its description, and publish to its channels, never twice.
- a bot's runs and posts: what each run found and why it chose it; a post can be previewed without publishing, sent again or taken down.
- a guided first visit of the cabinet and a tour of its parts.
- the limits of a user's plan: bots, topics, fixed items, runs in 24 hours and retention.
- an admin area, opened only by a sign-in with the password and the code of an authenticator app: roles made from a catalog of permissions; users with their limits, block and unblock; every bot and run, with clearing a run and what it published; and the sign-up with its switches, its cap and its waiting list.
- commands on the server that name the first super-admin, let a person in and raise their limits.
- hosting the service: its server, its storage and its sign-in user pool as code (Terraform or OpenTofu), with a paid machine to stand in while Oracle has no free one; HTTPS with certificates renewed by themselves; more runners on other hosts, by groups.
- the deployment of the service: a merge into `main` deploys it to its server, keeping the release before for a rollback.
- backups and alarms of the server: a daily encrypted backup kept for 30 days, and an alarm chat told when a service or the website is down, a backup is late or failed, the disk fills up, a certificate or the domain runs out, a restart waits, or a deployment ends or fails. It is set up once on the server.
- a check of the website from outside, which tells the alarm chat when the site stops answering, so that a server that is off is not silent.
- a script that moves the data of the first version into a bot of the service: a dry run unless told to apply.

### Changed

- the repository is now `AndLD/quaerentor-flow`. A deployment of the first version pulls its image under the same name as before, `ghcr.io/<owner>/news-bot`.
- the repository's commands need Node.js 24.7 or later, and `npm run build`, `test` and `e2e` run the service only: the first version's process is built and tested with `-w packages/bot`. The process itself still runs on Node.js 22.
- the README says what the product is for; the setup of the first version and of the service moved to guides of their own.

### Fixed

- the first version's process stops cleanly on a signal that comes right after it logs `started`.

### Security

- the first version's process uses the MongoDB driver 7.10.1 instead of 6.22.0, which `npm audit` reports as critical (a false DNS answer could send the database's traffic elsewhere with a `mongodb+srv://` address). It now needs MongoDB 4.4 or later. A `MONGODB_URI` that holds `useNewUrlParser` or `useUnifiedTopology` still starts it.

## [0.1.1] - 2026-12-12

Migration note: [docs/migrations/0.1.1.md](docs/migrations/0.1.1.md)

### Added

- the footer's prompt in `post-template.json` may name the moment of the post in Kyiv time, `{weekday}`, `{date}`, `{time}` and `{partOfDay}` (morning, day, evening or night), filled before the model is asked; any other placeholder in a prompt stops the start. The shipped prompt uses them, so its words fit the part of the day and the weekday; an owner-edited copy that `update.sh` keeps needs the new prompt taken by hand.

### Changed

- the line under the post's header reads `<weekday> · з <since> до <until>, новини, що стосуються кожного` (it read `<weekday> · новини з <since> до <until>`): the shipped `post-template.json` changed its `subheader.text`; an owner-edited copy that `update.sh` keeps needs the same text set by hand.

### Fixed

- the search of the feeds (weekly, `/feeds find`, and for an outlet a run adds) leaves out an outlet whose feed is in the sources file, so its site is no longer asked for a feed that is never read, and `/feeds find` counts only the outlets `/feeds` shows without a feed.
- a Telegram send that fails at the network level is tried again (3 tries, 1 and 3 seconds apart) and the log keeps the error's code; a post that a channel got only part of is recorded as partly delivered, news-bot sends the rest itself about 2 and 5 minutes later, from the first unsent message, and then tells the admin chat which channel got how many of how many messages and why. `/resend <post id>` now also sends the rest of such a post.
- a search run whose selection or grouping by event no model could answer (Gemini's 503 on both models) keeps its candidates and asks that stage again 10 and 25 minutes later, inside its slot, and fails, telling the admin chat, only when those tries are spent. Every request to Gemini is logged with the status of each try, the model version that answered and its tokens (prompt, answer, thinking, total).

## [0.1.0] - 2026-12-09

Migration note: [docs/migrations/0.1.0.md](docs/migrations/0.1.0.md)

### Added

- the `packages/bot` workspace with strict TypeScript, ESLint and Prettier (typed boundaries, no console), Jest with a coverage gate, the four layers held by dependency-cruiser, and the CI jobs that run them.
- the bot reads its settings from environment variables, checked at start (an error names the variable, never its value), logs through pino with secrets redacted, and stops cleanly on a stop signal; `.env.example` lists every value.
- integration tests against MongoDB in a container, one database per test worker, and an end-to-end harness with stub servers of Telegram, Tavily and Gemini, a controllable clock and the `e2e` command in CI.
- the domain model (news item, post, search run, channel, topic) with typed constants for every state, and the time window of a search run, computed from the last successful run and limited by the look-back limit.
- the owner-edited files, read and validated at start: the search criteria (scope, topics, excluding words), the topic list with the names a post shows, and the post template; an invalid file stops the start and names the file and the field.
- MongoDB stores of search runs, news items (unique normalized link, topic, state) and posts (short post id, listed and skipped items, state, message ids per channel), with the indexes the search needs.
- the bot can search the web for news through Tavily, inside a time window, retrying a rate limit with backoff and reporting a failed search as an error of the run.
- the bot can ask the Gemini language model for answers of a fixed shape, retrying a rate limit with backoff and a malformed answer once; the model defaults to `gemini-flash-lite-latest` when `GEMINI_MODEL` is not set.
- the bot selects the news with one request to the language model: it keeps the items about Ukraine that match a topic of the criteria and are not about an excluding topic (judged by meaning, not by the words), and gives each one topic and an importance from 1 to 5.
- the bot takes each story once: candidates that share a normalized link, or whose link is already stored, are dropped before the language model sees them, and the model groups the rest by event, against the items stored over the last 72 hours too, so an event becomes one news item (the most important report, else the earliest).
- a search run: it takes the window after the last successful run (at most the look-back limit), searches the news for every topic of the criteria (at most 12 searches), selects and deduplicates it, stores the news items and records the run with its counts; a failed run is recorded and leaves the last window in place, so the next run covers the missed span.
- the search runs can start on the schedule: at 07:00 and 16:00 Kyiv time by default (the configured times of day, read in the time zone Europe/Kyiv, so a change of daylight saving time moves nothing), one at a time; a tick while a run is still working is skipped and logged.
- the bot now runs on its own: it connects MongoDB, and at the scheduled times (07:00 and 16:00 Kyiv time by default) searches the news through Tavily, selects and deduplicates it through Gemini and stores the news items; on a stop signal it lets a running search finish before it closes the store.
- a post lists the news items of a search run grouped by topic in the order of the topic list, at most the news limit of them (the most important first), and leaves the other items out as skipped.
- a post is written by the owner's template in Telegram's HTML: the header with the date in Kyiv time, each topic and its news items (the local topic in its two parts), the template's bold, italics and links, the text escaped, and the template's photo or video.
- a post's Ukrainian is checked before it is published: the letters Ukrainian does not use and the language model's check of language and spelling; a post with a problem is corrected once and checked again, and a post that fails again is stored as rejected with the reason.
- the language rules of the post check (the letters Ukrainian does not use, and notes for the model) are an owner-edited file, validated at start like the template.
- a digest longer than Telegram's message limit is split between news items, and no news item is cut in two.
- a post is published to every Telegram channel, the media first and then the text, keeping the id of every message sent; a channel that fails does not stop the others.
- after each search run that takes news, the bot composes the digest within the news limit, checks its Ukrainian, and publishes it to every Telegram channel (the media first, long digests split between news items), storing the post with the ids of its messages; a post that fails the language check is stored as rejected and not published.
- published posts older than the retention period (3 days by default, `RETENTION_DAYS`) are deleted from every channel every hour and marked deleted in the store; `RETENTION_ENABLED=false` turns it off.
- the admin bot answers /start and /help in Ukrainian to the members of the admin chat, polling for updates, and ignores everyone else.
- the admin bot shows the statistics in Ukrainian: /stats (news and posts for today, 7 and 30 days), /runs (the last search runs), /channels (the posts of each channel, with the misses) and /posts (the recent posts with their post ids).
- an administrator takes a post down with `/delete <post id>` in the admin bot: it is deleted from every channel and marked deleted in the store; an unknown id, a post already deleted and a failed deletion are answered in Ukrainian.
- a Dockerfile that builds the process into a small image running as a non-root user; it reads its configuration from the environment and the owner-edited files from `packages/bot/config`, and CI builds it and starts it against the stubs.
- the language model writes what no template can, in one more request per post and from the listed titles alone: each item's emoji (the template's when it gives none or an invalid one), a short summary at the top of the post in a quote behind the template's new `summary` label, and the highlights of numbers (as code) and dates (underlined) in the titles and the summary, which the renderer marks after escaping. The summary goes through the language check like the titles; a post whose writing fails is published without it, with a warning in the log.
- the admin bot sends again a post that reached no channel with `/resend <post id>`: the post is built again from its stored news items, its fixed items filled again, written and checked by the model again, and published to every channel and stored as published (or as rejected). `/posts` shows such a post as not delivered, and the answer of a `/run` whose post reached no channel names the command.
- under the date a post shows where the span of its news starts (the start of the run's time window), and each news item shows the time it was published, both in Kyiv time. A custom template takes them with `{fromTime}`, `{fromDate}` and `{time}`.
- the spoiler at the end of a post shows kind words that the language model writes anew for every post, by the `prompt` of the footer's line in `post-template.json`, and does not repeat the last 30. When there is no usable text, the line shows its `fallback`. A template without such a line works as before.
- `/breakdown help` explains each count; `/breakdown` names the counts more plainly, lists them in the order a run drops the news, shows how many each excluding group dropped, and splits a long answer into several messages.
- the admin chat is told when a scheduled run fails (the time, the reason, how many runs in a row failed), when its post is rejected or reaches no channel (with `/resend <post id>`), and when the runs work again. Of runs failing one after another, the first, the third and then every sixth are told.
- the admin bot clears a run with everything it left. `/clear <run id>` shows the run, its post, its candidates and news items and the outlets it added; `/clear <run id> confirm`, within 10 minutes and by the same administrator, deletes the post from the channels and then all of it from the store in one transaction, and says whether anything is left. After the newest run it is as if it had never happened; of an older one only its own data goes. An outlet now holds the id of the run that added it.
- a guide to deploy the process on the Oracle Cloud Always Free VM (`docs/operations/deployment.md`), with a Compose file that restarts the container after a crash or a reboot and rotates its logs, and a script that deploys a version.
- an administrator pauses and resumes the scheduled search runs with `/pause` and `/resume` in the admin bot (the pause is kept in the store, so a restart keeps it; the retention deletion goes on), and starts a run with its post now with `/run`, also while paused: the admin bot answers when it starts and when it ends, with the post id or why nothing was published. A manual run is marked so in the store and in `/runs`; one run works at a time.
- the owner stops, starts or checks the hosted process from GitHub (the workflow Hosted process), with a hold that keeps it stopped across a deployment and a reboot, so news-bot can be tested locally against the same Telegram bots.
- every merge into `main` deploys itself to the VM (the workflow Deploy): the image is built once and pulled from the GitHub container registry, the environment file is written from the GitHub environment `production`, a held process is updated but not started, and a version that does not start is replaced by the previous one. The GitHub key of the VM now runs only the hold and the deployment (a forced command).
- the admin bot shows the times of the search schedule with `/schedule` (Kyiv time, where they come from, and whether the schedule is paused), sets them with `/schedule 07:00,16:00` and brings `SEARCH_SCHEDULE` back with `/schedule reset`. A change takes effect at once, without a restart, and the set times are kept in the store, over a restart too, taking precedence over `SEARCH_SCHEDULE`.
- the search asks every enabled source of `config/sources.json` (`SOURCES_FILE`; Tavily first, with its budget of 12 searches a run), merges the same link into one item with the sources that found it (`foundBy`, on the candidates and the news items), and drops the domains of its `blocked` list. `/sources`, `/source on|off <id>` and `/source reset <id>` in the admin bot switch a source without a restart. A source that fails is named in the answer to `/run` and in `/breakdown`, which shows what each source found; the run fails only when every enabled source fails.
- Google News' RSS feed of the Ukrainian edition as a source of the search (`google-news-rss` in `config/sources.json`, shipped switched off: `/source on google-news`). Each query is one request for the run's days, two seconds apart; its items are titled without the outlet's name and published with Google's link under the outlet's domain. A failure of the feed is the source's, never the run's.
- the outlets' own RSS and Atom feeds as a source of the search (`rss` in `config/sources.json`, a list of `feeds`, each an outlet's `domain` and its feed's `url`; shipped switched off with two Ukrainian outlets: `/source on rss`). Each run reads every feed once and keeps, for each query, the items of its window whose title or summary has a word of the query's topic or of the query itself; an item links the article itself and is found by `rss:<domain>`, which `/breakdown` shows. A feed that fails is left out of the run; the source fails only when every feed does.
- the outlets of the news the runs keep. After each run, an outlet whose news the model kept in at least 3 runs (`outlets.minKeptRuns` in `config/sources.json`) is added as an active outlet, up to 30 (`outlets.maxAdded`), never a blocked domain, and its feed is looked for once on its homepage (else `/rss`, `/feed`) to join the `rss` source. Tavily now prefers the owner's domains and the active outlets (`include_domains_mode: prefer`) and still searches the rest. The admin chat is told of the outlets added; `/outlets` lists them and `/outlet off <domain>` / `/outlet on <domain>` switch one; one switched off is never added again.
- fixed items of a topic, set by hand in the topics file (`fixedItems`) and filled by one generic runner from a third-party API that the item describes (HTTPS requests with the post's date as `{date:<format>}`, each field's JSON path, type, checks, format and highlight), with no code for a new one. The economy topic starts with the day's official NBU rates of the dollar and the euro, linked to the NBU's page of that date. An item whose API or check fails is left out and the post still goes out; `/run` and `/breakdown` name it, and the selection drops the news that tells what a filled item shows.
- a fixed item of a topic can be filled from a search too (`"kind": "search"` in the topics file): its own query, the sources it searches and how far back, and its fields, each with a description, a type, checks, a format and a highlight. One request to the model a run reads the fields from the best result, given the results' titles, outlets and texts but never their links; the item links to the chosen article, labelled with its outlet, and that article is not taken again as news. Each such item adds one search to the run's budget of each source it searches and one request to Gemini; an item with no answer or a failed check is left out and the post still goes out.
- `/feeds` lists every feed the source `rss` reads and the outlets without one; `/feeds find`, `/feeds add` and `/feeds remove` search and change them. Feeds are searched again weekly, and seven more Ukrainian feeds are shipped.
- the manual tests load the git-ignored `.env.manual` (only the Gemini and Tavily keys) with `--env-file-if-exists`, and `.worktreeinclude` copies it into the worktrees.
- each search run records every candidate it found and what became of it (the same link, excluded, out of scope, the same event, taken) in a collection of its own, and `/breakdown [run id]` in the admin bot shows a run's counts by topic; `/runs` shows the run ids. `RECORD_CANDIDATES` (on by default) switches the record, and `CANDIDATES_CLEANUP_ENABLED` with `CANDIDATES_CLEANUP_DAYS` (off by default, 30 days) deletes the old records.
- an optional second Gemini model, `GEMINI_FALLBACK_MODEL` (`gemini-3.6-flash` recommended), answers a request when the first one stays overloaded or limits the rate, so the run is not lost; the log says which model answered. The workflow Deploy needs the variable in the environment `production` before the first deployment of this version.

### Changed

- the Telegram post follows the owner's draft: a bold header with the date in capitals and an italic line with the weekday, each topic's icon and name in bold (with its note) and its news items in one collapsed quote, an empty line between two items, each part's name underlined, the source as the link of an item, and a footer with a spoiler line and hashtags. The template gains `subheader`, `topicNote`, the item's `emoji`, `upperCase`, the styles `underline` and `spoiler`, the placeholders `{weekday}`, `{icon}`, `{note}` and `{emoji}`, and a `footer` that is a list of lines; a topic gains `icon` and `note`, and the topics take the short names of the draft. A long post is split after a whole topic, or its quote is closed and opened again.
- each environment keeps its values in its own git-ignored file: `.env.development` for the process on the owner's machine, started with `npm run start:development` (a missing file stops the start with an error that names it), and `.env.production` for the process on the VM, which the deployment guide copies there and into the GitHub environment `production`. The two replace `.env`; delete it once both work.
- a fixed item may name the days of the week it is filled on (`weekdays` in `topics.json`); the NBU's rates are shown from Monday to Friday only.
- the language check corrects a post's titles instead of rejecting the whole post for a few of them, and removes what sites add to titles; only a title still not in Ukrainian is left out, and a post is rejected only when no news item is left.
- a post has no empty line between two topics, between two news items or before a part of a topic; the header, the summary and the footer stay set apart by one.
- IT news belongs to the topic "💰 Економіка, фінанси, ІТ та світ"; the topic "🎭 Культура, спорт" no longer takes it.
- a new excluding group, «Довідкове та рекламне», drops match schedules and tables, broadcasts, rankings and reviews of goods, advertising and advice with no new fact.
- deletion after the retention period is off by default (`RETENTION_ENABLED` defaults to `false`); set `RETENTION_ENABLED=true` to delete published posts older than `RETENTION_DAYS` from every channel.

### Fixed

- a deployment brings the owner-edited files of `/opt/news-bot/config` up to the version: a missing file (such as `sources.json`) is copied, an unedited copy of an earlier version is replaced (the old one kept as `<file>.previous`, put back if the version does not start), and a file edited on the VM is kept with a warning that names it.
- a long post is split into messages by Telegram's limit of 100 formatting entities a message as well as by its 4096 characters, so a digest of about 30 items with their links and highlights is no longer refused whole with `ENTITIES_TOO_LONG`.
- a long post is also split into messages by the size of its formatting data, at most 8,000 a message (the UTF-8 bytes of its links' addresses plus 20 for each formatting entity, 20% under the about 10,000 bytes Telegram was measured to take), so a digest of 30 long Google News links is no longer refused whole with `ENTITIES_TOO_LONG`.
- the search runs no longer fail with Gemini's status 400 once about 200 news items are stored: the requests to the model no longer list every reference in the schema of the answer. When Gemini refuses a request, its own message is in the run's error and in the log.
- in a long post many news items showed "▪️" instead of their own emoji: the emoji are now written in parts of at most 30 items, and the items without one are asked for once more.
- a post now stores the channels that missed it and the media that went out in a channel whose text then failed, so the deletion removes every message that exists and the statistics can show the misses.
- the search of a new outlet's RSS feed also finds feeds named only by an ordinary link or at a usual path, takes the Ukrainian one over the Russian one, and `/outlets` says when a site refuses the request.
- an outlet the runs find is its registrable domain, so subdomains and mirrors no longer take several of the 30 places; stored ones are merged at start, a shared feed is read once, and `ukr.net` (the sources file's `outlets.neverAdd`) is never made an outlet.
- the log lines of the schedule keep the time of the line; the scheduled time of day is the field `scheduledAt`, no longer a second `time`.
- a message to the admin chat about the scheduled runs or the found outlets is tried again after a network error, an error of Telegram's server or a limit of requests, instead of being lost.
- in an overload of the language model, only one request spends all the tries of the first model in 10 minutes; the others try it once and ask the second model at once.
- a few wrong references in an answer of the language model are corrected instead of failing the run; an answer with more than a fifth missing is asked of the second model before the run fails with the reason, and `/breakdown` shows the items left without a judgement.
- a feed is read when a site adds comments after its end, as the cache plugins of WordPress sites do.
- the line under the header of a post shows both ends of the span of its news (`Середа · новини з 19:00 8 грудня до 00:46 9 грудня`, with the dates left out when both ends fall on the day of the post), not only its start. The shipped `config/post-template.json` changes: its `subheader` is `{weekday} · новини з {since} до {until}`. A template edited on the VM keeps working with `{fromTime}` and `{fromDate}`, and takes the new line only with the new `subheader`.
- a transient error of Gemini or Tavily (HTTP 408, 500, 502, 503 or 504, such as "model overloaded") is now retried with backoff like a rate limit, with longer waits (Gemini 5 tries from 5 seconds, Tavily 4 tries from 2 seconds), so a passing overload no longer fails the search run.
- `deploy/update.sh <branch>` deploys the tip of that branch on `origin` (it fast-forwards the VM's copy, and fails when it cannot), where it used to rebuild the VM's stale local branch and report success.
- the search sends short Ukrainian queries that the owner writes for each topic (`queries` in `config/search-criteria.json`, 12 a run in all) instead of a topic's whole list of words, which found mostly international news in English. Tavily's settings in `config/sources.json` take optional `domains` (the outlets to search; an empty list searches every outlet) and `language` (`code`, and `strict` to keep only results in it); the shipped file asks for Ukrainian, strict. A result whose link is a section or archive page is dropped. A `search-criteria.json` edited on the VM needs its `queries` added, or the process does not start.

### Security

- no bot token, MongoDB password or API key is written to the log, stored with a run or sent to the admin chat: a network error of Telegram used to write the bot's token into the log.

[Unreleased]: https://github.com/AndLD/quaerentor-flow/compare/v0.2.7...HEAD
[0.2.7]: https://github.com/AndLD/quaerentor-flow/compare/v0.2.6...v0.2.7
[0.2.6]: https://github.com/AndLD/quaerentor-flow/compare/v0.2.5...v0.2.6
[0.2.5]: https://github.com/AndLD/quaerentor-flow/compare/v0.2.4...v0.2.5
[0.2.4]: https://github.com/AndLD/quaerentor-flow/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/AndLD/quaerentor-flow/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/AndLD/quaerentor-flow/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/AndLD/quaerentor-flow/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/AndLD/quaerentor-flow/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/AndLD/news-bot/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/AndLD/news-bot/releases/tag/v0.1.0
