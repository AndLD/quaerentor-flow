-- What happens to a post that waits for review (task 24.4): the rules a post was written under are kept with its review, so a later change of
-- the bot's settings does not touch a post that waits. A review stored before keeps today's rules: a day, then dropped, the items kept.
-- A bot's rules live in its configuration's versions (a JSON column), so no column of the bots changes.
ALTER TABLE "run_reviews" ALTER COLUMN "expires_at" DROP NOT NULL;
ALTER TABLE "run_reviews" ADD COLUMN "wait_hours" INTEGER NOT NULL DEFAULT 24;
ALTER TABLE "run_reviews" ADD COLUMN "at_end" TEXT NOT NULL DEFAULT 'drop';
ALTER TABLE "run_reviews" ADD COLUMN "free_items" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "run_reviews" ADD COLUMN "items_freed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "run_reviews" ADD COLUMN "remind_at" TIMESTAMPTZ(3);
ALTER TABLE "run_reviews" ADD COLUMN "reminded_at" TIMESTAMPTZ(3);

CREATE INDEX "run_reviews_state_remind_at_idx" ON "run_reviews"("state", "remind_at");

-- The items a dropped post freed: a later run of the bot may take them again
ALTER TABLE "items" ADD COLUMN "freed_at" TIMESTAMPTZ(3);
