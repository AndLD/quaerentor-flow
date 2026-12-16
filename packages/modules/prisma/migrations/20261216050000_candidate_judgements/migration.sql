-- The group of an excluded candidate and the importance of a kept one, which the breakdown of a run shows (task 12.9). The runs recorded
-- before keep neither, so both may be null.
ALTER TABLE "run_candidates" ADD COLUMN "importance" INTEGER;
ALTER TABLE "run_candidates" ADD COLUMN "excluded_group" TEXT;
