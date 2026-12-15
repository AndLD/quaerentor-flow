-- AlterTable: every account made before the gate is active
ALTER TABLE "users" ADD COLUMN     "access" TEXT NOT NULL DEFAULT 'active';

-- CreateTable
CREATE TABLE "sign_up_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "open" BOOLEAN NOT NULL,
    "waiting_list" BOOLEAN NOT NULL,
    "cap" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sign_up_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sign_up_settings_one_row" CHECK ("id" = 1),
    CONSTRAINT "sign_up_settings_cap" CHECK ("cap" IS NULL OR "cap" >= 0)
);
