-- Going back from 0.2.16 to 0.2.15 (task 28.6): take Bing News out of the stored settings that hold it.
--
-- 0.2.15 does not know the kind of source `bing-news-rss`. A bot whose newest version, draft or public snapshot holds one is UNREADABLE there: it is left out of the
-- schedules and the runs, its page says that its settings cannot be read, and a public bot leaves the library until its user updates it (I-179). Nothing is guessed
-- and nothing is overwritten, so running this BEFORE 0.2.15 starts brings the bots back. It is run by the owner, who holds the write access of the database.
--
-- What each statement does, for the settings it names: the sources of kind `bing-news-rss` are taken out of the list of the bot's sources, and the ids of those sources are
-- taken out of the `sources` of each fixed item that is filled from a search (such an item names the sources it searches in, and 0.2.15 refuses one that names a source the
-- bot has not; an item left naming none searches in every source of the bot). Nothing else is changed, no row is deleted, and a row with no Bing News is not touched.
-- The statements are idempotent: run again, they change nothing. Run them in one transaction, and read the count of each.
--
-- Tested on a real PostgreSQL by `packages/modules/test/integration/search/bing-news-going-back.test.ts`, which runs this very file.

BEGIN;

-- Every version of every bot: the older versions too, so that a history that is read by 0.2.15 never meets the kind.
UPDATE bot_versions AS row
SET configuration = jsonb_set(
  jsonb_set(
    row.configuration,
    '{sources,sources}',
    COALESCE(
      (SELECT jsonb_agg(source ORDER BY position)
         FROM jsonb_array_elements(row.configuration #> '{sources,sources}') WITH ORDINALITY AS each(source, position)
        WHERE each.source ->> 'kind' <> 'bing-news-rss'),
      '[]'::jsonb)),
  '{topics}',
  COALESCE(
    (SELECT jsonb_agg(
              jsonb_set(
                topic,
                '{fixedItems}',
                COALESCE(
                  (SELECT jsonb_agg(
                            CASE WHEN item ->> 'kind' = 'search'
                              THEN jsonb_set(
                                item,
                                '{sources}',
                                COALESCE(
                                  (SELECT jsonb_agg(named ORDER BY named_position)
                                     FROM jsonb_array_elements(item -> 'sources') WITH ORDINALITY AS each_named(named, named_position)
                                    WHERE (named #>> '{}') NOT IN (
                                      SELECT bing.source ->> 'id'
                                        FROM jsonb_array_elements(row.configuration #> '{sources,sources}') AS bing(source)
                                       WHERE bing.source ->> 'kind' = 'bing-news-rss')),
                                  '[]'::jsonb))
                              ELSE item END
                            ORDER BY item_position)
                     FROM jsonb_array_elements(topic -> 'fixedItems') WITH ORDINALITY AS each_item(item, item_position)),
                  '[]'::jsonb))
              ORDER BY topic_position)
       FROM jsonb_array_elements(row.configuration -> 'topics') WITH ORDINALITY AS each_topic(topic, topic_position)),
    '[]'::jsonb))
WHERE row.configuration #> '{sources,sources}' @> '[{"kind":"bing-news-rss"}]';

-- The draft of each bot (the same shape of settings).
UPDATE bot_drafts AS row
SET configuration = jsonb_set(
  jsonb_set(
    row.configuration,
    '{sources,sources}',
    COALESCE(
      (SELECT jsonb_agg(source ORDER BY position)
         FROM jsonb_array_elements(row.configuration #> '{sources,sources}') WITH ORDINALITY AS each(source, position)
        WHERE each.source ->> 'kind' <> 'bing-news-rss'),
      '[]'::jsonb)),
  '{topics}',
  COALESCE(
    (SELECT jsonb_agg(
              jsonb_set(
                topic,
                '{fixedItems}',
                COALESCE(
                  (SELECT jsonb_agg(
                            CASE WHEN item ->> 'kind' = 'search'
                              THEN jsonb_set(
                                item,
                                '{sources}',
                                COALESCE(
                                  (SELECT jsonb_agg(named ORDER BY named_position)
                                     FROM jsonb_array_elements(item -> 'sources') WITH ORDINALITY AS each_named(named, named_position)
                                    WHERE (named #>> '{}') NOT IN (
                                      SELECT bing.source ->> 'id'
                                        FROM jsonb_array_elements(row.configuration #> '{sources,sources}') AS bing(source)
                                       WHERE bing.source ->> 'kind' = 'bing-news-rss')),
                                  '[]'::jsonb))
                              ELSE item END
                            ORDER BY item_position)
                     FROM jsonb_array_elements(topic -> 'fixedItems') WITH ORDINALITY AS each_item(item, item_position)),
                  '[]'::jsonb))
              ORDER BY topic_position)
       FROM jsonb_array_elements(row.configuration -> 'topics') WITH ORDINALITY AS each_topic(topic, topic_position)),
    '[]'::jsonb))
WHERE row.configuration #> '{sources,sources}' @> '[{"kind":"bing-news-rss"}]';

-- The public snapshots (what the bots library shows of a public bot): the sources stand in `sources` of the settings (`searchSources` is the name in the public view only). The snapshot's fingerprint is a hash of the settings and is
-- not changed here, so a bot that was public may look changed to its user, who updates it in the library when they want; it stays public meanwhile.
UPDATE bot_snapshots AS row
SET settings = jsonb_set(
  jsonb_set(
    row.settings,
    '{sources,sources}',
    COALESCE(
      (SELECT jsonb_agg(source ORDER BY position)
         FROM jsonb_array_elements(row.settings #> '{sources,sources}') WITH ORDINALITY AS each(source, position)
        WHERE each.source ->> 'kind' <> 'bing-news-rss'),
      '[]'::jsonb)),
  '{topics}',
  COALESCE(
    (SELECT jsonb_agg(
              jsonb_set(
                topic,
                '{fixedItems}',
                COALESCE(
                  (SELECT jsonb_agg(
                            CASE WHEN item ->> 'kind' = 'search'
                              THEN jsonb_set(
                                item,
                                '{sources}',
                                COALESCE(
                                  (SELECT jsonb_agg(named ORDER BY named_position)
                                     FROM jsonb_array_elements(item -> 'sources') WITH ORDINALITY AS each_named(named, named_position)
                                    WHERE (named #>> '{}') NOT IN (
                                      SELECT bing.source ->> 'id'
                                        FROM jsonb_array_elements(row.settings #> '{sources,sources}') AS bing(source)
                                       WHERE bing.source ->> 'kind' = 'bing-news-rss')),
                                  '[]'::jsonb))
                              ELSE item END
                            ORDER BY item_position)
                     FROM jsonb_array_elements(topic -> 'fixedItems') WITH ORDINALITY AS each_item(item, item_position)),
                  '[]'::jsonb))
              ORDER BY topic_position)
       FROM jsonb_array_elements(row.settings -> 'topics') WITH ORDINALITY AS each_topic(topic, topic_position)),
    '[]'::jsonb))
WHERE row.settings #> '{sources,sources}' @> '[{"kind":"bing-news-rss"}]';

COMMIT;
