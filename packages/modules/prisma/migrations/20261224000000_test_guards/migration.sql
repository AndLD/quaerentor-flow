-- CreateTable
CREATE TABLE "test_topic_judgements" (
    "user_id" UUID NOT NULL,
    "settings_hash" TEXT NOT NULL,
    "refused" BOOLEAN,
    "kind" TEXT,
    "topic" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "reported_at" TIMESTAMPTZ(3),

    CONSTRAINT "test_topic_judgements_pkey" PRIMARY KEY ("user_id","settings_hash")
);

-- CreateTable
CREATE TABLE "test_closures" (
    "user_id" UUID NOT NULL,
    "closed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "test_closures_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "test_run_addresses" (
    "run_id" UUID NOT NULL,
    "address_hash" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "test_run_addresses_pkey" PRIMARY KEY ("run_id")
);

-- CreateIndex
CREATE INDEX "test_run_addresses_address_hash_at_idx" ON "test_run_addresses"("address_hash", "at");

-- CreateIndex
CREATE INDEX "test_run_addresses_at_idx" ON "test_run_addresses"("at");

-- AddForeignKey
ALTER TABLE "test_topic_judgements" ADD CONSTRAINT "test_topic_judgements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_closures" ADD CONSTRAINT "test_closures_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_run_addresses" ADD CONSTRAINT "test_run_addresses_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
