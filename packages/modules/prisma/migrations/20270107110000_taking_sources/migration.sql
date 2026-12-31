-- 28.8: the bots' taking of new sources. One row of the service's switch (none means on) and the sites that a bot's user took off the bot, which the runs never add again.
-- Going back to 0.2.15 leaves both tables unread. The bots' own checkbox lives in their stored settings (`outlets.addByItself`), which 0.2.15 cannot read: run
-- `docs/operations/going-back-taking-sources.sql` before 0.2.15 starts. To drop the tables: `DROP TABLE "bot_dismissed_outlets", "outlet_settings"`.

CREATE TABLE "outlet_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "bots_take_sources" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "outlet_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "bot_dismissed_outlets" (
    "bot_id" UUID NOT NULL,
    "domain" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_dismissed_outlets_pkey" PRIMARY KEY ("bot_id","domain")
);

ALTER TABLE "bot_dismissed_outlets" ADD CONSTRAINT "bot_dismissed_outlets_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
