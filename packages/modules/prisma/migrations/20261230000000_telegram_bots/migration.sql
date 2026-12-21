-- AlterTable
ALTER TABLE "bot_secrets" ADD COLUMN     "telegram_bot_id" UUID;

-- CreateTable
CREATE TABLE "user_telegram_bots" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "telegram_bot_id" BIGINT NOT NULL,
    "owner_id" BIGINT,
    "username" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "record" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "key_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_telegram_bots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_connections" (
    "bot_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "user_telegram_bot_id" UUID NOT NULL,
    "telegram_user_id" BIGINT NOT NULL,
    "state" TEXT NOT NULL,
    "problem" TEXT,
    "request_id" INTEGER NOT NULL,
    "chat_id" BIGINT,
    "chat_title" TEXT,
    "chat_username" TEXT,
    "photo" TEXT,
    "shared_with" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "channel_connections_pkey" PRIMARY KEY ("bot_id")
);

-- CreateIndex
CREATE INDEX "user_telegram_bots_telegram_bot_id_idx" ON "user_telegram_bots"("telegram_bot_id");

-- CreateIndex
CREATE INDEX "user_telegram_bots_key_id_idx" ON "user_telegram_bots"("key_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_telegram_bots_user_id_telegram_bot_id_key" ON "user_telegram_bots"("user_id", "telegram_bot_id");

-- CreateIndex
CREATE INDEX "channel_connections_state_expires_at_idx" ON "channel_connections"("state", "expires_at");

-- CreateIndex
CREATE INDEX "channel_connections_user_id_idx" ON "channel_connections"("user_id");

-- CreateIndex
CREATE INDEX "bot_secrets_telegram_bot_id_idx" ON "bot_secrets"("telegram_bot_id");

-- AddForeignKey
ALTER TABLE "bot_secrets" ADD CONSTRAINT "bot_secrets_telegram_bot_id_fkey" FOREIGN KEY ("telegram_bot_id") REFERENCES "user_telegram_bots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_telegram_bots" ADD CONSTRAINT "user_telegram_bots_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_connections" ADD CONSTRAINT "channel_connections_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_connections" ADD CONSTRAINT "channel_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_connections" ADD CONSTRAINT "channel_connections_user_telegram_bot_id_fkey" FOREIGN KEY ("user_telegram_bot_id") REFERENCES "user_telegram_bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

