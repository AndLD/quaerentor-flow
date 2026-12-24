-- 14.6: the maintenance is announced for a time or started at once, with an optional time of its expected end.
-- The row of 14.x said only whether it was on: an `enabled` row becomes a maintenance that started at its last change, and its start was told.
ALTER TABLE "site_maintenance"
    ADD COLUMN "starts_at" TIMESTAMPTZ(3),
    ADD COLUMN "expected_end" TIMESTAMPTZ(3),
    ADD COLUMN "start_told" BOOLEAN NOT NULL DEFAULT false;

UPDATE "site_maintenance" SET "starts_at" = "updated_at", "start_told" = true WHERE "enabled";

ALTER TABLE "site_maintenance" DROP COLUMN "enabled";
