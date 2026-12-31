[← Product specification](./README.md)

# Search

How a [bot](./bots.md) finds the items it publishes. Everything here holds for each bot on its own: its criteria, its sources, its schedule and its
time window are the bot's, set by its user in the [cabinet](./accounts.md#the-cabinet), and its search and its language model use the user's
own [keys](./accounts.md#the-api-keys). The defaults and
examples below (Ukrainian, Kyiv time, the outlets) are those of the owner's bot.

## The search run

- A **search run** asks an AI service that can search the web for items that match the [search criteria](#search-criteria), and keeps the
  items it returns as **items**.
- A run asks every enabled **source** of the search: a service or feed that finds items for a query, the web search through Tavily first.
  A bot's sources are its set from the [library of sources](./source-library.md), each with its id, its kind, whether it is enabled, and its own
  settings: for Tavily, its budget of searches a run, the outlets it searches and the language of its results. Every enabled source answers
  every query of a run. The same link found by several
  sources is one candidate, which keeps the ids of every source that found it (`foundBy`); the item taken from it keeps them too.
- The bot's user switches a source of the bot off and on, and an admin switches a source of the library off for every bot
  ([administration](./administration.md#what-the-admins-do-with-runs-and-posts)); a switch applies from the next run.
- A source gives a run at most a configurable number of candidates, shared evenly by the queries, so that the selection stays within the free
  tier of the AI service. The library and the bot list **blocked domains**: no source ever uses an item from one of them or from its subdomains.
- **Media of Russia can be left out (I-94).** The bot's option "Leave out media from Russia" is off until its user turns it on, and a bot stored
  before it has it off. Under it stands the reason in plain words: Google News in Russian also shows media from Russia, and Ukraine blocks
  access to many of them because of the war. On, **every** item from an address of Russia is dropped from **every** source of the bot (Google News,
  Tavily and the feeds) and no outlet of Russia that its runs find is used, **with no judgement of any outlet**: the rule is where an outlet
  belongs, never what it says. An address belongs to Russia when it ends in `.ru`, `.su` or `.рф`, or when it is, or lies under, an outlet of the
  service's list of outlets of Russia under another ending (`eadaily.com`, say); the list gives for each name the plain fact it stands on and
  where that is written, and holds no outlet whose country could not be established. It is a setting of its own and not names written into the user's list, so the service's
  list may grow without a change of any bot, and turning it off brings everything back. **The user's own word goes before it:** a site or a feed that
  the user added by hand is read while the option is on, and the page of sources says so beside it; and a site or a whole ending (`.ru`) that the user
  blocked by hand stays blocked, for a bot in any language, a blocked address going first. The page of each run counts the links the option left out, so that an empty post is understood.
- **Tavily's outlets and language are optional.** With a list of outlets, Tavily prefers them and still searches the others;
  an empty list, with no active outlet, sends none.
  With a language (`uk`), Tavily prefers results in it, and when the language is strict it returns only results in it; with none, it is
  asked for no language. The owner's bot asks for Ukrainian, strict, and lists no outlet. A result whose link is the page of a section, a
  tag or an archive rather than an article is dropped.
- **Google News' RSS feed** of the Ukrainian edition is a source too (`google-news-rss`, on in a new bot unless an admin chose otherwise on the page Defaults, 28.7, and switched on or off by the bot's user in its sources). Each query is one request of the feed for the run's days in the bot's edition (`hl`, `gl`, `ceid`), sent through the door of the outside
  sources, which keeps 2 to 3 seconds (drawn at random for each request) between two requests of the service, whoever sends them, and tries a refused or lost request again by one rule (below). An item is its title without the outlet's name Google adds, Google's link, the outlet's domain
  and its time; it has no text, so the selection judges the title and the outlet. The post links it as any item: the outlet's domain is the
  link's text, and Google's link its address. The same article keeps the same Google link, so the same-link check holds for it. A search that failed
  all its tries is left out alone, and the source's failure is the end of the source for the run (below). The feed is unofficial: its terms allow personal, non-commercial use,
  a risk the owner accepts ([record 0001](../development-plan/cross-cutting/decisions/0001-search-selection-and-budget.md)).
- **Bing News' RSS feed** is a second search of the news of the world (`bing-news-rss`, 28.6), with no key, **off in a new bot until an admin chooses otherwise** (the page Defaults, 28.7: a new bot has Google News on and Bing News off at first, both in its card, and an admin may switch either, one staying on; a bot that exists and a copy of a public bot keep their own) and **until its user switches it on** in the sources of the criteria,
  where it stands beside Google News and the text calls it an addition: it finds less (7 to 12 items a search where Google News gave 55 in a try of 2026-12-30). Each query is one request,
  `GET https://www.bing.com/news/search?q=<the words of the query>&format=rss&setmkt=<market>&qft=interval="<age>"`, sent through the door as the source `bing-news`, with the same limit by
  default as Google News (2 to 3 seconds, drawn at random) and the same tries. **What leaves for Bing is the words of the query, the market and the age, and nothing else:** no key, no cookie, no
  name, no email, nothing of a user or of a bot, from the address of the machine that reads (the main server, or a fetching server that is given the source). The **market** follows the language of the posts:
  `uk-UA`, `en-US`, `ru-UA` (Russian in Ukraine, as the edition of Google News is), `fr-FR`, `de-DE` and `pl-PL`, each found by a search of it against the real feed. The **age** is the smallest that holds the
  run's window (24 hours, a week or a month), and **each item is held to the window by its own date**, since the feed brings old items too. An item is its title, its snippet as the summary and its time; the feed's link
  leads through Bing and carries the article's own address (`url=`), which is **taken as the item's link, checked as any address from outside** (http or https, no credentials, a public name or number, never Bing itself,
  at most 2048 characters), so that the post links the article, its host is the outlet and the same article from another source (a feed, Tavily) is the same link and is taken once. **An item without such an address,
  or with no date, is left out.** A web page in place of the feed is taken as a refusal, as Google News' is. The terms of the feed allow personal, non-commercial use, as those of Google News do: a risk the owner accepts
  ([R28](../development-plan/cross-cutting/risk-register.md)). The name "Bing News" is a proper name and is never translated.
- **The door of the outside sources** ([record 0015](../development-plan/cross-cutting/decisions/0015-reading-from-outside.md)): a request
  that reads from outside names its source (`google-news`, or the host asked) and how long it may wait for its turn, and gets the answer or the
  reason that there is none. A source has a limit: a pause between two requests (a range, each pause drawn within it), a number in a minute and in
  an hour, and how many at once, each of them possibly off; the turns are kept in Redis, so the API and every runner share one limit, in the order
  asked, counted for each source and public address. A source with no limit goes at once and costs no call of Redis. By default every limit is
  off but those of Google News and of Bing News, 2 to 3 seconds; the pause of `requestSpacingMs` in a bot's settings is read no more. With Redis away, the limits hold within each process alone. **Every read goes through the door** (28.3): Google News, a bot's feeds (each host is a source), Tavily (a source of its own, counted for each key), the users' data requests and the tests of their editor, the hourly check of the library's feeds and the search for an outlet's feed. What goes around it on purpose is only the language model, the sending of posts, the sign-in, the emails, the files and the check of a user's key when it is saved: each is listed with its reason in the code, and a check of the repository refuses any other request that reads from outside. Their limits are off, so no run is slower. A feed that fails is tried again as any source is; a user's POST is still tried once and a test of a data request, which a person waits for, too; Tavily's own four tries are gone, and a key of Tavily that is spent (432) is told as before and not tried again. A request with a user's key is read by the main server alone, and so is a feed whose address may hold one (a query, a user, or a long token in its path). The bodies of the feeds that a process reads at once are bound at twelve.
- **The tries at the door** (28.2): the number of tries belongs to the source, 1 to 5, 3 by default (an admin changes it from 28.5), the first request counted.
  A **429**, or a **503 that names a wait**, pauses the source at that address for **every bot**, for the time named or else 30 seconds, then 2 minutes, then 4 and 8, each drawn
  within a tenth (a time that a site names is kept, up to an hour), and the request is tried again once the pause has passed. A **timeout, a lost connection or another 5xx**
  is tried again after 2 and then 8 seconds, then 16 and 32. A **success that is not what was asked for**, a web page or a cut text in place of a feed, is tried again as a lost
  connection; **from Google News and from Bing News as a 429**, since there it means a refusal. A **401, 403, 404, 451**, a guard's refusal and a user's **POST** are never tried again. A try again
  goes to the server that sent the first and never to another address. A **feed with no items** is a true answer: it is counted, and not tried again. A search that failed all its
  tries is **left out alone**, and the run goes on with the next search of the source; the source **ends for the run** after three failed searches in a row, or when the run has waited
  ten minutes for it in all **after refusals and failures** (the wait for a turn is never counted), and a source that left searches out and answered none has ended too. The run's page
  says how many searches of a source were left out and why; the alarm of a source is raised when it ended, not for one search. The search stage takes up to 24 runs at once, so that
  runs waiting for a paused source do not hold up the runs of bots that do not use it.
- **The outlets' own feeds** (RSS 2.0 or Atom) are a source too (`rss`, the feeds of the bot's set, each an outlet's `domain` and its feed's `url`). A feed has no search: a run reads each feed
  once and gives each query the items published in its window whose title or summary has one of the query's terms: the words of its topic,
  and the words of the query whose root no other topic's queries have (the country every query names picks nothing). The case and the
  inflection of a word do not matter. An item is its title, the article's own link and host, its summary without markup, cut to 500
  characters, and its time; its `foundBy` is `rss:<domain>`, so `/breakdown` shows each feed. A feed that fails is logged and left out of the
  run; the source fails only when every feed does. Comments that a site adds after the end of its feed do not matter; a feed that is cut off
  is refused. **A bot with no source of feeds in its settings** still reads the feeds of the sites its runs found (I-239): each run makes a source of feeds for it, switched on, with the numbers
  that a new source gets (`maxCandidates` 30, named `rss`, or `rss-2` and so on when another source has that id), no feed of its own, and **nothing is written into the bot's settings**, so no version is made. A run
  with no found feed makes none. A source of feeds that its user switched off stays off, and the found feeds with it; a bot that has one switched on reads as it did. The run goes on with the feeds when its other sources
  all fail. The found feeds are read through the door like any feed, at most twelve bodies at once in a process.
- **The outlets the runs find.** After each run, an outlet whose items the selection kept (kept, the same event, or taken) in at least the
  service's number of runs (`outlets.minKeptRuns`, 3) becomes an **active** outlet, stored with its topics and in how many runs it was
  kept, and with the id of the run that added it, by which it goes when that run is [cleared](./administration.md#clearing-a-run), up to `outlets.maxAdded` (30) outlets added this way, never one of the `blocked` domains nor of `outlets.neverAdd` (an aggregator,
  shipped with `ukr.net`, whose items still come with the search). It comes from the records of the
  candidates, with no search of its own. An outlet is known by its registrable domain, by the public suffix list
  (`odesa.novyny.live` is `novyny.live`, `expert.in.ua` is itself): its subdomains count for it, and blocking it covers them. The outlet joins the
  [library](./source-library.md) as a source that the bot's user added, and each bot counts its own runs and has its own cap. A feed that several outlets or the bot's set name is read once a run. Feeds are searched in one place (unless
  `outlets.findFeeds` is false): for an outlet when a run adds it, and again once a week for each active outlet that has no feed or whose feed
  failed in the last week (checked every hour, so an outlet never searched is searched within an hour), or when an admin asks. A feed that works is not replaced, nor one an admin added or removed; an outlet whose feed the bot
  lists is never searched, as the bot's feed is the one read. One search serves every bot. Each request of it, and each reading of a feed, goes
  through the guards of the [data requests](./data-requests.md#the-guards), so a feed over HTTP is never taken. The search asks what the homepage names (its `<link rel="alternate">` of RSS or Atom,
  and its ordinary links to the same site whose address holds `rss`, `feed` or `atom`) and the usual paths (`/rss`, `/feed`, `/rss/all`,
  `/rss/all.rss`, `/rss.xml`, `/feed.xml`, `/xml/rss.xml`), also when the homepage cannot be read; an address named with `rus` or `ru` is tried
  under its Ukrainian name too for a bot in Ukrainian (and one named `ukr`, `uk` or `ua`, under its Russian name for a bot in Russian), and when no feed found is in the bot's language, the same paths under `/uk`, `/en` or `/ru`. Of the
  feeds that answer it takes one whose titles are in the language of the bot that found the outlet first (by their letters) over any other, then the one with the most items; it makes the outlet a feed of the `rss` source,
  beside the library's. With none, the outlet keeps why: the site refused its homepage or an address it names (a refusal is never worked
  around), or no feed was found. Tavily's `include_domains` are the bot's preferred
  domains and the active outlets, with `include_domains_mode: prefer`, so the search still finds outlets not listed yet; with none, it sends
  no domains. The admins see the outlets a run added in the [library](./source-library.md); an outlet switched off by an admin is used by
  no source and never added again. A failure here is logged and never fails the run.
- **Taking them by itself can be stopped (28.8).** Two settings say whether the runs take new sites by themselves, both **on** at first and for every bot that exists, so nothing changes until somebody switches one off. **The bot's own checkbox** "Add new sources by itself" is on the page of the bot's sources (`outlets.addByItself` of its settings), is changed by whoever may change the bot's sources, a guest who edits included, and is a new version of the settings like any other. **The service's switch** is one setting for all of them, on the admin page Search above the outlets, changed with `outlets.manage` and told in the audit log (`outlets.take_sources`); **it wins over the checkbox**, which says so, shows the bot's own choice and cannot be changed while the switch is off, and the choice is kept and works again when the switch is on. Either setting off, a run adds no site and no feed is searched for the sites that the bot has (for the bot's own checkbox from the bot's next run, which a run takes as the settings were when it started; the hourly search does nothing at all while the service's switch is off); it **takes nothing away**: the sites that the bot has stay and are counted, the feeds that are known are read, the found feeds of a bot with no source of feeds included, the user still adds sources by hand, and a starter set of sources is no adoption, as it is given once, when the bot is made. **A site that its user took off the bot is never added again by the runs**, whatever the two settings say: it is kept by the bot (`bot_dismissed_outlets`), apart from its settings (until 28.8 the runs added it again once it was kept in enough of them); a site that went with an erased run was not taken off by its user and may be added again. A public bot that follows its sources by itself, and a copy, which starts with the checkbox on as its source has it, follow the same rules.
- A source that fails does not fail the run: it is logged, asked no more in that run, and named in the answer to a manual run and in the
  breakdown of the run. The run fails only when every enabled source fails, or when no source is enabled.
