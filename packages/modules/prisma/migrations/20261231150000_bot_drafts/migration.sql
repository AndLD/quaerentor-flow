-- 21.15: the draft of a bot's settings, at most one for a bot, kept beside the live settings.
-- CreateTable
CREATE TABLE "bot_drafts" (
    "bot_id" UUID NOT NULL,
    "base_version" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "configuration" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_drafts_pkey" PRIMARY KEY ("bot_id")
);

-- AddForeignKey
ALTER TABLE "bot_drafts" ADD CONSTRAINT "bot_drafts_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
