-- I-237: one window of 24 hours for the bots proposed from a sentence, from the user's first request to its end, which gives all of them back.
-- Additive: one nullable column, which only this release reads. A request that names no window counts by the time it was made, as under the rolling count.
--   bot_ideas.window_start: when the window the request belongs to began.
-- The requests of the last 24 hours that exist now join one window of their user, which began with the user's earliest of them: nobody gets fewer
-- requests than the rolling count gave them, since all of them are back at the end of that window, which is no later than the first of them would be.
-- Going back to the earlier release leaves the column unread; to drop it is `ALTER TABLE bot_ideas DROP COLUMN window_start`, which loses nothing
-- the earlier release reads.

-- AlterTable
ALTER TABLE "bot_ideas" ADD COLUMN "window_start" TIMESTAMPTZ(3);

-- Backfill
UPDATE "bot_ideas" AS "idea"
SET "window_start" = "first"."began"
FROM (
    SELECT "user_id", MIN("created_at") AS "began"
    FROM "bot_ideas"
    WHERE "created_at" > now() - INTERVAL '24 hours'
    GROUP BY "user_id"
) AS "first"
WHERE "idea"."user_id" = "first"."user_id" AND "idea"."created_at" > now() - INTERVAL '24 hours';
