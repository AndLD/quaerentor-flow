[← Product specification](./README.md)

# Administration

The service is run from the **admin area**, a part of the website for the **admins**: users who hold a **role**. What an admin may do is the
sum of the **permissions** of their roles. The admin area holds every action of the first version's **admin bot**, which the admin area
replaces; the admins' private chat in Telegram stays for the service's alarms ([the alarm chat](#the-alarm-chat)).

## Admins, roles and permissions

- An admin signs in to the same website as every user, with the same account, and must use **multi-factor sign-in**
  ([accounts](./accounts.md#signing-in)). The admin area is shown only to a user who holds a role. The menu under the avatar leads there from
  the [cabinet](./accounts.md#the-cabinet) a user whose roles give a permission, and leads everyone in the admin area back to the cabinet.
- The **permissions** are a fixed catalog of the service (below). A **role** is a named set of them, which the admins create, change and delete
  while the service runs; a user may hold several roles.
- The form of a role groups the permissions into **sections**, each one or more areas of the catalog: monitoring (dashboard, insight), users and
  sign-up, bots, runs and posts, sources (library, data requests), content, messages and support, promo and referrals (billing, referrals), the
  service itself (settings, operations), and roles and admins. A section ticks or clears at once what the admin holds of it; a role stores
  permissions only, so one added to a section later is given to no existing role.
- The **super-admin** role holds every permission and cannot be deleted or emptied. The first super-admin is the owner.
- Every action of an admin is written to the **audit log**: who did what to which object, and when. A refused action that changed nothing is
  not in it; a run now that is refused but stays among the bot's runs as skipped is, with the reason and the **id of that skipped run**, so that
  the entry is tied to its run and not guessed from the time of the two. Its times are written by the [rule of the time zone](./accounts.md#the-profile-and-the-settings).
- The server's log keeps a line for every request: the method, the route, the status and the signed-in user's id, with no body, address or
  email, so that who asked for an action of a user's own can be told as well.
- An admin never acts as a user (no impersonation).

### The catalog of permissions

| Area | Permission | What it allows |
| ---- | ---------- | -------------- |
| Dashboard | `dashboard.view` | the dashboard, the service's own resources included |
| Users | `users.view` | the users and a user's page, the tags of users included |
| | `users.manage` | block and unblock a user, and make, change and delete the [tags of users](#the-tags-of-users) and put them on users or take them off |
| | `users.security` | sign a user out everywhere, reset their multi-factor sign-in |
| | `users.limits` | a user's limits, the limits of data requests included, the presets of limits, the closing of the test mode for a user, and the choice of [whose keys a user's bots work on](#the-keys-of-a-users-bots) |
| | `users.deletion` | the pending deletions: erase now, cancel |
| Readers | `readers.view` | the [readers](./readers.md) of the bots and the invitation links |
| | `readers.manage` | make and cancel the links, add readers to one's own bots and take them out, remove and delete a reader, and the clean-up of their records |
| Sign-up | `signup.manage` | the switches of sign-up, of the waiting list and of the user cap |
| | `waitlist.approve` | approve a person of the waiting list |
| Bots | `bots.view` | every bot, its settings read-only |
| | `bots.manage` | pause, resume and run any bot |
| Runs | `runs.view` | the runs and their breakdowns |
| | `runs.manage` | clear a run |
| Bots library | `bots_library.view` | the [bots library](#the-bots-library-in-the-admin-area): its bots with their owners and counts |
| | `bots_library.manage` | block a bot, promote it, change the landing page's lists of bots and their two numbers, take a user's right to publish |
| Posts | `posts.view` | the posts and their statistics |
| | `posts.takedown` | take a post down |
| | `posts.resend` | send a post again |
| Library | `library.manage` | the sources, the feeds and their tags |
| | `library.review` | approve a source for the suggestions |
| | `outlets.manage` | the outlets |
| Data requests | `requests.view` | the users' data requests and their failures |
| | `requests.block` | the block list of domains |
| Outside sources | `outside.manage` | the outside sources: their limits, tries, queues and pauses, and the fetching servers listed beside them (the super-admin role holds it at first) |
| | `fetchers.manage` | the fetching servers: add, check, pause, give a new secret and take away, and what each reads (the super-admin role alone holds it at first: a false server could give false news to every bot) |
| Settings | `defaults.manage` | the default schedule, the search services and the starter sets of sources of a new bot, and the limits, and the limits of the free tests (the page [Defaults](#the-pages-of-the-admin-area)) |
| | `plans.manage` | the plans: their names, order, visibility, prices and limits, on the page [Plans](./plans-and-limits.md#the-plans) |
| | `buying.manage` | the switch of buying: closed, open for the people with a chosen tag, or open to everyone, on the page [Buying](./billing.md#payments) |
| Operations | `queues.manage` | retry and delete the failed jobs of the queues |
| | `runners.manage` | the runner groups |
| | `maintenance.manage` | schedule, cancel and start a maintenance |
| | `alarms.manage` | switch each kind of message of the alarm chat on and off, on the page [Alarm chat](#the-alarm-chat) (the super-admin role alone holds it at first: a kind that is off is never heard of in the chat) |
| Website | `content.manage` | the content of the website |
| | `content.visibility` | which public content of the website is [visible](./website.md#what-is-visible) |
| | `content.preview` | see the hidden content of the website |
| | `legal.manage` | the versions of the legal pages |
| Communication | `notices.send` | a notice to every user |
| | `emails.view` | the email log, and the count of the month |
| | `emails.manage` | which kinds of email the service sends, the price and the warning of the count (with `0.3.1`) |
| Insight | `analytics.view` | the analytics |
| | `audit.view` | the audit log |
| Access | `roles.manage` | the roles |
| | `admins.manage` | who holds which role |
| Billing | `promo.manage` | the promo codes |
| Support | `support.view` | the users' reports and the incidents |
| | `support.manage` | answer a report, change its status; change the severity of an incident, and the clean-up of the incidents |
| Referrals | `referrals.manage` | the partners' codes, revoke a reward |

## The pages of the admin area

The menu of the area stands in named groups: the overview and the dashboard above them, then **Users and access** (roles, admins, users, deletions, sign-up),
**Bots and their runs** (bots, the bots library, posts, queues, runners), **Search and sources** (data requests, the outside sources, the search, the sources library) and **The service** (the group **Website content** inside it, with the page visibility, the website's texts
and the legal pages, then the maintenance mode, the defaults, the notice, the emails, the analytics, the audit log). A page shows in the menu, on a phone as well, only to an admin who holds a
permission that opens it, and a group with no page the admin may open is left out with its heading: an admin who may open one page of a group sees the group with that page alone.
The four groups of the root level **fold**: all are open at first, and a group the admin folds stays folded on the next page, after a reload and on the next visit in that browser
(a cookie of the browser, `admin_menu`, which holds only the names of the folded groups, is set when a group is folded or opened and is named in the cookie notice). A folded group that holds the page
that is open says so beside its heading. The group inside a group only heads its pages and does not fold. A page added to the menu is one entry of the list of pages, with its group.

### The search in the header

The header has a search of the pages and of the settings inside them, which the admin's permissions cut on the server: an entry holds the permissions of its page, read from
the same list as the menu, and its own where a card asks for more (the switches of the sign-up ask `signup.manage`, the admitting of the waiting list `waitlist.approve`), so that the browser never gets the name of a page that the admin may not open; an admin whose session did not pass the second factor gets none.
It finds no data (a user, a bot, a post), and the admin area's search never names a page of the cabinet. How it works, by keyboard and on a phone, and its anchors, are in
[the cabinet's section](./accounts.md#the-search-in-the-header); the pages go on checking for themselves.

- **The dashboard:** the health of the services, each shown by a coloured circle (green, it works; red, it does not) with the word for those who
  cannot see it; today's runs and failures; the queues and their failed jobs, which `queues.manage` retries or deletes there, the newest few shown
  and the rest opened when asked; and [the use of resources over time](#the-use-of-resources-over-time).
  The table of the queues is **folded** when the page opens and opens by a press of its heading (a button, so the keyboard presses it too). Under its heading
  a button keeps one line that folding must not hide: how many jobs failed, which queues no runner takes (the page of the queues has each count), that the queue
  server does not answer, or, when none of these, that nothing needs attention; what needs attention is in red and in words. Each week of
  the first setup (below) is folded as well, and its button keeps the week and how many signed up.
  It also shows [the service's own resources](#the-services-own-resources).
- **Users:** search, and a filter by [tags](#the-tags-of-users); a user's page with their tags, bots, plan and limits and the versions of the legal pages they accepted, with the time; block and unblock; their sessions and multi-factor sign-in (sign them out
  everywhere, reset it); their limits, set by hand or by a [preset](./plans-and-limits.md#presets-and-unlimited-limits) that is put on them from their page (the presets are made on the page Defaults, which a link of the user's page leads to); the bots other users [share](./bots.md#sharing-a-bot) with them, with the owner and the access, and an end to each access (`bots.manage`).
  - Signing a user out everywhere (`users.security`) ends every session of the user, and the user is told. **Reset multi-factor sign-in** turns off the
    code of the authenticator app at the identity provider, so that the password alone signs the person in; it is the only way back for someone
    who lost their phone, since the provider has no recovery codes. A user who holds a role is not reset (their roles are taken first), as they are not blocked. The person is told, their sessions stay, and they set the app up again when
    they choose. The reset needs the key of the pool's administrator that the API may be given ([the guide](../operations/identity.md#11-the-reset-of-a-persons-multi-factor-sign-in)); without it the page says that signing in is not available now.
- **Deletions** (`users.deletion`): the accounts whose owners asked to delete them, the earliest erasure first, each with when it was asked and
  when its data is erased. An admin **erases** an account now, with its bots, runs and settings and its user at the identity provider, or **cancels**
  the deletion: the account works again, its bots stay paused for the user to resume, and the user is told. An account that holds a role is not
  erased before its roles are taken (the last super-admin's too), but its deletion can be cancelled. Both actions are in the audit log.
- **Sign-up:** the switches of sign-up, of the waiting list and of the user cap ([signing up](./accounts.md#signing-up)), and the waiting list
  to approve.
  An admin with `signup.manage` sets the three switches at once and **removes** a person of the waiting list at their request (the person can
  export their data but not delete the account, so this is their way out); one with `waitlist.approve` approves a person, past the cap too.
  Either permission shows the page, with the active accounts and the people who wait (the longest-waiting 100 first). A removal ends the
  person's sessions and deletes the service's record of them; the identity provider keeps its user, as the service has no key to delete it, so
  signing in again makes a new account, which waits or opens by the switches of that day. An active, blocked or admin account is never removed here.
  **Letting in by a number** (`waitlist.approve`): the admin types a whole number from 1 and the page first says how many people that is and
  shows their emails, the longest-waiting first; one press lets them all in. A number above those who wait lets in all of them, and the question
  says so. A person whose email the identity provider has not confirmed is passed over and stays on the list. Each person is let in as by the
  button for one (past the cap, told by email, with an entry of their own in the audit log); a person whose approval fails stays on the list
  and is named, and the others are let in. Beside the button stand the groups let in so far, each with its day and size and how many of it saw a
  first post and chose real work (the marks of the first setup, [accounts](./accounts.md)), so that the owner sees when to let in the next.
- **Readers** (`readers.view`): the people who get bots' posts in Telegram by an invitation, with an account or none, and the links ([the readers of a bot](./readers.md#what-an-admin-sees)).
- **Bots:** every bot, what its page shows of its configuration, read-only; its guests, with the access of each and whether it rests, and an end to an access, audited (`bots.manage`); pause, resume, run now. The answer of the route names those fields one by one (the names and the item limits of the topics, the tags, the channels, the bot's item limit, the schedule and its time zone, the rules of the review, the number of fixed items) and nothing else: **no address of a source, no search query, no note to the model and no data request of the bot is sent to the admin's browser, not only left unshown** (I-216).
- **Bots library** (`bots_library.view` or `bots_library.manage` opens it and reads its list): see [below](#the-bots-library-in-the-admin-area). It is the public shelf of bots, another page than the **Sources library**, which
  holds the sources that bots read.
- **Runs:** each run with its [breakdown](#what-the-admins-do-with-runs-and-posts); clear a run.
- **Posts:** take a post down, send it again; statistics per destination and period.
- **The sources library:** the sources, the feeds and their tags; the sources waiting for approval; the outlets ([the library](./source-library.md), [what the admins do with it](#the-library-of-sources)).
- **Users' data requests:** the outside domains the users' requests call in the last 30 days, each with its calls, failures and refusals by the guards and its last problem, the ones with the most problems first (`requests.view`); and the global block list of domains: an admin with `requests.block` adds a domain, typed as a name or an address, or takes it off, and a blocked domain and every name under it are refused by every data request at once. A domain called is blocked with one button after a question. Only the domain of a call is kept, never its address, its query or its answer; each change of the list is in the audit log ([data requests](./data-requests.md)).
- **The outside sources** (`outside.manage`, one permission for reading and changing; [reading from outside](../development-plan/cross-cutting/decisions/0015-reading-from-outside.md)): every source that the service reads from outside, the ones with a name first (Google News now; Bing News and Telegram join when they are built, from the one list that the fetching servers' rules read too), then the hosts that were asked in the last 7 days or have a limit, the ones with the most trouble first, at most 100 (only the host, never an address or its query). For each: **the limit**, which is one for all the bots, processes and servers together (a pause between two requests drawn within two ends, a number of requests in a minute and in an hour, and a number at once, each off when empty), with a button that **switches it off** and one that switches it on (the default of the service where it holds something back, else a pause of 1 to 2 seconds), and one that **puts the default back**; **how many tries** a request has, from 1 to 5 (the waits between tries are the same for every source and are not changed here); **the queue** (how many requests wait for their turn and how long the longest has waited); **until when a refusal has paused the source** for every bot, with a button that ends the pause; what its requests came to in the last 24 hours and 7 days (requests, refused by the site, tried again, failed, answers with no items, searches left out, requests that gave up waiting for a turn); and **which servers fetch it** by the rules now. A limit that is off says plainly that nothing holds the requests back. A pause whose start is over its end, or that is longer than 60 seconds, is refused with the reason, so that a slip of the hand does not stop every bot. A change holds **from the next request** in every process, with no restart (the processes read the limits again every 5 seconds, and the page says so), and each change, the putting back of a default and the end of a pause is in the audit log with the numbers set. The **fetching servers** are listed under the sources: the main server first, then those of the list (their name, public address, whether the last request that went to them was answered and since when, whether they are paused, what each reads); they are listed here and added, changed, paused and taken away by their own part of the page (28.10). The names of the hosts of a user's private feeds are shown as the data requests show them, by the host alone.
- **The fetching servers** (`fetchers.manage`, on the page of the outside sources, in place of the table that `outside.manage` alone reads; [reading from outside](../development-plan/cross-cutting/decisions/0015-reading-from-outside.md), the guide in [the deployment](../operations/service-deployment.md#9-the-fetching-servers)): the main server first, then the others of the list, each with its name, the address that the main server asks it on, the public address it goes out by, whether it answers and since when, whether it passed its check, what it reads, its requests, refusals and failures of the last 24 hours, and, for a paused one, **how many requests it sent and has not finished**. **Adding** one takes a name (lower case letters, digits and dashes, never `main`), its address and its public address; the address is never the main server's own nor the machine's (a name of its services, a loopback, a link-local or an unspecified address, one of its interfaces, or a name that resolves to one of them), and a server outside the network of the deployment is asked over `https://` alone. The answer holds the server's **secret and the one command that starts it, shown once**: the secret is sealed as the tokens are, never shown again, and in no log nor entry of the audit log. **"Check"** asks the server (a runner makes the check, since the API cannot open a secret): it says whether the server answers, knows the secret and is a fetching server; for one on TLS the first check **proves its certificate with the secret**, without sending the secret over a connection it does not trust yet, and the main server **trusts that certificate alone** from then on, so another one is refused as "a certificate that is not its own" until an admin who knows why says to trust the new one. **Where a connection goes is judged at every connection, and not only when the server is added**: before the secret is sent, the remote address of the socket (IPv4 or IPv6, an IPv4 address written in IPv6 too) must be neither the machine's nor a service of the main server's, whatever the name of the server resolves to now; a server that fails it is out like one whose certificate changed (its sources go to the others, the check says so, and the alarm chat is told as of any server that is out), with no second connection for a good one; a server added by a plain address and a local one (`localhost`) are not judged again. **A new server takes no request until it has passed the check and an admin has saved what it reads.** **What the servers read** is one form for all of them, the main one too, saved **at once or not at all**: for each server everything, only the sources named, or everything except those named (the sources are those with a name, Google News now, and the feeds and sites of any address as one); beside a server given only some sources a box **"Stop reading them on the main server"** fills in the main server's part of the same form; the form shows **who will read each source now and after the save**, and a server that holds the keys of accounts (Telegram, `0.4.0`) should read only the sources that are known. A save is **refused** when a source would be left with no server (with its name) and when another admin saved the servers since the form was opened (the page then shows what changed and keeps the admin's form). **A pause** works from the next request and is never refused: the server finishes what it has sent, its further tries included, and when no other server reads a source of it the page first asks, with the names of the sources that nobody will read until it works again; **a new secret** works from the next request; **taking away** is refused when a source would be left with no server, and waits for the requests the server has not finished, unless an admin says to take it away without them. **The main server** can be restricted and is neither paused nor taken away: the requests that carry a user's key are always read by it. Every change, and each check, is in the audit log, without the secret and without the address the server is asked on.
- **The defaults** (the page opens for `defaults.manage` or `users.limits`, and shows each admin only the sections they may change; since I-241 it holds, in three sections that each have an address of their own, an anchor that opens the page at it: **New bots** (`#new-bots`, `defaults.manage`), **Plans and presets** (`#plans`, `defaults.manage`, and `#presets`, `users.limits`) and **Free tests** (`#free-tests`, `defaults.manage`, shown with `dashboard.view` as well, since the dashboard's route is the one that reads those limits). **A section with no change an admin may make is not shown, and nothing that it holds is asked of the API:** an admin with `users.limits` alone sees the presets only, and one with `defaults.manage` alone sees no preset and no free tests. The section **New bots** has the schedule that a new bot starts with and **the search services that it starts with** (28.7), and is the place of what else a new bot starts with. **The presets of limits** are made, changed and deleted here (`users.limits`; putting a preset on a user stays on that user's page, with a link to this section), and **the limits of the free tests** (the test mode) are here too, no longer on the dashboard, which keeps what the tests have used and has a link to this section. The page **ends with links** to the settings that are kept on the page of the part they belong to (the sign-up, the review and the landing page's lists of the bots library, the clean-up of the readers, the outside sources), each shown to an admin who may open that page. The rule: what a new bot starts with, and the limits of the users, are on this page; how one part of the service works is set on that part's page. No permission and no route of the API changed.) **The schedule a new bot starts with** (its times of day, at least 2 hours apart, midnight included; one run a day at 09:00 until an admin sets another) and **the limits of each plan the service has**, each a whole number from 0 to 100000 (never unlimited): bots, topics of a bot, runs in 24 hours, fixed items of a bot, retention period and the tests of the data requests; and the **longest sentence** that a bot is set up from, a whole number from 3 to 4000 (500 for every plan to begin with, never unlimited; [plans and limits](./plans-and-limits.md#the-plans)). **The search services of a new bot** (28.7, `defaults.manage`, a switch for each service that needs no key: Google News, on at first, and Bing News, off at first): a bot made from now on, by hand or from a sentence, has both in its card of sources, each switched on or off as chosen here, in the market of the language of its posts; **one stays on**, and a change that would switch off the last is refused, on the page and by the server, with the reason (a new bot whose user has no key would have nothing to search). **The server decides:** a request to make a bot that names no source gets them, and one that names sources keeps them; **a copy of a public bot** keeps the sources it gets today, the bot's own. A service that is off stands in the new bot's card, switched off, and its user switches either on or off whatever is chosen here. A change holds from the next bot made and the next limit counted, with no deployment, and **changes no bot that exists**: a bot keeps the schedule and the sources it was made with. A limit raised for one user still never lowers what the plan gives. The names, the order and the prices of the plans are set on the page **Plans** (`plans.manage`), which shows and saves the limits of each plan too, in the same place as this page ([plans and limits](./plans-and-limits.md)). **The starter sets of sources** (28.9, `defaults.manage`, a section of **New bots** at `#starter-sets`, with a link to it on the page Library for an admin who may change the defaults): **a set for each language of the posts**, which a new bot in that language is given with its search services. An admin finds a source of the library (a feed, a site) by a part of its address or name, ticks **the languages whose sets it stands in, in one place**, so one source may stand in several sets, and orders each set (up, down) or takes a source out, up to 20 in a language. **Every set is empty until an admin fills it**, so a new bot starts as before; no feed is put in a set by the code, a seed or a migration. **Only a public entry that an admin approved is given**, and a feed that the daily check marks dead is not: a source that is rejected, or stops answering, stays in the set, marked "not given now", and is given again when it is approved or answers again. **The server gives them,** at the making of a new bot that names no source (by hand or from a sentence), after its search services: a feed goes into a source of feeds of the bot's configuration, switched on, one feed a site (the first of a site in the set's order), and a site into the bot's set of the library, each marked as given at the start; a bot that exists is never changed when a set changes, and **a copy of a public bot** gets what it gets today. **A source given so is no choice of its user:** it does not count among the three users that make a source suggested to others ([the library](./source-library.md#a-bot-and-the-library)), and its user takes it off like any other. Each change is a line of the audit log (`defaults.starter_set`, the new order of a language; `defaults.starter_source`, the languages of one source). Each change has a line of the audit log, with the numbers set (for the search services, the two switches: `defaults.new_bot_search`).
- **The queues:** every queue with its waiting, active, delayed and failed jobs and the runners that take it, and all its failed jobs (the dashboard shows the newest few): each is retried or deleted alone, and a button retries or deletes all the failed jobs of a queue, after a confirmation, at most 500 at a press, the newest first. Each is a line of the audit log, the count of the jobs in it. `queues.manage` opens it.
- **The runner groups:** each group with whether a runner is taking the starts of its runs (green or red, with its word), its bots by state, and what its queues hold; the bots of a group, a page at a time, with their owners for who may see the users; and the **move of a bot** to another group, by its name, which may be a new one: the bot's schedule moves with it and its next runs are taken by that group's runners, while a run already started keeps the group it began in. A group with active bots and no runner is told so, since their runs wait. `runners.manage` opens it and moves a bot, and each move is a line of the audit log.
- **The maintenance mode:** a page shows where it is (none, announced for a time, or on, with when it starts and the expected end), the form that starts one at once (after a confirmation) or announces it for a time, with an optional expected end, in the time zone of the admin's account, and the button that ends it or cancels the announcement, after a confirmation. `maintenance.manage` opens it; each start and end is a line of the audit log ([the website](./website.md#the-maintenance-mode)). **A notice** sent to every user: a text in Ukrainian and in English, and in Russian, French, German and Polish where the admin writes them (up to 500 characters each; a person whose language has no text reads English, then Ukrainian, as [the order of the website](./website.md#languages-look-and-devices) says), shown as it will read with the number of people it reaches, and sent once the admin confirms. It goes to the active accounts, not to the people who wait or are blocked, through the notifications, so each person has it in their bell and by email as they chose ([settings](./notifications.md#settings)). It has a line of the audit log, with its words.
- **The plans** (`plans.manage`, the page `/admin/plans`; [the plans](./plans-and-limits.md#the-plans), [billing](./billing.md#payments)): each plan of the catalog, Free, Plus and Pro, hidden ones too, in a card with its **place** in the order the website shows (moved up or down), its **name** and whether the website shows it, its **prices** for a month and a year in US dollars, and its **limits** (the same store as the section Plans of the page Defaults, so that either page shows what the other saved). **A price is never edited:** a changed one is a new price, made at the payment gateway through its port, and the old one is retired but kept, so that a subscription made at it keeps paying it; the new price applies only to subscriptions that begin from now. The page says when each price was set and whether the gateway knows it (a deployment with no gateway keeps the price and marks it as unknown there). A year is offered at half of twelve months, which the admin may take or change. The Free plan has no price. A gateway that refuses to make the price leaves every price as it was, and the page says so. A plan an admin hides is left out of the website's plans page and of `GET /plans`; the users who have it keep it. Every change is a line of the audit log (`plan.change`, `plan.order`, `plan.prices`, and `defaults.plan_limits` for the limits). Announcing a price 30 days ahead is the admin's duty ([billing](./billing.md#payments)); the page reminds them.
- **Buying** (`buying.manage`, the page `/admin/buying`; [billing](./billing.md#payments)): the **switch of buying** with its three positions, **closed** (before an admin sets it, and the way the payments reach production), **open for the people with a chosen tag** (the owner and the gateway's reviewer pay before anyone else; the page offers every tag of the users, and a tag that is deleted while it is chosen leaves buying closed to everyone) and **open to everyone** who is signed in; and who set it last and when. It holds at once, with no deployment: while it is closed, or open for a tag a user does not hold, the prices are shown, no checkout is made and no bigger plan is taken, by the API too; a smaller plan and a cancellation stay open to whoever pays. Every setting is a line of the audit log (`buying.set`). Only the super-admin role holds `buying.manage` at first.
- **The alarm chat** (`alarms.manage`, the page `/admin/alarm-chat`, I-245): every kind of message that goes to the admins' chat, grouped by what it is about, each with its switch, its severity, who sends it and who changed it last; a red kind asks before it is switched off; each change is a line of the audit log ([the alarm chat](#the-alarm-chat)).
- **Page visibility** (which public content is visible): a page lists the content that can be hidden, each entry visible or hidden (hidden until an admin switches it), where it is, who switched it last and when, and a link to look at it. `content.visibility` makes an entry visible, after a confirmation, or hides it, at once; `content.preview` opens the hidden content on the website. Each switch is in the audit log ([the website](./website.md#what-is-visible)).
- **The intro video** (`content.manage`, in the same page, a section "Intro video" beside the landing page's texts): **the list of the videos**, for the upload, the name, the poster and the subtitles, and under it **a form for each language of the website**, which says what the language shows. Each card says **where its video stands**: the languages that show it on both devices, and those that show it on a computer or on a phone alone. An upload takes one MP4 (H.264) or WebM of up to 100 MB, with its progress and a way to stop it: the browser opens the file first, so one that it cannot play is refused there with the reason, and the poster is a frame that the admin chooses or a picture of theirs. A new video is shown in no language, so the website does not change until a language is given it. **The form of a language** has its **video on both devices** (a choice among the videos by name, or the picture), and a control **"Another video for a phone"** (and one for a computer), which opens a second choice among the other videos and is taken back by the way back to the shared video; one video may serve many languages and devices, and a language that is given another shared video leaves the one that had it. Under them is **the shape of the player for each device**, whether the video is shared or not: horizontal (16:9), vertical (9:16) or square (1:1). The one chosen beforehand is marked (horizontal on a computer; on a phone the nearest to the shape of the video that the device shows), a button of each goes back to it, and the poster of the video of each device is shown in the player that is chosen, with its black sides, before the save; only a choice that an admin made is kept, so the one chosen beforehand follows a file that is replaced ([the website](./website.md#the-intro-video)). A language is saved by itself, with the revision of the list that the page was made from, and two admins who save at once do not undo each other. Subtitles are optional, one WebVTT file for a language of a video. A deleted video leaves the website at once: a language that shared it shows the picture, and a device that had it as its own shows the shared video; the page asks first when the video is shown somewhere, and names those places. At most 24 videos are kept. Each upload, change and deletion is a line of the audit log, a language's change too (its shared video, the video and the player of each device); with no file storage configured the section says so and offers no upload ([the website](./website.md#the-intro-video)).
- **The texts of the website** (`content.manage`): a page of the landing's texts, the samples of its examples to show or hide (each of the three, or all; none is hidden by default), its questions and answers, its testimonials with their photos and the texts of the social project's page, each in Ukrainian and English, which are asked for, and in Russian, French, German and Polish, which are optional, beside the shipped words ([the website](./website.md#the-pages)). Every editor shows the languages as tabs, one at a time, so that six languages stay easy to use on a phone, and a tab with no text says so; a language left empty shows the text in another, never an empty place. The editors offer the languages the website offers (the three that are in preview are hidden until their texts are all there), and a text saved in a language that an editor does not offer is kept by every save
- **The legal pages** (`legal.manage`): the terms of use, the privacy policy and the cookie notice, each with all its versions, newest first: whether it is in force,
  waits to take effect or is replaced, when it takes effect, what it changed, and how many of the active users accepted it (for the terms and the privacy policy). An editor starts from the text in force, each language that has one of its own
  (a language with none starts empty, so that a new version never keeps one language's words as another's), and publishes a new version with its summary of the changes and the time it takes effect, after a confirmation, since it asks every user to accept it; a version
  that has not taken effect is cancelled after a confirmation, and one that has is kept. Who accepted which version is on each user's page (`users.view`). Each publication and cancellation is in the audit log ([the website](./website.md#the-legal-pages)).
- **The email log:** the emails sent, the bounces and the complaints.
- **The analytics,** **the audit log,** **roles and admins,** and the admin's own [notification settings](./notifications.md#settings).
- **Promo codes** ([billing](./billing.md#promo-codes)), **support** ([support](./support.md)) and **referrals** ([referrals](./referrals.md)).

## The tags of users

The admins keep **tags** on users, to find and filter users by. A tag is the admins' own, one list for the whole service, and it is not the [tag of a bot](./bots-library.md).

- **A tag** has a **title** and a **colour**. The title is up to 40 characters and is there once whatever its case ("VIP" and "vip" are one title); a title taken is refused, on a new tag and on a rename. The colour is one of a fixed list of 18, chosen **by its name** (red, orange, amber, yellow, lime, green, emerald, teal, cyan, sky, blue, indigo, violet, purple, fuchsia, pink, rose, slate), not from a palette.
  Each colour has a fill and an ink for the light and for the dark theme, with a contrast of 4.5:1 or more between them and of 3:1 or more with the page, which a test computes. The **title is always written**, and a tag a user holds is marked also by a tick where it is a switch, so that the colour alone says nothing.
- **Who:** `users.view` reads the list of tags, each with how many users hold it, and the tags of every user. `users.manage` makes, renames, recolours and deletes a tag, and puts it on a user or takes it off. A user may hold any number of tags, each once.
- **Where:** on the page of the users, a card lists the tags with how many users hold each and, for `users.manage`, the form of a new tag, the editing and the deleting; a **delete** says first how many users lose the tag, and then takes it from them, while **the users stay**. The list of the users has a column of each user's tags and **filters** by one or several tags: a user is listed when they hold **every** tag chosen, and the search by text narrows the same list. A user's page has the tags the user holds, which `users.manage` presses to put on or take off, one press for one change.
- **The log:** every change is a line of the audit log (`user_tag.create`, `.update`, `.delete` with the title and the number of users, and `user.tag_put` and `user.tag_take` on the user with the title). A put or a take that changes nothing makes no line.
- **The user:** does not see their tags, nowhere in the cabinet, and is not told when one is put or taken. A tag is data about a person: it is in the [export of the user's data](./accounts.md#deleting-the-account-and-exporting-the-data) with its colour and the time it was put, and it **goes with the erased account** (the tag stays with the service, as it is the admins' own).
- **For other modules:** one port gives the tags of a user and the list of all tags, read-only. The review of the bots library before a bot appears ([the library](./bots-library.md#the-review-before-a-bot-is-public)) decides by it whose bots wait for an admin.
- **A tag in a rule of that review cannot be deleted** (`409 user_tag_in_use`) until it is taken out of the rule. The list says in how many rules each tag stands, with a link to the page of the rules, and the delete button is off; the database also refuses it (a rule's tag is `ON DELETE RESTRICT`), so a deletion and a save of the rule at the same moment leave one of the two refused and never a rule with a tag that is gone.

## The keys of a user's bots

On a user's page an admin with `users.limits` finds a switch: the user's bots work on **their own keys** (the default) or on **the service's keys**
(the owner, 2026-12-24; [accounts](./accounts.md#the-services-keys-for-a-user), [plans and limits](./plans-and-limits.md#the-test-mode)).

- **A change holds from the next request** (a run under way may send its remaining requests by the new choice) and is in the audit log; it needs `users.limits`. A preset of limits does not carry it, since it names
  limits and this is a choice of keys.
- **The countries are a hint and no bar.** Where, by the two signs of a test run (the account's time zone and the user's own answer), the user
  lives in the European Economic Area, Switzerland or the United Kingdom, the switch tells the admin that Gemini's terms allow only a paid key
  there and that the free keys of the service are not meant for this user. The admin decides, and the switch works. The audit log keeps, with
  each change, whether the hint was shown.
- The page names no key of the service, and the user's own keys are never shown to the admin.

## The service's own resources

On the dashboard, for the keys and the Telegram bot that the test mode spends ([plans and limits](./plans-and-limits.md)); no page shows a key.

- **Is it well:** each key and the bot checked every 15 minutes by a request that costs nothing, with the last good answer and the last bad one
  with its reason.
- **How far from the limit:** each key's requests (a credit is a request for Tavily), tokens and cost of its period against its cap, what is
  left, a chart of the last 30 days, and the day the cap would end at the pace of the last week, where that comes before the period does.
- **What the test mode brings:** the test runs a day with the empty ones, the refused topics and the failed ones; the way of the users through
  the first setup by the week of their sign-up: how many reached each step, how many stopped there and how long it took. The steps of the
  second guide join them with that guide.
- **What each use took:** for each key, how many of its requests of the period were test runs' and how many the bots' of users on the service's keys
  ([the keys of a user's bots](#the-keys-of-a-users-bots)).
- **With `defaults.manage`:** a key is taken out of use and put back, and a link leads to the limits of the test mode, which are changed on the page Defaults (the section **Free tests**, I-241); the change applies at once
  and is in the audit log.

## The use of resources over time

The dashboard shows how the use of the database's free storage, of the queue's memory and of the server's memory and disk has changed, each
as a chart against its limit, over the last hour, day, 7 days or 30 days, with the value of now.

- The service takes a sample every **10 seconds**, but reads the size of the database only **once an hour**, so that watching does not keep an
  idle database at work; between two readings the chart holds the last one.
- The samples of the last hour are kept as taken; older ones as one a minute, the highest of that minute. A sample is deleted by itself after
  **30 days**. They are kept outside the service's database.
- While the page is open and visible, the charts take the new samples every **10 seconds**, with no reload. A time with no sample (the service
  was down) is a gap in the chart.
- A chart has at most 720 points, each the highest of the samples of its stretch (10 seconds for the hour, 2 minutes for the day, 14 minutes
  for 7 days, an hour for 30 days). The charts are read from the queue's server alone, never from the database, and the permission is
  `dashboard.view`. 30 days of the samples at one a minute, takes about 3 MB of the queue server's 128 MB.

## What the admins do with runs and posts

These are the actions of the first version's admin bot, now on the pages of the admin area; a user does the same for their own bots in the
cabinet ([a user's bot](./bots.md#the-runs)).

- **Statistics:** the counts of items found and taken, and of posts published, rejected and deleted, for today, the last 7 days and the
  last 30 days, each from the start of a day in the service's time zone; per destination, the posts published to it and deleted from it. The
  store keeps what a run took, not which of the taken items its post listed.
- **The runs:** when each ran, its time window, how many items it found and listed, its post, its errors, and the sources that failed in it.
- **The breakdown** of a run: for each topic of the search, its counts in the order a run drops the items (found, repeated links, out of scope,
  excluded with how many each excluding group dropped, without a judgement, kept by the selection, repeated events, taken) and how many
  each source found, first as the totals of all topics and then, when asked, by topic, from the [records of the run](./search.md#the-search-run), with an explanation of each count.
- **The posts:** each with its time, number of items and state, so that a post not delivered can be sent again.
- **Take a post down:** the post is deleted from every destination it was published to, and stays in the store marked as deleted, as after
  the [retention period](./publishing.md#deletion-after-the-retention-period).
- **Send again** a post that reached no destination, or the rest of one that reached a destination in part
  ([publishing: no destination](./publishing.md#a-post-that-reached-no-destination), [in part](./publishing.md#a-post-that-reached-a-destination-only-in-part)).
  The answer says whether the post was published, rejected by the language check (with the reason) or again not delivered, or which
  destinations still miss how many of how many messages and why. A post that is published whole, rejected or deleted is refused, and so is a
  resend while a run or another resend of that bot is working.
- **Clear a run** ([below](#clearing-a-run)).
- **Pause and resume** a bot, change its schedule, and **run it now**, as its user can.
- **The sources of a bot's search:** on the bot's page, each source of its search (the web search, Google News, Bing News, the feeds of outlets) is switched
  on or off with `library.manage`. It is a new version of the bot's settings, saved as its owner's and marked as an admin's, so that a run reads it at once.
- **The versions of a bot's settings** (`bots.view`, I-205): the bot's page links to the table of the history (I-204: [bots](./bots.md)), read for any bot; the user's own page of it is closed since I-222, so the admins alone read it. For a version that an admin made (a source switched off, or the address of a feed that the bot uses changed) the page names the admin, found in the
  audit log: the entries of a switch of a source of that bot or of a change of a feed's address in the two minutes after it: one admin's entries name the admin; when none stands there,
  or two admins' do, the page says only "an admin". A version keeps no admin of its own, and no column holds one. The bot's user is never told who (the history that shows "an admin" to them is closed, I-222). No value of a secret, a token or a key is shown, and **the address of a source that its user keeps private is not shown to an admin** in this history, in any version that names it, even one from before the user made it
  private: it is told as a private source. (The bot's own page in the admin area shows no address of a source, only the number of its feeds, and its answer holds none, I-216.) A link to the run that found a site is there only for an admin who may see runs (`runs.view`).
- **The outlets** of the library, on the page Search (`library.manage` or `outlets.manage` opens it): a search by a part of the domain, which of
  them by their feed (any, with, without, whose feed does not answer), and for each its state, the bots that use it, the runs that kept its items,
  and its feed. With `outlets.manage` an outlet is switched off, so that no run uses it and none adds it again, or on, which makes it a source of the library that waits for its review again. With `library.manage` an admin gives an outlet a feed by an HTTPS address, which no search replaces and the daily check reads,
  takes its feed away (the feed stays in the library, and no search gives another), or asks for a search of the feed of an outlet that has
  none or none that answers, which a runner makes out of its week ([search](./search.md#the-search-run)). Each change is in the audit log
  (which keeps the host of a feed, not its address). The outlets a user keeps private are not listed. The user who added an outlet is told when an admin switches it off, as of a rejection; the page shows a feed an admin has just given as not read by the check yet, until the daily check has read it.
  **The taking of new sources by the bots (28.8)** has one switch above the list, on at first, read with either permission and changed with `outlets.manage`, in the audit log (`outlets.take_sources`): off, no bot adds a site by itself and no feed is searched for a bot's sites, whatever a bot's own checkbox says; the sources that bots have stay and are read, users add sources by hand, and each bot's own choice is kept for when it is on. The page Defaults links to it.

## The library of sources

The page **Library** (`library.manage` or `library.review` opens it) lists the entries of the [library](./source-library.md): the sources (sites), the feeds and the outlets,
by address, with a search by a part of the address or the name, a filter by kind, and a filter by state: those that wait for the review (what the page
shows first), the approved, the rejected, and the feeds that do not answer. The sources a user keeps private are never listed. Each entry shows its
name, its kind, whether a user added it (never which user), its state, whether the library suggests it to the bots now, its tags (topics, country,
language and kind of content), the bots that use it, and for a feed whether the daily check reads it (and how many checks it has missed in a row, and
when it was read last) or has not read it yet.

- **Approve or reject** (`library.review`): an admin approves an entry so that it is suggested to every bot, or rejects it so that it is suggested to
  none. Either is possible from any other state, so that a decision can be changed; an entry in the state asked for is left alone. A rejected outlet
  is an outlet that is off, and a rejected entry stays in the sets of the bots that already hold it. The user who added the entry is told
  of the change ([notifications](./notifications.md#for-a-user)), and nobody is told of an entry no user added.
- **Edit** (`library.manage`): the name, the address and the tags of an entry, each alone or together. The tags are set whole: up to five topics, a country, a language and a kind of content, each of which may be empty. The address is normalized as when a user adds it (a feed is an HTTPS address, a site a domain); the address of an outlet is its domain and is not changed here, and an address that another public entry of the same kind has is refused. A feed at a new address has not been read: the next daily check reads it, and what the old address missed does not count against it.

Each decision and each edit is in the audit log (an edit keeps the host of a new address, never the address).

## Clearing a run

Clearing a run takes one run back, as for a test on real channels. It changes nothing by itself: it shows the run's time and outcome, its
post and the destinations it is in, the number of its candidates and items, and the outlets it added, those that go and those that stay.
The same admin then confirms it within 10 minutes. For another admin, after the 10 minutes, or when the bot has got a newer run or the post
another state since, it shows the run again.

**What goes, in this order:**

1. Every message of the run's post, from every destination, as a take-down does; a message already gone counts as deleted. When one cannot be
   deleted, the store is not touched, and the clearing can be asked again.
2. All of it or nothing: the run, its candidates, its items, its posts in any state, and the outlets it added. How often each other outlet was
   kept, and in which topics, is counted again from the records of the runs that are left.
3. The check: the store is asked what still has the run's id, and the answer says that nothing is left, or what is.

**In the service.** The run's outlets are the bot's own uses of the library's entries (the entry itself is never deleted, other bots may use it). The confirmation is kept by the API process, so a restart shows the run again. A message that cannot be deleted leaves its reason on the delivery's error, which the run's page shows, and a failure that may pass (a limit of requests) is tried again by the queue. The admin who confirmed the clearing is told in the bell what came of it, once the runner has done it ([what a clearing, a resend and a take-down say](./publishing.md#what-a-resend-a-take-down-and-a-clearing-say)): how many messages came down and that nothing is left, or why nothing was deleted.

**The outlets.** Each outlet holds the id of the run that added it. One that an admin has changed since (switched it off or on, or added or
removed its feed) stays, and so does one that the other runs alone would have added. An outlet that stays loses the id.

**The newest run and an older one.** After the newest run of a bot is cleared, the bot is as if it had never happened: its next run searches
the same window again, within the [look-back limit](./search.md#the-search-run), and may take the same items. Of an older run only its own
data goes, and what later runs did because of it stays: they may have left out items as a repeat of this run's, which do not come back; a later
run may take the same event again; and the next window starts from the newest successful run.

**What stays:** the requests spent with the user's keys; the log (with one line of who cleared which run, and the counts); the states of the
feeds; the bot's settings; and the audit log.

It never works at the same time as a run, a resend or a deletion of posts of the same bot: it is refused while one of them works, and none of
them starts while it does. A scheduled run or a pass of the retention whose time comes in those seconds is skipped and logged.

## The alarm chat

The **alarm chat** is the admins' private chat in Telegram, in which the service posts its alarms: the admin events that cannot wait
([notifications](./notifications.md#for-the-admins)). Messages that fail on the network, on an error of Telegram's server or on a limit of
requests are tried again with a growing wait; one that still cannot be sent is logged and fails nothing. Users have no such chat. What the chat says of an
alarm that ends, the bell of the admins says too ([notifications](./notifications.md#for-the-admins)).

Each message starts with a circle in the colour of its severity, then an emoji of its subject. **Red:** something does not work or is about to
stop; **yellow:** something needs the admins' care while the service works; **green:** all is well again, or a thing succeeded; **blue:** news that
asks for nothing at once.

**The kinds and their switches** (I-245, `alarms.manage`, the page **Alarm chat** at `/admin/alarm-chat`, in the group "The service"). Every message of the chat has a
**kind**, and the kinds are one list in the code, each with its sender, its subject, its severity at the worst and whether it ends in green; a message with no kind in the
list cannot be sent, and a test holds the three senders to it. The senders are three that know nothing of each other: **the API** (a person on the waiting list, the
user cap, a role given or taken, runs failing in a row, the settings of a bot that cannot be read, a key or the Telegram bot failing its check, a key near its cap or past
it, a runner group with no runner, failed jobs piling up, a free tier near its limit), **the server's scripts** (a service or the website not working, the backup late or
failed, the disk, the certificate, the domain, a restart that Ubuntu's updates want, a deployment made, failed or taken back) and **the watch from outside**
(`site-watch.yml`, on GitHub: the website does not answer). The page shows **every kind, grouped by its subject**, each with what it tells, its severity, who sends it,
its **switch**, and who changed it last and when. **All are on at first**, so that nothing changes at the release. **A kind that is red asks for a confirmation** before it
is switched off, which says what the chat will no longer hear; switching on again asks nothing. Each change is a line of the audit log (`alarm_switch.set`, the kind and the flag).

- **What a switch holds:** the kind's beginning, its reminder (after six hours, for what goes on) and its green end, together. It holds **for the chat alone**: the bell and the
  emails of the admins keep their own settings ([notifications](./notifications.md#settings)). An alarm that goes on when its kind is switched on again is **told at the next
  look** (the API looks every 15 minutes, the server's watch every minute, the watch from outside every five); an alarm whose beginning the chat never heard has no end for it.
- **The senders outside the API** must work when the service does not, which is what they are for. They ask the website for the switches (an open route that answers the names
  of the kinds that are off and nothing else: no admin, no time) while it answers, and **keep the last answer they could read**. **With no copy, or one that cannot be read,
  they send**: a first deployment, a server that stands by, and the watch on GitHub before its first good answer all send everything.
- **Not held by it:** the messages of the bot `0.1.1`, which stays as it is.

## The bots library in the admin area

The page **Bots library** (the address `/admin/bots-library`, in the group of the bots) is the admin's side of the [bots library](./bots-library.md). It is a page of its own with its own permissions, and it is not
the page **Sources library** ([above](#the-pages-of-the-admin-area)), which holds the sources that bots read.

- **The figures** at the top: the bots that everyone sees, the blocked ones, the ones that their users published and that something keeps from being seen (a right taken, an account that cannot publish, a name missing, a review), the promoted ones, those in a list of the landing page (of any language), and the sums of the likes, the copies and the people who copied of the bots that everyone sees.
- **The list** holds the bots that were published, blocked, promoted or in a list of the landing page and are not deleted, 20 to a page. Each shows its name, its **owner** (the email, also for a bot published anonymously: the admins see what the public never does),
  its tags, where it stands (seen by everyone, blocked, published but not seen and why, or not published), the days of its publishing and of its block, the reason of the block, the likes, the copies and the people who copied (the counts of the library, which only the admins see in full), and its places (among the promoted, and the languages whose landing list holds it).
  It is searched by a part of the name or of the owner's email or by a whole id of the bot or of the owner, filtered by what it shows (all, seen by everyone, blocked, published but not seen, promoted, in a landing list) and by a tag, and ordered by the newest published, the likes, the copies, the people who copied, or the place among the promoted; bots that tie come the newest published first.
- **Block** (`bots_library.manage`) takes a reason of up to 300 characters, which the owner reads. The bot leaves the library at once and its runs go on; the owner is told with the reason, and again when the block ends. A bot blocked already stays so, with its first reason, and nobody is told twice. An admin
  can block a bot that has a public profile, that is, one that its user published or set up at least once.
- **Promote** puts a bot at a place, a whole number from 1 to 9999: the promoted stand first in the library, the lowest place first, and bots at the same place come the newest first. A place may be set on a bot that is hidden, which waits for it to be seen. **The author is told** (beside the field, on the page) that the bot is recommended in the library, when it gets its first place among the promoted, with a link to its public page; nothing is sent for a changed place, for a place taken away, for a bot that is not public at that moment (a block, a review that waits, a right taken, a bot taken out), or when the same notice was sent within a day.
- **The landing page's lists of bots** (I-234) are a card of their own above the list, for [the landing page](./website.md#what-is-visible) of each language of the website: **one saved, ordered list for each of the six languages**, and nothing else holds an order (the places among the promoted are another thing, and stay). `bots_library.view` reads the card, `bots_library.manage` changes it. A visitor sees the first public bots of the list of the page's language, in the order of the list, up to the number that is shown; under them stand the samples, as before.
  - **Two numbers**, the same for every language, are set at the top of the card: **bots shown** (6 by default, 1 to 12) and **places in reserve** (0 by default, 0 to 12). A list holds as many bots as the two together; when it is full no bot is added until one is taken out, and the card says so (the API refuses it too). With a reserve, the bots past those shown are marked **In reserve**, and the next one shows by itself when a bot before it leaves or stops being public; with none, visitors see one bot fewer. **A lowered number takes no bot out**: the bots past it stay in the list, marked **Not shown**, and none is added until the list is within its size.
  - **Two views of the same lists**, with no data of their own, so a change in one is seen in the other. **By language** opens first: an admin chooses a language, and its list stands in the order that visitors see. A bot is moved by dragging it by its handle (with a mouse and with a finger), or by the buttons **up** and **down**, which work by the keyboard; it is added (searched among the public bots, and put at the end) and taken out. A new order is saved at once and changes that language alone. **Use this order for all languages** (asked to be confirmed) gives every other list the order of the bots that it shares with this one, first, and a bot that only the other list holds follows them in the order it had; it adds and takes out no bot. **By bot** lists the public bots, searched and sorted as this page's list is, and changes no order: each has a box for each language with the bot's place in that list beside it; a tick puts the bot at the end of that list, an untick takes it out and those below move up, a bot ticked again goes to the end, and the box of a full list cannot be ticked and says why.
  - **A bot in a list** that is not public (taken out, blocked, waiting for a review) keeps its place, is marked **Not public now** and is skipped for the visitors; once public again it shows in its place. A bot that is deleted leaves every list. Only a bot that is public now can be added. **A bot chosen for the first time** (in no list) is also put at the end of the list of its own language, the language of its public settings, when that list has room; a later change of the bot's language moves nothing.
  - **The author is told once**, that the bot was chosen for the landing page, when it gets its first place in any language's list (with a link to its public page): not for another language, a move, or a place given again within a day of the last notice; the notice names the bot by its public snapshot and never the admin. An anonymous bot's author is told as any other.
  - **Two admins at once** lose nothing silently: a list is saved whole against the version that the admin read, and an admin whose list was saved by another since is told so, and sees the lists as they are now. Every act ends the web server's kept landing lists at once.
  - **The places that existed at `0.2.12`** (one number on a bot) went into the list of the bot's own language by the migration, in the order of their numbers, the newest published first among equals; the column stays unread for one release.
- **A user's right to publish** (`bots_library.manage`) is on the user's page, in a card of its own. Taken away with a reason, all the user's public bots are hidden at once (the library reads the right at every look), the switch in their cabinet is refused with the reason, and the user is told;
  given back, the bots that were published return, and the user is told. A right taken already stays so, with the first reason. The user's own bots go on running whatever the right.
- **The review before a bot is public** ([the rules of it](./bots-library.md#the-review-before-a-bot-is-public)) has a card at the top of this page, with the same two permissions: `bots_library.view` reads it, `bots_library.manage` changes it.
  It holds two switches, **for the users without a paid plan** and **for those with a paid plan**, and **the rules by tags** in the order the admin gave them, each with the tags of its set (chosen from the tags of the users) and its value, **review their bots** or **do not review their bots**, with buttons that move a rule up or down and remove it.
  Everything is off until an admin turns it on, and the card says so. **Beside the switches the card says** (I-211) that the updates a bot makes by itself, when its runs find new sources, are public without a review, whatever is set here, that no bot is updated by itself while an update waits, and that a bot can still be blocked. All of it is saved at once; a tag that was deleted in the same moment refuses the save and the page says so. A change touches no bot that is public and none that waits.
  A tag that a rule names **cannot be deleted** until it is taken out of the rule: the list of the [tags](#the-tags-of-users) says in how many rules it stands, with a link here, and the database refuses the deletion, so that two admins at once, one deleting the tag and one saving the rule, never leave a rule with a tag that is gone.
  On a user's page a card says **which value holds for that user now** and by which rule (their plan and their tags as they are), for an admin who may read this page.
- **Bots that wait.** The figures count the bots that wait for a review and the approved ones that were changed since; the filter of the list shows them. A bot that waits shows when it was asked for, the rule that asked (a value by plan, or the tags of the rule as they stand, or that the rule is gone),
  and a fold that reads the bot as everyone would, with its last posts. **Approve** makes it public at once and tells its user; **Reject** takes a reason of up to 300 characters that its user reads. A bot that was rejected may be approved. An approved bot that was changed since is marked, and **I looked again** clears the mark and tells no one;
  the admin may block it. A bot that was never asked to wait cannot be approved or rejected, and an approved one cannot be rejected. **One update waits for each bot at a time** (I-211): its user cannot ask again while it waits, and may take it back; a bot whose update was taken back leaves this list, and an admin who has it open is refused as stale and reads it again, with nobody told. An approval of an update also lets the sites that the bot's runs found meanwhile follow at once, as an automatic update, if no change by hand came since.
  **A bot with a place** (promoted, or in a list of the landing page) is marked in the same way, approved or not, and whether or not a review is on: an admin chose it for what it showed on that day, so the mark stands on it while it is public and its user has changed what everyone sees since an admin gave the place, approved it or looked again. A bot taken out and published again is such a change, and it keeps its places. **The admins who hold `bots_library.manage` are told** in the bell, and by the email they chose, naming the bot and opening it on this page: once until an admin looks again, however many updates come in between. **I looked again** clears the mark for these bots too, tells the user nothing, and the figures and the filter count them. **An automatic update** (the sites that the runs find) neither marks a bot nor tells the admins, for the approved ones too; while a bot is marked the day of the look stays, and while it is not, it moves along with the automatic update. The bot keeps its place meanwhile: an admin takes it away, or blocks the bot, if the change is a bad one. A user's bot is asked for a review once for each asking: the admins who hold `bots_library.manage` are told when it starts to wait.
- Every act is in the [audit log](#the-pages-of-the-admin-area): a block, the end of a block, a promotion and its end, each saved landing list (its language and the names of its bots in the order visitors see), the order of a list given to the others, the two numbers of the landing page, a right taken and a right given back, an approval and a rejection (with the reason and the rule it came by), and each change of the rules of the review (what is set after it: the two values and, for each rule in its order, its value and the titles of its tags). An act that changes nothing (a second block, a right taken already) is logged too, marked as unchanged and with no reason, since none was stored.
