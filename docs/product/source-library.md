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
- A source a user adds joins the library **anonymously**, unless the user marks it **private**: a private source serves that user's bots alone.
  A source the library already holds is the same entry for the next user who adds it. A feed is read over HTTPS only, under the guards of the
  [data requests](./data-requests.md#the-guards).
- A source is suggested to other bots only once an admin approves it, or once several bots (three) use it. The user who added it is told when it is
  approved or rejected.
- A bot keeps its own set of sources, and its own preferences of outlets: blocked and preferred.
- In the cabinet a bot's user chooses them, searching the library by words and tags, or adds their own: a **feed** is saved in the bot's
  configuration (one feed a site), and a **site** in the bot's set, known by its registrable domain. Every run reads the feeds; the web search
  prefers the sites. Taking a source from a bot leaves it in the library.

## The admins

The admins keep the sources, the feeds and their tags, review the sources that wait for approval, and keep the outlets
([administration](./administration.md#the-library-of-sources)). An admin may approve or reject any entry again, and an entry the library suggests is one that is approved, or that several bots use, and not a feed that stopped answering.
