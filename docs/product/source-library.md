[← Product specification](./README.md)

# The library of sources

The **library of sources** is shared by the whole service: the sources (domains and feeds) and the outlets that every bot uses or finds, each
with its tags. How a run uses a source is in [search](./search.md#the-search-run).

## What it holds

- Each source and outlet has **tags**: its topic, its country, its language and its kind of content.
- A new source's tags are proposed by the language model, with the key of the user who added it, and the admins correct them.
- A periodic check marks the feeds that stopped answering. The user of a bot that uses one is told ([notifications](./notifications.md#for-a-user)).

## A bot and the library

- A new bot is offered **suggested sets** of sources from the library, by its topics, region and language; or its user adds sources of their
  own only.
- **A new bot is also given a starter set** (28.9): the sources that an admin put in the set of the bot's language, with its search services, empty until an admin fills it ([administration](./administration.md#the-pages-of-the-admin-area)). Only a public entry that an admin **approved** is given, and a feed that stopped answering is left out; the bot's page of sources marks each as **given at the start**, and its user takes any of them off. **It is no choice of the user:** a source given so does not count among the users that make a source suggested to others, as a copy of a public bot does not.
- A source a user adds joins the library **anonymously**, unless the user marks it **private**: a private source serves that user's bots alone.
  A source the library already holds is the same entry for the next user who adds it. A feed is read over HTTPS only, under the guards of the
  [data requests](./data-requests.md#the-guards).
- A source is suggested to other bots only once an admin approves it, or once three different users have chosen it: **each user counts once, however many bots they have** (one who makes three bots, or duplicates their own bot, is one), **a source that the service gave a bot at its start is no choice** (the starter sets, 28.9), and **a copy of a public bot is no choice** (it took what its original chose), so a user who has only a copy does not count. A source that the user of a copy adds to it by hand does not count either (the copy cannot be told from a bot made by hand once it is changed). The user who added it is told when it is
  approved or rejected. **The name that a user typed is shown to others only once an admin approves the source:** until then every other user sees the site of its address (I-206), in the library and wherever a source is suggested; its own user sees their name for it.
- A bot keeps its own set of sources, and its own preferences of outlets: blocked and preferred.
- A user may mark any source of a bot **private**, and take the mark off ([below](#a-private-source-of-a-bot)). **Only that mark makes a source private on a bot;** the approval of an admin decides only whether an entry is suggested to others and joins the library, and does not decide what a bot's public page shows or its copy takes (I-201).
- In the cabinet a bot's user chooses them, searching the library by words and tags, or adds their own: a **feed** is saved in the bot's
  configuration (one feed a site), and a **site** in the bot's set, known by its registrable domain. Every run reads the feeds; the web search
  prefers the sites. Taking a source from a bot leaves it in the library.

## The admins

The admins keep the sources, the feeds and their tags, review the sources that wait for approval, and keep the outlets
([administration](./administration.md#the-library-of-sources)). An admin may approve or reject any entry again, and an entry the library suggests is one that is approved, or that three different users chose (the copies of public bots and several bots of one user are not counted), and not a feed that stopped answering. The page counts every bot that uses an entry, the copies too, and a source that only a copy shares with its user's bot does not become private with the bot's mark.

## A private source of a bot

Each source of a bot has a checkbox **"Private"** on the bot's page of sources, off for a new one, which can be switched on and off at any time, on a public bot too. The mark belongs to the bot's use of the source, not to the bot's settings, so a bot with no private source is saved as before.

- **What it hides.** A private source is not on the bot's [public page](./bots-library.md#the-public-page-of-a-bot), is not copied and is not counted or said to exist by any open route; the bot reads it as before. It is hidden in the configuration alone: its news still stand, with their links, in the posts of the public run history, which is not filtered. A note beside the checkbox says so, and leads to the setting that hides the whole history, on the cabinet's page "Bots library".
- **One meaning with the library.** The source the user added is one with its entry. Switched on, the entry is private too when nobody reviewed it and no other bot uses it: it is offered to no one. Switched off, it joins the library anonymously as a new entry and waits for the review, as a new one. For a source taken from the library the mark hides only that this bot uses it. An entry that others use already, or that an admin approved, stays in the library, and the page says so. A source that was private (the entry) shows the mark on, and stays private until the user switches it off. **An admin's decision never undoes the mark (I-213):** an approval, a rejection, the switch of an outlet and an edit of the name, the address or the tags are each written only when the entry is still as the admin read it, in one conditional write, so a source that its user marked private at the same moment stays private, with its name and address as they were, and the admin gets the answer of an entry that is not there; two admins at once, the second gets a conflict. The user is told after the write and only when it was made, so no notice speaks of a decision that was refused; when the telling fails, the decision stands. The other order stays: a source approved first stays in the library, and the mark hides it on the user's bot only.
- **Taking new sites by itself (28.8).** The sites that a bot's runs find become its own only while the bot's checkbox "Add new sources by itself" **and** the service's switch (admin page Search) are on, both on at first; see [the search](./search.md#the-search-run). A site that its user took off the bot is not added again by the runs, with both on too. What a bot has stays whatever the two say.
- **Nothing else makes it private (I-201).** The cabinet says "Private" by this bot's own use of the source and looks through no other source of the user, so a source that the user keeps private on another bot or in their own list does not make the same source private here; and the public page, the snapshot and a copy hold every other source of the bot, approved, waiting for the review or rejected, chosen or found by the runs. A rejection keeps a source out of the library of sources and does nothing else here. **Private wins by address:** where a bot holds the same address twice, once private and once not, or the runs found the site of a feed that the user keeps private, the page, the snapshot and the copy leave all of them out, and the cabinet says "Private" for them as the publishing reads them. The name that another person typed for a source that no admin approved is shown to no one but them: the cabinet of any other user, the page and the copy give the site of its address instead. **While an update waits for an admin's review (I-210),** a source that is marked private leaves the snapshot that waits at once, in the transaction of the mark, so that the approval does not publish it; the snapshot that is public stays as it was until the next update.
- **The public page follows the bot's next update in the library** (I-199): a change of the mark is a difference that the update carries.
