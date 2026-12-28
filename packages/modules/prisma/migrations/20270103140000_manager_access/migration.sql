-- I-233: a guest of a bot may be its manager. The access word `manager` is a value of the existing text column, which a version that does not know it reads as a viewer.
-- bot_gifts: what a guest gave to a bot (a channel's token, a key of the bot's own, a secret of its data requests) and who, so that the owner sees who gave each.
--   Nothing before this release reads it; going back is to drop the table.
-- channel_connections.by_user_id: the manager who connects a channel to the bot of another user, with their own joined Telegram account. Null for the owner's.
--   Going back is to drop the column; a waiting connection of a manager then ends by itself within its minutes.

-- CreateTable
CREATE TABLE "bot_gifts" (
    "bot_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "given_by" UUID,
    "given_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_gifts_pkey" PRIMARY KEY ("bot_id","kind","ref")
);

-- CreateIndex
CREATE INDEX "bot_gifts_given_by_idx" ON "bot_gifts"("given_by");

-- AddForeignKey
ALTER TABLE "bot_gifts" ADD CONSTRAINT "bot_gifts_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_gifts" ADD CONSTRAINT "bot_gifts_given_by_fkey" FOREIGN KEY ("given_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "channel_connections" ADD COLUMN     "by_user_id" UUID;

-- AddForeignKey
ALTER TABLE "channel_connections" ADD CONSTRAINT "channel_connections_by_user_id_fkey" FOREIGN KEY ("by_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
