-- 13.14: the defaults of the service that an admin sets (the schedule of a new bot, the limits of the plans): one row, none until a first change.
-- CreateTable
CREATE TABLE "service_defaults" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "schedule" JSONB,
    "plan_limits" JSONB NOT NULL DEFAULT '{}',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "service_defaults_pkey" PRIMARY KEY ("id")
);
