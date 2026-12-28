-- 22.6: the owner of a bot hands it over to another user. Two additions that no earlier version reads: 0.2.10 ignores them.
-- bot_invitations.keeps: for the offer to hand a bot over (access "owner"), what the owner stays as: editor, viewer or none; null for an invitation to a guest.
-- bot_handovers: the times a bot was handed over, kept with the bot: the two ids (null when an account is erased), the time and what the former owner stayed as.
-- A bot that was handed over is paused with the reason "handover", which 0.2.10 does not know.
-- The way back: first count each run to the user its bot has now (0.2.10 erases an account's runs by runs.user_id, which would delete the runs of a bot that was handed
-- over and fail on the foreign key of the former owner's runs): update runs set user_id = bots.user_id from bots where bots.id = runs.bot_id and runs.user_id <> bots.user_id;
-- then set the pause reason of those bots to "user" (update bots set pause_reason = 'user' where pause_reason = 'handover'), drop the table bot_handovers and the column keeps.

-- AlterTable
ALTER TABLE "bot_invitations" ADD COLUMN     "keeps" TEXT;

-- CreateTable
CREATE TABLE "bot_handovers" (
    "id" UUID NOT NULL,
    "bot_id" UUID NOT NULL,
    "from_user_id" UUID,
    "to_user_id" UUID,
    "keeps" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bot_handovers_bot_id_at_idx" ON "bot_handovers"("bot_id", "at");

-- CreateIndex
CREATE INDEX "bot_handovers_from_user_id_idx" ON "bot_handovers"("from_user_id");

-- CreateIndex
CREATE INDEX "bot_handovers_to_user_id_idx" ON "bot_handovers"("to_user_id");

-- AddForeignKey
ALTER TABLE "bot_handovers" ADD CONSTRAINT "bot_handovers_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_handovers" ADD CONSTRAINT "bot_handovers_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_handovers" ADD CONSTRAINT "bot_handovers_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
