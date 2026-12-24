-- The list of the bots library (task 25.3): the language of a bot's newest settings, kept by every save beside the tags, and the indexes of the search.
-- Only adds: a column that nothing of an earlier version reads, an extension and two indexes.
ALTER TABLE "bots" ADD COLUMN     "language" TEXT;

-- A bot saved before this column has the language of its newest version
UPDATE "bots" SET "language" = "bot_versions"."configuration" ->> 'language'
FROM "bot_versions"
WHERE "bot_versions"."bot_id" = "bots"."id" AND "bot_versions"."version" = "bots"."version";

-- The search over a name and a description (a part of a word, in any case) reads these
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateIndex
CREATE INDEX "bots_name_trgm_idx" ON "bots" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "bot_profiles_description_trgm_idx" ON "bot_profiles" USING GIN ("description" gin_trgm_ops);
