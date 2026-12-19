-- CreateTable
CREATE TABLE "user_api_keys" (
    "user_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "record" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "key_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_api_keys_pkey" PRIMARY KEY ("user_id","provider")
);

-- CreateTable
CREATE TABLE "bot_secrets" (
    "bot_id" UUID NOT NULL,
    "destination_id" TEXT NOT NULL,
    "record" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "key_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_secrets_pkey" PRIMARY KEY ("bot_id","destination_id")
);

-- CreateIndex
CREATE INDEX "user_api_keys_key_id_idx" ON "user_api_keys"("key_id");

-- CreateIndex
CREATE INDEX "bot_secrets_key_id_idx" ON "bot_secrets"("key_id");

-- AddForeignKey
ALTER TABLE "user_api_keys" ADD CONSTRAINT "user_api_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_secrets" ADD CONSTRAINT "bot_secrets_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

