-- 27.3: the admin page of the readers of a bot. Additive: one column and one table, nothing before this release reads them.
--   telegram_readers.stopped_while_removed: a removed person who also stopped by themselves (`/stop`, a block, the chat left) while they were removed, so that
--   "Add back" makes them a stopped reader and nothing is sent against their stop.
--   reader_settings: the clean-up of the records of the stopped and the removed, one row, off until an admin turns it on.
-- Going back to the earlier release leaves both unread; to drop them is `ALTER TABLE telegram_readers DROP COLUMN stopped_while_removed; DROP TABLE reader_settings`,
-- which loses the clean-up's settings and the remembered stops of the removed.

-- AlterTable
ALTER TABLE "telegram_readers" ADD COLUMN "stopped_while_removed" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "reader_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "cleanup_enabled" BOOLEAN NOT NULL DEFAULT false,
    "cleanup_days" INTEGER NOT NULL DEFAULT 30,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reader_settings_pkey" PRIMARY KEY ("id")
);
