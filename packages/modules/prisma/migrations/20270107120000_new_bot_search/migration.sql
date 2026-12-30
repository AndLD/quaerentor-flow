-- 28.7: the search services that a new bot starts with. One column of the one row of the defaults, empty until an admin sets it (then Google News is on and Bing News off, as
-- the code has them). Going back to 0.2.15 leaves the column unread; to drop it: `ALTER TABLE service_defaults DROP COLUMN new_bot_search`.
ALTER TABLE "service_defaults" ADD COLUMN "new_bot_search" JSONB;
