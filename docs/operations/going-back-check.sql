-- Going back from 0.2.16 to 0.2.15: how many stored settings 0.2.15 could not read (read-only; it changes nothing).
--
-- Run it before the two going-back scripts (`going-back-bing-news.sql`, `going-back-taking-sources.sql`) to see what they will move, after them, and again after 0.2.15
-- is running (a bot that 0.2.16 saved in the minutes between is found by the last run). Every count has to be 0 when 0.2.15 starts.
--
-- `with_bing`: the source of Bing News (`bing-news-rss`), whatever its `enabled`. `with_checkbox`: the bot's checkbox of new sources (`outlets.addByItself`).
-- A stored version, a draft and a public snapshot are read by 0.2.15, so each of the three tables counts. Tested on a real PostgreSQL by
-- `packages/modules/test/integration/going-back-both-scripts.test.ts`, which runs this very file.

SELECT
  (SELECT count(*) FROM bot_versions WHERE configuration #> '{sources,sources}' @> '[{"kind":"bing-news-rss"}]') AS versions_with_bing,
  (SELECT count(*) FROM bot_drafts WHERE configuration #> '{sources,sources}' @> '[{"kind":"bing-news-rss"}]') AS drafts_with_bing,
  (SELECT count(*) FROM bot_snapshots WHERE settings #> '{sources,sources}' @> '[{"kind":"bing-news-rss"}]') AS snapshots_with_bing,
  (SELECT count(*) FROM bot_versions WHERE jsonb_exists(configuration #> '{sources,outlets}', 'addByItself')) AS versions_with_checkbox,
  (SELECT count(*) FROM bot_drafts WHERE jsonb_exists(configuration #> '{sources,outlets}', 'addByItself')) AS drafts_with_checkbox,
  (SELECT count(*) FROM bot_snapshots WHERE jsonb_exists(settings #> '{sources,outlets}', 'addByItself')) AS snapshots_with_checkbox;
