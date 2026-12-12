-- CreateTable
CREATE TABLE "request_secrets" (
    "bot_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "record" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "key_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "request_secrets_pkey" PRIMARY KEY ("bot_id","name")
);

-- CreateTable
CREATE TABLE "blocked_domains" (
    "domain" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "blocked_domains_pkey" PRIMARY KEY ("domain")
);

-- CreateTable
CREATE TABLE "data_request_tests" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "sent_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "data_request_tests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "request_secrets_key_id_idx" ON "request_secrets"("key_id");

-- CreateIndex
CREATE INDEX "data_request_tests_user_id_sent_at_idx" ON "data_request_tests"("user_id", "sent_at");

-- AddForeignKey
ALTER TABLE "request_secrets" ADD CONSTRAINT "request_secrets_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