- Search runs follow the bot's **schedule**, in its time zone, set by its user within the [limits](./plans-and-limits.md#how-the-limits-are-counted);
  the owner's bot runs **twice a day, at 07:00 and 16:00 Kyiv time**. A change takes effect at once.
- The bot's user, or an admin, can **pause** the bot and **resume** it, and can **start a run now**, outside the schedule and also while it is
  paused ([a user's bot](./bots.md#the-runs)). A run started this way is the same as a scheduled one, its time
  window included, and is marked as manual. Only one run of a bot works at a time.
- Each run looks only at items published inside its **time window**: from the end of the previous run's window up to the start of this run. A
  run therefore never picks up old items again.
- The time window is never longer than the **look-back limit**, configurable and 24 hours by default. The first run looks back over the whole
  limit; a run after a gap (the service was down, or runs failed) covers the whole gap up to the limit, and items older than that are not taken.
- An item is never taken twice. Two items are the same story when they share a link or when they report the same event, from the same
  source or from different ones; the story becomes one item. This holds inside a run and across runs.
- A run that fails leaves the window of the last successful run in place, so the next run covers the missed span.
- **An overload of the language model does not fail a run at once.** When neither model can answer the selection or the grouping by event (both
  spent their tries on an overload, a rate limit or a timeout), the run keeps the candidates it found and asks that stage again **10 minutes**
  later, and once more **15 minutes** after that, about 25 minutes after the first failure; a later try that would start at or after the next
  scheduled run is not made. Only then does the run fail, its reason saying how many later tries it made, and a scheduled run tells the bot's user
  as before. Each later try is logged; a stop of 0.1.x during the wait fails the run,
  while the service keeps the later try over its own restart and makes it then. Every request to the language model is logged
  with the status of each of its tries, the version of the model that answered, and its tokens (the prompt, the answer, the thinking and the
  total, as Gemini counts them).
- **A few mistakes in an answer of the language model do not fail a run.** The model names the items by short references, and in a long answer
  some are wrong. In the grouping by event: a stored item named among the new ones counts as the event's stored item when it has no other; a
  reference to nothing is left out; an item named in two events stays in the first; an event left with no new item is left out; and an item in no
  event is an event of its own. In the selection: a judgement of nothing is left out, of an item judged twice the first counts, and an item with
  no judgement, or with one that names no topic, importance or excluding group, is not taken in this run. An answer is refused only when more
  than a **fifth** of the new items has no place or no judgement: it is asked for once more, then of the second model when there is one, and only
  then the run fails, with the reason. What was corrected is logged.
- A run records each **candidate** it found and what became of it: the topic whose search found it, its title, link, source and publication
  time, the sources that found it, and its fate: dropped as the same link, excluded (with the group of the excluding words), out of scope, left
  without a judgement, dropped as the same event, or taken (with its topic and importance). A run that fails records the fate each candidate reached. These records are kept apart from the items
  items, so a dropped link never stops a later run from taking it, and they only explain a run: the bot's user and the admins read them as the
  [breakdown of a run](./administration.md#what-the-admins-do-with-runs-and-posts). The record is always made and cannot be switched off: the writing stage reads
  the candidates the search recorded, so the record is the hand-over between the two (`0.1.1` could switch it off, because its stages shared memory). The
  clean-up of the records of the **finished** runs that began more than a configurable age ago (30 days by default) is **off by default**: the
  runner's `CANDIDATES_CLEANUP_ENABLED=true` turns it on and `CANDIDATES_CLEANUP_DAYS` sets the age, and it runs with the hourly maintenance
  (I-116). A run still at work keeps its records. The breakdown of a cleaned run says that nothing was recorded for it, its items and posts stay, and the
  count of the candidates found in the statistics, and the outlets the library proposes from the runs that kept them, hold what is left.

## Search criteria

The **search criteria** are the bot's, set by its user in the cabinet without a change of the product. They hold the topics to include,
the words that exclude an item, and the scope. The criteria below are the owner's bot's.

**Scope.** Only news about Ukraine, international news included when it concerns Ukraine.

### Topics to include

- **Economy, finance, IT and the world:** економіка, курс валют, НБУ, інфляція, податки, єРобота, гранти, соцвиплати, пенсії, МВФ, Євросоюз,
  інвестиції, відбудова, IT, технології, стартап, Дія.City.
- **Armed forces, weapons and international aid:** ЗСУ, озброєння, пакет допомоги, снаряди, техніка, ППО (as a system or a delivery), оборонний
  бюджет, ВПК, Рамштайн.
- **Mobilisation and military registration:** мобілізація, ТЦК, Резерв+, Оберіг, повістка, відстрочка, бронювання, ВЛК, військовий облік,
  штрафи ТЦК, рекрутинг.
- **Public services and laws:** Дія, перетин кордону, закон, реформа, освіта, медицина, НСЗУ, ЦНАП.
- **Infrastructure and transport (national):** Укрзалізниця, поїзд, новий маршрут, ремонт доріг, пункт пропуску, черга на кордоні, тарифи,
  комунальні послуги.
- **Energy and daily life:** графік відключень, Укренерго, ДТЕК, світло, опалювальний сезон, енергоефективність, субсидії.
- **Culture and sport:** кіно, прем'єра, музика, спорт, перемога, чемпіонат.
- **Local news of Ukraine's big cities (Kyiv, Kharkiv, Dnipro, Lviv, Odesa, Kryvyi Rih and the other big cities), only changes that affect the whole city:**
  - cities and their councils: Київ, Харків, Дніпро, Львів, Одеса, Кривий Ріг, великі міста, Київрада, Харківська міськрада, Дніпровська міськрада,
    Львівська міськрада, Одеська міськрада, Криворізька міськрада, міськрада, рішення, сесія, бюджет міста;
  - systemic changes: вартість проїзду, зміна тарифів, відкриття мосту, нова станція, міська програма, єВідновлення, нові графіки,
    перейменування.

### Queries of the search

Each topic (each part, for local news) has one or more **queries**: a few Ukrainian words about one subject, which the search sends as they
are. The words of a topic above are what the selection judges an item by; they are never sent to the search, because a long list of words
finds mostly international news in English. Each query is one search of each source, and a run makes at most the searches of the bot's
budget (12 for the owner's bot), so the queries of all topics together stay within it. The owner's bot's queries are, for
example, `енергетика відключення світла Україна` for energy and `мобілізація ТЦК Україна` for mobilisation.

### Words that exclude an item

An item that is about any of these is never taken, even when it matches a topic.

- **Shelling and alerts:** обстріл, тривога, приліт, ракета, шахед, дрон, БПЛА, вибухи, руйнування, уламки, КАБ, балістика. "ППО" is not an
  excluding word, so that news about air-defence systems delivered by partners is kept.
- **The front and combat:** фронт, наступ, оборона, штурм, позиції, бої, втрати, зведення, Генштаб, окупація.
- **Local noise and trifles:** афіша, виставка, концерт, фестиваль, відкриття кафе, ДТП, погода, гороскоп, аварія на мережі, прорив труби,
  тимчасово призупинено.
- **Reference and advertising:** schedules, tables and broadcasts of matches (the result of a match of a Ukrainian team stays), rankings and
  reviews of goods, advertising articles, and advice with no new fact, decision or date.

The excluding words are judged by the meaning of the item, not by the words it contains: an item is excluded when it is about one of these
topics, and kept when it only mentions one in passing. A report of a shelling is excluded; news of an aid package that mentions a past attack
is kept.

The instructions to the language model assume nothing about what a bot gathers or in which language it writes: the language comes from the
bot's [language](./bots.md#language), and what it gathers and for whom from its description, its topics and its excluding words, which go
to the model as data. How much an item matters is rated on a general scale, from 1 to 5, by what it means to the readers the description
names; a description may say how to rate, and the owner's bot's does.
