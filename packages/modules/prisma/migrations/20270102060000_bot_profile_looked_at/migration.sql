-- I-208: the admins are told, and the bot is marked, when a bot that they promoted or put on the landing page (or approved) changes what everyone sees.
-- Two nullable columns that no earlier version reads: 0.2.7 ignores them and the bots, their runs and their posts are not touched. The day an admin last
-- looked at a bot is what the mark is read against: it starts from the day of the last approval, or from the day of this migration for a bot that
-- already has a place. The way back is to drop the two columns.

-- AlterTable
ALTER TABLE "bot_profiles" ADD COLUMN     "looked_at" TIMESTAMPTZ(3),
ADD COLUMN     "change_told_at" TIMESTAMPTZ(3);

-- A bot approved before keeps the mark it had (its public snapshot is newer than the approval); a bot that has a place, and was not approved, is looked at now.
UPDATE "bot_profiles" SET "looked_at" = "reviewed_at" WHERE "review" = 'approved' AND "reviewed_at" IS NOT NULL;
UPDATE "bot_profiles" SET "looked_at" = now() WHERE "looked_at" IS NULL AND ("promoted_order" IS NOT NULL OR "landing_order" IS NOT NULL);
