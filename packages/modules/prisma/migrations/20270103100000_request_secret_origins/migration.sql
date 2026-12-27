-- 22.2: a secret of a bot's data requests is kept with the origins it was given for, sealed inside its record, and this column is the API's copy of them.
-- One nullable column that no earlier version reads: 0.2.10 ignores it. A null is a secret kept before this release, whose origins the runner binds once, from
-- the address of the newest settings of its bot, when it starts; until then a run leaves out the item that uses it. The way back is to drop the column and
-- nothing else: the records it leaves hold the origins sealed in them, which 0.2.10 does not read as such (see the log of 22.2 for the way back).

-- AlterTable
ALTER TABLE "request_secrets" ADD COLUMN     "origins" JSONB;
