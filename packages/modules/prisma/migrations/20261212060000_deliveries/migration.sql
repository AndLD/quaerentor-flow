-- CreateTable
CREATE TABLE "deliveries" (
    "run_id" UUID NOT NULL,
    "destination_id" TEXT NOT NULL,
    "bot_id" UUID NOT NULL,
    "chat" TEXT NOT NULL,
    "messages" JSONB NOT NULL,
    "state" TEXT NOT NULL,
    "error" TEXT,
    "retention_days" INTEGER,
    "delivered_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "deliveries_pkey" PRIMARY KEY ("run_id","destination_id")
);

-- CreateIndex
CREATE INDEX "deliveries_state_delivered_at_idx" ON "deliveries"("state", "delivered_at");

