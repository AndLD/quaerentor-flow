-- 22.1: a bot may have guests beside its owner (viewers and editors), and each version of its settings and each run started by hand names who made it.
-- A new table and two nullable columns that no earlier version reads: 0.2.10 ignores them, every bot is still its owner's alone, and no guest exists until
-- the owner shares a bot. The way back is to drop the table and the two columns.

-- CreateTable
CREATE TABLE "bot_guests" (
    "bot_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "access" TEXT NOT NULL,
    "granted_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_guests_pkey" PRIMARY KEY ("bot_id","user_id")
);

-- AlterTable
ALTER TABLE "bot_versions" ADD COLUMN     "author_user_id" UUID;

-- AlterTable
ALTER TABLE "runs" ADD COLUMN     "started_by" UUID;

-- CreateIndex
CREATE INDEX "bot_guests_user_id_idx" ON "bot_guests"("user_id");

-- CreateIndex
CREATE INDEX "bot_guests_granted_by_idx" ON "bot_guests"("granted_by");

-- CreateIndex
CREATE INDEX "bot_versions_author_user_id_idx" ON "bot_versions"("author_user_id");

-- CreateIndex
CREATE INDEX "runs_started_by_idx" ON "runs"("started_by");

-- AddForeignKey
ALTER TABLE "bot_guests" ADD CONSTRAINT "bot_guests_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_guests" ADD CONSTRAINT "bot_guests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_guests" ADD CONSTRAINT "bot_guests_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_versions" ADD CONSTRAINT "bot_versions_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runs" ADD CONSTRAINT "runs_started_by_fkey" FOREIGN KEY ("started_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Until now a bot had its owner alone: the owner made every version of a user, and started every run by hand (an admin's run and the schedule's name no user).
UPDATE "bot_versions" SET "author_user_id" = "bots"."user_id" FROM "bots" WHERE "bots"."id" = "bot_versions"."bot_id" AND "bot_versions"."author" = 'user' AND "bot_versions"."version" > 0;
UPDATE "runs" SET "started_by" = "user_id" WHERE "trigger" IN ('manual', 'preview', 'test', 'channel_test') AND NOT "by_admin";
