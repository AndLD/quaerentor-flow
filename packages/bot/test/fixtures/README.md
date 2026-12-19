# Fixtures of the external services

The answers the stub servers of `test/support/stubs/` replay ([stack §4](../../../../docs/engineering/stack.md#4-test-tooling)), one folder per
service. They hold no key, no token and no personal data.

| File                                                   | Answer of                                                                                                         |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `tavily/search.json`                                   | Tavily, `POST /search`                                                                                            |
| `tavily/search-news.json`                              | Tavily, `POST /search`, results inside and outside a window, undated and with a bad date                          |
| `tavily/search-malformed.json`                         | Tavily, `POST /search`, an answer of an unexpected shape                                                          |
| `gemini/generate-content.json`                         | Gemini, `POST /v1beta/models/<model>:generateContent`                                                             |
| `gemini/generate-content-selection.json`               | Gemini, the selection of the labelled candidates of `selection/labelled-candidates.json`, as their labels say     |
| `gemini/generate-content-selection-malformed.json`     | Gemini, a selection that judges one candidate twice and three not at all                                          |
| `tavily/search-run.json`                               | Tavily, `POST /search`, five Ukrainian news results of 1 December 2026 for the spec of a scheduled run (task 3.8) |
| `gemini/generate-content-run-selection.json`           | Gemini, the selection of those five: two kept in economy (one event), one excluded, one out of scope, one kept    |
| `gemini/generate-content-run-events.json`              | Gemini, the grouping of the three kept by event: the first two are one event                                      |
| `gemini/generate-content-run-language-ok.json`         | Gemini, the language check of the two texts of that run's post: no problem (task 4.6)                             |
| `gemini/generate-content-run-language-wrong.json`      | Gemini, the same check: a problem in the first text whose correction is still wrong                               |
| `gemini/generate-content-run-writing.json`             | Gemini, the writing of that run's post (task 6.11): an emoji for each of its two items and a summary              |
| `gemini/generate-content-run-writing-no-summary.json`  | Gemini, the same writing with no summary, and a second emoji that is not one                                      |
| `gemini/generate-content-run-language-ok-summary.json` | Gemini, the language check of the two titles and the summary of that post: no problem                             |
| `gemini/generate-content-writing.json`                 | Gemini, the writing of two items with their highlights and a summary, one emoji that is not one                   |
| `nbu/exchange-usd.json`                                | the NBU, `GET /NBUStatService/v1/statdirectory/exchange?valcode=USD&date=<yyyyMMdd>&json`, recorded (task 8.6)    |
| `nbu/exchange-eur.json`                                | the NBU, the same for `valcode=EUR`                                                                               |
| `tavily/search-fixed-item.json`                        | Tavily, `POST /search`, two results of a fixed item's own search, the first the day's enemy losses (task 8.7)     |
| `gemini/generate-content-fixed-item.json`              | Gemini, the filling of that fixed item: the first result, 1150 people                                             |
| `gemini/generate-content-fixed-item-none.json`         | Gemini, the same filling when no result gives the item                                                            |
| `templates/post-template-media.json`                   | no service: a post template with a photo, for the spec of a scheduled digest                                      |
| `selection/labelled-candidates.json`                   | no service: candidates written by hand with the verdict a reader expects (task 3.4)                               |
| `google-news/*.xml`, `google-news/page.html`              | Google News, its RSS feed (whole, cut and of a run), and the page it shows instead of a feed                      |
| `rss/*.xml`, `rss/*.html`, `rss/outlets/*.html`          | the outlets' feeds (RSS and Atom), and their homepages, where a feed is looked for                               |

The first two files of the table were written in the shape of the public API references, with example values, when the end-to-end harness was built (task 1.8),
before any adapter called the services. The task that builds an adapter replaces its fixture with an answer it recorded from the service, keys
removed, and adds the fixtures of the other cases it tests next to it.

The Tavily fixtures of task 3.2 and the Gemini fixtures of task 3.3 were written by hand in the shape of the API reference (no key was available to record an answer); replace them with a recorded answer when the first real run has one.
