-- I-243: the Telegram channels that a bot's owner chose to show on its public page, each with a button to join it, and the presses of the button counted for each channel and day.
-- Three additions, none read by 0.2.16: going back leaves them unread; to drop them: `DROP TABLE bot_channel_presses; ALTER TABLE bot_snapshots DROP COLUMN channels; ALTER TABLE bot_profiles DROP COLUMN channels`.
ALTER TABLE "bot_profiles" ADD COLUMN "channels" JSONB NOT NULL DEFAULT '[]';

ALTER TABLE "bot_snapshots" ADD COLUMN "channels" JSONB NOT NULL DEFAULT '[]';

CREATE TABLE "bot_channel_presses" (
    "bot_id" UUID NOT NULL,
    "destination_id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "presses" INTEGER NOT NULL,

    CONSTRAINT "bot_channel_presses_pkey" PRIMARY KEY ("bot_id","destination_id","day")
);

ALTER TABLE "bot_channel_presses" ADD CONSTRAINT "bot_channel_presses_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
