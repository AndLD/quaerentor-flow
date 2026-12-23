-- 13.10: what the users' data requests came to against each outside domain, by day, kept for 30 days.
-- CreateTable
CREATE TABLE "data_request_days" (
    "host" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "calls" INTEGER NOT NULL,
    "failures" INTEGER NOT NULL,
    "refusals" INTEGER NOT NULL,
    "last_problem_at" TIMESTAMPTZ(3),
    "last_kind" TEXT,
    "last_reason" TEXT,
    "last_status" INTEGER,

    CONSTRAINT "data_request_days_pkey" PRIMARY KEY ("host","day")
);

-- CreateIndex
CREATE INDEX "data_request_days_day_idx" ON "data_request_days"("day");
