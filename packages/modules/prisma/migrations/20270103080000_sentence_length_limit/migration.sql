-- I-227: the longest sentence that a bot is set up from is a limit of the plan, which an admin may raise for one user.
-- One nullable column that no earlier version reads: 0.2.10 ignores it, and a user whose column is empty has their plan's limit (500 for every plan).
-- The plans' limits and the presets that an admin saved are in JSON columns and need no change: one that names no such limit is read as 500, or as nothing raised.
-- The way back is to drop the column; 0.2.10 refuses what 0.2.11 saved in those JSON columns (see the note of the release).

-- AlterTable
ALTER TABLE "user_limit_overrides" ADD COLUMN     "sentence_length" INTEGER;
