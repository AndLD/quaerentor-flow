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
