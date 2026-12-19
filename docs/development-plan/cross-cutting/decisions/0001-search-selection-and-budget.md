[← Design records](./README.md)

# 0001 — How the criteria become searches, and how the model selects, deduplicates and ranks within the free tiers

**Status:** accepted · **Date:** 2026-12-02 · **Deciders:** the orchestrator of flow 1 (accepts), the owner (reviews its digest)

## Context

A search run ([news search](../../../product/search.md)) turns the owner's search criteria into web searches inside its time window,
keeps the items in scope that are not about an excluding topic, gives each one topic and an importance, and takes each story once, by link
and by event, inside a run and across runs. Tasks 3.2–3.6 build it; they need the queries, the Tavily parameters, the Gemini model and the
shape of its answers, the test of "the same event", and a budget per run. The limits:

- **Tavily, free plan:** 1,000 credits a month; a `basic` search costs 1 credit, `advanced` 2; at most 20 results a request; 100 requests a
  minute. Date filters `start_date` and `end_date` take whole days (`YYYY-MM-DD`); `topic: "news"` returns `published_date` (marked beta).
  Read from the Tavily documentation (search endpoint, credits, rate limits) on 2026-12-02.
- **Gemini, free tier:** Google does not publish the numbers; reports of AI Studio's rate-limit page in late 2026 give about 5 requests a
  minute and **20 a day** for the Flash models, about 15 a minute and 500 a day for Flash-Lite, and none for Pro. The quotas change without
  notice ([R2](../risk-register.md)), so the budget must hold under the tightest reading.
