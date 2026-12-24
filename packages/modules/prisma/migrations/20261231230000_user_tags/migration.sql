-- 13.20: the tags the admins put on users, each with a title (once, whatever its case) and a colour of a fixed list.
-- CreateTable
CREATE TABLE "user_tags" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "title_key" TEXT NOT NULL,
    "colour" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_tag_assignments" (
    "user_id" UUID NOT NULL,
    "tag_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_tag_assignments_pkey" PRIMARY KEY ("user_id","tag_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_tags_title_key_key" ON "user_tags"("title_key");

-- CreateIndex
CREATE INDEX "user_tag_assignments_tag_id_idx" ON "user_tag_assignments"("tag_id");

-- AddForeignKey
ALTER TABLE "user_tag_assignments" ADD CONSTRAINT "user_tag_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_tag_assignments" ADD CONSTRAINT "user_tag_assignments_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "user_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;
