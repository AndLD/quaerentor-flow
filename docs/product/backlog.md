[← Product specification](./README.md)

# Backlog

Ideas and wishes that no plan holds yet, one section each: what is wanted, and for whom. An item that is planned leaves this file, and one that is
decided against is deleted.

## Publishing to Instagram, Facebook, Threads and X

The owner wants the posts on these networks too, one network per version, after the first version that publishes to Telegram only.

**Decided so far (the owner, 2026-12-04), for adding a network properly:**

- **What already fits:** a channel is a network and an address, a published post keeps its messages and its misses per channel, the statistics
  and the take-down work per channel, and the rendered post is neutral blocks with styles that only the Telegram adapter turns into HTML. Adding a
  network changes no stored record.
- **Named templates, shared:** a template has a name, and each channel names the template it uses; one template serves channels of several
  networks. Networks that need an image (Instagram) share a template that has one, and the others keep theirs.
- **What a network can do, checked at start:** each network states what it needs and allows (an image required, links that open, the length
  of a post, the styles it shows, whether its API can delete). A channel whose template does not fit its network stops the start with an error
  that names both, so a misfit is seen before a run.
- **Rendering per network:** the post is composed once and rendered for each network from its template and its abilities; a style a network
  cannot show falls back to plain text; the configurations of the owner-edited files hold no markup of any network (8.6, 8.7).
- **Channels in the configuration:** every channel with its network, address, credentials and template, in place of `TELEGRAM_CHANNELS`, and a
  publisher that sends to each through its network's adapter; one channel that fails does not stop the others, as now.
- **Deletion:** where a network's API cannot delete, the take-down and the deletion after the retention period record "this network cannot
  delete" for that channel and do not retry it.
- **In the service:** a bot's destinations, each a channel with its own template, are a user's ([a user's bot](./bots.md#the-configuration)); a
  new network adds its kind of destination.

## Video for YouTube and TikTok

The owner wants a video generated from the news and published to YouTube and TikTok. It is a later wish than the other networks.

## An AI agent that writes the API configuration of a fixed item

A user who adds a fixed item to a template (an item of a topic filled by its own data, such as the NBU's exchange rates, task 8.6) should not wait
for someone to write its API configuration by hand. The owner wants an agent that writes it: from the item's text and description it finds a
suitable public API, writes the configuration that 8.6's generic runner executes, runs it once on the spot, and keeps it only when the values pass
their checks; when no API fits, it writes a search configuration instead (task 8.7).

**Depends on, not part of it:** news-bot as a service for many users, which the owner plans and which other work, not yet planned, provides
before this item is promoted: the users' accounts, the storage of each user's templates and configurations, and the guards that requests
described by users need (public HTTPS addresses only, the users' keys stored encrypted). This item uses that storage and those guards; it does not
build them. Not planned in any release (the owner's decision of 2026-12-04).

## Google News links resolved to the article's own address, and each kept item's description

Formerly task 8.4 of the plan (the id is not reused). Google Items (task 8.2) link to Google's page under the outlet's name; the owner wanted,
on request and off by default, the kept items' links resolved to the article's own address (so the same-link check also matches an article found
by Tavily or an RSS feed) and each kept item's description (the article page's `og:description`) given to the writing of the summary and the
highlights.

**Why it waits:** a Google News link answers Google's page, not a redirect, and the article's address comes only from Google's undocumented
internal endpoint `batchexecute`, which the page itself calls; the agent runtime refused a probe of it, and the description needs that address
too (8.4's log on the branch of draft pull request #125, 2026-12-05). The owner dropped it from `0.1.0` on 2026-12-04 (flow 1's log, decision
D3): Google's links stay as 8.2 publishes them. Not planned in any release.

**Options named for later:** calling that endpoint, with the owner's explicit permission (stated in design record 0001 with the feed's terms);
or matching a Google item to the same article found by another source (Tavily, an outlet's RSS feed) by its title, and taking that source's
address and text.

## A daily limit of Tavily's searches

Formerly issue I-24 of the plan (the id is not reused). A run sends Tavily 12 searches, so the six runs a day that the owner set on 2026-12-06 need about
2,160 a month, and the free plan has 1,000; two runs a day need about 740. When the searches are spent, Tavily fails and the runs go on with the other
sources.

**Why it waits:** six runs a day are only for the tests of the first version (the owner's decision of 2026-12-08). It matters if more than two runs a day
stay.

**Measured on the VM (2026-12-05 to 09):** Tavily found nothing in the stored runs that searched 10 hours or less, and at most 19 items in the longer ones, so
in runs every 3 hours its searches bring nothing.

**The option named for later:** a setting `searchesPerDay` of Tavily in the sources file, counted from the stored runs; a run whose searches would pass it
leaves Tavily out and says so in `/breakdown`.

## A stricter selection: no previews of matches, how-to guides and legal questions and answers

The excluding group "Довідкове та рекламне" (issue I-23) keeps tables, schedules, broadcasts and reviews of goods out of the post. In the run of 2026-12-09
00:46 on the VM it dropped nothing, and the post listed three kinds of articles with no new fact, decision or date:

- a preview of a match: "Колос – Полісся. Прогноз і анонс на матч чемпіонату України";
- a how-to guide: "Особистий кабінет пацієнта в Україні: які послуги можна отримати онлайн";
- a legal question and answer: "Дружина в декреті, а чоловіка мобілізують: чи можна отримати відстрочку".

**Why it waits:** the owner keeps the selection as it is for now (2026-12-09). Not planned in any release.

**The option named for later:** the words of the group in `config/search-criteria.json` name these three kinds, checked with these titles and with news that
must stay by `test:manual selection-reference`. The risk is that stricter words also drop a useful article on mobilisation or payments.

## The history of a bot's settings, with a restore

A user wants to see the earlier versions of a bot's configuration and bring one back. Every save already makes a version
([a user's bot](./bots.md#the-configuration)); the history and the restore are later than the service's first version (the owner, 2026-12-10).

## Presets of bots

A user wants to start a bot from a ready preset (a subject, its topics, queries and template) rather than from nothing (the owner, 2026-12-10).

## Scrapers of given platforms

A bot gathers from the search, the feeds and its user's data requests; scrapers of given platforms (shops, ticket sites) come later
(the owner, 2026-12-10).

## More languages

More languages of the website and of the posts beyond Ukrainian, English, Russian, French, German and Polish, which the service has ([phase 26](../development-plan/phases/phase-26-more-languages/README.md)), each a new pack of its language ([a user's bot](./bots.md#language))
(the owner, 2026-12-10; Russian left this list on 2026-12-19, French, German and Polish on 2026-12-25).

## A public status page

A public page of the service's health and incidents, for the users; the incidents stay on the admin page until then (the owner, 2026-12-11).

## A summary of an incident by the model

A few plain sentences on an incident for the admin, written by the language model from what the service recorded; the severity stays with the rules (put off by the owner, 2026-12-31).

## Readers invited by users

A user invites [readers](./readers.md) to their own bots, within a limit of their plan and on their own keys. A reader then knows no admin, so the first message of
the service's Telegram bot has one button to stop, and leads to the [address of support](./support.md#the-address-of-support) (the owner, 2026-12-28; admins alone invite in the first version).
