-- I-234: the bots of the landing page for each language of the website. Three tables: a list for each language with its version, the bots in it at a position, and
-- the two numbers (a row that the first save makes: with none, 6 shown and 0 in reserve hold).
-- The place that a bot has today (`bot_profiles.landing_order`) goes into the list of the bot's own language, by the order of the places (the newest published first
-- among equals, as the landing page read them): the language of its public snapshot, and Ukrainian, the website's first, for a bot with none or with a language that is not
-- one of the website's. The column itself stays, read by no code of this release, so that 0.2.12 finds the places as they stood when this release came; a later release drops it.
-- Going back to 0.2.12 leaves the three tables unread: its landing page shows the places that were copied, the changes of the lists made since are lost, and its admin page
-- shows the old place of a bot. To drop them is `DROP TABLE bot_landing_bots, bot_landing_lists, bot_landing_settings`.

-- CreateTable
CREATE TABLE "bot_landing_lists" (
    "language" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_landing_lists_pkey" PRIMARY KEY ("language")
);

-- CreateTable
CREATE TABLE "bot_landing_bots" (
    "language" TEXT NOT NULL,
    "bot_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "bot_landing_bots_pkey" PRIMARY KEY ("language","bot_id")
);

-- CreateTable
CREATE TABLE "bot_landing_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "shown" INTEGER NOT NULL DEFAULT 6,
    "reserve" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_landing_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bot_landing_bots_language_position_idx" ON "bot_landing_bots"("language", "position");

-- CreateIndex
CREATE INDEX "bot_landing_bots_bot_id_idx" ON "bot_landing_bots"("bot_id");

-- AddForeignKey
ALTER TABLE "bot_landing_bots" ADD CONSTRAINT "bot_landing_bots_language_fkey" FOREIGN KEY ("language") REFERENCES "bot_landing_lists"("language") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_landing_bots" ADD CONSTRAINT "bot_landing_bots_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bot_profiles"("bot_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The places that exist, each in the list of the bot's own language (a bot has at most one public snapshot)
INSERT INTO "bot_landing_lists" ("language", "version", "updated_at")
SELECT DISTINCT CASE WHEN s."language" IN ('uk', 'en', 'ru', 'fr', 'de', 'pl') THEN s."language" ELSE 'uk' END, 1, now()
FROM "bot_profiles" p
LEFT JOIN "bot_snapshots" s ON s."bot_id" = p."bot_id" AND s."status" = 'public'
WHERE p."landing_order" IS NOT NULL;

INSERT INTO "bot_landing_bots" ("language", "bot_id", "position")
SELECT "language", "bot_id", "position"
FROM (
  SELECT "language", "bot_id", row_number() OVER (PARTITION BY "language" ORDER BY "landing_order", "published_at" DESC NULLS LAST, "bot_id") AS "position"
  FROM (
    SELECT p."bot_id", p."landing_order", p."published_at",
           CASE WHEN s."language" IN ('uk', 'en', 'ru', 'fr', 'de', 'pl') THEN s."language" ELSE 'uk' END AS "language"
    FROM "bot_profiles" p
    LEFT JOIN "bot_snapshots" s ON s."bot_id" = p."bot_id" AND s."status" = 'public'
    WHERE p."landing_order" IS NOT NULL
  ) AS "places"
) AS "ranked"
-- A list holds 24 bots at most (both numbers at their highest); the places past that, which no production data has, stay in the column that 0.2.12 reads
WHERE "position" <= 24;
