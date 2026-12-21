-- CreateTable
CREATE TABLE "service_keys" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "record" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "key_id" TEXT NOT NULL,
    "cap" INTEGER NOT NULL,
    "input_price_micros" INTEGER NOT NULL DEFAULT 0,
    "output_price_micros" INTEGER NOT NULL DEFAULT 0,
    "request_price_micros" INTEGER NOT NULL DEFAULT 0,
    "out_reason" TEXT,
    "out_period" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "service_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_key_usage" (
    "service_key_id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "requests" INTEGER NOT NULL DEFAULT 0,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "cost_micros" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "service_key_usage_pkey" PRIMARY KEY ("service_key_id","period")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_keys_fingerprint_key" ON "service_keys"("fingerprint");

-- CreateIndex
CREATE INDEX "service_keys_provider_idx" ON "service_keys"("provider");

-- AddForeignKey
ALTER TABLE "service_key_usage" ADD CONSTRAINT "service_key_usage_service_key_id_fkey" FOREIGN KEY ("service_key_id") REFERENCES "service_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE;
