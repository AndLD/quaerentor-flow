-- CreateTable
CREATE TABLE "library_entries" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "visibility" TEXT NOT NULL,
    "added_by" UUID,
    "tags" JSONB,
    "feed_state" TEXT,
    "failed_checks" INTEGER NOT NULL DEFAULT 0,
    "checked_at" TIMESTAMPTZ(3),
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "library_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "library_uses" (
    "entry_id" UUID NOT NULL,
    "bot_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "library_uses_pkey" PRIMARY KEY ("entry_id","bot_id")
);

-- CreateIndex
CREATE INDEX "library_entries_kind_address_idx" ON "library_entries"("kind", "address");

-- CreateIndex
CREATE INDEX "library_entries_added_by_idx" ON "library_entries"("added_by");

-- CreateIndex
CREATE INDEX "library_uses_bot_id_idx" ON "library_uses"("bot_id");

-- AddForeignKey
ALTER TABLE "library_uses" ADD CONSTRAINT "library_uses_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "library_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One public entry for an address: two users adding it at once share it (the private ones are each their user's)
CREATE UNIQUE INDEX "library_entries_public_address_key" ON "library_entries"("kind", "address") WHERE "visibility" <> 'private';
