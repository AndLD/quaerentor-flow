-- 28.9: the starter sets of sources, one for each language of the posts, and the mark of a source that a bot was given at its start. Every set is empty until an admin fills
-- it, so a new bot starts as before. Going back to 0.2.15 leaves both unread; to drop them: `DROP TABLE starter_set_entries; ALTER TABLE library_uses DROP COLUMN starter`.
ALTER TABLE "library_uses" ADD COLUMN "starter" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "starter_set_entries" (
    "language" TEXT NOT NULL,
    "entry_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "added_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "starter_set_entries_pkey" PRIMARY KEY ("language","entry_id")
);

CREATE INDEX "starter_set_entries_language_position_idx" ON "starter_set_entries"("language", "position");

ALTER TABLE "starter_set_entries" ADD CONSTRAINT "starter_set_entries_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "library_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
