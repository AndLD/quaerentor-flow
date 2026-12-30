-- 28.2: how many tries a request of a source has, the first counted, from 1 (no second try) to 5; 3 for every row that was there (record 0015). An admin changes
-- it from 28.5 on. Going back to 0.2.14 leaves the column unread: 0.2.14 knows nothing of the table. To drop it is `ALTER TABLE outside_source_limits DROP COLUMN tries`.

-- AlterTable
ALTER TABLE "outside_source_limits" ADD COLUMN "tries" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "outside_source_limits" ADD CONSTRAINT "outside_source_limits_tries" CHECK ("tries" >= 1 AND "tries" <= 5);
