-- AlterTable
ALTER TABLE "users" ADD COLUMN     "onboarding_done" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tour_done" BOOLEAN NOT NULL DEFAULT false;

-- A person who has a record already is not a new one: neither guide starts for them by itself
UPDATE "users" SET "onboarding_done" = true, "tour_done" = true;
