-- I-203: a bot in the library follows the sources that its runs find by itself, by a checkbox that is on by default for each bot. One column with a default
-- that no earlier version reads: 0.2.7 ignores it (and never updates a snapshot by itself), and the bots, their runs and their posts are not touched. No bot
-- is public on production, so none is converted; the way back is to drop the column.

-- AlterTable
ALTER TABLE "bot_profiles" ADD COLUMN     "auto_update" BOOLEAN NOT NULL DEFAULT true;
