-- CreateTable
CREATE TABLE "service_key_days" (
    "service_key_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "requests" INTEGER NOT NULL DEFAULT 0,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "cost_micros" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "service_key_days_pkey" PRIMARY KEY ("service_key_id","day")
);

-- CreateTable
CREATE TABLE "service_checks" (
    "target" TEXT NOT NULL,
    "ok_at" TIMESTAMPTZ(3),
    "bad_at" TIMESTAMPTZ(3),
    "reason" TEXT,

    CONSTRAINT "service_checks_pkey" PRIMARY KEY ("target")
);

-- CreateTable
CREATE TABLE "test_mode_limits" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "limits" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "test_mode_limits_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "service_key_days" ADD CONSTRAINT "service_key_days_service_key_id_fkey" FOREIGN KEY ("service_key_id") REFERENCES "service_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE;
