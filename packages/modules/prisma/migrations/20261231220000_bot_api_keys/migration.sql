-- A bot's own keys of the search and of the model (I-188), kept as the users' are (record 0008)
CREATE TABLE "bot_api_keys" (
    "bot_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "record" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "key_id" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'unchecked',
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_api_keys_pkey" PRIMARY KEY ("bot_id","provider")
);

-- CreateIndex
CREATE INDEX "bot_api_keys_key_id_idx" ON "bot_api_keys"("key_id");

-- AddForeignKey
ALTER TABLE "bot_api_keys" ADD CONSTRAINT "bot_api_keys_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
