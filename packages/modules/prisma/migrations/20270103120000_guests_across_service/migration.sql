-- 22.5: sharing goes through the rest of the service. Three nullable or defaulted columns that no earlier version reads: 0.2.10 ignores them.
-- user_limit_overrides.guests_per_bot: the people a bot may be shared with, raised for one user (the plans' limits are in JSON columns and need no change:
--   one that names no such limit is read as the default of the plan).
-- bot_guests.rests_since: a guest above their owner's limit keeps the row and loses the access until there is room again.
-- bot_guests.notify_trouble: an editor's choice to be told what goes wrong with the bot, off at first.
-- bot_invitations.expiry_told_at: when the owner was told that an invitation ran out of its days (the invitation's own end may be later).
-- The way back is to drop the four columns.

-- AlterTable
ALTER TABLE "user_limit_overrides" ADD COLUMN     "guests_per_bot" INTEGER;

-- AlterTable
ALTER TABLE "bot_guests" ADD COLUMN     "rests_since" TIMESTAMPTZ(3),
ADD COLUMN     "notify_trouble" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "bot_invitations" ADD COLUMN     "expiry_told_at" TIMESTAMPTZ(3);
