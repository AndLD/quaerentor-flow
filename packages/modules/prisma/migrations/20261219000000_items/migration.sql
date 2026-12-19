-- The stories a run took are items, whatever a bot gathers (I-84). The deployment migrates the store before it replaces the containers, and
-- starts the release before again when the new one does not become healthy, or on a rollback. That release still reads and writes
-- "news_items": the view under the old name, which PostgreSQL lets it update, stands in until a later release drops it.
ALTER TABLE "news_items" RENAME TO "items";

ALTER TABLE "items" RENAME CONSTRAINT "news_items_pkey" TO "items_pkey";

ALTER INDEX "news_items_bot_id_normalized_link_idx" RENAME TO "items_bot_id_normalized_link_idx";

ALTER INDEX "news_items_bot_id_published_at_idx" RENAME TO "items_bot_id_published_at_idx";

ALTER INDEX "news_items_run_id_idx" RENAME TO "items_run_id_idx";

CREATE VIEW "news_items" AS SELECT * FROM "items";
