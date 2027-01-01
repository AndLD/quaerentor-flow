[← Product specification](./README.md)

# A user's bot

What a **bot** is, what its user configures, and how its runs go. How a run searches is in [search](./search.md), how its post is
written and published in [publishing](./publishing.md); both describe the work of one bot.

## What a bot gathers

- A bot gathers whatever its criteria describe: news, the prices of products, tickets of concerts or transport, or anything else, in any
  region. Nothing in a run assumes news: the words of a run are general (an **item**, not a news item), the prompts of the language model are
  made from the bot's **description**, and how fresh an item must be and what counts as a repeat are set per bot.
- A bot's sources are the search, the feeds of the [library of sources](./source-library.md) and the user's own [data requests](./data-requests.md).
  Scrapers of given platforms are in the [backlog](./backlog.md).
- The user answers for the terms of the sites a bot gathers from ([terms of use](./website.md#the-legal-pages)).

## The configuration

A bot belongs to one user, and its user may create several, within the [plan](./plans-and-limits.md#the-plans). Two parts make a bot:

- **What it gathers**, which belongs to the bot: its description; its **topics**, each with its **queries** and the words that include an item;
  the **excluding groups**; its **fixed items**; its **sources** (its own set, and its preferences of outlets: blocked, preferred); its
  [language](#language); its **schedule** and its time zone; its time window and how it judges a repeat; its **retention period**; and whether its
  posts wait for [review before publishing](./publishing.md#review-before-publishing), and how long they wait, what happens at the end
  of the wait and whether the items of a dropped post are freed.
- **Where it publishes:** one or more **destinations**. A destination is a channel of a social network (Telegram now; Instagram, Facebook,
  X and others later), and each destination has its own **template**, which lays out the same items in its own way.

Everything the owner's files held in the first version is part of a bot: the topics and their queries, the words that include and exclude,
the template, the schedule, the retention period, the channels and the sources.

- The counts of topics and of fixed items are per bot, and come from the plan; a topic has at most **5 queries**.
- **A version** comes when something changes in what the bot does or in what its public page shows (I-202). It says who made it: the user, an
  admin (who switched a source of the bot), or the service by itself (the sites that the bot's runs found, or those an erased run took away), and
  it holds the sources beside the settings: the bot's sites, chosen or found, and its feeds that are private. A version is made by a change of the
  settings, a channel added or removed, a feed added or removed, a site added or removed by hand, the mark "private" of a source, a new name, and
  a new description, image or cover of the public page; **none** is made by a save with nothing changed, a draft that is not published, a new key
  or token, a pause or a resume, publishing or taking the bot out, being anonymous, hiding the history, the updates by themselves, likes, a
  promotion or a block. The sites that one run finds are one version, made by the service, and such a version never stands in the user's way: a draft
  made over an older version is not "behind", and a save from a page that was open still holds, when only such versions came in between, and
  versions that changed no setting (a site by hand, a new name, the public profile) are no more in its way.
  **Each change is one version, written with it** (I-207): a change of the sources is saved together with its version, in one step under the hold of the
  bot, so that no source is ever in the bot without the version that made it, and no version takes the change of another. One action is one change: a save
  of the settings (a private feed and its mark go with it), a site added, taken away or marked, or all the sites that one run found. Two changes at the same
  moment are two versions, each with its own author; only their order is not known. A change that fails leaves neither its sources nor its version.
  **The history of the versions** (I-204) is open to the admins alone, and not to users, by a decision of I-222: the bot's page of the cabinet has no link to it, its two pages are not found, also by a saved address, and the API's routes of a user answer as for a bot that is not there.
  The versions are written as before, the admin area shows the history, and one named switch (`BOT_HISTORY_FOR_USERS` in the contracts) opens it to users again.
  What follows is what the history shows, to an admin and to a user once it is open: a bot's page links to a table of its versions, the newest first and twenty to a page, each with its number, its day
  and time, who made it (its user, an admin in the user's name, or the service by itself) and what it changed, told by the place of the settings. A version opens to
  what each place was and is, and a version of the service names the sites it added or took away and the run that found each. The comparison is one function of the
  contracts (`configurationChangesOf`), which the admin area's page and the bots library's list of differences read too. No value of a secret, a token or a key is
  shown: a data request shows the names of its query, headers and body and never their values, and only the host of its address; the address of a feed or a site
  shows its path but no credentials, query or fragment (a key typed into the path of a feed is the user's own and stays, as it does in the library); and a source its
  user keeps private is marked so. A version from before the maker was kept (a version with no list of changes) says nothing of who made it or of its sites; the
  name and the public page are told only as changed, since a version does not keep them; the settings that a test run took from a draft are no version.
  A run uses the configuration as it was when the run started, whatever is saved during it.
- **Settings that this version of the service cannot read.** The service reads the settings it stored by its own rules. A field that a *newer*
  version saved and this one does not know (as after the service went back to the older version) is left out in reading and logged: the bot goes
  on, and its next save drops the field. A *value* that this version does not know (a language, a blocked ending written in a new way) cannot
  be left out: the bot is **on hold**. It has no schedule and no run, its posts are not deleted by the retention, its row in the list and its page say
  in the website's languages that the settings cannot be read and that nothing is lost, and nothing overwrites them; the admins are told once
  for each bot ([notifications](./notifications.md#for-the-admins)). It runs again once the service can read the settings.
- The cabinet's **Overview** page lists the user's **three newest bots** with each one's state, its next run and the result of its last run, and a link to the list of all of them
  (the list has no limit); a bot whose settings cannot be read is shown there as in the list, with no run asked of it. A user with no bot is told so there, once, with a link to making
  the first one; a list that cannot be read is an error and never "no bots".
- A bot is **renamed in the title of its page**: a pencil stands beside the name (seen when the pointer is over the title, always on a screen with no hover, and whenever the keyboard reaches it), and a press turns the name into a field with the name selected and a button with a check mark. The button or Enter saves it, Escape puts the old name back, and leaving the field saves nothing. The name is trimmed, must not be empty and is up to 100 characters; a refused name and a failed request keep the field open with what was typed. The title stays the page's heading and the page does not move between the two; a long name wraps. The menu, the list and the bot's page of the [bots library](./bots-library.md#the-public-page-of-a-bot) show the new name at their next reading; the address of that page does not change. A bot whose settings cannot be read has no name on its page and is not renamed.
- A bot can be **duplicated**: the copy has the same configuration and no destination's token, no own [API keys](./accounts.md#the-keys-of-a-bot), runs or posts.
- A bot may keep a **[draft](#a-draft-of-the-settings)** of its settings beside the live ones.
- The history of a bot's settings with a restore, and presets of bots, are in the [backlog](./backlog.md).

## A draft of the settings

A save of a page of a bot is live at once: the next scheduled run goes by it. A **draft** gives the bot what a test environment gives, so that
a user changes topics, sources or words and tries them before the live settings feel it. Nobody meets it who does not want it: "Save" works as
it did, and "Save as a draft" stands beside it.

- **One draft for a bot.** After the first "Save as a draft" the pages of the bot's settings show the draft, and a line at the top says that the
  live settings are others and leads to them (and back). A bot with a draft is shown in its page, with the way to what differs.
- **What a draft holds:** what the bot gathers and how it writes: the description, the topics, the words, the sources, the fixed items, the
  language, the templates, the limits, the period and the schedule (and the rules of the review, which are saved with the schedule). The
  **channels** with their tokens and modes, the name, the pause and the keys are no part of it and change at once, as they did; a template
  belongs to its channel, so a channel added beside a draft has its own template in it, and one of a channel removed meanwhile is dropped.
  The sites that a bot takes from the [library](./source-library.md) are changed at once too; the feeds it reads are in the draft.
- **Trying it:** a test run ([accounts](./accounts.md#the-test-mode)), a preview and "Post a test here" take the draft where the bot has one,
  and the user may choose the live settings instead (a switch on the draft's page, kept on the device). The page of the run says that it took
  the draft, and keeps the settings it ran with whatever the draft becomes. **A scheduled run and "run now" never take a draft.**
- **What differs:** the draft's page lists, in plain words, what the draft changes against the live settings it was made from ("+ topic Trains",
  "the schedule: 07:00, 16:00 → 08:00, 18:00"), never a comparison of code.
- Publishing makes the draft the next version of the bot, by the check that a save passes (the limits of the [plan](./plans-and-limits.md)
  too), and it holds from the next run; the draft is gone. Discarding it asks once and leaves the live settings as they are.
- **The live settings changed meanwhile** (in another window, or on purpose): publishing does not write over them unseen. The page shows both
  changes, and the button says that it publishes over the live changes; a draft saved or discarded in another window is refused as a save of an
  old version is.
- The export and the erasure of an account hold the draft as they hold the bot's versions. The history of the versions with a restore stays in
  the [backlog](./backlog.md), and would list the published versions only.

## A destination and its token

- On Telegram a bot publishes through the user's own Telegram bot: the user creates it, adds it to their channel with the right to post and
  delete, and enters its **token** in the cabinet. The token is checked when it is saved (it calls Telegram), kept encrypted, and shown
  afterwards only by a masked hint.
- **Or Telegram does it,** with nothing copied, where the user's Telegram account is joined to the service's Telegram bot
  ([accounts](./accounts.md#the-test-mode)). The user makes a bot by a link of Telegram's managed bots, or gives the token of one they
  have; then the service waits, at most 15 minutes, for that bot to be added to their channel (by a link that opens the list of their
  channels, or by the button the bot shows in its private chat, which also offers a new channel) and adds the channel to the bot by
  itself. Only what the joined account does counts. A missing right is named and the wait goes on; a channel that another account
  publishes to is refused, without naming it; a channel that another bot of the same user publishes to is added only once they
  confirm it. The service reads such a bot's messages only while it waits.
- A bot may also have the **digest**: its posts for good in the user's private chat with the service's Telegram bot, with no channel and no
  Telegram bot of the user's own ([publishing](./publishing.md#destinations-and-networks)). It is switched on in the bot's channels once the
  chat is joined, and after a test post; it runs on the user's own key of Gemini and within their plan.
- Each channel, the digest too, is `live`, `test` or `off` ([publishing](./publishing.md#destinations-and-networks)): a test channel stands
  beside the real one and takes a post only by "Post a test here", with no news taken from the live channels.
- When the token stops working, or the Telegram bot loses its rights in a channel, the user is told ([notifications](./notifications.md#for-a-user)).
- The template of a destination is edited in the cabinet with a preview; its layout and formatting are those of [publishing](./publishing.md#writing-the-post).

## Sharing a bot

A bot belongs to one user, its **owner**, who may give other users access to it. Such a user is a **guest** of the bot.

| What | Viewer | Editor | Manager | Owner |
| ---- | ------ | ------ | ------- | ----- |
| See the settings, the runs, the posts and their statistics | yes | yes | yes | yes |
| Copy the bot to their own account, without its tokens and keys | yes | yes | yes | yes |
| Change the description, the criteria, the sources, the templates, the schedule and the language | – | yes | yes | yes |
| Run it now, ask for a preview, pause and resume it | – | yes | yes | yes |
| Take a post down, or send it again | – | yes | yes | yes |
| Edit and publish, or discard, a post that waits for review | – | yes | yes | yes |
| Add, change and remove channels, and their tokens | – | – | yes | yes |
| Give, replace and remove the keys of the data requests and the bot's own keys of a provider | – | – | yes | yes |
| Publish the bot in the bots library, take it out, show or hide the author's name, and manage all of its public page (its description there, its pictures, its updates) | – | – | yes | yes |
| Switch the personal digest on and off, and use the keys of the owner's account | – | – | – | yes |
| Share the bot, change or end an access, hand it over, and delete it | – | – | – | yes |

- The owner invites a person by email, and may copy the link of the invitation to send it themselves; only the account with that email can accept it. While the service has no email sender, the window says that no email goes out. The person accepts the **invitation** in the cabinet, after signing up if they have no account; the owner is
  never told whether an email has an account. The owner may change or end an access at any time, and a guest may leave.
- **The invitation** is made by the owner alone, with an email and an access and no text of their own. It gets an email in the language of the person's account, or in the owner's when the address has none, with the names of the owner and of the
  bot and a link, and, for an account with that address, a notification in the cabinet. The answer to the owner is the same for an address with an account and one without, in its words, its status and its time: it holds the invitation, its link and
  whether the service sends emails at all (it sends none until the emails of 16.7), never whether this address was found. An invitation made while no email goes out is never emailed later. The **link** is made again whenever the owner asks, and the one that was
  emailed stays; it works once, and ends with the invitation, which nobody but the service can make a link for. A link lets nobody in by itself: **only the active account with that confirmed email accepts**, whoever has the link. Another account is told which
  address to use, with it masked; a person without an account signs up first, and finds the invitation after, and one on the waiting list waits with it, the waiting not counted in its days.
- **An invitation ends** when it is accepted, declined or taken back, or after 14 days, and the email of a person who has no account is erased with it (a person held on the waiting list for 90 days loses it too). A second invitation to the same address takes the place of the first,
  whose link stops working. A person may decline and refuse every invitation of that owner from then on: the owner is not told, and sees their invitations wait like any. A user may send 20 invitations in a day, answered or taken back or not.
- In the cabinet, the owner's page of a bot has a **Share** window: it says in plain words, before anything is sent, what each access allows (a guest reads the settings whole, a key typed into an address or a header of a request included; the runs of an editor use the
  owner's keys and count against the owner's plan; what a manager may do, that they publish under the owner's name and that what they give stays with the bot) and, while the service sends no email, that none goes out and that the owner sends the link; it lists the people with their access, the invitations that wait (each with **Copy invitation link**) and the addresses each key of a
  data request is given for, and the owner confirms a key's new address before it is sent there. A user's bots shared with them, and the invitations that wait for their answer, are listed under **Shared with you** on the home page and on the page of the bots, and a bot of their
  own that is shared says with how many. The pages of a bot are the same for a guest, by what they may do: a viewer reads every setting as text and presses nothing that changes the bot; an editor changes the settings and sees the channels and the keys without their forms, with
  the reason; a manager has the forms of the channels, the keys and the public page of the bot (not the digest), with a note that what they give stays with the bot, and sees what guests gave; the page of the settings says who saved last and when, and a save refused for another's meanwhile tells who, keeps what was written and shows the newer settings beside it. A guest may **leave** after a question; an access that ends while a page is open leads to the list of the bots, with the reason.
- An editor changes what is posted, not where. Every run counts against the owner's plan and uses the owner's keys, whoever starts it.
- **A manager** does all that the owner does but share the bot, change or end an access, hand it over and delete it: they connect and move its channels, give its tokens and keys, and publish it. They can invite nobody and raise nobody, themselves included, and may leave. The owner may end a manager's access at any time, or change it to a lesser one, and it holds from the manager's next request. Four rules keep what is the owner's:
  - **A value that was saved is read by nobody,** a manager included: they see the last characters of a token or a key, as the owner does, and may put another value in its place. A key of a data request still goes only to the origins it was given for ([data requests](./data-requests.md)): to give it to a new address the manager types a value of their own, so a key that the owner gave cannot be sent elsewhere.
  - **What is of the owner's account stays the owner's:** the keys of the account (a manager is told that the bot uses one, and sees no hint of it), the list of the owner's Telegram bots beyond those that this bot uses, the owner's joined Telegram account, and the personal digest, which goes to the owner's own chat. A channel is connected with the manager's **own** joined Telegram account, with a Telegram bot of their own (made by the service's bot, or pasted) or one of the owner's that this bot already uses, or with a token that they type; a channel that another bot of the owner publishes to is refused as one of another account, and names no bot.
  - **What a manager gave stays with the bot** when their access ends: a channel, a token, a key. They are told so before they give the first one, and the owner sees who gave each (the name or the masked address; **a former guest** once the account is gone).
  - **Publishing is under the owner's name and by the owner's rights:** the review, a block and the right to publish are those of the owner's account, and the owner answers for a public bot by the [terms of use](./website.md#the-legal-pages). The Share window says so before the owner makes a guest a manager, and says that a public bot shows everyone the settings as they are saved, a change of an editor's included.
- **The owner is told at once**, by a notification (and by email as their choices say), when a manager publishes the bot, updates it in the library or takes it out, shows or hides the author's name, or adds or removes a channel, a token or a key: with who did it, and never a value. A manager is counted as any guest in the number of people a bot is shared with, and may switch on the notices of what goes wrong with the bot as an editor may.
- A key in a [data request](./data-requests.md#defining-a-request) is sent only to the address it was given for. When that address changes, the
  owner gives the key again.
- Each save keeps who made it. When two people edit at once, the second save is refused and nothing is lost: its author sees who saved, and what.
- **How many people** a bot may be shared with comes from the owner's [plan](./plans-and-limits.md#the-plans): 1 on Free, 3 on Plus and 10 on Pro (the numbers of Plus and Pro come with the plans of `0.3.0`), which an admin may raise for one user. The **guests and the invitations that wait count together**, whoever the address is, so the refusal says nothing of whether an address has an account; an invitation that ran out of its 14 days no longer counts, and a second invitation to an address is no second person. The limit is checked again when a person **accepts**: if the bot has as many guests as the plan allows by then, the person is told so and the invitation waits, and the owner is told nothing of it. A bot shared with a user does not count in that user's own bots.
- **A smaller plan, or a lower limit:** the guests who got the access first keep it, as many as the limit says; the others' access rests (their pages say that the bot is not available, with no reason), they are told, and it comes back, oldest first, when the plan or the limit allows it or a guest leaves. The owner may **choose who keeps the access** when their plan shrinks, on the page of [what stays active](./plans-and-limits.md#a-smaller-plan); until they choose, it is the first ones. An admin's change of a user's limits applies at once, a change of a plan within the hour.
- **What an editor is told:** what goes wrong with a bot (a run failed, a post left out, not delivered or sent in part, a bot paused after failures, a source that stopped) is told to the owner as before, and **an editor may switch the same on for a bot shared with them**, in the settings of notifications; it is off at first, a viewer has no such switch, and the editor's own choices of channels hold. The notice an editor gets has no reason in it, and nothing of the owner's keys, tokens, chats or quotas is ever told to a guest.
- **The history says who saved:** a version saved by a guest says so, and says **a former guest** once their access is gone or their account erased. The settings that a test of a draft takes carry the author of the run.
- **Ending:** an invitation whose days ran out is told to the owner on the 14th day, the same for every address (it names the address masked); an invitation to an address whose account is erased loses the address at once but lives on to its end like any other, so that the owner sees nothing that an address with no account would not show, and nobody can accept it; a person who declines after the owner's 14 days is not told to the owner. When a guest's account is erased, their access goes and what they saved stays, with no author.
- **The admins** see the guests of a bot on its page and the bots shared with a user on the user's page, and may end an access (`bots.manage`, audited), which tells the guest as the owner's ending does.

### Handing a bot over

The owner may **hand a bot over** to another user, who then owns it.

- The owner gives the other person's email and says whether they themselves stay as a manager, an editor, a viewer or not at all. The offer is an
  [invitation](#sharing-a-bot) of the bot itself: it is made, answered and ended as one is, with the same answer for an address with an account and one
  without, its **link to copy** where the service sends no email, its 14 days, and the owner may take it back at any time. The person accepts or declines in
  the cabinet, and the owner is never told whether an email has an account. One offer waits for a bot at a time: a new one takes the place of the one before,
  to whatever address, and it takes no room of the guests (the limit of guests counts people, and the offer is not one).
- The bot has to fit the new owner's plan (the number of bots, the topics, the fixed items): they are told what does not, and the offer stays. A run of the bot
  that is at work, or a resend of its posts, holds the handover back as well. A take-down or an admin's clearing that is under way is not seen by it: the posts it
  has not taken down yet stay in the channel, and the new owner cannot take them down until they give their own token. The retention period is cut to what the
  new plan allows, at each read, and the settings keep what the former owner set.
- **What goes with the bot:** its settings and their versions, its schedule, its channels with their templates, its sources (a private source that the former
  owner added is copied into the new owner's, so that it stays when the former owner's account is erased), its runs, posts and
  statistics, the posts that wait for review (the new owner decides them), and its guests (those over the new plan's number rest until it allows them). It
  all goes or none of it does, in one change of the store.
- **What does not:** no token and no key changes hands. The tokens of the channels, the keys in data requests (with the addresses they were given for) and the
  bot's own [API keys](./accounts.md#the-keys-of-a-bot) are deleted, the runs use the new owner's own keys of their account, and the personal digest is taken
  out of the settings, since it goes to the former owner's chat. A key that the owner typed into an address or a header of a request is part of the settings
  and goes: the window says so before it sends the offer. The bot is **paused** until the new owner gives what is missing and resumes it. The draft of the
  settings, which was written for the former owner's channels and keys, is dropped, and the invitations that wait end with their addresses. A bot that is in the
  bots library leaves it, since its page names the owner: the new owner publishes it again. The posts already sent are taken down, and deleted after their period, once the new owner's Telegram bot
  has the right to delete in their channel.
- **The former owner** stays as a manager, an editor, a viewer or not at all, as they chose; one who stays is the newest of the guests, and so the first to rest where the new
  plan has room for fewer. The versions they saved say a guest saved them, or a former guest once they have no access. The new owner is no guest of their own bot.
- Both are told, and the guests are told that the owner changed. **The runs made before stay counted to the former owner** (their runs of the rolling 24 hours,
  their test runs), so that a handover never gives anyone runs back; the notices of the bot, its reports and every later run are the new owner's. The handover is
  kept with the bot (who, to whom, when and what the former owner stayed as; no name or address), and goes into each person's export of their data. When the former owner's account is erased, the bot stays
  whole with its runs, which the erasure counts to the new owner.

## Language

- A bot writes its post in **Ukrainian, English or Russian**; French, German and Polish are being written and are offered to nobody until all their texts are there, the same list as the website's, so that a language the website offers is never one a bot refuses. A new bot takes its user's language, and the user may switch it. A bot in Russian
  reads the edition of Google News for Ukraine in Russian (`hl=ru`, `gl=UA`, `ceid=UA:ru`), and its first template says "Главное за {date}" and "Коротко:".
  Its language check is that of Ukrainian turned about: the letters only Ukrainian has (і, ї, є, ґ) are the sign, as ё, ы, э, ъ are for a bot in
  Ukrainian, whose check does not change. The notes on the language are for the check of a bot in Ukrainian or in Russian.
- **French, German and Polish** each have a pack like that of Russian: the instructions to the model, the summary, the dates and the weekdays in the language
  (`26 décembre` and `samedi`, `26. Dezember` and `Samstag`, `26 grudnia` and `sobota`), the names of the parts of the day, the first template ("L'essentiel du {date}",
  "Das Wichtigste vom {date}", "Najważniejsze z {date}") and the sample post of the editor. A bot reads the edition of Google News of the country the language is of (France, Germany,
  Poland: `hl=fr, gl=FR`, `hl=de, gl=DE`, `hl=pl, gl=PL`) and Bing News, once its user switches it on, the market of the language (`uk-UA`, `en-US`, `ru-UA`, `fr-FR`, `de-DE`, `pl-PL`); its model writes the queries of a topic in the language; the section of a site that a feed is looked for in is `/fr`, `/de` or `/pl`.
  **The check of the language** cannot tell these languages and English by their letters, which they share. **A post** is judged by the model's own answer on every text, with the Cyrillic
  letters the one letter that is forbidden (no Latin letter is, since names carry them). **A text a person writes into a form, the titles of a feed and a sentence** are judged without
  the model, by the common words of each language and the letters that mark it (`ąćęłńóśźż`, `äöüß`, `àâçéèêëîïôùûÿ`), where at least two words give the evidence and it is twice that of any other
  language; a text with less says nothing and gets no caution. The check of a bot in Ukrainian, English or Russian does not change. A bot in these languages is made only where they are offered.
- **Leave out media from Russia (I-94)** is an option of every bot, off until its user turns it on ([what it does](./search.md#the-search-run)).
  The making of a bot (the form of a name and a topic, and the proposal from a sentence, in the first setup too) **offers it when the bot is in Russian and
  the user is from Ukraine**. The account holds no country, so the sign is the time zone (Europe/Kyiv and its other names): the account's when its
  user chose another than the one every account starts with, else the browser's; no address of the network is looked up. Everybody finds it
  later on the bot's page of sources, whatever the language of the bot and the place of the user, with the same words, and a bot whose language turns
  Russian in its settings gets a hint that leads there, under the same rule. The field of **blocked sites** is shown in the making of a bot too, closed at first,
  and takes a whole ending such as `.ru` besides a domain.
- A new bot starts on the **default schedule** of the service: one run a day at 09:00 in its time zone, unless an admin set other times ([the defaults](./administration.md#the-pages-of-the-admin-area)). A change of the default reaches the bots made after it only; a bot that exists keeps its schedule, which its user edits.
- A new bot starts with the **search services** that an admin chose on the same page (28.7): Google News, on, and Bing News, off, unless changed, one of them always on. Both stand in its card of sources, in the edition and the market of its language, and the server gives them, by hand or from a sentence alike; a bot that exists and a copy of a public bot keep the sources they have, and its user switches either on or off whatever the default is. **Then its language's starter set** (28.9), which an admin fills on the same page and which is empty until then: the feeds in its configuration, the sites in its set of the library, each marked as given at the start on the bot's page of sources, where its user takes any off; a bot that exists and a copy of a public bot are not given it ([source library](./source-library.md#a-bot-and-the-library)).
- The language is a setting of its own, with a pack per language: the prompt, the language check and the formats of dates and numbers. More
  languages are in the [backlog](./backlog.md).
- The texts that the user writes into posts (the template's lines and the names and notes of the topics) are not translated: the forms say so, and
  caution under a field whose letters look to be of another language, without stopping a save. When the language changes, the texts of the
  template that are still the service's own are put into the new one after a question; those the user wrote stay.

## The runs

- A bot runs on its **schedule**, in its own time zone, with at least **2 hours** between two scheduled runs. Its user may also start a run now,
  or ask for a **preview**: a post written and shown in the cabinet but not published.
- A **test run** is a preview on the service's keys, for a new user with no key and no destination yet ([the test mode](./accounts.md#the-test-mode)).
  It looks at the last day, at up to the last 7 days when there is too little, and its post says which period it covers.
- The scheduled runs, the manual runs and the previews are counted together against the plan's runs, over a rolling 24 hours
  ([limits](./plans-and-limits.md#how-the-limits-are-counted)). A run that the limit refuses does not start, and its user is told.
- A bot runs one run at a time. **A run now or a preview pressed while another run of the bot is not finished is refused at once**: nothing is
  kept to start later, and the cabinet (the admin area for an admin's run now) says why by the button, naming a preview that is still being
  written. The refused press stays among the bot's runs as skipped, and counts in no limit; the cabinet never says that it started.
- **The lists of runs say what asked for each run** beside how it ended, a skipped one too: the schedule, "Run now", a preview, a test run,
  or an admin's run, so that a user tells their presses apart.
- A run moves through its stages (the search, the writing, the publishing), and a stage that fails for a passing
  reason is tried again later; a post is never published twice to the same destination.
- **A run that broke off does not keep its bot from running.** A run that no job of the service works any more (the end of a stage could not be
  recorded, or the job of the next one was lost) is found within about two hours. One that stopped between two stages goes on, unless more than
  6 hours have passed. Any other is ended: as published when its post reached a channel, else as failed, which its user is told as of any failed
  run.
- **The statistics of a bot** are on its page of runs: the news found and taken and the posts published, rejected and deleted for today, the last 7
  days and the last 30 days, each from the start of a day in the service's time zone, and per channel the posts published to it and deleted
  from it, as the [admins see them for every bot](./administration.md#what-the-admins-do-with-runs-and-posts) (the first version's `/stats` and
  `/channels`). A preview, a test run and a channel test are not counted, and nothing of another user's bot ever is.
- The user sees each run with its breakdown, and each post with its state; they can take a post down and send again one that reached no
  destination, as the admins can ([administration](./administration.md#what-the-admins-do-with-runs-and-posts)).
- A bot whose scheduled runs keep failing is paused by the service, and its user is told; the user resumes it. A bot paused by the block of its user (the admin area) stays paused after the unblock, for the user to resume.
- A user pauses and resumes a bot. An admin may pause, resume or run any bot. A bot over the limits of a smaller plan is paused as the
  user chose ([changing plans](./plans-and-limits.md#a-smaller-plan)).

## The owner's bot

The bot of the first version, with its topics, queries, excluding groups and template, is the owner's bot in the service: the
[search criteria](./search.md#search-criteria) and the [first post](./publishing.md#writing-the-post) of those files are its configuration.
