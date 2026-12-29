-- 27.2: a bot's post to its readers (phase 27). Two new tables, no change to an earlier one, nothing read by an earlier release.
--   reader_sendings: one row for a run whose post was taken to the readers (the readers fixed at `taken_at`), or held back (`held`).
--   reader_deliveries: the messages of a run's post in one reader's private chat and their ids, as `deliveries` holds them for a channel.
-- Going back to the earlier release leaves both tables unread; to drop them is `DROP TABLE reader_deliveries, reader_sendings`, which loses the record of what readers got.

-- CreateTable
CREATE TABLE "reader_sendings" (
    "run_id" UUID NOT NULL,
    "bot_id" UUID NOT NULL,
    "taken_at" TIMESTAMPTZ(3),
    "held" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reader_sendings_pkey" PRIMARY KEY ("run_id")
);

-- CreateTable
CREATE TABLE "reader_deliveries" (
    "run_id" UUID NOT NULL,
    "telegram_id" BIGINT NOT NULL,
    "destination_id" TEXT NOT NULL,
    "bot_id" UUID NOT NULL,
    "messages" JSONB NOT NULL,
    "state" TEXT NOT NULL,
    "error" TEXT,
    "delivered_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reader_deliveries_pkey" PRIMARY KEY ("run_id","telegram_id")
);

-- CreateIndex
CREATE INDEX "reader_deliveries_bot_id_idx" ON "reader_deliveries"("bot_id");