- Two runs a day by default (about 62 a month). The post of each run uses the model too ([publishing](../../../product/publishing.md#writing-the-post)):
  writing, the language check, and at most one correction and second check.
- The criteria today have 8 topics, one of them in 2 parts: **9 placements** (`IncludedTopic`), each with its words.
- What is in place: `normalizeLink`, `takeNewsItem` (a finite `importance`, higher is more important), and `NewsItemRepository.addNew` and
  `publishedSince`.

## Options

**Queries**

1. **One query for the whole criteria** — 1 credit a run; 20 results cannot cover 9 topics, and the words of all topics do not fit one query.
2. **One query per placement** — 9 credits a run, about 560 a month; each topic gets its own 20 results.
3. **Several queries per placement, a few words each** — the best recall; 25–40 credits a run, over the tier at two runs a day.

**Model and calls**

1. **One call per candidate** — simple prompts; 100+ requests a run, impossible on any free tier.
2. **One call for everything** (select and deduplicate) — the fewest requests; mixes the use cases of 3.4 and 3.5 in one prompt and one
   answer, and a malformed answer loses both.
3. **One batched call per use case** — one call that selects all candidates (3.4), one that groups the selected ones by event, against the
   stored items too (3.5): 2 requests a run plus at most one retry each.

**Model line:** Flash (the better judgement; about 20 requests a day, which a day of 2 runs × (2 search + up to 4 post requests) = 12, with
retries up to 20, would exhaust) or Flash-Lite (about 500 a day, room for retries and manual runs; weaker judgement).

## Decision

**Queries: option 2, one per placement.**

- The query of a placement is `Україна: ` followed by its words, joined by `, `, cut at a whole word to at most 400 characters. The scope is
  in the query; the excluding words are not, because they are judged by meaning, not by the words an item contains.
- A run makes at most **12 searches**. Criteria with more placements than that fail the run at its start with a configuration error naming
  the limit, so a growing list never spends past the tier unnoticed. (Changed by [8.1](../../phases/phase-8-news-sources/8.1.md): the limit
  is Tavily's `searchesPerRun` in `config/sources.json`, 12; a source whose budget is below the placements is not asked, and the run fails
  only when no other enabled source answers.)
- (Changed by [I-9](../../issues/archived/I-9.md): the queries of a placement are short phrases of a few Ukrainian words about one subject, written by the
  owner in `config/search-criteria.json` (`queries`, one or more a placement, each at most 400 characters), sent as they are, with no
  `Україна: ` prefix and none of the placement's words, which only the selection reads. Each query is one search of each source; the budget
  counts the queries, not the placements: 12 queries for 9 placements in the shipped file. Measured on 2026-12-04, a placement's whole list
  of words found mostly English-language international news, and a short Ukrainian query found Ukrainian news on its subject.)

**Tavily parameters** (adapter of 3.2): `POST /search` with `query`, `topic: "news"`, `search_depth: "basic"`, `max_results: 20`,
`start_date` = the date (UTC) of the window's start, `end_date` = the date (UTC) of the window's end plus one day (whether the end date is
inclusive is not documented), `include_answer: false`, `include_raw_content: false`. The day filter is coarse, so the adapter keeps only
the results whose `published_date` is inside the window, and drops a result with no date or an unparsable one. A candidate carries the
title, the link, the source (the host of the link), the content snippet (cut to 500 characters) and the published time, all from Tavily: the
summary of a news item is the snippet and is never written by the model ([R4](../risk-register.md)). (Changed by
[I-9](../../issues/archived/I-9.md): Tavily's settings in `config/sources.json` may add `domains`, sent as `include_domains` only when the list is
not empty, and `language` (`code`, sent as `language`, and `strict`, sent as `filter_by_language: true`); the shipped file has no domains
and `uk`, strict. Rejected: the `general` topic with `country: ukraine`, which found no news for a whole list of words. A result whose link
is a section, tag or archive page, not an article, is dropped as the window is applied.)

**Budget per run:** 9 credits (12 at most), about 560 a month at two runs a day, leaving more than 400 for runs after a failure, manual
runs and growth ([R1](../risk-register.md)). A rate limit (HTTP 429) is retried with backoff, at most 3 tries; any other failure fails the
run, which keeps its window. (Changed by [I-6](../../issues/archived/I-6.md): a timeout and a transient server error, 408, 500, 502, 503 and 504, are
retried too, at most 4 tries for Tavily and 5 for Gemini, with longer waits. Changed by [8.1](../../phases/phase-8-news-sources/8.1.md): a
source that fails is logged, named on the run (`failedSources`), in the answer to `/run` and in `/breakdown`, and asked no more in the run;
the run goes on with the other enabled sources and fails only when every one has failed.)

**Order of a run** (use case of 3.6): search every placement → normalize the links and drop the duplicates of the run and the links already
in the store → select (one model call) → deduplicate by event (one model call) → store with `addNew`, which drops a link stored meanwhile.
Links are matched deterministically before the model sees any item ([R5](../risk-register.md)); 3.5 adds the store lookup by normalized
links that the second step needs. At most 180 candidates reach the model (9 × 20).

(Changed by [8.1](../../phases/phase-8-news-sources/8.1.md): the search is a set of sources in the owner-edited `config/sources.json`, each
with its id, kind, `enabled` and settings, Tavily first; an administrator switches a source over the file from the admin bot, read at each
run. Every enabled source answers every query; the answers of a query are merged by normalized link before the same-link check, one
candidate for a link with the ids of every source that found it in `foundBy`, kept on the candidate records and the news items. A source
gives a run at most its `maxCandidates`, shared evenly by the queries (Tavily: 240, so 20 a query as before), which bounds what reaches the
model by the caps of the enabled sources. A candidate from a domain of the file's `blocked` list, or a subdomain of one, is dropped.)

(Changed by [8.2](../../phases/phase-8-news-sources/8.2.md): Google News' RSS feed of the Ukrainian edition is a source of kind
`google-news-rss`, shipped switched off. Each query is one request, `<query> when:<days>d` with the edition of the file, at least
`requestSpacingMs` (2000) apart and never retried; its items carry no text, Google's link and the outlet's domain, up to its cap (240, 20 a
query). **The feed's terms** allow only rendering in a personal feed reader for personal, non-commercial use ("Any other use of the feed is
expressly prohibited"), and the feed is unofficial, so its format or its answers may change without notice. The owner accepts this risk (the task,
from the owner's decisions of 2026-12-04 in flow 1's log); `npm run test:manual` reads the live feed, so a change of format shows there, and a failure stays the source's.
With both sources on, the selection request holds up to twice the candidates.)

(Changed by [8.3](../../phases/phase-8-news-sources/8.3.md): the outlets' own feeds are a source of kind `rss`, shipped switched off. It
does not search, so it has no `searchesPerRun`: a run reads each feed once and keeps for each query the items of the window that have one
of its terms, up to its cap (240, shared by the queries). It adds no paid call; with three sources on, the selection request holds up to three
times the candidates.)

(Changed by [8.5](../../phases/phase-8-news-sources/8.5.md): the outlets the runs keep news of (in 3 runs, up to 30) become active outlets,
from the records of the candidates. Tavily's `include_domains` are the owner's domains and the active outlets with `include_domains_mode:
prefer`, so **the owner's domains are preferred, no longer the only ones searched**; the feeds found on the outlets' homepages join the
`rss` source. No paid call is added: the feeds are looked for once an outlet.)

**Model: option 3, one batched call per use case, on the Flash-Lite line.**

- The model name is configuration (`GEMINI_MODEL`), default `gemini-flash-lite-latest`, the alias that follows the current Flash-Lite model,
  so a retired model does not stop the bot ([R2](../risk-register.md)). The owner may pin a dated name, or switch to Flash when the labelled
  fixture of 3.4, run against the real model, shows Flash-Lite misjudging and the daily quota allows it; 3.4 records that result.
- (Added by [I-15](../../issues/archived/I-15.md), 2026-12-08) **A second model**, `GEMINI_FALLBACK_MODEL`, optional, is asked when the first has spent its five tries on an
  overload, a rate limit or a timeout, never after a refused request; a request to it may take 180 s. The recommended one is `gemini-3.6-flash`. Google's documentation
  marks `gemini-3.8-flash`, `gemini-3.6-flash` and `gemini-3.5-flash-lite` as free of charge, and still gives no numbers for their free limits (it points to
  AI Studio's page of the project), so the reading above holds: about 20 requests a day for a Flash model, 500 for Flash-Lite. Against the real API that day:

  | Model | Labelled fixture of 3.4 | Requests of a run's size |
  | ----- | ----------------------- | ------------------------ |
  | `gemini-3.6-flash` | 8 of 8 | 50 new against 216 stored items answered; the selection of 400 in 101 s, and not at all with a limit of 60 s a request |
  | `gemini-3.1-flash-lite` | five 503 | five 503 |
  | `gemini-flash-latest` | not tried | five 503 |
  | `gemini-2.5-flash-lite` | 404, not available to this key | not tried |

  At about 20 requests a day the second model covers a few runs of a day, not a day without the first.
  (Added by I-27, 2026-12-08) For 10 minutes after the first has spent its tries it gets one try a request, then the second is asked at once;
  an answer of the first ends this. The first is still tried, to spare the second's few requests.
- Requests use the structured output of the Gen AI SDK (`responseMimeType: "application/json"` with a `responseSchema`), temperature 0;
  every answer is still parsed by a zod schema. A malformed answer is retried once (3.3); a second malformed answer fails the run.
- **Requests a day:** 2 runs × (2 search requests + up to 4 for the post) = 12, at most 20 with every retry; within the Flash-Lite quota by
  far, and within the tightest Flash reading only without retries.
- (Changed by [I-17](../../issues/archived/I-17.md), 2026-12-08) **The writing of a post** is one request for each 30 listed items, and one more
  for each 30 items that came back without a valid emoji. A post of 58 items: 2, at most 4. At the news limit the VM sets (333): 12, at most
  24, so 2 runs a day stay under 60 requests with the search and the check, far within the Flash-Lite quota of 500; a Flash model as the
  second one (about 20 a day) covers no such post. The requests go one after another, and a rate limit is retried with backoff.
- (Added by [6.14](../../phases/phase-6-deployment/6.14.md), 2026-12-08) **The generated line of the footer** is one more request a post, small: the
  prompt and at most 30 earlier texts. Its language check is part of the post's; when the text alone needs a correction, the second check reads it
  alone. So 2 runs a day add 2 requests; a template without the line adds none.
- **Tokens:** 180 candidates × about 150 tokens plus the criteria: under 30,000 input tokens and about 5,000 output tokens for the
  selection; well under the reported 250,000 tokens a minute.

**Selection answer** (3.4). The request sends the scope, the placements (their ids and words), the excluding groups (their names and words),
the rule that an item is excluded when it is *about* an excluding topic and kept when it only mentions one, and the candidates with a short
reference each (`c1`, `c2`, … — never the link, so the model cannot alter it). The answer:

```json
{ "items": [ { "ref": "c1", "verdict": "keep", "topicId": "economy", "partId": null, "importance": 4, "excludedGroup": null },
             { "ref": "c2", "verdict": "excluded", "topicId": null, "partId": null, "importance": null, "excludedGroup": "Обстріли та тривоги" },
             { "ref": "c3", "verdict": "out_of_scope", "topicId": null, "partId": null, "importance": null, "excludedGroup": null } ] }
```

- `verdict` is `keep`, `excluded` or `out_of_scope` (outside the scope, or matching no topic); every field is present, null where the verdict does not use it; a kept item has a placement of the criteria and an importance; an excluded one names its
  group. The answer is malformed when a reference is unknown, repeated or missing, or a placement or group is not in the criteria.
- **Importance** is an integer from 1 to 5: 5 changes the daily life or the money of most people in Ukraine now (a law in force, a new rate,
  an outage schedule); 4 a national decision or a large aid package; 3 a national development without an immediate effect; 2 of one city
  or one sector; 1 minor. Over the news limit, the post lists the highest importance first, ties by the newest publication.

**The same event** (3.5). Two items report the same event when they describe the same happening: the same actors, the same action and the
same occasion, whatever the source, the language or the wording. A later step of a story (a bill adopted after it was submitted, a second
aid package) is a new event; an article that adds commentary or details to a happening already reported is the same event. The request sends
the kept candidates (references `n1`, `n2`, …) and the stored items published in the **72 hours** before the window's start up to its end
(references `s1`, `s2`, …, never the stored id: the look-back limit three times over, the retention period by default), each by title and the first 200
characters of its summary. The answer:

```json
{ "events": [ { "refs": ["n1", "n4"], "storedRef": null }, { "refs": ["n2"], "storedRef": "s7" } ] }
```

- Every new reference is in exactly one event; `storedRef` names the stored item of the same event, or is null. Malformed otherwise.
- An event with a stored item takes nothing: the story is already in the store. Otherwise the event becomes one news item: the one of the
  highest importance, ties by the earliest publication.
- No call when nothing was kept; the call still runs with no stored items, for the duplicates inside the run.

## Consequences

- 3.2 builds the Tavily request and the window filter above; 3.3 the Gemini client, `GEMINI_MODEL` and the structured requests; 3.4 and 3.5
  the two prompts and answer schemas, each in the one prompts module; 3.6 the order of a run and the limit of 12 searches. 6.4 measures the
  real credits and requests of a day against this budget.
- Easier: the budget of a run is fixed and countable (9 credits, 2 requests), and the model never sees or writes a link or a summary.
- Harder: the recall of one query per topic is limited to its 20 newest matches, and Tavily's news index may favour English sources. If the
  acceptance run shows missing topics, a later record may split a placement into more queries within the remaining credits.
- Risks left: the free tiers change ([R1](../risk-register.md), [R2](../risk-register.md)); the model judges wrongly ([R3](../risk-register.md)),
  checked by the fixture of 3.4; an event merged wrongly or missed ([R5](../risk-register.md)), tested by 3.5. `published_date` is beta: when
  Tavily stops returning it, every result is dropped and the run takes nothing, which the run's counts make visible.

## Cited by

Tasks [3.2](../../phases/phase-3-news-search/3.2.md), [3.3](../../phases/phase-3-news-search/3.3.md),
[3.4](../../phases/phase-3-news-search/3.4.md), [3.5](../../phases/phase-3-news-search/3.5.md),
[3.6](../../phases/phase-3-news-search/3.6.md), [8.1](../../phases/phase-8-news-sources/8.1.md), [8.2](../../phases/phase-8-news-sources/8.2.md), [8.3](../../phases/phase-8-news-sources/8.3.md), [8.5](../../phases/phase-8-news-sources/8.5.md); the [risk register](../risk-register.md) (R1, R2, R3, R5).
