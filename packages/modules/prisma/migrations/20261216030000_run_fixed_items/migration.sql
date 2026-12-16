-- CreateTable
CREATE TABLE "run_fixed_items" (
    "run_id" UUID NOT NULL,
    "item_id" TEXT NOT NULL,
    "bot_id" UUID NOT NULL,
    "filled" JSONB,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "run_fixed_items_pkey" PRIMARY KEY ("run_id","item_id")
);

-- CreateIndex
CREATE INDEX "run_fixed_items_bot_id_idx" ON "run_fixed_items"("bot_id");
