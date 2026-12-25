-- I-199: a bot in the bots library is a snapshot, which changes only when its user presses "Update in the library". The snapshots are rows of their own
-- (one that everyone reads, one that waits for an admin, and the earlier ones, which keep only what says which runs were made with published settings).
-- The review has two values: the first publishing of a bot and its updates. A bot that is public now keeps no snapshot (none is public on production), so
-- none is converted: a bot of a development store is published again. The columns of a change of an approved bot that no snapshot needs are dropped:
-- `edited_at` and `reviewed_name` are of 25.10, which is not released.

-- AlterTable
ALTER TABLE "bot_profiles" DROP COLUMN "edited_at",
DROP COLUMN "reviewed_name",
ADD COLUMN     "hide_runs" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ever_public" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "update_reason" TEXT;

-- AlterTable
ALTER TABLE "bot_review_settings" ADD COLUMN     "unpaid_updates" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "paid_updates" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "bot_review_rules" ADD COLUMN     "review_updates" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "bot_snapshots" (
    "id" UUID NOT NULL,
    "bot_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "made_at" TIMESTAMPTZ(3) NOT NULL,
    "bot_version" INTEGER NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "tag_keys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "language" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "image_key" TEXT,
    "cover_image_key" TEXT,
    "cover_color" TEXT,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "sources" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "bot_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bot_snapshots_bot_id_number_key" ON "bot_snapshots"("bot_id", "number");

-- CreateIndex
CREATE INDEX "bot_snapshots_bot_id_status_idx" ON "bot_snapshots"("bot_id", "status");

-- CreateIndex
CREATE INDEX "bot_snapshots_tag_keys_idx" ON "bot_snapshots" USING GIN ("tag_keys");

-- CreateIndex
CREATE INDEX "bot_snapshots_name_trgm_idx" ON "bot_snapshots" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "bot_snapshots_description_trgm_idx" ON "bot_snapshots" USING GIN ("description" gin_trgm_ops);

-- A bot has at most one snapshot that everyone reads and one that waits, whatever two requests do at once
CREATE UNIQUE INDEX "bot_snapshots_public_key" ON "bot_snapshots"("bot_id") WHERE "status" = 'public';

CREATE UNIQUE INDEX "bot_snapshots_waiting_key" ON "bot_snapshots"("bot_id") WHERE "status" = 'waiting';

-- AddForeignKey
ALTER TABLE "bot_snapshots" ADD CONSTRAINT "bot_snapshots_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bot_profiles"("bot_id") ON DELETE CASCADE ON UPDATE CASCADE;
