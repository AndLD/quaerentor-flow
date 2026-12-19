-- CreateTable
CREATE TABLE "news_items" (
    "id" UUID NOT NULL,
    "bot_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "normalized_link" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "published_at" TIMESTAMPTZ(3) NOT NULL,
    "found_by" TEXT[],
    "topic_id" TEXT NOT NULL,
    "part_id" TEXT,
    "importance" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "news_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "written_posts" (
    "run_id" UUID NOT NULL,
    "destination_id" TEXT NOT NULL,
    "bot_id" UUID NOT NULL,
    "blocks" JSONB NOT NULL,
    "media" JSONB,
    "generated_text" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "written_posts_pkey" PRIMARY KEY ("run_id","destination_id")
);

-- CreateIndex
CREATE INDEX "news_items_bot_id_normalized_link_idx" ON "news_items"("bot_id", "normalized_link");

-- CreateIndex
CREATE INDEX "news_items_bot_id_published_at_idx" ON "news_items"("bot_id", "published_at");

-- CreateIndex
CREATE INDEX "news_items_run_id_idx" ON "news_items"("run_id");

-- CreateIndex
CREATE INDEX "written_posts_bot_id_destination_id_created_at_idx" ON "written_posts"("bot_id", "destination_id", "created_at");

