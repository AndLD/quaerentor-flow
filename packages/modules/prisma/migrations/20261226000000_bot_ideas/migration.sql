-- CreateTable
CREATE TABLE "bot_ideas" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "sentence" TEXT NOT NULL,
    "language" TEXT,
    "own_key" BOOLEAN NOT NULL,
    "max_topics" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "taken" BOOLEAN NOT NULL DEFAULT false,
    "answer" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_ideas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bot_ideas_user_id_created_at_idx" ON "bot_ideas"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "bot_ideas_created_at_idx" ON "bot_ideas"("created_at");

-- AddForeignKey
ALTER TABLE "bot_ideas" ADD CONSTRAINT "bot_ideas_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
