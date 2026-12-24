-- 25.1: the public profiles of the bots, their likes and copies, the tags of a bot and a user's right to publish.
-- AlterTable
ALTER TABLE "bots" ADD COLUMN     "tag_keys" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "may_publish" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "publish_denied_reason" TEXT;

-- CreateTable
CREATE TABLE "bot_profiles" (
    "bot_id" UUID NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "published_at" TIMESTAMPTZ(3),
    "anonymous" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT NOT NULL DEFAULT '',
    "image_key" TEXT,
    "cover_image_key" TEXT,
    "cover_color" TEXT,
    "blocked_at" TIMESTAMPTZ(3),
    "blocked_reason" TEXT,
    "promoted_order" INTEGER,
    "landing_order" INTEGER,
    "review" TEXT NOT NULL DEFAULT 'none',
    "review_reason" TEXT,
    "reviewed_at" TIMESTAMPTZ(3),
    "changed_since_approval" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_profiles_pkey" PRIMARY KEY ("bot_id")
);

-- CreateTable
CREATE TABLE "bot_likes" (
    "bot_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_likes_pkey" PRIMARY KEY ("bot_id","user_id")
);

-- CreateTable
CREATE TABLE "bot_copies" (
    "copy_bot_id" UUID NOT NULL,
    "source_bot_id" UUID,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_copies_pkey" PRIMARY KEY ("copy_bot_id")
);

-- CreateIndex
CREATE INDEX "bot_profiles_published_published_at_idx" ON "bot_profiles"("published", "published_at");

-- CreateIndex
CREATE INDEX "bot_profiles_promoted_order_idx" ON "bot_profiles"("promoted_order");

-- CreateIndex
CREATE INDEX "bot_profiles_landing_order_idx" ON "bot_profiles"("landing_order");

-- CreateIndex
CREATE INDEX "bot_likes_user_id_idx" ON "bot_likes"("user_id");

-- CreateIndex
CREATE INDEX "bot_copies_source_bot_id_user_id_idx" ON "bot_copies"("source_bot_id", "user_id");

-- CreateIndex
CREATE INDEX "bot_copies_user_id_idx" ON "bot_copies"("user_id");

-- CreateIndex
CREATE INDEX "bots_tag_keys_idx" ON "bots" USING GIN ("tag_keys");

-- AddForeignKey
ALTER TABLE "bot_profiles" ADD CONSTRAINT "bot_profiles_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_likes" ADD CONSTRAINT "bot_likes_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_likes" ADD CONSTRAINT "bot_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_copies" ADD CONSTRAINT "bot_copies_copy_bot_id_fkey" FOREIGN KEY ("copy_bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_copies" ADD CONSTRAINT "bot_copies_source_bot_id_fkey" FOREIGN KEY ("source_bot_id") REFERENCES "bots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_copies" ADD CONSTRAINT "bot_copies_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

