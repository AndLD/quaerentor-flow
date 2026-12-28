-- 27.1: the readers of a bot (phase 27): people with no account who get the posts of a bot in their private chat with the service's bot, by an
-- invitation link. Three tables and two permissions; no column of an earlier table changes, and nothing before this release reads them.
--   telegram_readers: a Telegram account by its numeric id, its labels, language and state.
--   reader_bots: the bots a reader gets.
--   reader_links: the invitation links, whose code is kept sealed (so that an admin copies it again) beside its digest (how Start finds it).
--   The two permissions `readers.view` and `readers.manage` are given to the super-admin role (record 0005: a migration that adds a permission adds it here too),
--   in the place of the catalog: after 'waitlist.approve'.
-- Going back to the earlier release leaves the tables unread; to drop them is `DROP TABLE reader_bots, telegram_readers, reader_links`, which loses the readers.

-- CreateTable
CREATE TABLE "telegram_readers" (
    "telegram_id" BIGINT NOT NULL,
    "nickname" TEXT,
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "phone_language" TEXT,
    "state" TEXT NOT NULL,
    "state_at" TIMESTAMPTZ(3) NOT NULL,
    "wants_back" BOOLEAN NOT NULL DEFAULT false,
    "joined_at" TIMESTAMPTZ(3) NOT NULL,
    "link_id" UUID,

    CONSTRAINT "telegram_readers_pkey" PRIMARY KEY ("telegram_id")
);

-- CreateTable
CREATE TABLE "reader_bots" (
    "telegram_id" BIGINT NOT NULL,
    "bot_id" UUID NOT NULL,
    "added_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reader_bots_pkey" PRIMARY KEY ("telegram_id","bot_id")
);

-- CreateTable
CREATE TABLE "reader_links" (
    "id" UUID NOT NULL,
    "digest" TEXT NOT NULL,
    "sealed_code" TEXT NOT NULL,
    "bot_id" UUID,
    "language" TEXT NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "cancelled_at" TIMESTAMPTZ(3),

    CONSTRAINT "reader_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "telegram_readers_link_id_idx" ON "telegram_readers"("link_id");

-- CreateIndex
CREATE INDEX "reader_bots_bot_id_idx" ON "reader_bots"("bot_id");

-- CreateIndex
CREATE UNIQUE INDEX "reader_links_digest_key" ON "reader_links"("digest");

-- CreateIndex
CREATE INDEX "reader_links_bot_id_idx" ON "reader_links"("bot_id");

-- CreateIndex
CREATE INDEX "reader_links_created_by_idx" ON "reader_links"("created_by");

-- AddForeignKey
ALTER TABLE "telegram_readers" ADD CONSTRAINT "telegram_readers_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "reader_links"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reader_bots" ADD CONSTRAINT "reader_bots_telegram_id_fkey" FOREIGN KEY ("telegram_id") REFERENCES "telegram_readers"("telegram_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reader_bots" ADD CONSTRAINT "reader_bots_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reader_links" ADD CONSTRAINT "reader_links_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reader_links" ADD CONSTRAINT "reader_links_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The permissions of the page of the readers, to the super-admin role
UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'waitlist.approve')]
    || ARRAY['readers.view', 'readers.manage']
    || "permissions"[array_position("permissions", 'waitlist.approve') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['readers.view', 'readers.manage'])
  AND 'waitlist.approve' = ANY ("permissions");
