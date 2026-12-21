-- Whether an admin asked for the run in the admin area (I-131)
ALTER TABLE "runs" ADD COLUMN "by_admin" BOOLEAN NOT NULL DEFAULT false;
