-- AlterTable
ALTER TABLE "users" ADD COLUMN     "plan" TEXT NOT NULL DEFAULT 'free';

-- CreateTable
CREATE TABLE "user_limit_overrides" (
    "user_id" UUID NOT NULL,
    "bots" INTEGER,
    "topics_per_bot" INTEGER,
    "runs_per_24_hours" INTEGER,
    "fixed_items_per_bot" INTEGER,
    "retention_days" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_limit_overrides_pkey" PRIMARY KEY ("user_id")
);

-- AddForeignKey
ALTER TABLE "user_limit_overrides" ADD CONSTRAINT "user_limit_overrides_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The accounts made before the plans keep what they had: the 5 runs in 24 hours of the former setting, and as many bots as they hold.
INSERT INTO "user_limit_overrides" ("user_id", "bots", "runs_per_24_hours", "updated_at")
SELECT u."id",
       GREATEST(1, (SELECT COUNT(*) FROM "bots" b WHERE b."user_id" = u."id" AND b."deleted_at" IS NULL))::INTEGER,
       5,
       CURRENT_TIMESTAMP
FROM "users" u;
