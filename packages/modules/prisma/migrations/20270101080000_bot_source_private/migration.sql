-- I-197: a user may keep a source of a bot from the public. The mark is the bot's own, on its use of the entry, and is off for every use there is: the
-- bots read their sources as before, and a bot with no private source is saved as before, since 0.2.7 refuses a field of a bot's settings that it does
-- not know (so the mark is not among the settings).

-- AlterTable
ALTER TABLE "library_uses" ADD COLUMN     "private" BOOLEAN NOT NULL DEFAULT false;
