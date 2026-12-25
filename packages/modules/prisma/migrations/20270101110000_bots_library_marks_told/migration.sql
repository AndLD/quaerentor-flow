-- I-200: the author of a bot is told when an admin promotes it or chooses it for the landing page, and the same mark set again within a day of the
-- last notice tells no one, so each profile keeps when it was last told. Two nullable columns that no bot reads: 0.2.7 ignores them, and the
-- bots, their runs and their posts are not touched.

-- AlterTable
ALTER TABLE "bot_profiles" ADD COLUMN     "promoted_told_at" TIMESTAMPTZ(3),
ADD COLUMN     "landing_told_at" TIMESTAMPTZ(3);
