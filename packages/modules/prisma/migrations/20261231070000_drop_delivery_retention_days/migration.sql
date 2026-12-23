-- The contract step of I-113: the deletion of posts reads the retention period in force, so nothing reads or writes this column.
-- The code of 0.2.3 and later does not mention it; a version that still reads it cannot run after this migration.
ALTER TABLE "deliveries" DROP COLUMN "retention_days";
